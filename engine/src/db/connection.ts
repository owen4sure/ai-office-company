import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nowIso } from '../core/types.js';

const SCHEMA_VERSION = 4;

/** Idempotent column additions for dbs created before the current schema.sql.
 *  schema.sql always reflects the LATEST shape (fresh installs need no steps). */
const MIGRATION_STEPS: ReadonlyArray<{ version: number; statements: readonly string[] }> = [
  {
    version: 2,
    statements: [
      "ALTER TABLE tasks ADD COLUMN qa_rejections INTEGER NOT NULL DEFAULT 0",
      'ALTER TABLE tasks ADD COLUMN review_feedback TEXT',
      "ALTER TABLE runs ADD COLUMN kind TEXT NOT NULL DEFAULT 'work'",
    ],
  },
  {
    version: 3,
    statements: [
      'ALTER TABLE projects ADD COLUMN prd TEXT',
      'ALTER TABLE tasks ADD COLUMN position INTEGER NOT NULL DEFAULT 0',
    ],
  },
  {
    // Requirements interview → spec sign-off, before planning.
    version: 4,
    statements: [
      'ALTER TABLE projects ADD COLUMN spec TEXT',
      "ALTER TABLE projects ADD COLUMN interview_json TEXT NOT NULL DEFAULT '[]'",
    ],
  },
];

export function openDb(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  const schemaPath = join(dirname(fileURLToPath(import.meta.url)), 'schema.sql');
  const schema = readFileSync(schemaPath, 'utf-8');
  db.exec(schema);

  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
    | { value: string }
    | undefined;
  if (!row) {
    // Fresh db: schema.sql already produced the latest shape.
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run(
      'schema_version',
      String(SCHEMA_VERSION),
    );
    db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
      'created_at',
      nowIso(),
    );
    return;
  }

  let current = Number(row.value);
  for (const step of MIGRATION_STEPS) {
    if (step.version <= current) continue;
    for (const statement of step.statements) {
      try {
        db.exec(statement);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Tolerate re-runs on dbs that already have the column.
        if (!message.includes('duplicate column name')) throw err;
      }
    }
    current = step.version;
    db.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run(String(current));
  }
}
