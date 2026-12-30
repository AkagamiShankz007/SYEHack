import type { IncomingMessage } from 'node:http';
import { WebSocket, type WebSocketServer } from 'ws';
import { computeForecast, type VerdictKind } from '../core/forecast.ts';
import { lineStore } from '../core/lineStore.ts';
import { markLines } from '../core/marking.ts';
import { getRegisteredBook } from '../core/sampleBooks.ts';
import { sessionManager } from '../core/session.ts';
import { getSaarasRealtimeConfig, transcribeAudioClip } from '../sarvam/stt.ts';

const MAX_FRAME_BYTES = 64 * 1024;
const ALLOWED_CLIENT_EVENTS = new Set([
  'hello',
  'audio_input',
  'speech_start',
  'speech_end',
  'text',
  'end',
  'ping',
]);

const LABEL_RANK: Record<string, number> = {
  null: 0,
  amber: 1,
  ink: 2,
};

function wrapPcm16AsWav(pcm: Buffer, sampleRate = 16000): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function labelToVerdict(label: string, hasLock: boolean): VerdictKind {
  if (hasLock) return 'locked';
  if (label === 'ink') return 'kept';
  if (label === 'amber') return 'partly';
  return 'missed';
}

export function attachRecallWebSocket(wss: WebSocketServer): void {
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathMatch = url.pathname.match(/^\/session\/([^/]+)$/);
    const sessionId =
      pathMatch?.[1] ?? url.searchParams.get('sessionId') ?? url.searchParams.get('session') ?? '';
    const token = url.searchParams.get('token');
    const sinceRaw = url.searchParams.get('since');
    const sinceTs = sinceRaw ? Number(sinceRaw) : undefined;

    if (!sessionId) {
      ws.send(JSON.stringify({ event: 'ready', ts: Date.now() }));
      ws.on('message', (raw) => {
        if (Buffer.byteLength(raw.toString()) > MAX_FRAME_BYTES) {
          ws.send(JSON.stringify({ event: 'error', code: 'FRAME_TOO_LARGE', message: 'Frame exceeds 64 kB' }));
          return;
        }
        try {
          const msg = JSON.parse(raw.toString()) as { event?: string; t?: string };
          if (msg.t && !msg.event) {
            ws.send(JSON.stringify({ event: 'error', code: 'FORGED_EVENT', message: 'Clients cannot emit session events.' }));
            return;
          }
          if (msg.event === 'ping') {
            ws.send(JSON.stringify({ event: 'pong', ts: Date.now() }));
            return;
          }
          if (!msg.event || !ALLOWED_CLIENT_EVENTS.has(msg.event)) {
            ws.send(JSON.stringify({ event: 'error', code: 'INVALID_EVENT', message: 'Unsupported client frame.' }));
          }
        } catch {
          ws.send(JSON.stringify({ event: 'error', code: 'INVALID_JSON', message: 'Invalid JSON frame.' }));
        }
      });
      return;
    }

    const session = sessionManager.get(sessionId);
    if (!session) {
      ws.close(4404, 'Unknown session');
      return;
    }

    if (token !== null) {
      if (token !== session.token || session.tokenUsed || Date.now() > session.expiresAt) {
        ws.close(4401, 'Invalid or expired token');
        return;
      }
      session.tokenUsed = true;
    }

    ws.send(JSON.stringify({ event: 'ready', sessionId, ts: Date.now() }));

    // Replay prior server-generated events after `since` (default: all).
    const history = sessionManager.eventsSince(sessionId, Number.isFinite(sinceTs) ? sinceTs : -1);
    for (const event of history) {
      ws.send(JSON.stringify(event));
    }

    const unsubscribe = sessionManager.subscribe(sessionId, (event) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    // Per-connection live ears & S1 ticker state
    const pcmChunks: Buffer[] = [];
    let saarasWs: WebSocket | null = null;
    let transcriptSoFar = '';
    let lastPassWords = 0;
    let lastPassAt = 0;
    let tickerInFlight = false;
    let finalRunning = false;
    const bestState = new Map<string, { label: string; locked: boolean }>();

    const getTargetLines = () => {
      const reg = getRegisteredBook(session.bookId);
      if (reg && session.sectionId) {
        const sec = reg.sections.find((s) => s.id === session.sectionId);
        if (sec) {
          return sec.lines.map((l) => ({
            id: l.id,
            ordinal: l.ordinal,
            chapter: sec.title,
            text: l.text,
            lang: reg.lang,
          }));
        }
      }
      return lineStore.getLines(session.bookId).filter((l) => l.text.trim() && !l.text.trim().startsWith('## '));
    };

    const runTickerPass = async () => {
      if (tickerInFlight || finalRunning) return;
      const words = transcriptSoFar.trim().split(/\s+/).filter(Boolean).length;
      const now = Date.now();
      const wordDelta = words - lastPassWords;
      if (words === 0) return;
      if (now - lastPassAt < 900) return;
      if (wordDelta < 8 && now - lastPassAt < 2500) return;

      const lines = getTargetLines();
      if (lines.length === 0) return;

      tickerInFlight = true;
      lastPassWords = words;
      lastPassAt = now;

      try {
        const output = await markLines(
          {
            bookId: session.bookId,
            lineIds: lines.map((l) => l.id),
            answer: transcriptSoFar,
          },
          lines,
        );

        if (output.mode === 'judge-unavailable') {
          return;
        }

        for (const r of output.results) {
          const hasLock = Boolean((r as { lock?: unknown }).lock);
          const prev = bestState.get(r.lineId);
          const prevRank = prev ? (LABEL_RANK[prev.label] ?? 0) : -1;
          const nextRank = LABEL_RANK[r.label] ?? 0;

          const shouldEmit =
            !prev ||
            (hasLock && !prev.locked) ||
            (!hasLock && nextRank > prevRank);

          if (shouldEmit) {
            bestState.set(r.lineId, {
              label: hasLock ? prev?.label ?? r.label : r.label,
              locked: hasLock || Boolean(prev?.locked),
            });
            ws.send(
              JSON.stringify({
                event: 'line_state',
                lineId: r.lineId,
                label: r.label,
                state: r.state,
                lock: (r as { lock?: unknown }).lock,
                final: false,
                ts: Date.now(),
              }),
            );
          }
        }
      } catch {
        // Skip failed provisional tick without interrupting listening
      } finally {
        tickerInFlight = false;
      }
    };

    const runFinalMark = async (finalAnswer: string) => {
      if (finalRunning) return;
      finalRunning = true;
      const doneStartedAt = Date.now();
      const lines = getTargetLines();

      if (!finalAnswer.trim() || lines.length === 0) {
        ws.send(
          JSON.stringify({
            event: 'error',
            code: 'EMPTY_ANSWER',
            message: 'We could not hear that. Try again, or type.',
          }),
        );
        finalRunning = false;
        return;
      }

      ws.send(JSON.stringify({ event: 'marking', ts: Date.now() }));
      try {
        const output = await markLines(
          {
            bookId: session.bookId,
            lineIds: lines.map((l) => l.id),
            answer: finalAnswer,
          },
          lines,
        );

        if (output.mode === 'judge-unavailable') {
          ws.send(
            JSON.stringify({
              event: 'error',
              code: 'JUDGE_OFFLINE',
              message: 'The judge is offline. Your words are saved.',
            }),
          );
          return;
        }

        for (const r of output.results) {
          ws.send(
            JSON.stringify({
              event: 'line_state',
              lineId: r.lineId,
              label: r.label,
              state: r.state,
              evidence: r.evidence,
              lock: (r as { lock?: unknown }).lock,
              latencyMs: r.latencyMs,
              final: true,
              ts: Date.now(),
            }),
          );
        }

        const forecast = await computeForecast(
          output.results.map((r) => {
            const line = lines.find((l) => l.id === r.lineId);
            const hasLock = Boolean((r as { lock?: unknown }).lock);
            return {
              lineId: r.lineId,
              text: line?.text ?? '',
              verdict: labelToVerdict(r.label, hasLock),
              latencyMs: r.latencyMs,
            };
          }),
        );

        ws.send(
          JSON.stringify({
            event: 'done',
            attemptId: output.attemptId,
            mode: output.mode,
            transcript: finalAnswer,
            results: output.results,
            summary: output.summary,
            mishearings: output.mishearings ?? [],
            forecast,
            msFromDoneToVerdict: Date.now() - doneStartedAt,
            ts: Date.now(),
          }),
        );
      } catch {
        ws.send(
          JSON.stringify({
            event: 'error',
            code: 'JUDGE_OFFLINE',
            message: 'The judge is offline. Your words are saved.',
          }),
        );
      } finally {
        finalRunning = false;
      }
    };

    const openSaarasBridge = (langCode: string) => {
      if (!process.env.SARVAM_API_KEY || saarasWs) return;
      try {
        const cfg = getSaarasRealtimeConfig(langCode, langCode === 'enhi' ? 'codemix' : 'transcribe');
        const upstream = new WebSocket(cfg.url, { headers: cfg.headers });
        saarasWs = upstream;

        upstream.on('message', (data) => {
          try {
            const evt = JSON.parse(data.toString()) as {
              type?: string;
              event?: string;
              text?: string;
              words?: unknown[];
            };
            const kind = evt.type ?? evt.event;
            if (kind === 'transcript.partial' && evt.text) {
              transcriptSoFar = evt.text;
              ws.send(JSON.stringify({ event: 'stt_partial', text: evt.text, ts: Date.now() }));
              void runTickerPass();
            } else if (kind === 'transcript.final' && evt.text) {
              transcriptSoFar = `${transcriptSoFar} ${evt.text}`.trim();
              ws.send(JSON.stringify({ event: 'stt_final', text: transcriptSoFar, words: evt.words ?? [], ts: Date.now() }));
              void runTickerPass();
            }
          } catch {
            // Ignore malformed upstream frames
          }
        });
        upstream.on('error', () => {
          saarasWs = null;
        });
        upstream.on('close', () => {
          saarasWs = null;
        });
      } catch {
        saarasWs = null;
      }
    };

    ws.on('message', async (raw, isBinary) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
        if (buf.length > MAX_FRAME_BYTES) return;
        pcmChunks.push(buf);
        if (saarasWs && saarasWs.readyState === WebSocket.OPEN) {
          saarasWs.send(JSON.stringify({ event: 'audio_input', audio: buf.toString('base64') }));
        }
        return;
      }

      if (Buffer.byteLength(raw.toString()) > MAX_FRAME_BYTES) {
        ws.send(JSON.stringify({ event: 'error', code: 'FRAME_TOO_LARGE', message: 'Frame exceeds 64 kB' }));
        return;
      }

      try {
        const msg = JSON.parse(raw.toString()) as {
          event?: string;
          t?: string;
          text?: string;
          audio?: string;
          lang?: string;
        };

        if (msg.t && !msg.event) {
          ws.send(
            JSON.stringify({
              event: 'error',
              code: 'FORGED_EVENT',
              message: 'Clients cannot emit ink, line_state, or word_timings events.',
            }),
          );
          return;
        }
        if (msg.event === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', ts: Date.now() }));
          return;
        }
        if (msg.event === 'hello') {
          openSaarasBridge(msg.lang ?? session.lang ?? 'auto');
          return;
        }
        if (msg.event === 'audio_input' && msg.audio) {
          const chunk = Buffer.from(msg.audio, 'base64');
          pcmChunks.push(chunk);
          if (saarasWs && saarasWs.readyState === WebSocket.OPEN) {
            saarasWs.send(JSON.stringify({ event: 'audio_input', audio: msg.audio }));
          }
          return;
        }
        if (msg.event === 'text' && typeof msg.text === 'string') {
          transcriptSoFar = msg.text.trim();
          await runFinalMark(transcriptSoFar);
          return;
        }
        if (msg.event === 'speech_end') {
          if (saarasWs && saarasWs.readyState === WebSocket.OPEN) {
            saarasWs.send(JSON.stringify({ event: 'flush' }));
            await new Promise((r) => setTimeout(r, 800));
          }
          if (!transcriptSoFar.trim() && pcmChunks.length > 0 && process.env.SARVAM_API_KEY) {
            try {
              const wav = wrapPcm16AsWav(Buffer.concat(pcmChunks));
              const stt = await transcribeAudioClip(wav, {
                languageCode: session.lang || 'unknown',
                mode: 'transcribe',
                filename: 'recall.wav',
                mimeType: 'audio/wav',
              });
              transcriptSoFar = stt.transcript;
              ws.send(JSON.stringify({ event: 'stt_final', text: stt.transcript, words: stt.words, ts: Date.now() }));
            } catch {
              // Fall through to honest empty-transcript error
            }
          }
          await runFinalMark(transcriptSoFar);
          return;
        }
        if (!msg.event || !ALLOWED_CLIENT_EVENTS.has(msg.event)) {
          ws.send(JSON.stringify({ event: 'error', code: 'INVALID_EVENT', message: 'Unsupported client frame.' }));
        }
      } catch {
        ws.send(JSON.stringify({ event: 'error', code: 'INVALID_JSON', message: 'Invalid JSON frame.' }));
      }
    });

    ws.on('close', () => {
      if (saarasWs) {
        try {
          saarasWs.close();
        } catch {
          // ignore
        }
        saarasWs = null;
      }
      unsubscribe();
    });
  });
}
