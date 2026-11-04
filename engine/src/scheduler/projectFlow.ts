import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { appendEvent } from '../bus/events.js';
import { transition } from '../core/stateMachine.js';
import { nowIso, type Milestone, type Project, type Task } from '../core/types.js';
import { notifyTelegram } from '../observability/telegram.js';

/**
 * Drives projects forward. Polling-based and idempotent: every call derives
 * the next step from db truth, so a crash at any point just resumes here.
 *
 * Milestone rules: activates when all dependencies are done. Tasks inside a
 * milestone run strictly in order (position) — one at a time per milestone,
 * which also serialises writes to the shared project workdir (real git
 * worktree isolation is a Phase 4+ upgrade).
 */
export function tickProjects(db: DatabaseSync): void {
  activateReadyMilestones(db);
  queueNextTasks(db);
  completeMilestones(db);
  completeProjects(db);
}

function activateReadyMilestones(db: DatabaseSync): void {
  const candidates = db
    .prepare(
      `SELECT m.* FROM milestones m
       JOIN projects p ON p.id = m.project_id
       WHERE m.status = 'pending' AND p.status = 'active'
       ORDER BY m.position`,
    )
    .all() as unknown as Milestone[];

  for (const milestone of candidates) {
    const deps = JSON.parse(milestone.depends_on_json) as string[];
    const unmet = deps.filter((depId) => {
      const dep = db.prepare('SELECT status FROM milestones WHERE id = ?').get(depId) as
        | { status: string }
        | undefined;
      return dep?.status !== 'done';
    });
    if (unmet.length > 0) continue;
    db.prepare("UPDATE milestones SET status = 'active' WHERE id = ? AND status = 'pending'").run(
      milestone.id,
    );
    appendEvent(db, {
      type: 'milestone_activated',
      projectId: milestone.project_id,
      payload: { milestoneId: milestone.id, title: milestone.title },
    });
  }
}

function queueNextTasks(db: DatabaseSync): void {
  const activeMilestones = db
    .prepare(
      `SELECT m.* FROM milestones m
       JOIN projects p ON p.id = m.project_id
       WHERE m.status = 'active' AND p.status = 'active'`,
    )
    .all() as unknown as Milestone[];

  for (const milestone of activeMilestones) {
    const tasks = db
      .prepare('SELECT * FROM tasks WHERE milestone_id = ? ORDER BY position')
      .all(milestone.id) as unknown as Task[];

    const inProgress = tasks.some((t) =>
      ['planned', 'queued', 'running', 'review', 'rejected', 'blocked', 'failed'].includes(t.status),
    );
    if (inProgress) continue;
    if (tasks.some((t) => t.status === 'dead_letter')) continue; // stuck: boss must requeue/cancel

    const next = tasks.find((t) => t.status === 'draft');
    if (!next) continue;
    transition(db, next.id, 'planned', { reason: 'milestone sequence' });
    transition(db, next.id, 'queued', { reason: 'milestone sequence' });
  }
}

function completeMilestones(db: DatabaseSync): void {
  const activeMilestones = db
    .prepare(
      `SELECT m.* FROM milestones m JOIN projects p ON p.id = m.project_id
       WHERE m.status = 'active' AND p.status = 'active'`,
    )
    .all() as unknown as Milestone[];

  for (const milestone of activeMilestones) {
    // cancelled counts as settled — one cancelled task must not stall forever.
    const counts = db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status IN ('done','cancelled') THEN 1 ELSE 0 END) AS done
         FROM tasks WHERE milestone_id = ?`,
      )
      .get(milestone.id) as { total: number; done: number };
    if (counts.total === 0 || counts.done < counts.total) continue;

    db.prepare("UPDATE milestones SET status = 'done' WHERE id = ?").run(milestone.id);
    appendEvent(db, {
      type: 'milestone_done',
      projectId: milestone.project_id,
      payload: { milestoneId: milestone.id, title: milestone.title },
    });

    const project = getProject(db, milestone.project_id);
    // L0 = EVERY milestone waits for sign-off, including the final one
    // (completeProjects skips non-active projects, so done waits for approval).
    if (project?.trust_level === 'L0') {
      requestMilestoneApproval(db, project, milestone);
    }
  }
}

function completeProjects(db: DatabaseSync): void {
  const projects = db
    .prepare("SELECT * FROM projects WHERE status = 'active'")
    .all() as unknown as Project[];
  for (const project of projects) {
    const counts = db
      .prepare(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done
         FROM milestones WHERE project_id = ?`,
      )
      .get(project.id) as { total: number; done: number };
    if (counts.total === 0 || counts.done < counts.total) continue;
    setProjectStatus(db, project.id, 'done', '所有里程碑完成');
    void notifyTelegram(`🎉 AI Office:專案「${project.name}」完工了,回來驗收吧。`);
  }
}

function requestMilestoneApproval(db: DatabaseSync, project: Project, milestone: Milestone): void {
  db.prepare(
    `INSERT INTO decisions (id, ts, kind, title, body, status, project_id)
     VALUES (?, ?, 'milestone_approval', ?, ?, 'pending', ?)`,
  ).run(
    randomUUID(),
    nowIso(),
    `【${project.name}】里程碑完成待驗收:${milestone.title}`,
    `驗收標準:${milestone.acceptance}\n核准後才會繼續下一個里程碑(此專案為 L0 陪跑檔位)。`,
    project.id,
  );
  setProjectStatus(db, project.id, 'awaiting_approval', `L0:等老闆驗收里程碑「${milestone.title}」`);
  void notifyTelegram(
    `🔔 AI Office:【${project.name}】里程碑「${milestone.title}」完成,等你驗收(L0)。`,
  );
}

function hasRemainingWork(db: DatabaseSync, projectId: string): boolean {
  const remaining = db
    .prepare("SELECT COUNT(*) AS n FROM milestones WHERE project_id = ? AND status != 'done'")
    .get(projectId) as { n: number };
  return remaining.n > 0;
}

export function getProject(db: DatabaseSync, id: string): Project | null {
  return (db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as unknown as Project) ?? null;
}

export function setProjectStatus(
  db: DatabaseSync,
  projectId: string,
  status: Project['status'],
  reason: string,
): void {
  db.prepare('UPDATE projects SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    nowIso(),
    projectId,
  );
  appendEvent(db, { type: 'project_status_changed', projectId, payload: { status, reason } });
}
