import { splitIntoSentences } from './evidence.ts';

/** Split cleaned passage text into 200-300 word modules on sentence/paragraph boundaries. */
export function chunkIntoModules(text: string, minWords = 200, maxWords = 300): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const paragraphs = trimmed.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const sentences = paragraphs.flatMap((p) => splitIntoSentences(p));
  if (sentences.length === 0) return [];

  const countWords = (s: string) => s.split(/\s+/).filter(Boolean).length;
  const modules: string[] = [];
  let current: string[] = [];
  let currentWords = 0;

  for (const sentence of sentences) {
    const w = countWords(sentence);
    if (currentWords > 0 && currentWords + w > maxWords) {
      modules.push(current.join(' '));
      current = [sentence];
      currentWords = w;
    } else {
      current.push(sentence);
      currentWords += w;
    }
  }

  if (current.length > 0) {
    if (currentWords < minWords && modules.length > 0 && countWords(modules[modules.length - 1]) + currentWords <= maxWords + 80) {
      modules[modules.length - 1] = `${modules[modules.length - 1]} ${current.join(' ')}`;
    } else {
      modules.push(current.join(' '));
    }
  }

  return modules;
}
