import type { BookLine } from '../../../packages/contracts/index.ts';
import { extractClaimsFromLines } from './contradictions.ts';
import { isExactQuoteInSource } from './evidence.ts';

/**
 * Cross-book contradiction graph (F25 — Day 5 P1).
 * Connects conflicting claims across multiple books in a reader's library.
 */

export interface BookCorpusInput {
  bookId: string;
  title: string;
  lines: BookLine[];
}

export interface GraphNode {
  id: string;
  bookId: string;
  title: string;
  chapter: string;
  quote: string;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  kind: 'negation' | 'numeric';
  explanation: string;
}

export interface CrossBookContradictionGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

function overlapRatio(a: string[], b: string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const t of setA) {
    if (setB.has(t)) shared += 1;
  }
  return shared / Math.min(setA.size, setB.size);
}

export function buildCrossBookContradictionGraph(
  books: BookCorpusInput[],
  minOverlap = 0.45,
): CrossBookContradictionGraph {
  const nodeMap = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const allClaims = books.flatMap((book) => {
    const byLine = new Map(book.lines.map((l) => [l.id, l.text]));
    return extractClaimsFromLines(book.bookId, book.lines).map((claim) => ({
      ...claim,
      title: book.title,
      source: byLine.get(claim.lineId) ?? '',
    }));
  });

  for (let i = 0; i < allClaims.length; i += 1) {
    for (let j = i + 1; j < allClaims.length; j += 1) {
      const a = allClaims[i];
      const b = allClaims[j];
      if (a.bookId === b.bookId) continue;

      if (overlapRatio(a.tokens, b.tokens) < minOverlap) continue;
      if (!isExactQuoteInSource(a.source, a.text) || !isExactQuoteInSource(b.source, b.text)) continue;

      const numsA = new Set(a.numbers);
      const numsB = new Set(b.numbers);
      const numericConflict =
        numsA.size > 0 && numsB.size > 0 && ![...numsA].some((n) => numsB.has(n));
      const polarityConflict = a.polarity !== b.polarity;
      if (!numericConflict && !polarityConflict) continue;

      const nodeAId = `${a.bookId}:${a.lineId}`;
      const nodeBId = `${b.bookId}:${b.lineId}`;
      nodeMap.set(nodeAId, {
        id: nodeAId,
        bookId: a.bookId,
        title: a.title,
        chapter: a.chapter,
        quote: a.text,
      });
      nodeMap.set(nodeBId, {
        id: nodeBId,
        bookId: b.bookId,
        title: b.title,
        chapter: b.chapter,
        quote: b.text,
      });
      edges.push({
        id: `edge-${nodeAId}-${nodeBId}`,
        from: nodeAId,
        to: nodeBId,
        kind: numericConflict ? 'numeric' : 'negation',
        explanation: numericConflict
          ? `Conflicting numbers across "${a.title}" and "${b.title}".`
          : `Opposite polarity statements across "${a.title}" and "${b.title}".`,
      });
    }
  }

  return { nodes: [...nodeMap.values()], edges };
}
