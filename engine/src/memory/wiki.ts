import type { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STAFF } from '../db/seed.js';

/**
 * Memory Wiki (inspired by OpenHuman's Memory Tree + Obsidian vault) — the
 * same `memories` table the agents already read from, mirrored out as plain
 * Markdown files on disk. No new service, no Obsidian dependency: it's just
 * a folder Owen can open in Finder, VS Code, or Obsidian if he ever installs
 * it — the files are the source of truth for humans; SQLite stays the source
 * of truth for the agents (never the other way — this is read-only export).
 */
interface MemoryEntry {
  readonly content: string;
  readonly confidence: number;
  readonly created_at: string;
}

function fmtEntry(m: MemoryEntry): string {
  const pct = Math.round(m.confidence * 100);
  const date = m.created_at.slice(0, 10);
  return `- ${m.content} _(信心 ${pct}%, ${date})_`;
}

export function syncMemoryWiki(db: DatabaseSync, dir: string): void {
  mkdirSync(dir, { recursive: true });

  const rows = db
    .prepare(
      `SELECT owner, content, confidence, created_at FROM memories
       WHERE status = 'active' ORDER BY created_at DESC`,
    )
    .all() as Array<{ owner: string; content: string; confidence: number; created_at: string }>;

  const byOwner = new Map<string, MemoryEntry[]>();
  for (const row of rows) {
    const list = byOwner.get(row.owner) ?? [];
    list.push(row);
    byOwner.set(row.owner, list);
  }

  const written = new Set<string>();

  for (const staff of STAFF) {
    const entries = byOwner.get(staff.role) ?? [];
    const body = [
      `# ${staff.displayName}`,
      '',
      `職能:${staff.persona}`,
      '',
      `## 學到的教訓 (${entries.length})`,
      '',
      entries.length > 0 ? entries.map(fmtEntry).join('\n') : '_(還沒有教訓——完成並通過驗收的任務會自動抽取)_',
    ].join('\n');
    writeFileSync(join(dir, `${staff.role}.md`), body + '\n');
    written.add(`${staff.role}.md`);
  }

  const shared = byOwner.get('shared') ?? [];
  writeFileSync(
    join(dir, 'shared.md'),
    [
      '# 全公司共享記憶',
      '',
      `## 教訓 (${shared.length})`,
      '',
      shared.length > 0 ? shared.map(fmtEntry).join('\n') : '_(還沒有共享教訓)_',
    ].join('\n') + '\n',
  );
  written.add('shared.md');

  const index = [
    '# AI Office 記憶筆記本',
    '',
    '_由引擎自動整理,每小時更新一次。這裡是唯讀鏡像——真正的資料在 SQLite,改這裡的檔案不會影響員工。_',
    '',
    '## 員工',
    ...STAFF.map((s) => `- [${s.displayName}](./${s.role}.md) — ${byOwner.get(s.role)?.length ?? 0} 條`),
    '',
    `## [全公司共享記憶](./shared.md) — ${shared.length} 條`,
  ].join('\n');
  writeFileSync(join(dir, 'README.md'), index + '\n');
  written.add('README.md');

  // Clean up stale files (e.g. a role that no longer exists in STAFF).
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.md') && !written.has(name)) {
      try {
        unlinkSync(join(dir, name));
      } catch {
        /* best-effort cleanup */
      }
    }
  }
}
