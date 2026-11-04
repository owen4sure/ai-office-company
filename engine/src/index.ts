import { loadConfig, ENGINE_VERSION } from './config.js';
import { openDb } from './db/connection.js';
import { seedAgents } from './db/seed.js';
import { appendEvent } from './bus/events.js';
import { recoverOrphans } from './scheduler/recovery.js';
import { Scheduler } from './scheduler/loop.js';
import { DispatchingRunner } from './runtime/dispatch.js';
import { DispatchingReviewer } from './runtime/reviewRunner.js';
import { AgentPlanner } from './runtime/plannerRunner.js';
import { startApi } from './api/server.js';
import { startHousekeeping } from './scheduler/housekeeping.js';

function main(): void {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  seedAgents(db);

  const recovered = recoverOrphans(db);
  appendEvent(db, {
    type: 'engine_started',
    payload: { version: ENGINE_VERSION, recoveredRuns: recovered },
  });

  const scheduler = new Scheduler(db, new DispatchingRunner(), new DispatchingReviewer(), new AgentPlanner(), {
    maxConcurrent: config.maxConcurrentRuns,
    tickMs: config.schedulerTickMs,
  });
  scheduler.start();

  const server = startApi(db, config.port, config.secret);
  const housekeeping = startHousekeeping(db, {
    wikiDir: config.wikiDir,
    openaiCompat: config.openaiCompat,
  });
  console.log(
    `[engine] v${ENGINE_VERSION} up — port ${config.port}, db ${config.dbPath}, recovered ${recovered} orphan run(s)`,
  );

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[engine] ${signal} received, shutting down...`);
    appendEvent(db, { type: 'engine_stopping', payload: { signal } });
    clearInterval(housekeeping);
    server.close();
    scheduler
      .stop()
      .catch((err) => console.error('[engine] scheduler stop error:', err))
      .finally(() => {
        // In-flight runs were left as 'running' on purpose: boot recovery
        // treats graceful stop and crash identically (one recovery path).
        db.close();
        process.exit(0);
      });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  // Last-resort backstop for anything the local try/catches missed. An engine
  // left running in an unknown state after an uncaught error is worse than a
  // clean crash: all state lives in SQLite and boot recovery resumes in-flight
  // work, so we log loudly and exit — launchd (KeepAlive) restarts us clean.
  process.on('uncaughtException', (err) => {
    console.error('[engine] FATAL uncaughtException — exiting for clean restart:', err);
    try {
      appendEvent(db, { type: 'engine_crashed', payload: { error: String(err instanceof Error ? err.stack ?? err.message : err) } });
    } catch { /* db may be the thing that's broken; don't mask the original error */ }
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[engine] FATAL unhandledRejection — exiting for clean restart:', reason);
    try {
      appendEvent(db, { type: 'engine_crashed', payload: { error: String(reason) } });
    } catch { /* see above */ }
    process.exit(1);
  });
}

main();
