import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { nowIso } from '../core/types.js';

/**
 * Company memory (ARCHITECTURE §4.5). Employees stay "continuous" through
 * this store, never through accumulated context. Retrieval is deterministic
 * keyword-overlap scoring — the memory pool is small; no vector db needed.
 */
export interface MemoryRow {
  readonly id: string;
  readonly owner: string; // role, or 'shared'
  readonly tier: string;
  readonly content: string;
  readonly confidence: number;
  readonly last_used_at: string | null;
  readonly created_at: string;
}

export function addMemory(
  db: DatabaseSync,
  input: { owner: string; content: string; confidence?: number; sourceRunId?: string },
): void {
  const content = input.content.trim();
  if (content.length < 8 || content.length > 600) return; // junk guard
  // Near-duplicate guard: identical prefix for the same owner.
  const dup = db
    .prepare("SELECT id FROM memories WHERE owner = ? AND status = 'active' AND substr(content,1,40) = ?")
    .get(input.owner, content.slice(0, 40));
  if (dup) return;
  db.prepare(
    `INSERT INTO memories (id, owner, tier, content, confidence, source_run_id, status, created_at)
     VALUES (?, ?, 'individual', ?, ?, ?, 'active', ?)`,
  ).run(randomUUID(), input.owner, content, input.confidence ?? 0.7, input.sourceRunId ?? null, nowIso());
}

function tokenize(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const word of text.toLowerCase().split(/[^a-z0-9一-鿿]+/)) {
    if (word.length >= 2) tokens.add(word);
  }
  // CJK bigrams so Chinese matches without a segmenter.
  const cjk = text.match(/[一-鿿]+/g)?.join('') ?? '';
  for (let i = 0; i < cjk.length - 1; i += 1) tokens.add(cjk.slice(i, i + 2));
  return tokens;
}

export function retrieveMemories(
  db: DatabaseSync,
  role: string,
  queryText: string,
  limit = 4,
): MemoryRow[] {
  const rows = db
    .prepare(
      `SELECT * FROM memories WHERE status = 'active' AND owner IN (?, 'shared')
       ORDER BY created_at DESC LIMIT 500`,
    )
    .all(role) as unknown as MemoryRow[];
  const queryTokens = tokenize(queryText);
  if (queryTokens.size === 0) return [];

  const scored = rows
    .map((row) => {
      const memTokens = tokenize(row.content);
      let overlap = 0;
      for (const token of queryTokens) if (memTokens.has(token)) overlap += 1;
      return { row, score: overlap * row.confidence };
    })
    .filter((s) => s.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const ts = nowIso();
  for (const { row } of scored) {
    db.prepare('UPDATE memories SET last_used_at = ? WHERE id = ?').run(ts, row.id);
  }
  return scored.map((s) => s.row);
}

/** Weekly-ish hygiene: expire stale, never-used, low-confidence entries. */
export function pruneMemories(db: DatabaseSync, nowMs: number = Date.now()): number {
  const cutoff = new Date(nowMs - 14 * 24 * 3600 * 1000).toISOString();
  const result = db
    .prepare(
      `UPDATE memories SET status = 'deprecated'
       WHERE status = 'active' AND last_used_at IS NULL AND confidence < 0.6 AND created_at < ?`,
    )
    .run(cutoff);
  db.prepare(
    `UPDATE memories SET status = 'deprecated' WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at < ?`,
  ).run(nowIso());
  return Number(result.changes);
}
