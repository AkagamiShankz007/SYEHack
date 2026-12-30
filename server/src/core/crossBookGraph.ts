import type { BookLine } from '../../../packages/contracts/index.ts';
import { detectCrossChapterContradictions } from './contradictions.ts';
import type { UnavailableReason } from '../sarvam/judge.ts';
import { SEMANTIC_CONFIG } from './semanticConfig.ts';

/**
 * Semantic cross-book contradiction graph (F25 / Semantic P5).
 * Connects conflicting claims across multiple books via embedding retrieval + Sarvam 105B judgement.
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
  kind: 'negation' | 'numeric' | 'factual';
  explanation: string;
}

export interface CrossBookContradictionGraph {
  status: 'ok' | 'judge_unavailable';
  reason?: UnavailableReason;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export async function buildCrossBookContradictionGraph(
  books: BookCorpusInput[],
  candidateMinSim = SEMANTIC_CONFIG.contradictionCandidateMinSim,
): Promise<CrossBookContradictionGraph> {
  const nodeMap = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const metaByLine = new Map<string, { bookId: string; title: string; chapter: string }>();

  const taggedLines: BookLine[] = books.flatMap((book) =>
    book.lines.map((line) => {
      metaByLine.set(line.id, { bookId: book.bookId, title: book.title, chapter: line.chapter });
      // Tag chapter with bookId so cross-book pairs are evaluated as different chapters.
      return { ...line, chapter: `${book.bookId}::${line.chapter}` };
    }),
  );

  const res = await detectCrossChapterContradictions('cross-book', taggedLines, candidateMinSim);
  if (res.status === 'judge_unavailable') {
    return { status: 'judge_unavailable', reason: res.reason, nodes: [], edges: [] };
  }

  for (const ctr of res.contradictions) {
    const metaA = metaByLine.get(ctr.claimA.lineId);
    const metaB = metaByLine.get(ctr.claimB.lineId);
    if (!metaA || !metaB || metaA.bookId === metaB.bookId) continue;

    const nodeAId = `${metaA.bookId}:${ctr.claimA.lineId}`;
    const nodeBId = `${metaB.bookId}:${ctr.claimB.lineId}`;
    nodeMap.set(nodeAId, {
      id: nodeAId,
      bookId: metaA.bookId,
      title: metaA.title,
      chapter: metaA.chapter,
      quote: ctr.claimA.quote,
    });
    nodeMap.set(nodeBId, {
      id: nodeBId,
      bookId: metaB.bookId,
      title: metaB.title,
      chapter: metaB.chapter,
      quote: ctr.claimB.quote,
    });
    edges.push({
      id: `edge-${nodeAId}-${nodeBId}`,
      from: nodeAId,
      to: nodeBId,
      kind: ctr.kind,
      explanation: ctr.explanation,
    });
  }

  return { status: 'ok', nodes: [...nodeMap.values()], edges };
}
