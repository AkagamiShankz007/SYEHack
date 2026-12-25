/** Verify that extracted ideas/quotes map back to actual lines in the source module. */
export function verifyQuotes(sourceText: string, quotes: string[]): boolean[] {
  const normalized = sourceText.toLowerCase();
  return quotes.map((q) => normalized.includes(q.trim().toLowerCase()));
}
