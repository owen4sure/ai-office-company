import { query } from '@anthropic-ai/claude-agent-sdk';
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { appendEvent } from '../bus/events.js';
import { nowIso, type Project } from '../core/types.js';
import { STAFF } from '../db/seed.js';
import { sanitizedAgentEnv, REVIEW_MAX_BUDGET_USD } from './guardrails.js';

/** Names of the reference files the boss attached to a project (its _inbox).
 *  Office files also have a `.md` text companion the PM should read instead. */
function listInboxFiles(workdir: string | null): string[] {
  if (!workdir) return [];
  const dir = join(workdir, '_inbox');
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir).filter((n) => !n.startsWith('.'));
  } catch {
    return [];
  }
}

/**
 * PM 沛沛 turns a project goal into a structured plan: pipeline, PRD,
 * milestone DAG, tasks with acceptance criteria. One structured session.
 */
export interface PlannedTask {
  readonly title: string;
  readonly description: string;
  readonly acceptance: string;
  readonly assigneeRole: string;
}

export interface PlannedMilestone {
  readonly title: string;
  readonly acceptance: string;
  readonly dependsOn: number[];
  readonly tasks: PlannedTask[];
}

export interface ProjectPlan {
  readonly pipeline: 'P1' | 'P2' | 'P3' | 'P4';
  readonly prd: string;
  readonly milestones: PlannedMilestone[];
}

const ROLES = STAFF.map((s) => s.role);

const PLAN_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    pipeline: { type: 'string', enum: ['P1', 'P2', 'P3', 'P4'] },
    prd: { type: 'string' },
    milestones: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          acceptance: { type: 'string' },
          dependsOn: { type: 'array', items: { type: 'integer' } },
          tasks: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                acceptance: { type: 'string' },
                assigneeRole: { type: 'string', enum: ROLES },
              },
              required: ['title', 'description', 'acceptance', 'assigneeRole'],
            },
          },
        },
        required: ['title', 'acceptance', 'dependsOn', 'tasks'],
      },
    },
  },
  required: ['pipeline', 'prd', 'milestones'],
};

/** PM interview turn: either more questions, or a finished spec. */
export interface InterviewResult {
  readonly decision: 'ask' | 'spec';
  readonly questions: string[];
  readonly spec: string;
}

const INTERVIEW_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    decision: { type: 'string', enum: ['ask', 'spec'] },
    questions: { type: 'array', maxItems: 5, items: { type: 'string' } },
    spec: { type: 'string' },
  },
  required: ['decision', 'questions', 'spec'],
};

export interface Planner {
  plan(db: DatabaseSync, project: Project): Promise<ProjectPlan | null>;
  interview(db: DatabaseSync, project: Project, mustFinalize: boolean): Promise<InterviewResult | null>;
}

export class AgentPlanner implements Planner {
  /** Requirements interview: read the goal + Q&A so far, then either ask more
   *  sharp questions or produce a concise, sign-off-ready spec. This is the
   *  gate that stops a one-line goal from becoming a wrong plan. */
  async interview(
    db: DatabaseSync,
    project: Project,
    mustFinalize: boolean,
  ): Promise<InterviewResult | null> {
    const pm = db.prepare("SELECT model, persona FROM agents WHERE role = 'pm'").get() as
      | { model: string; persona: string }
      | undefined;
    appendEvent(db, { type: 'interview_started', projectId: project.id, agentRole: 'pm' });

    let rounds: Array<{ questions: string[]; answers: string[] | null }> = [];
    try {
      rounds = JSON.parse(project.interview_json) as typeof rounds;
    } catch {
      rounds = [];
    }
    const transcript = rounds
      .map((r, i) => {
        const qa = r.questions
          .map((q, j) => `  Q${j + 1}: ${q}\n  A${j + 1}: ${r.answers?.[j] ?? '(未答)'}`)
          .join('\n');
        return `第 ${i + 1} 輪:\n${qa}`;
      })
      .join('\n\n');

    // Reference files the boss attached: the PM MUST read them (with the Read
    // tool, in the project's workdir) before asking or writing the spec — so
    // "I gave you the file but you say you can't see it" never happens.
    const inbox = listInboxFiles(project.workdir);
    const cwd = project.workdir ?? undefined;
    if (cwd) mkdirSync(cwd, { recursive: true });

    const prompt = [
      '你在跟老闆做需求訪談。目標是把一句模糊的目標問清楚到「可以寫規格、可以驗收」為止。',
      `專案名:${project.name}`,
      `老闆的原始目標:${project.goal}`,
      inbox.length > 0
        ? `\n老闆附了參考檔案在 _inbox/ 資料夾(你的工作目錄底下):\n${inbox.map((f) => `- _inbox/${f}`).join('\n')}\n**先用 Read 工具把這些檔案讀過**(Excel/Word/PPT 會有對應的 .md 純文字版,讀那份;PDF/圖片 Read 也讀得懂)。讀懂內容再決定要問什麼或寫規格,不要假裝沒看到。`
        : '',
      transcript ? `\n目前為止的訪談:\n${transcript}` : '\n(還沒問過任何問題)',
      '',
      mustFinalize
        ? '這是最後一輪,不能再問了:直接根據已知資訊產出規格(decision=spec),不足的地方在「關鍵假設」寫明你的假設。'
        : '規則:如果還有會影響做法或驗收的關鍵不確定(使用者是誰、範圍邊界、輸入輸出、技術限制、成功長什麼樣),就 decision=ask,問最多 4 個最關鍵、具體、好回答的問題(questions),spec 留空字串。如果資訊已足夠,就 decision=spec。不要問可以自己合理假設的小事,也不要問附件裡已經寫清楚的事。',
      '',
      'decision=spec 時,spec 用精簡 Markdown 寫,包含:## 目標 / ## 使用者與情境 / ## 範圍(要做什麼) / ## 不做什麼 / ## 關鍵限制與假設 / ## 成功與驗收標準(可驗的條件)。這份規格老闆會簽核,簽了才開工,所以要準、要具體。',
    ].join('\n');

    try {
      const stream = query({
        prompt,
        options: {
          model: pm?.model ?? 'sonnet',
          maxTurns: 8,
          maxBudgetUsd: REVIEW_MAX_BUDGET_USD,
          env: sanitizedAgentEnv(),
          ...(cwd ? { cwd } : {}),
          systemPrompt: `你是 AI Office 的 PM 沛沛。個性:${pm?.persona ?? '愛問為什麼,幫老闆想他沒想到的'} 你最重要的職責是把需求問清楚——需求錯了,全公司陪你重做。老闆給的參考檔案一定要親自讀過,不准沒讀就說看不到。`,
          allowedTools: ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
          permissionMode: 'dontAsk',
          outputFormat: { type: 'json_schema', schema: INTERVIEW_SCHEMA },
        },
      });
      for await (const message of stream) {
        if (message.type === 'result') {
          if (message.subtype === 'success' && message.structured_output) {
            return message.structured_output as InterviewResult;
          }
          appendEvent(db, { type: 'interview_failed', projectId: project.id, payload: { reason: message.subtype } });
          return null;
        }
      }
      return null;
    } catch (err) {
      appendEvent(db, {
        type: 'interview_failed',
        projectId: project.id,
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
      return null;
    }
  }

  async plan(db: DatabaseSync, project: Project): Promise<ProjectPlan | null> {
    const pm = db.prepare("SELECT model, persona FROM agents WHERE role = 'pm'").get() as
      | { model: string; persona: string }
      | undefined;
    appendEvent(db, { type: 'planning_started', projectId: project.id, agentRole: 'pm' });

    const prompt = [
      '老闆丟了一個新專案,把它變成可執行的計畫。',
      `專案名:${project.name}`,
      `目標:${project.goal}`,
      project.spec
        ? `\n老闆已簽核的需求規格(以這份為準,計畫要能滿足它的驗收標準):\n${project.spec}`
        : '',
      '',
      '規則:',
      '- pipeline 分類:P1 大型產品(SaaS/系統)/ P2 既有專案加強 / P3 小工具或簡單作業 / P4 研究調研(不寫程式)。',
      '- prd:精簡 PRD(目標、範圍、不做什麼、成功標準)。有規格就以規格為依據。',
      '- milestones:每個有明確驗收標準;dependsOn 填前置里程碑的索引(0-based);能並行就不要串行。',
      '- tasks:每個里程碑內的任務按執行順序排;驗收標準要具體可驗;assigneeRole 從可用員工挑。',
      `- 可用員工:${ROLES.join(', ')}。`,
      '- 任務數量剋制:能一個任務做完就不要拆三個(token 是錢)。小專案就是 1 個里程碑 1-2 個任務。',
    ].join('\n');

    try {
      const stream = query({
        prompt,
        options: {
          model: pm?.model ?? 'sonnet',
          maxTurns: 8,
          maxBudgetUsd: REVIEW_MAX_BUDGET_USD,
          env: sanitizedAgentEnv(),
          systemPrompt: `你是 AI Office 的 PM 沛沛。個性:${pm?.persona ?? '愛問為什麼'} 你寫的計畫會直接變成任務派下去,寫爛了全公司陪你重做。`,
          allowedTools: ['WebSearch', 'WebFetch'],
          permissionMode: 'dontAsk',
          outputFormat: { type: 'json_schema', schema: PLAN_SCHEMA },
        },
      });
      for await (const message of stream) {
        if (message.type === 'result') {
          if (message.subtype === 'success' && message.structured_output) {
            return message.structured_output as ProjectPlan;
          }
          appendEvent(db, {
            type: 'planning_failed',
            projectId: project.id,
            payload: { reason: message.subtype },
          });
          return null;
        }
      }
      return null;
    } catch (err) {
      appendEvent(db, {
        type: 'planning_failed',
        projectId: project.id,
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
      return null;
    }
  }
}

/** Persist a plan: milestones + draft tasks. Tasks stay 'draft' until their
 *  milestone activates (projectFlow drives that). */
export function insertPlan(db: DatabaseSync, project: Project, plan: ProjectPlan): void {
  const ts = nowIso();
  const milestoneIds: string[] = [];

  for (const [index, milestone] of plan.milestones.entries()) {
    const id = randomUUID();
    milestoneIds.push(id);
    const dependsOnIds = milestone.dependsOn
      .filter((i) => i >= 0 && i < index) // forward/self deps are illegal → dropped
      .map((i) => milestoneIds[i]);
    db.prepare(
      `INSERT INTO milestones (id, project_id, title, acceptance, depends_on_json, status, position)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(id, project.id, milestone.title, milestone.acceptance, JSON.stringify(dependsOnIds), index);

    for (const [taskIndex, task] of milestone.tasks.entries()) {
      db.prepare(
        `INSERT INTO tasks (id, project_id, milestone_id, title, description, acceptance, assignee_role, priority, status, position, payload_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
      ).run(
        randomUUID(),
        project.id,
        id,
        task.title,
        task.description,
        task.acceptance,
        task.assigneeRole,
        project.priority,
        taskIndex,
        project.pipeline === 'P4' ? JSON.stringify({ skipQa: true }) : '{}',
        ts,
        ts,
      );
    }
  }

  db.prepare('UPDATE projects SET pipeline = ?, prd = ?, updated_at = ? WHERE id = ?').run(
    plan.pipeline,
    plan.prd,
    ts,
    project.id,
  );
  appendEvent(db, {
    type: 'plan_created',
    projectId: project.id,
    agentRole: 'pm',
    payload: { pipeline: plan.pipeline, milestones: plan.milestones.length },
  });
}
