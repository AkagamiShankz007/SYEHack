import { getSarvamApiKey } from './client.ts';

export const SARVAM_DOC_AI_PARSE_URL = 'https://doc-ai.sarvam.ai/v1/job/parse';

/** Document AI (Sarvam Vision) — submit a book page photograph for layout-aware OCR. */
export async function parseDocumentImage(
  imageBuffer: Buffer,
  filename = 'page.jpg',
  mimeType = 'image/jpeg',
): Promise<string> {
  const apiKey = getSarvamApiKey();
  if (!imageBuffer || imageBuffer.length === 0) {
    throw new Error('Cannot parse empty document image buffer');
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(imageBuffer)], { type: mimeType });
  form.append('file', blob, filename);
  form.append('model', 'sarvam-vision');

  const res = await fetch(SARVAM_DOC_AI_PARSE_URL, {
    method: 'POST',
    headers: {
      'api-subscription-key': apiKey,
    },
    body: form,
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Sarvam Document AI failed (${res.status}): ${errText || res.statusText}`);
  }

  const data = (await res.json()) as {
    text?: string;
    markdown?: string;
    job_id?: string;
    status?: string;
  };

  if (typeof data.markdown === 'string' && data.markdown.trim()) {
    return data.markdown.trim();
  }
  if (typeof data.text === 'string' && data.text.trim()) {
    return data.text.trim();
  }
  if (data.job_id) {
    throw new Error(
      `Document AI job ${data.job_id} queued (${data.status ?? 'pending'}); polling required.`,
    );
  }
  throw new Error('Sarvam Document AI response contained no extracted text or job_id');
}
