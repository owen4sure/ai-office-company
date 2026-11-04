import { resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import type { DatabaseSync } from 'node:sqlite';
import type {
  HookCallback,
  HookCallbackMatcher,
  HookEvent,
  PreToolUseHookInput,
} from '@anthropic-ai/claude-agent-sdk';
import { appendEvent } from '../bus/events.js';
import { notifyTelegram } from '../observability/telegram.js';
import type { Task } from '../core/types.js';

/**
 * Safety gate for autonomous agent sessions (owner chose "auto-block + notify").
 *
 * Implemented as a PreToolUse hook: the SDK evaluates it before every tool
 * call, and a hook `deny` reliably short-circuits execution even under
 * permissionMode 'dontAsk' with the tool pre-approved in allowedTools (a plain
 * canUseTool callback can be skipped for auto-allowed tools; a hook is not).
 *
 * Policy:
 *  - Bash: deny commands that are never safe unattended (sudo, disk ops, fork
 *    bombs, git push, pipe-to-shell, service/power control), and deny any
 *    destructive verb (rm/mv/shred/…) that targets a path outside the task's
 *    workspace. Ordinary in-workspace commands (build, test, git status/commit,
 *    rm of the agent's own build artifacts) are allowed.
 *  - Write/Edit/NotebookEdit: deny writes whose target resolves outside the
 *    workspace — the agent can only create/modify files in its own scratch area.
 *
 * This is a strong guardrail against a confused or prompt-injected agent, not a
 * perfect jail: a determined adversary can still obfuscate a shell command
 * (env vars, base64, eval). True isolation needs an OS sandbox (separate macOS
 * user / sandbox-exec / container). Blocked calls are logged and pushed to
 * Telegram so nothing happens silently.
 */

/** Commands denied outright regardless of path. */
const ALWAYS_DENY: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bsudo\b|\bdoas\b/, '提權(sudo)'],
  [/\bdd\b|\bmkfs\S*|\bfdisk\b|\bdiskutil\b/, '磁碟/分割區操作'],
  [/\bshutdown\b|\breboot\b|\bhalt\b|\bkillall\b/, '關機/重啟/killall'],
  [/\blaunchctl\b|\bcrontab\b/, '系統服務/排程(launchctl/crontab)'],
  [/\bchmod\s+-\w*R|\bchown\s+-\w*R/, '遞迴改權限/擁有者'],
  [/:\s*\(\s*\)\s*\{.*};?\s*:/, 'fork bomb'],
  [/\bgit\s+(push|remote|config\s+--global)\b/, '對外 git 操作(push/remote)'],
  [/(?:curl|wget)\b[^|]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|python\d?)\b/, '下載直接執行(pipe-to-shell)'],
  [/>\s*\/dev\/(?:sd|disk|rdisk)|\bof=\/dev\//, '寫入原始磁碟裝置'],
];

/** Destructive verbs that are only allowed on in-workspace paths. */
const DESTRUCTIVE = /\b(rm|rmdir|unlink|shred|truncate|mv)\b/;

interface Verdict {
  readonly block: boolean;
  readonly reason?: string;
  readonly detail?: string;
}

const ALLOW: Verdict = { block: false };

function expandHome(token: string): string {
  return token.startsWith('~') ? token.replace(/^~/, homedir()) : token;
}

function isInside(target: string, workspace: string): boolean {
  // Relative targets resolve against the workspace (the agent's cwd), not the
  // engine's process.cwd(); absolute or ~-rooted targets resolve as-is.
  const p = resolve(workspace, expandHome(target));
  return p === workspace || p.startsWith(workspace + sep);
}

/** Absolute- or home-rooted path tokens in a shell command that fall outside
 *  the workspace. The lookbehind keeps mid-token slashes of a relative path
 *  (e.g. "./build", "node_modules/.cache") from being read as absolute paths;
 *  relative tokens are assumed in-workspace (cwd = workspace). */
function outsidePaths(command: string, workspace: string): string[] {
  const tokens = command.match(/(?<![\w.])(?:~|\/)[^\s;|&'"()><]*/g) ?? [];
  return tokens.filter((t) => !isInside(t, workspace));
}

function evaluate(toolName: string, input: unknown, workspace: string): Verdict {
  const ws = resolve(workspace);

  if (toolName === 'Bash') {
    const command = String((input as { command?: unknown })?.command ?? '');
    if (!command) return ALLOW;
    for (const [re, label] of ALWAYS_DENY) {
      if (re.test(command)) return { block: true, reason: `禁止指令:${label}`, detail: command };
    }
    if (DESTRUCTIVE.test(command)) {
      const outside = outsidePaths(command, ws);
      if (outside.length > 0) {
        return { block: true, reason: `刪除/搬移工作區外的路徑:${outside.join(', ')}`, detail: command };
      }
    }
    return ALLOW;
  }

  if (toolName === 'Write' || toolName === 'Edit' || toolName === 'NotebookEdit') {
    const raw = input as { file_path?: unknown; notebook_path?: unknown };
    const target = String(raw?.file_path ?? raw?.notebook_path ?? '');
    if (target && !isInside(target, ws)) {
      return { block: true, reason: '寫入工作區外的檔案', detail: target };
    }
    return ALLOW;
  }

  return ALLOW;
}

/** Build the PreToolUse hook map to pass as Options.hooks for a session. */
export function buildToolGuardHooks(
  db: DatabaseSync,
  task: Task,
  workspace: string,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const guard: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return { continue: true };
    const { tool_name, tool_input } = input as PreToolUseHookInput;
    const verdict = evaluate(tool_name, tool_input, workspace);
    if (!verdict.block) return { continue: true };

    appendEvent(db, {
      type: 'tool_blocked',
      taskId: task.id,
      agentRole: task.assignee_role,
      payload: { tool: tool_name, reason: verdict.reason, detail: verdict.detail?.slice(0, 300) },
    });
    void notifyTelegram(
      [
        '🚫 AI Office 擋下一個危險操作',
        `員工:${task.assignee_role ?? '?'}`,
        `任務:${task.title}`,
        `工具:${tool_name}`,
        `原因:${verdict.reason}`,
        `內容:${(verdict.detail ?? '').slice(0, 200)}`,
      ].join('\n'),
    );
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `此操作被 AI Office 安全閘擋下(${verdict.reason})。請改用工作區內的路徑,或改由老闆手動處理。`,
      },
    };
  };

  return { PreToolUse: [{ hooks: [guard] }] };
}

// Exported for unit testing the classifier without spinning up an agent.
export const __test = { evaluate };
