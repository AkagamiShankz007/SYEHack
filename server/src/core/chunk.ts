/** Split cleaned passage text into 200–300 word modules on sentence/paragraph boundaries. */
export function chunkIntoModules(text: string, minWords = 200, maxWords = 300): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const modules: string[] = [];
  for (let i = 0; i < words.length; i += maxWords) {
    const slice = words.slice(i, i + maxWords);
    if (slice.length < minWords && modules.length > 0) {
      modules[modules.length - 1] = `${modules[modules.length - 1]} ${slice.join(' ')}`;
    } else {
      modules.push(slice.join(' '));
    }
  }
  return modules;
}
