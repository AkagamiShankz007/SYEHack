import assert from 'node:assert/strict';
import test from 'node:test';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../packages/fixtures/index.ts';
import { buildModules } from '../server/src/core/modules.ts';
import { checkRateLimit, clearRateLimits } from '../server/src/core/rateLimit.ts';
import { validateSafeIntakeUrl } from '../server/src/core/ssrf.ts';
import { resetCreditsBreaker } from '../server/src/sarvam/client.ts';
import { generateModuleArtifacts } from '../server/src/sarvam/llm.ts';

test('WP4: buildModules deterministically groups lines into modules', () => {
  const modsA = buildModules(FIXTURE_BOOK_ID, FIXTURE_LINES);
  const modsB = buildModules(FIXTURE_BOOK_ID, FIXTURE_LINES);
  assert.deepEqual(modsA, modsB);
  assert.ok(modsA.length >= 2);
  assert.ok(modsA.every((m) => m.wordCount > 0));
});

test('WP6: Sarvam 105B client parses structured JSON and retries once on length truncation', async () => {
  resetCreditsBreaker();
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = 'test-key-105b';
  let calls = 0;

  try {
    const out = await generateModuleArtifacts('A short reading passage.', ['L1', 'L2'], {
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return new Response(
            JSON.stringify({ id: 'chat-1', choices: [{ finish_reason: 'length', message: { content: '' } }] }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            id: 'chat-2',
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    ideas: ['Idea 1', 'Idea 2'],
                    summary: 'Short summary.',
                    quiz: [
                      {
                        q: 'What happened?',
                        options: ['A', 'B', 'C', 'D'],
                        answerIndex: 0,
                        evidenceLineId: 'L1',
                      },
                    ],
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 80 },
          }),
          { status: 200 },
        );
      },
    });
    assert.equal(calls, 2);
    assert.equal(out.ideas.length, 2);
    assert.equal(out.summary, 'Short summary.');
    assert.equal(out.requestId, 'chat-2');
  } finally {
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test('WP8: rate limiter allows 30/min and blocks the 31st request with Retry-After', () => {
  clearRateLimits();
  const now = 1_700_000_000_000;
  for (let i = 0; i < 30; i += 1) {
    assert.equal(checkRateLimit('dev:audio', 30, now).allowed, true);
  }
  const blocked = checkRateLimit('dev:audio', 30, now);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
});

test('WP8: SSRF guard rejects loopback, HTTP, and private IP intake URLs', () => {
  assert.equal(validateSafeIntakeUrl('http://127.0.0.1:3001/api/metrics').ok, false);
  assert.equal(validateSafeIntakeUrl('https://localhost/secret').ok, false);
  assert.equal(validateSafeIntakeUrl('https://10.0.0.1/internal').ok, false);
  assert.equal(validateSafeIntakeUrl('https://192.168.1.5/admin').ok, false);
  assert.equal(validateSafeIntakeUrl('https://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateSafeIntakeUrl('https://arxiv.org/abs/2301.00001').ok, true);
});
