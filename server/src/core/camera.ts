import { createHash, randomUUID } from 'node:crypto';
import type { BookLang, StoredBook } from './lineStore.ts';
import { lineStore } from './lineStore.ts';
import { metrics } from './metrics.ts';
import { sessionManager } from './session.ts';
import { parseDocumentImage } from '../sarvam/docai.ts';
import { resolveSarvamLanguageCode } from '../sarvam/languages.ts';

export type CaptureQuality = 'clean' | 'skewed' | 'low-text';

export interface PageFixture {
  id: 'clean-page' | 'skewed-page';
  label: string;
  skewDegrees: number;
  ocrText: string;
  expectedQuality: CaptureQuality;
}

/** F7 fixtures: one clean page and one skewed page (per Dec 26 brief). */
export const CLEAN_PAGE_FIXTURE: PageFixture = {
  id: 'clean-page',
  label: 'Clean printed book page',
  skewDegrees: 0,
  expectedQuality: 'clean',
  ocrText: [
    'Chapter 1: The Old Ledger',
    'The brass bell rang once as the heavy wooden door swung open.',
    'Every reader kept a quiet tally beside the lamplight.',
    'When the book closed, the remembered lines returned in ink.',
  ].join('\n'),
};

export const SKEWED_PAGE_FIXTURE: PageFixture = {
  id: 'skewed-page',
  label: 'Skewed phone photograph (11 deg tilt)',
  skewDegrees: 11,
  expectedQuality: 'skewed',
  ocrText: [
    'Chapter 1: The Old Ledger',
    'The brass  bell rang   once as the heavy',
    'wooden door swung open.  ',
    'Every reader kept a quiet tally beside the lamplight.',
  ].join('\n'),
};

export interface CapturePhotoInput {
  imageBase64?: string;
  filename?: string;
  mimeType?: string;
  title?: string;
  lang?: BookLang;
  skewDegrees?: number;
  /** Optional explicit fixture ID for offline/demo runs without SARVAM_API_KEY. */
  fixtureId?: PageFixture['id'];
}

export interface CapturePhotoResult {
  book: StoredBook;
  source: 'sarvam-vision' | 'fixture';
  quality: CaptureQuality;
  warnings: string[];
  segmentedLines: string[];
  latencyMs: number;
}

/** Segment OCR output into clean reading lines without dropping words. */
export function segmentOcrLines(rawText: string): string[] {
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0);
}

function assessQuality(lines: string[], skewDegrees = 0): {
  quality: CaptureQuality;
  warnings: string[];
} {
  const warnings: string[] = [];
  if (Math.abs(skewDegrees) >= 7) {
    warnings.push(
      `Page skew detected (~${Math.abs(skewDegrees)} deg). Verify line breaks before recalling.`,
    );
    return { quality: 'skewed', warnings };
  }
  const wordCount = lines.join(' ').split(/\s+/).filter(Boolean).length;
  if (wordCount < 6) {
    warnings.push('Low text density captured. Hold camera steadier and include the full paragraph.');
    return { quality: 'low-text', warnings };
  }
  return { quality: 'clean', warnings };
}

/**
 * F7, Camera capture -> Document AI/Vision OCR -> line segmentation.
 * Uses real Sarvam Document AI when imageBase64 is passed and SARVAM_API_KEY is set.
 * Never fabricates OCR silently: requires explicit fixtureId when running offline.
 */
export async function capturePageToLines(input: CapturePhotoInput): Promise<CapturePhotoResult> {
  const startedAt = performance.now();
  let rawOcr = '';
  let source: CapturePhotoResult['source'] = 'sarvam-vision';
  let skewDegrees = input.skewDegrees ?? 0;

  if (input.fixtureId) {
    const fixture =
      input.fixtureId === 'skewed-page' ? SKEWED_PAGE_FIXTURE : CLEAN_PAGE_FIXTURE;
    rawOcr = fixture.ocrText;
    source = 'fixture';
    skewDegrees = input.skewDegrees ?? fixture.skewDegrees;
  } else {
    if (!input.imageBase64) {
      throw new Error('Provide imageBase64 for Sarvam Document AI OCR or an explicit fixtureId.');
    }
    const buffer = Buffer.from(input.imageBase64, 'base64');
    const ocrLanguage = resolveSarvamLanguageCode(input.lang ?? 'en', 'docai');
    rawOcr = await parseDocumentImage(
      buffer,
      input.filename ?? 'page.jpg',
      input.mimeType ?? 'image/jpeg',
      { language: ocrLanguage },
    );
  }

  const segmentedLines = segmentOcrLines(rawOcr);
  if (segmentedLines.length === 0) {
    throw new Error('OCR produced no readable lines from the captured image.');
  }

  const { quality, warnings } = assessQuality(segmentedLines, skewDegrees);
  const { book } = lineStore.put({
    rawText: segmentedLines.join('\n'),
    title: input.title ?? (source === 'fixture' ? `Captured (${input.fixtureId})` : 'Camera Page'),
    source: 'camera',
    format: 'ocr',
    lang: input.lang ?? 'en',
  });

  const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
  metrics.recordIngest(latencyMs, true);

  return {
    book,
    source,
    quality,
    warnings,
    segmentedLines,
    latencyMs,
  };
}

// --- F8: Live capture mode (continuous point-and-capture, non-blocking, dedupe near-identical frames) ---

export interface LiveCaptureRecord {
  id: string;
  sessionId?: string;
  title: string;
  active: boolean;
  framesReceived: number;
  framesAccepted: number;
  framesDeduped: number;
  capturedLines: string[];
  fingerprints: string[];
  tokenSets: Set<string>[];
  createdAt: string;
  updatedAt: string;
}

export interface LiveFrameResult {
  liveId: string;
  accepted: boolean;
  reason: 'accepted' | 'duplicate-hash' | 'near-identical-frame' | 'empty-frame' | 'stopped';
  similarity: number;
  newLinesAdded: number;
  totalLines: number;
  framesReceived: number;
  framesDeduped: number;
}

const NEAR_DUPLICATE_THRESHOLD = 0.85;
const liveSessions = new Map<string, LiveCaptureRecord>();

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff\u0900-\u0dff\s]/gi, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1),
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function startLiveCaptureSession(input: {
  title?: string;
  sessionId?: string;
} = {}): LiveCaptureRecord {
  const id = `live-${randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const record: LiveCaptureRecord = {
    id,
    sessionId: input.sessionId,
    title: input.title?.trim() || 'Live Scan Session',
    active: true,
    framesReceived: 0,
    framesAccepted: 0,
    framesDeduped: 0,
    capturedLines: [],
    fingerprints: [],
    tokenSets: [],
    createdAt: now,
    updatedAt: now,
  };
  liveSessions.set(id, record);
  return record;
}

export function getLiveCaptureSession(liveId: string): LiveCaptureRecord | undefined {
  return liveSessions.get(liveId);
}

export function stopLiveCaptureSession(liveId: string): LiveCaptureRecord | undefined {
  const record = liveSessions.get(liveId);
  if (!record) return undefined;
  record.active = false;
  record.updatedAt = new Date().toISOString();
  return record;
}

/**
 * Process a frame non-blockingly for live capture (F8):
 * - Deduplicates exact hash matches and near-identical frames (Jaccard >= 0.85)
 * - Appends only unique lines and notifies sessionManager if linked
 */
export function submitLiveCaptureFrame(
  liveId: string,
  frameText: string,
): LiveFrameResult {
  const record = liveSessions.get(liveId);
  if (!record) {
    throw new Error(`Live capture session not found: ${liveId}`);
  }
  if (!record.active) {
    return {
      liveId,
      accepted: false,
      reason: 'stopped',
      similarity: 0,
      newLinesAdded: 0,
      totalLines: record.capturedLines.length,
      framesReceived: record.framesReceived,
      framesDeduped: record.framesDeduped,
    };
  }

  record.framesReceived += 1;
  record.updatedAt = new Date().toISOString();

  const lines = segmentOcrLines(frameText);
  if (lines.length === 0) {
    record.framesDeduped += 1;
    return {
      liveId,
      accepted: false,
      reason: 'empty-frame',
      similarity: 0,
      newLinesAdded: 0,
      totalLines: record.capturedLines.length,
      framesReceived: record.framesReceived,
      framesDeduped: record.framesDeduped,
    };
  }

  const canonical = lines.join('\n').toLowerCase();
  const fp = createHash('sha256').update(canonical).digest('hex');
  if (record.fingerprints.includes(fp)) {
    record.framesDeduped += 1;
    return {
      liveId,
      accepted: false,
      reason: 'duplicate-hash',
      similarity: 1,
      newLinesAdded: 0,
      totalLines: record.capturedLines.length,
      framesReceived: record.framesReceived,
      framesDeduped: record.framesDeduped,
    };
  }

  const tokens = tokenize(canonical);
  let maxSim = 0;
  for (const prev of record.tokenSets) {
    const sim = jaccardSimilarity(tokens, prev);
    if (sim > maxSim) maxSim = sim;
  }

  if (maxSim >= NEAR_DUPLICATE_THRESHOLD) {
    record.framesDeduped += 1;
    return {
      liveId,
      accepted: false,
      reason: 'near-identical-frame',
      similarity: Math.round(maxSim * 1000) / 1000,
      newLinesAdded: 0,
      totalLines: record.capturedLines.length,
      framesReceived: record.framesReceived,
      framesDeduped: record.framesDeduped,
    };
  }

  const existingSet = new Set(record.capturedLines.map((l) => l.toLowerCase()));
  const freshLines = lines.filter((l) => !existingSet.has(l.toLowerCase()));
  record.capturedLines.push(...freshLines);
  record.fingerprints.push(fp);
  record.tokenSets.push(tokens);
  record.framesAccepted += 1;

  if (record.sessionId) {
    sessionManager.emit(record.sessionId, 'ingest', {
      source: 'live-capture',
      liveId,
      newLinesAdded: freshLines.length,
      totalLines: record.capturedLines.length,
    });
  }

  return {
    liveId,
    accepted: true,
    reason: 'accepted',
    similarity: Math.round(maxSim * 1000) / 1000,
    newLinesAdded: freshLines.length,
    totalLines: record.capturedLines.length,
    framesReceived: record.framesReceived,
    framesDeduped: record.framesDeduped,
  };
}

export function clearLiveCaptureSessions(): void {
  liveSessions.clear();
}
