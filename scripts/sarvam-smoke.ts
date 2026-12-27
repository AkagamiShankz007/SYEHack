/**
 * Live Sarvam contract smoke script (never logs keys).
 * Run with: SARVAM_API_KEY=... node --experimental-strip-types scripts/sarvam-smoke.ts
 */
import { scoreLinesWithPrism } from '../server/src/sarvam/prism.ts';
import { synthesizeSpeech } from '../server/src/sarvam/tts.ts';
import { generateModuleArtifacts } from '../server/src/sarvam/llm.ts';
import { embedTexts } from '../server/src/sarvam/embeddings.ts';
import { getUsageLedger } from '../server/src/sarvam/client.ts';

async function main() {
  if (!process.env.SARVAM_API_KEY) {
    console.error('SARVAM_API_KEY is not set.');
    process.exit(1);
  }

  console.log('1) Testing Sarvam Prism (POST /v2/systemone)...');
  const prismScores = await scoreLinesWithPrism(
    'India first passenger train ran on 16 April 1853 from Bombay to Thane.',
    [
      {
        id: 'L1',
        ordinal: 1,
        chapter: 'Ch 1',
        text: "India's first passenger train ran on 16 April 1853 between Bori Bunder in Bombay and Thane.",
        lang: 'en',
      },
    ],
  );
  console.log('   Prism:', prismScores[0]);

  console.log('2) Testing Bulbul v4 Flash TTS (POST /text-to-speech)...');
  const audio = await synthesizeSpeech('Close the book.', 'en');
  console.log('   Bulbul bytes:', audio.length);

  console.log('3) Testing Sarvam 105B (POST /v2/chat/completions)...');
  const artifacts = await generateModuleArtifacts(
    "India's first passenger train ran on 16 April 1853 between Bori Bunder and Thane covering 34 km.",
    ['L1'],
  );
  console.log('   105B ideas:', artifacts.ideas.length, 'requestId:', artifacts.requestId);

  console.log('4) Testing Token Factory Embeddings (POST /v2/embeddings)...');
  const emb = await embedTexts(['First train ran in 1853.'], 'document');
  console.log('   Embeddings dim:', emb.vectors[0]?.length, 'requestId:', emb.requestId);

  console.log('\nUsage ledger:');
  for (const entry of getUsageLedger()) {
    console.log(
      `   ${entry.product} | ${entry.model} | ok=${entry.ok} | ${entry.latencyMs}ms | req=${entry.requestId ?? 'n/a'} | ₹${entry.estimatedInr.toFixed(5)}`,
    );
  }
}

main().catch((err) => {
  console.error('Smoke failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
