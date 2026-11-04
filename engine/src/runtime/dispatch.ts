import type { DatabaseSync } from 'node:sqlite';
import type { Run, Task } from '../core/types.js';
import { FakeRunner } from './runner.js';
import { AgentRunner } from './agentRunner.js';
import type { Runner, RunOutcome } from './runner.js';

/**
 * Routes each task to a runner. Tasks with payload {"runner":"fake"} use the
 * simulator (tests, acceptance); everything else gets a real agent session.
 */
export class DispatchingRunner implements Runner {
  private readonly fake = new FakeRunner();
  private readonly agent = new AgentRunner();

  execute(db: DatabaseSync, task: Task, run: Run, signal: AbortSignal): Promise<RunOutcome> {
    return this.pick(task).execute(db, task, run, signal);
  }

  private pick(task: Task): Runner {
    try {
      const payload = JSON.parse(task.payload_json) as { runner?: string };
      if (payload.runner === 'fake') return this.fake;
    } catch {
      // Malformed payload: default to the real runner.
    }
    return this.agent;
  }
}
