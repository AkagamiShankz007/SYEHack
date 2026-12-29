/**
 * S3 smoke script — prints the word-level forgetting forecast for the Indian Railways sample.
 */
import { computeForecast } from '../server/src/core/forecast.ts';

const sampleLines = [
  { lineId: 'L1', text: "India's first passenger train ran on 16 April 1853 between Bori Bunder in Bombay and Thane.", verdict: 'kept' as const, latencyMs: 1200 },
  { lineId: 'L2', text: 'The journey covered a distance of 34 kilometres across the coastal plain.', verdict: 'kept' as const, latencyMs: 1500 },
  { lineId: 'L3', text: 'Three steam locomotives named Sahib, Sindh, and Sultan pulled 14 wooden carriages.', verdict: 'kept' as const, latencyMs: 1800 },
  { lineId: 'L4', text: 'About 400 invited guests rode the inaugural trip, which took nearly 57 minutes.', verdict: 'kept' as const, latencyMs: 2000 },
  { lineId: 'L5', text: 'In 1854 the East Indian Railway opened its first line from Howrah to Hooghly.', verdict: 'missed' as const },
  { lineId: 'L6', text: 'By 1869 the network had expanded past 6,400 kilometres linking major port cities.', verdict: 'missed' as const },
];

const forecast = computeForecast(sampleLines);
console.log(JSON.stringify({
  nowLines: forecast.nowLines,
  weekLines: forecast.weekLines,
  weekLinesRaw: forecast.weekLinesRaw,
  monthLines: forecast.monthLines,
  fadingPhrases: forecast.fadingPhrases,
  sentence: forecast.sentence,
}, null, 2));
