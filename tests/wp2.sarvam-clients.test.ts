import assert from 'node:assert/strict';
import test from 'node:test';
import { FIXTURE_LINES } from '../packages/fixtures/index.ts';
import {
  classifySarvamHttpError,
  getEstimatedInrToday,
  isCreditsBreakerOpen,
  resetCreditsBreaker,
} from '../server/src/sarvam/client.ts';
import { scoreLinesWithPrism } from '../server/src/sarvam/prism.ts';
import { getSaarasRealtimeConfig, transcribeAudioClip } from '../server/src/sarvam/stt.ts';
import { BULBUL_FALLBACK_SPEAKER, synthesizeSpeech } from '../server/src/sarvam/tts.ts';

test('WP2: Prism calls POST /v2/systemone with noul questions and reads answers[id].noul', async () => {
  resetCreditsBreaker();
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = 'test-key-wp2';
  let seenUrl = '';
  let seenBody: Record<string, unknown> = {};

  try {
    const scores = await scoreLinesWithPrism(FIXTURE_LINES[0].text, [FIXTURE_LINES[0]], {
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        seenBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            model: 'sarvam-prism',
            request_id: 'req-prism-1',
            answers: { L0: { noul: 0.91 } },
            usage: { input_tokens: 500 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    assert.match(seenUrl, /\/v2\/systemone$/);
    assert.equal(seenBody.model, 'sarvam-prism');
    assert.equal(scores[0].mode, 'prism');
    assert.equal(scores[0].prob, 0.91);
    assert.equal(scores[0].requestId, 'req-prism-1');
    assert.ok(getEstimatedInrToday() >= 0);
  } finally {
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test('WP2: 402 trips credits breaker and 429 retries once honoring Retry-After', async () => {
  resetCreditsBreaker();
  const err402 = classifySarvamHttpError(402, 'insufficient credits');
  assert.equal(err402.code, 'CREDITS_EXHAUSTED');
  assert.equal(isCreditsBreakerOpen(), true);
  resetCreditsBreaker();

  const err401 = classifySarvamHttpError(401, 'bad key');
  assert.equal(err401.code, 'AUTH_FAILED');

  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = 'test-key-retry';
  let calls = 0;
  try {
    const scores = await scoreLinesWithPrism(FIXTURE_LINES[0].text, [FIXTURE_LINES[0]], {
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return new Response('rate limit', { status: 429, headers: { 'retry-after': '0' } });
        }
        return new Response(
          JSON.stringify({ answers: { L0: { noul: 0.88 } }, usage: { input_tokens: 100 } }),
          { status: 200 },
        );
      },
    });
    assert.equal(calls, 2);
    assert.equal(scores[0].mode, 'prism');
    assert.equal(scores[0].prob, 0.88);
  } finally {
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test('WP2: Bulbul TTS uses language_code + mp3 and retries with shubh_enhi_ads on unknown speaker', async () => {
  resetCreditsBreaker();
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = 'test-key-tts';
  const speakers: string[] = [];
  let sentLang = '';

  try {
    const buf = await synthesizeSpeech('hello world', 'en', {
      speaker: 'invalid_speaker',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { speaker: string; language_code: string };
        speakers.push(body.speaker);
        sentLang = body.language_code;
        if (speakers.length === 1) {
          return new Response('invalid speaker id', { status: 400 });
        }
        return new Response(
          JSON.stringify({ request_id: 'req-tts-1', audios: [Buffer.from('mp3bytes').toString('base64')] }),
          { status: 200 },
        );
      },
    });
    assert.equal(sentLang, 'en-IN');
    assert.deepEqual(speakers, ['invalid_speaker', BULBUL_FALLBACK_SPEAKER]);
    assert.equal(buf.toString(), 'mp3bytes');
  } finally {
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test('WP2: Saaras REST sends timestamp_granularity=word and realtime config has full query params', async () => {
  resetCreditsBreaker();
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = 'test-key-stt';
  let sawGranularity = false;

  try {
    const cfg = getSaarasRealtimeConfig('unknown');
    assert.match(cfg.url, /language_code=auto/);
    assert.match(cfg.url, /encoding=linear16/);
    assert.match(cfg.url, /sample_rate=16000/);
    assert.match(cfg.url, /timestamp_granularity=word/);

    const out = await transcribeAudioClip(Buffer.from('wavdata'), {
      languageCode: 'hi-IN',
      fetchImpl: async (_url, init) => {
        const fd = init?.body as FormData;
        sawGranularity = fd.get('timestamp_granularity') === 'word';
        return new Response(
          JSON.stringify({
            request_id: 'req-stt-1',
            transcript: 'namaste',
            language_code: 'hi-IN',
            words: [{ text: 'namaste', start: 0.1, end: 0.6 }],
          }),
          { status: 200 },
        );
      },
    });
    assert.equal(sawGranularity, true);
    assert.equal(out.transcript, 'namaste');
    assert.deepEqual(out.words, [{ word: 'namaste', startMs: 100, endMs: 600 }]);
  } finally {
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});
