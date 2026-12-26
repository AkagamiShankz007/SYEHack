import { SARVAM_API_BASE, getSarvamApiKey } from './client.ts';

export const SARVAM_DOC_AI_PARSE_URL = `${SARVAM_API_BASE}/doc-ai/v1/job/parse`;
export const SARVAM_DOC_AI_JOB_URL = `${SARVAM_API_BASE}/doc-ai/v1/job`;

export interface DocAiOptions {
  language?: string;
  outputFormat?: 'md' | 'html' | 'json';
  pollIntervalMs?: number;
  maxPollAttempts?: number;
}

export function extractTextFromResults(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as Record<string, unknown>;
  if (typeof obj.markdown === 'string' && obj.markdown.trim()) {
    const md = obj.markdown.trim();
    return md === '<no_text>' ? '' : md;
  }
  if (typeof obj.text === 'string' && obj.text.trim()) {
    const txt = obj.text.trim();
    return txt === '<no_text>' ? '' : txt;
  }

  // Official Sarvam Document AI schema: documents[].pages[].blocks[]
  if (Array.isArray(obj.documents)) {
    const docTexts: string[] = [];
    for (const doc of obj.documents) {
      if (!doc || typeof doc !== 'object') continue;
      const d = doc as Record<string, unknown>;
      const text = extractTextFromResults(d);
      if (text) docTexts.push(text);
    }
    return docTexts.join('\n\n').trim();
  }

  if (Array.isArray(obj.pages)) {
    const sortedPages = [...obj.pages].sort((a, b) => {
      const pa = typeof (a as Record<string, unknown>)?.page_num === 'number'
        ? ((a as Record<string, unknown>).page_num as number)
        : 0;
      const pb = typeof (b as Record<string, unknown>)?.page_num === 'number'
        ? ((b as Record<string, unknown>).page_num as number)
        : 0;
      return pa - pb;
    });
    const pageTexts: string[] = [];
    for (const page of sortedPages) {
      const text = extractTextFromResults(page);
      if (text) pageTexts.push(text);
    }
    return pageTexts.join('\n\n').trim();
  }

  const blocks =
    (Array.isArray(obj.blocks) ? obj.blocks : null) ??
    (Array.isArray(obj.results) ? obj.results : null);

  if (!blocks) return '';
  const sortedBlocks = [...blocks].sort((a, b) => {
    const oa = typeof (a as Record<string, unknown>)?.reading_order === 'number'
      ? ((a as Record<string, unknown>).reading_order as number)
      : 0;
    const ob = typeof (b as Record<string, unknown>)?.reading_order === 'number'
      ? ((b as Record<string, unknown>).reading_order as number)
      : 0;
    return oa - ob;
  });

  const parts: string[] = [];
  for (const item of sortedBlocks) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.text === 'string' && rec.text.trim() && rec.text.trim() !== '<no_text>') {
      parts.push(rec.text.trim());
    } else if (typeof rec.markdown === 'string' && rec.markdown.trim() && rec.markdown.trim() !== '<no_text>') {
      parts.push(rec.markdown.trim());
    } else {
      const nested = extractTextFromResults(rec);
      if (nested) parts.push(nested);
    }
  }
  return parts.join('\n').trim();
}

/**
 * Document AI (Sarvam Vision) — submit a book page photo or PDF,
 * poll async job status until completion, and extract ordered text blocks.
 */
export async function parseDocumentImage(
  imageBuffer: Buffer,
  filename = 'page.jpg',
  mimeType = 'image/jpeg',
  options: DocAiOptions = {},
): Promise<string> {
  const apiKey = getSarvamApiKey();
  if (!imageBuffer || imageBuffer.length === 0) {
    throw new Error('Cannot parse empty document image buffer');
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(imageBuffer)], { type: mimeType });
  form.append('file', blob, filename);
  form.append('language', options.language ?? 'en-IN');
  form.append('output_format', options.outputFormat ?? 'md');

  const submitRes = await fetch(SARVAM_DOC_AI_PARSE_URL, {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey },
    body: form,
    signal: AbortSignal.timeout(30000),
  });

  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => '');
    throw new Error(`Sarvam Document AI submit failed (${submitRes.status}): ${errText || submitRes.statusText}`);
  }

  const submitData = (await submitRes.json()) as {
    text?: string;
    markdown?: string;
    job_id?: string;
    status?: string;
  };

  // Handle immediate inline response if returned by a gateway/mock.
  const inlineText = extractTextFromResults(submitData);
  if (inlineText) return inlineText;

  const jobId = submitData.job_id;
  if (!jobId) {
    throw new Error('Sarvam Document AI response contained no extracted text or job_id');
  }

  const pollIntervalMs = options.pollIntervalMs ?? 1500;
  const maxAttempts = options.maxPollAttempts ?? 30;
  let finalStatus = submitData.status ?? 'pending';

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (finalStatus === 'completed' || finalStatus === 'partially_completed') break;
    if (finalStatus === 'failed' || finalStatus === 'rejected') {
      throw new Error(`Sarvam Document AI job ${jobId} ${finalStatus}.`);
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
    const statusRes = await fetch(`${SARVAM_DOC_AI_JOB_URL}/${encodeURIComponent(jobId)}/status`, {
      method: 'GET',
      headers: { 'api-subscription-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!statusRes.ok) {
      const errText = await statusRes.text().catch(() => '');
      throw new Error(`Sarvam Document AI status failed (${statusRes.status}): ${errText || statusRes.statusText}`);
    }
    const statusData = (await statusRes.json()) as { status?: string; error?: string };
    finalStatus = statusData.status ?? 'pending';
    if (finalStatus === 'failed' || finalStatus === 'rejected') {
      throw new Error(
        `Sarvam Document AI job ${jobId} ${finalStatus}${statusData.error ? `: ${statusData.error}` : ''}.`,
      );
    }
  }

  if (finalStatus !== 'completed' && finalStatus !== 'partially_completed') {
    throw new Error(`Sarvam Document AI job ${jobId} timed out with status "${finalStatus}".`);
  }

  const resultsRes = await fetch(`${SARVAM_DOC_AI_JOB_URL}/${encodeURIComponent(jobId)}/results`, {
    method: 'GET',
    headers: { 'api-subscription-key': apiKey },
    signal: AbortSignal.timeout(20000),
  });
  if (!resultsRes.ok) {
    const errText = await resultsRes.text().catch(() => '');
    throw new Error(`Sarvam Document AI results failed (${resultsRes.status}): ${errText || resultsRes.statusText}`);
  }
  const resultsData: unknown = await resultsRes.json();
  const extracted = extractTextFromResults(resultsData);
  if (!extracted) {
    throw new Error(`Sarvam Document AI job ${jobId} completed but returned no readable text.`);
  }
  return extracted;
}
