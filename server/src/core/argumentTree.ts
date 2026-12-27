import { tokenizeContentWords } from './evidence.ts';

/**
 * Argument-tree recall for non-fiction (F26 — Day 5 P1).
 * Models claim -> evidence -> warrant and scores each node from the reader's transcript.
 */

export type ArgumentNodeRole = 'claim' | 'evidence' | 'warrant';

export interface ArgumentTreeNode {
  id: string;
  role: ArgumentNodeRole;
  text: string;
  recalled: boolean;
  score: number; // 0..1 lexical grounding score
}

export interface ArgumentTreeResult {
  nodes: ArgumentTreeNode[];
  coveragePct: number;
  complete: boolean;
}

function scoreNodeRecall(nodeText: string, answer: string): number {
  const target = new Set(tokenizeContentWords(nodeText));
  const spoken = new Set(tokenizeContentWords(answer));
  if (target.size === 0 || spoken.size === 0) return 0;

  let hits = 0;
  for (const t of target) {
    if (spoken.has(t)) hits += 1;
  }
  return Math.round((hits / target.size) * 1000) / 1000;
}

export function evaluateArgumentTreeRecall(
  tree: { claim: string; evidence: string; warrant: string },
  answer: string,
  threshold = 0.6,
): ArgumentTreeResult {
  const entries: Array<{ id: string; role: ArgumentNodeRole; text: string }> = [
    { id: 'node-claim', role: 'claim', text: tree.claim },
    { id: 'node-evidence', role: 'evidence', text: tree.evidence },
    { id: 'node-warrant', role: 'warrant', text: tree.warrant },
  ];

  const nodes: ArgumentTreeNode[] = entries.map((entry) => {
    const score = scoreNodeRecall(entry.text, answer);
    return {
      ...entry,
      score,
      recalled: score >= threshold,
    };
  });

  const recalledCount = nodes.filter((n) => n.recalled).length;
  return {
    nodes,
    coveragePct: Math.round((recalledCount / nodes.length) * 100),
    complete: recalledCount === nodes.length,
  };
}
