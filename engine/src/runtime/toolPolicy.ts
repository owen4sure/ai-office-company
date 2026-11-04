/**
 * Per-role tool whitelists (ARCHITECTURE_V2.md §4.2). Used with
 * permissionMode 'dontAsk': anything not listed here is denied, which replaces
 * v1's --dangerously-skip-permissions with an explicit allowlist.
 * git push / deploy / anything externally visible stays out until the
 * governance layer (Phase 3) can gate it behind owner approval.
 */
const COMMON_READ = ['Read', 'Glob', 'Grep'];
const COMMON_WRITE = ['Write', 'Edit'];

const POLICIES: Readonly<Record<string, readonly string[]>> = {
  coder: [...COMMON_READ, ...COMMON_WRITE, 'Bash', 'WebFetch', 'WebSearch', 'TodoWrite'],
  qa: [...COMMON_READ, 'Bash', 'WebFetch', 'TodoWrite'],
  designer: [...COMMON_READ, ...COMMON_WRITE, 'WebFetch', 'TodoWrite'],
  researcher: [...COMMON_READ, 'Write', 'WebFetch', 'WebSearch', 'TodoWrite'],
  scribe: [...COMMON_READ, ...COMMON_WRITE, 'TodoWrite'],
  writer: [...COMMON_READ, ...COMMON_WRITE, 'TodoWrite'],
  devops: [...COMMON_READ, ...COMMON_WRITE, 'Bash', 'WebFetch', 'TodoWrite'],
  pm: [...COMMON_READ, 'Write', 'WebFetch', 'WebSearch', 'TodoWrite'],
  architect: [...COMMON_READ, 'Write', 'WebFetch', 'WebSearch', 'TodoWrite'],
  coo: [...COMMON_READ, 'TodoWrite'],
};

const DEFAULT_TOOLS = COMMON_READ;

export function allowedToolsForRole(role: string | null): string[] {
  return [...(POLICIES[role ?? ''] ?? DEFAULT_TOOLS)];
}
