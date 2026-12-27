import { randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { parseKindleClippings } from './kindle.ts';
export { parseKindleClippings } from './kindle.ts';
import { parseDocumentImage } from '../sarvam/docai.ts';
import type { BookLang, StoredBook } from './lineStore.ts';
import { lineStore, reconstructText } from './lineStore.ts';
import { metrics } from './metrics.ts';

export type IntakeMode = 'paste' | 'file' | 'url' | 'kindle' | 'curated';

export type SupportedFormat =
  | 'txt'
  | 'md'
  | 'rtf'
  | 'epub'
  | 'docx'
  | 'doc'
  | 'pdf'
  | 'azw3'
  | 'azw'
  | 'mobi'
  | 'html'
  | 'kindle';

export class IntakeError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 422) {
    super(message);
    this.name = 'IntakeError';
    this.code = code;
    this.status = status;
  }
}

export interface IntakeJobStatus {
  id: string;
  status: 'ready' | 'failed';
  mode: IntakeMode;
  format: string;
  bookId?: string;
  title?: string;
  contentHash?: string;
  lineCount?: number;
  byteLength?: number;
  deduplicated?: boolean;
  errorCode?: string;
  errorMessage?: string;
  latencyMs: number;
  updatedAt: string;
}

export interface IntakeRequest {
  mode: IntakeMode;
  title?: string;
  author?: string;
  lang?: BookLang;
  text?: string;
  url?: string;
  filename?: string;
  format?: string;
  /** Optional base64-encoded binary content for uploaded files (EPUB/DOCX/PDF/etc.). */
  contentBase64?: string;
  explicitId?: string;
}

export interface IntakeResult {
  job: IntakeJobStatus;
  book: StoredBook;
}

const PAYWALLED_DOMAINS = [
  'nytimes.com',
  'wsj.com',
  'ft.com',
  'economist.com',
  'bloomberg.com',
  'medium.com',
  'substack.com',
  'newyorker.com',
  'theatlantic.com',
  'washingtonpost.com',
  'sciencedirect.com',
  'springer.com',
  'wiley.com',
  'nature.com',
];

const SUPPORTED_EXTENSIONS = new Set<string>([
  'txt',
  'md',
  'markdown',
  'rtf',
  'epub',
  'docx',
  'doc',
  'pdf',
  'azw3',
  'azw',
  'mobi',
  'html',
  'htm',
]);

const MAX_TEXT_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const jobs = new Map<string, IntakeJobStatus>();

export function getIntakeStatus(jobId: string): IntakeJobStatus | undefined {
  return jobs.get(jobId);
}

export function clearIntakeJobs(): void {
  jobs.clear();
}

export function detectFormat(filename?: string, explicitFormat?: string): string {
  if (explicitFormat && explicitFormat.trim().length > 0) {
    return explicitFormat.trim().toLowerCase().replace(/^\./, '');
  }
  if (!filename) return 'txt';
  const match = filename.toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : 'txt';
}

export function isPaywalledUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return PAYWALLED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

/** Decode simple RTF into plain text, rejecting clearly malformed/corrupt RTF headers. */
export function parseRtf(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{\\rtf')) {
    throw new IntakeError('CORRUPT_RTF', 'Corrupt RTF file: missing {\\rtf header.', 422);
  }
  // Balanced brace check to prevent silently ingesting truncated files.
  let depth = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    if (depth < 0) {
      throw new IntakeError('CORRUPT_RTF', 'Corrupt RTF file: unbalanced closing brace.', 422);
    }
  }
  if (depth !== 0) {
    throw new IntakeError('CORRUPT_RTF', 'Corrupt RTF file: truncated or unbalanced braces.', 422);
  }

  let out = trimmed
    .replace(/\\par[d]?\b\s?/g, '\n')
    .replace(/\\line\b\s?/g, '\n')
    .replace(/\\tab\b\s?/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    )
    .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|header|footer|pict|object)[^{}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '');

  out = out.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!out) {
    throw new IntakeError('EMPTY_CONTENT', 'RTF document contained no readable text.', 422);
  }
  return out;
}

/** Strip HTML/XHTML tags cleanly into plain text lines. */
export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface ZipEntry {
  name: string;
  content: Buffer;
}

/** Minimal strict ZIP reader (supports STORE=0 and DEFLATE=8) for EPUB/DOCX verification & extraction. */
function readZipEntries(buffer: Buffer, formatLabel: string): ZipEntry[] {
  if (buffer.length < 22 || buffer.readUInt32LE(0) !== 0x04034b50) {
    throw new IntakeError(
      `CORRUPT_${formatLabel.toUpperCase()}`,
      `Corrupt ${formatLabel.toUpperCase()} file: invalid ZIP header.`,
      422,
    );
  }

  const entries: ZipEntry[] = [];
  let offset = 0;

  while (offset + 30 <= buffer.length) {
    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;

    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buffer.length) {
      throw new IntakeError(
        `CORRUPT_${formatLabel.toUpperCase()}`,
        `Corrupt ${formatLabel.toUpperCase()} archive: truncated entry data.`,
        422,
      );
    }

    const name = buffer.subarray(nameStart, nameStart + fileNameLen).toString('utf8');
    const rawSlice = buffer.subarray(dataStart, dataEnd);
    let content: Buffer;
    if (method === 0) {
      content = rawSlice;
    } else if (method === 8) {
      try {
        content = inflateRawSync(rawSlice);
      } catch {
        throw new IntakeError(
          `CORRUPT_${formatLabel.toUpperCase()}`,
          `Corrupt ${formatLabel.toUpperCase()} archive: failed to decompress ${name}.`,
          422,
        );
      }
    } else {
      throw new IntakeError(
        'UNSUPPORTED_COMPRESSION',
        `Unsupported compression method (${method}) inside ${formatLabel.toUpperCase()}.`,
        422,
      );
    }

    entries.push({ name, content });
    offset = dataEnd;
  }

  if (entries.length === 0) {
    throw new IntakeError(
      `CORRUPT_${formatLabel.toUpperCase()}`,
      `Corrupt ${formatLabel.toUpperCase()} archive: no readable entries found.`,
      422,
    );
  }
  return entries;
}

export function parseEpubBuffer(buffer: Buffer): string {
  const entries = readZipEntries(buffer, 'epub');
  const htmlEntries = entries
    .filter((e) => /\.(xhtml|html|htm)$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (htmlEntries.length === 0) {
    throw new IntakeError(
      'CORRUPT_EPUB',
      'EPUB archive contains no XHTML/HTML chapter files.',
      422,
    );
  }
  const combined = htmlEntries.map((e) => stripHtml(e.content.toString('utf8'))).filter(Boolean).join('\n\n');
  if (!combined) {
    throw new IntakeError('EMPTY_CONTENT', 'EPUB chapters contained no readable text.', 422);
  }
  return combined;
}

export function parseDocxBuffer(buffer: Buffer): string {
  const entries = readZipEntries(buffer, 'docx');
  const docEntry = entries.find((e) => e.name === 'word/document.xml');
  if (!docEntry) {
    throw new IntakeError(
      'CORRUPT_DOCX',
      'DOCX archive is missing word/document.xml.',
      422,
    );
  }
  const xml = docEntry.content.toString('utf8');
  const text = stripHtml(xml.replace(/<\/w:p>/g, '\n'));
  if (!text) {
    throw new IntakeError('EMPTY_CONTENT', 'DOCX document contained no readable text.', 422);
  }
  return text;
}

/** Kindle parser is implemented in ./kindle.ts (re-exported above for backward compatibility). */

function validateNonEmptyText(text: string): string {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (normalized.trim().length === 0) {
    throw new IntakeError('EMPTY_CONTENT', 'No readable text found in input.', 422);
  }
  const bytes = Buffer.byteLength(normalized, 'utf8');
  if (bytes > MAX_TEXT_BYTES) {
    throw new IntakeError(
      'INPUT_TOO_LARGE',
      `Input exceeds ${MAX_TEXT_BYTES} bytes safety limit (got ${bytes} bytes).`,
      413,
    );
  }
  return normalized;
}

async function fetchUrlText(rawUrl: string): Promise<{ text: string; title: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new IntakeError('INVALID_URL', `Invalid URL: ${rawUrl}`, 400);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new IntakeError('INVALID_URL', 'Only http:// and https:// URLs are allowed.', 400);
  }
  if (isPaywalledUrl(rawUrl)) {
    throw new IntakeError(
      'PAYWALL_BLOCKED',
      `Refusing to scrape paywalled domain (${parsed.hostname}). Paste text or upload a file you own.`,
      403,
    );
  }

  const targetUrl =
    parsed.hostname === 'arxiv.org' && parsed.pathname.startsWith('/abs/')
      ? `https://export.arxiv.org/api/query?id_list=${parsed.pathname.replace('/abs/', '').trim()}`
      : rawUrl;

  let response: Response;
  try {
    response = await fetch(targetUrl, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'KitaabBand/0.1 (hackathon-demo)' },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    throw new IntakeError('URL_FETCH_FAILED', `Failed to fetch URL: ${msg}`, 502);
  }

  if (!response.ok) {
    throw new IntakeError(
      'URL_FETCH_FAILED',
      `URL returned HTTP ${response.status} ${response.statusText}.`,
      502,
    );
  }
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  const isPdfUrl =
    contentType.includes('application/pdf') ||
    /\.pdf$/i.test(parsed.pathname) ||
    (parsed.hostname === 'arxiv.org' && parsed.pathname.startsWith('/pdf/'));

  const rawBuffer = Buffer.from(await response.arrayBuffer());
  const hasPdfMagic = rawBuffer.subarray(0, 5).toString('ascii') === '%PDF-';

  if (isPdfUrl || hasPdfMagic) {
    if (!process.env.SARVAM_API_KEY) {
      throw new IntakeError(
        'SARVAM_KEY_MISSING',
        'Remote PDF intake requires Sarvam Document AI (SARVAM_API_KEY not configured on server).',
        501,
      );
    }
    const baseName = parsed.pathname.split('/').pop() || 'document';
    const filename = baseName.toLowerCase().endsWith('.pdf') ? baseName : `${baseName}.pdf`;
    const title =
      parsed.hostname === 'arxiv.org' && parsed.pathname.startsWith('/pdf/')
        ? `arXiv ${parsed.pathname.replace('/pdf/', '').replace(/\.pdf$/i, '')}`
        : filename;
    const extracted = await parseDocumentImage(rawBuffer, filename, 'application/pdf');
    return { text: validateNonEmptyText(extracted), title };
  }

  const body = rawBuffer.toString('utf8');
  if (contentType.includes('html') || contentType.includes('xml') || body.trim().startsWith('<')) {
    const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripHtml(titleMatch[1]).slice(0, 120) : parsed.hostname;
    const text = stripHtml(body);
    return { text: validateNonEmptyText(text), title };
  }
  return { text: validateNonEmptyText(body), title: parsed.pathname.split('/').pop() || parsed.hostname };
}

/**
 * Main lossless intake pipeline (F6).
 * Either stores the full text with stable sha256 line IDs OR throws a specific
 * IntakeError — never writes a partial/half-book.
 */
export async function ingestDocument(req: IntakeRequest): Promise<IntakeResult> {
  const startedAt = performance.now();
  const jobId = `job-${randomUUID().slice(0, 12)}`;
  const format = req.mode === 'kindle' ? 'kindle' : detectFormat(req.filename, req.format);

  try {
    let rawText = '';
    let title = req.title?.trim() || req.filename?.trim() || 'Untitled';
    let source: StoredBook['source'] = req.mode;

    if (req.mode === 'paste' || req.mode === 'curated') {
      if (typeof req.text !== 'string') {
        throw new IntakeError('MISSING_TEXT', 'Field "text" is required for paste/curated intake.', 400);
      }
      rawText = validateNonEmptyText(req.text);
    } else if (req.mode === 'kindle') {
      if (typeof req.text !== 'string') {
        throw new IntakeError('MISSING_TEXT', 'Field "text" is required for Kindle clippings import.', 400);
      }
      const parsed = parseKindleClippings(req.text);
      rawText = validateNonEmptyText(parsed.text);
      title = req.title?.trim() || parsed.title;
      source = 'kindle';
    } else if (req.mode === 'url') {
      if (!req.url || typeof req.url !== 'string') {
        throw new IntakeError('MISSING_URL', 'Field "url" is required for URL intake.', 400);
      }
      const fetched = await fetchUrlText(req.url.trim());
      rawText = fetched.text;
      if (!req.title) title = fetched.title;
    } else if (req.mode === 'file') {
      if (!SUPPORTED_EXTENSIONS.has(format)) {
        throw new IntakeError(
          'UNSUPPORTED_FORMAT',
          `Unsupported file format ".${format}". Supported: EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI.`,
          415,
        );
      }

      if (format === 'txt' || format === 'md' || format === 'markdown') {
        const text =
          typeof req.text === 'string'
            ? req.text
            : req.contentBase64
              ? Buffer.from(req.contentBase64, 'base64').toString('utf8')
              : '';
        rawText = validateNonEmptyText(text);
      } else if (format === 'rtf') {
        const raw =
          typeof req.text === 'string'
            ? req.text
            : req.contentBase64
              ? Buffer.from(req.contentBase64, 'base64').toString('utf8')
              : '';
        rawText = validateNonEmptyText(parseRtf(raw));
      } else if (format === 'html' || format === 'htm') {
        const raw =
          typeof req.text === 'string'
            ? req.text
            : req.contentBase64
              ? Buffer.from(req.contentBase64, 'base64').toString('utf8')
              : '';
        rawText = validateNonEmptyText(stripHtml(raw));
      } else if (format === 'epub') {
        if (!req.contentBase64) {
          throw new IntakeError('MISSING_FILE_DATA', 'EPUB upload requires contentBase64.', 400);
        }
        rawText = validateNonEmptyText(parseEpubBuffer(Buffer.from(req.contentBase64, 'base64')));
      } else if (format === 'docx') {
        if (!req.contentBase64) {
          throw new IntakeError('MISSING_FILE_DATA', 'DOCX upload requires contentBase64.', 400);
        }
        rawText = validateNonEmptyText(parseDocxBuffer(Buffer.from(req.contentBase64, 'base64')));
      } else if (format === 'pdf') {
        if (!process.env.SARVAM_API_KEY) {
          throw new IntakeError(
            'SARVAM_KEY_MISSING',
            'PDF intake requires Sarvam Document AI (SARVAM_API_KEY not configured on server).',
            501,
          );
        }
        if (!req.contentBase64) {
          throw new IntakeError('MISSING_FILE_DATA', 'PDF upload requires contentBase64.', 400);
        }
        rawText = validateNonEmptyText(
          await parseDocumentImage(
            Buffer.from(req.contentBase64, 'base64'),
            req.filename ?? 'document.pdf',
            'application/pdf',
          ),
        );
      } else {
        // Other binary formats (DOC, AZW3, AZW, MOBI) require external conversion.
        // Fail loudly and honestly instead of storing garbage bytes as a half-book.
        throw new IntakeError(
          'PARSER_UNAVAILABLE',
          `Binary format .${format.toUpperCase()} needs server-side Document AI/conversion; no text was stored.`,
          501,
        );
      }
    } else {
      throw new IntakeError('INVALID_MODE', `Unsupported intake mode: ${String(req.mode)}`, 400);
    }

    const { book, deduplicated } = lineStore.put({
      rawText,
      title,
      author: req.author,
      source,
      format,
      lang: req.lang ?? 'en',
      explicitId: req.explicitId,
    });

    // Self-check lossless round-trip before reporting ready.
    const roundTripped = reconstructText(book.lines);
    if (roundTripped !== book.rawText) {
      throw new IntakeError(
        'ROUNDTRIP_MISMATCH',
        'Internal integrity check failed: stored lines did not match raw text byte-for-byte.',
        500,
      );
    }

    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
    const job: IntakeJobStatus = {
      id: jobId,
      status: 'ready',
      mode: req.mode,
      format,
      bookId: book.bookId,
      title: book.title,
      contentHash: book.contentHash,
      lineCount: book.lines.length,
      byteLength: book.byteLength,
      deduplicated,
      latencyMs,
      updatedAt: new Date().toISOString(),
    };
    jobs.set(jobId, job);
    metrics.recordIngest(latencyMs, true);
    return { job, book };
  } catch (err) {
    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
    const intakeErr =
      err instanceof IntakeError
        ? err
        : new IntakeError(
            'INTAKE_FAILED',
            err instanceof Error ? err.message : 'Unexpected intake error',
            500,
          );
    const job: IntakeJobStatus = {
      id: jobId,
      status: 'failed',
      mode: req.mode,
      format,
      errorCode: intakeErr.code,
      errorMessage: intakeErr.message,
      latencyMs,
      updatedAt: new Date().toISOString(),
    };
    jobs.set(jobId, job);
    metrics.recordIngest(latencyMs, false);
    throw intakeErr;
  }
}
