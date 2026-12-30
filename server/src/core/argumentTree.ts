import { cosine } from '../sarvam/embeddings.ts';
import type { UnavailableReason } from '../sarvam/judge.ts';
import { SEMANTIC_CONFIG } from './semanticConfig.ts';
import { getSemanticProvider } from './semanticProvider.ts';

/**
 * Semantic argument-tree recall for non-fiction (F26 / Semantic P5).
 * Models claim -> evidence -> warrant and scores each node via embedding cosine similarity.
 */

export type ArgumentNodeRole = 'claim' | 'evidence' | 'warrant';

export interface ArgumentTreeNode {
  id: string;
  role: ArgumentNodeRole;
  text: string;
  recalled: boolean;
  score: number;
}

export interface ArgumentTreeResult {
  status: 'ok';
  nodes: ArgumentTreeNode[];
  coveragePct: number;
  complete: boolean;
}

export interface ArgumentTreeUnavailable {
  status: 'unavailable';
  reason: UnavailableReason;
  nodes: ArgumentTreeNode[];
}

export async function evaluateArgumentTreeRecall(
  tree: { claim: string; evidence: string; warrant: string },
  answer: string,
  threshold = SEMANTIC_CONFIG.argNodeMinSim,
): Promise<ArgumentTreeResult | ArgumentTreeUnavailable> {
  const entries: Array<{ id: string; role: ArgumentNodeRole; text: string }> = [
    { id: 'node-claim', role: 'claim', text: tree.claim },
    { id: 'node-evidence', role: 'evidence', text: tree.evidence },
    { id: 'node-warrant', role: 'warrant', text: tree.warrant },
  ];

  const provider = getSemanticProvider();
  const [ansRes, nodeRes] = await Promise.all([
    provider.embed([answer], 'query'),
    provider.embed(entries.map((e) => e.text), 'document'),
  ]);

  if (!ansRes.ok || !nodeRes.ok || ansRes.vectors.length === 0) {
    return {
      status: 'unavailable',
      reason: !ansRes.ok ? ansRes.reason : (!nodeRes.ok ? nodeRes.reason : 'upstream'),
      nodes: [],
    };
  }

  const ansVec = ansRes.vectors[0];
  const nodes: ArgumentTreeNode[] = entries.map((entry, idx) => {
    const score = Math.round(Math.max(0, cosine(ansVec, nodeRes.vectors[idx] ?? [])) * 1000) / 1000;
    return {
      ...entry,
      score,
      recalled: score >= threshold,
    };
  });

  const recalledCount = nodes.filter((n) => n.recalled).length;
  return {
    status: 'ok',
    nodes,
    coveragePct: Math.round((recalledCount / nodes.length) * 100),
    complete: recalledCount === nodes.length,
  };
}
