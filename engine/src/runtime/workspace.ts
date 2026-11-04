import type { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Task } from '../core/types.js';

/** Where a task's outputs live. Project tasks share the project workdir;
 *  standalone tasks get an isolated per-task workspace. */
export function ensureWorkspace(db: DatabaseSync, task: Task): string {
  if (task.project_id) {
    const project = db
      .prepare('SELECT workdir FROM projects WHERE id = ?')
      .get(task.project_id) as { workdir: string | null } | undefined;
    if (project?.workdir) {
      mkdirSync(project.workdir, { recursive: true });
      return project.workdir;
    }
  }
  const dir = join(homedir(), '.ai-office', 'workspaces', task.id);
  mkdirSync(dir, { recursive: true });
  return dir;
}
