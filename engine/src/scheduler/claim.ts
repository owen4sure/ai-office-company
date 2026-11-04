import type { DatabaseSync } from 'node:sqlite';
import type { Task } from '../core/types.js';

/**
 * COO scheduling brain (deterministic code, zero tokens):
 * - project priority first, task priority as tie-break, FIFO within that
 * - starvation guard: any task queued longer than the threshold jumps the
 *   priority queue (oldest starving first), so a P9 side project still gets
 *   its daily heartbeat while a P0 rush is running
 * - one concurrent work run per project (serialises the shared workdir;
 *   standalone tasks are exempt)
 */
export interface ClaimCandidate extends Task {
  readonly project_priority: number | null;
  readonly project_status: string | null;
}

export const DEFAULT_STARVATION_MS = 30 * 60 * 1000;

export function fetchClaimCandidates(db: DatabaseSync): ClaimCandidate[] {
  return db
    .prepare(
      `SELECT t.*, p.priority AS project_priority, p.status AS project_status
       FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.status = 'queued'
       ORDER BY t.created_at ASC LIMIT 100`,
    )
    .all() as unknown as ClaimCandidate[];
}

export function pickNextTask(
  candidates: ClaimCandidate[],
  busyProjectIds: ReadonlySet<string>,
  nowMs: number,
  starvationMs: number = DEFAULT_STARVATION_MS,
): ClaimCandidate | null {
  const eligible = candidates.filter((task) => {
    if (task.project_id === null) return true;
    if (task.project_status !== 'active') return false;
    return !busyProjectIds.has(task.project_id);
  });
  if (eligible.length === 0) return null;

  const waitedMs = (task: ClaimCandidate): number =>
    nowMs - Date.parse(task.updated_at || task.created_at);

  const starving = eligible
    .filter((task) => waitedMs(task) > starvationMs)
    .sort((a, b) => waitedMs(b) - waitedMs(a));
  if (starving.length > 0 && starving[0]) return starving[0];

  const sorted = [...eligible].sort((a, b) => {
    const pa = a.project_priority ?? a.priority;
    const pb = b.project_priority ?? b.priority;
    if (pa !== pb) return pa - pb;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.created_at.localeCompare(b.created_at);
  });
  return sorted[0] ?? null;
}
