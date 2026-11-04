import type { DatabaseSync } from 'node:sqlite';
import { nowIso } from '../core/types.js';

/**
 * One aggregated payload for the boss dashboard's polling loop.
 * Employee "state" is derived from live runs — the UI renders db truth,
 * never theater (ARCHITECTURE §2 principle).
 */
export interface EmployeeView {
  readonly role: string;
  readonly displayName: string;
  readonly persona: string;
  readonly model: string;
  readonly state: 'working' | 'idle';
  readonly currentTask: string | null;
}

export function buildOverview(db: DatabaseSync): Record<string, unknown> {
  const taskCounts = db
    .prepare('SELECT status, COUNT(*) AS n FROM tasks GROUP BY status')
    .all() as Array<{ status: string; n: number }>;

  const projects = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id) AS total_milestones,
        (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id AND m.status = 'done') AS done_milestones,
        (SELECT m.title FROM milestones m WHERE m.project_id = p.id AND m.status = 'active' ORDER BY m.position LIMIT 1) AS active_milestone,
        (SELECT COALESCE(SUM(l.cost_usd), 0) FROM ledger l JOIN tasks t ON t.id = l.task_id WHERE t.project_id = p.id) AS total_cost_usd
       FROM projects p
       WHERE p.status NOT IN ('cancelled')
       ORDER BY CASE WHEN p.status = 'done' THEN 1 ELSE 0 END, p.priority, p.created_at DESC
       LIMIT 50`,
    )
    .all();

  const dayStartUtc = taipeiDayStartUtc();
  const todayCost = db
    .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS c FROM ledger WHERE ts >= ?')
    .get(dayStartUtc) as { c: number };
  const todayDone = db
    .prepare(
      `SELECT COUNT(*) AS n FROM events
       WHERE type = 'task_status_changed' AND ts >= ? AND payload_json LIKE '%"to":"done"%'`,
    )
    .get(dayStartUtc) as { n: number };

  const pendingDecisions = db
    .prepare("SELECT COUNT(*) AS n FROM decisions WHERE status = 'pending'")
    .get() as { n: number };

  const latestEvent = db.prepare('SELECT MAX(id) AS id FROM events').get() as { id: number | null };

  return {
    ok: true,
    ts: nowIso(),
    tasksByStatus: Object.fromEntries(taskCounts.map((c) => [c.status, c.n])),
    projects,
    employees: buildEmployees(db),
    todayCostUsd: todayCost.c,
    todayDoneTasks: todayDone.n,
    pendingDecisions: pendingDecisions.n,
    latestEventId: latestEvent.id ?? 0,
  };
}

function buildEmployees(db: DatabaseSync): EmployeeView[] {
  const agents = db
    .prepare('SELECT role, display_name, persona, model FROM agents ORDER BY rowid')
    .all() as Array<{ role: string; display_name: string; persona: string; model: string }>;

  const liveRuns = db
    .prepare(
      `SELECT r.kind, t.assignee_role, t.title FROM runs r
       JOIN tasks t ON t.id = r.task_id WHERE r.status = 'running'`,
    )
    .all() as Array<{ kind: string; assignee_role: string | null; title: string }>;
  const planning = db
    .prepare("SELECT COUNT(*) AS n FROM projects WHERE status = 'planning'")
    .get() as { n: number };

  const busy = new Map<string, string>();
  for (const run of liveRuns) {
    const role =
      run.kind === 'qa' ? 'qa' : run.kind === 'arbitration' ? 'architect' : run.assignee_role ?? 'coder';
    if (!busy.has(role)) busy.set(role, run.title);
  }
  if (planning.n > 0 && !busy.has('pm')) busy.set('pm', '規劃新專案中');

  return agents.map((agent) => ({
    role: agent.role,
    displayName: agent.display_name,
    persona: agent.persona,
    model: agent.model,
    state: busy.has(agent.role) ? 'working' : 'idle',
    currentTask: busy.get(agent.role) ?? null,
  }));
}

/** Start of today in Asia/Taipei, returned as UTC ISO (CLAUDE.md rule 14). */
function taipeiDayStartUtc(): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
  return new Date(`${today}T00:00:00+08:00`).toISOString();
}
