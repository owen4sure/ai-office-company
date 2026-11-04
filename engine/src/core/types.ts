export const TASK_STATUSES = [
  'draft',
  'planned',
  'queued',
  'running',
  'blocked',
  'review',
  'rejected',
  'failed',
  'done',
  'dead_letter',
  'cancelled',
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface Task {
  readonly id: string;
  readonly project_id: string | null;
  readonly milestone_id: string | null;
  readonly title: string;
  readonly description: string;
  readonly assignee_role: string | null;
  readonly priority: number;
  readonly status: TaskStatus;
  readonly retry_count: number;
  readonly max_retries: number;
  readonly acceptance: string;
  readonly payload_json: string;
  readonly blocked_reason: string | null;
  readonly wake_condition: string | null;
  readonly result_summary: string | null;
  readonly qa_rejections: number;
  readonly review_feedback: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface Run {
  readonly id: string;
  readonly task_id: string;
  readonly session_id: string | null;
  readonly model: string | null;
  readonly status: 'running' | 'done' | 'failed' | 'interrupted';
  readonly started_at: string;
  readonly ended_at: string | null;
  readonly end_reason: string | null;
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cost_usd: number;
}

export interface OfficeEvent {
  readonly id: number;
  readonly ts: string;
  readonly type: string;
  readonly task_id: string | null;
  readonly run_id: string | null;
  readonly project_id: string | null;
  readonly agent_role: string | null;
  readonly payload_json: string;
}

export type Pipeline = 'P1' | 'P2' | 'P3' | 'P4';
export type TrustLevel = 'L0' | 'L1' | 'L2';
export type ProjectStatus =
  | 'interviewing' // PM is forming clarifying questions or the spec
  | 'awaiting_answers' // waiting for the boss to answer the PM's questions
  | 'awaiting_spec_approval' // PM produced a spec; waiting for the boss to sign off
  | 'planning'
  | 'awaiting_plan_approval'
  | 'active'
  | 'awaiting_approval'
  | 'blocked'
  | 'done'
  | 'cancelled';

/** One round of the requirements interview: the PM's questions and (once the
 *  boss has answered) the boss's answers, index-aligned. */
export interface InterviewRound {
  readonly questions: string[];
  readonly answers: string[] | null;
}

export interface Project {
  readonly id: string;
  readonly name: string;
  readonly goal: string;
  readonly pipeline: Pipeline;
  readonly priority: number;
  readonly trust_level: TrustLevel;
  readonly status: ProjectStatus;
  readonly workdir: string | null;
  readonly prd: string | null;
  readonly spec: string | null;
  readonly interview_json: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface Milestone {
  readonly id: string;
  readonly project_id: string;
  readonly title: string;
  readonly acceptance: string;
  readonly depends_on_json: string;
  readonly status: 'pending' | 'active' | 'done';
  readonly position: number;
}

export interface Decision {
  readonly id: string;
  readonly ts: string;
  readonly kind: string;
  readonly title: string;
  readonly body: string;
  readonly status: 'pending' | 'approved' | 'rejected';
  readonly decided_at: string | null;
  readonly decision: string | null;
  readonly project_id: string | null;
  readonly task_id: string | null;
}

export interface AgentSeed {
  readonly role: string;
  readonly displayName: string;
  readonly persona: string;
  readonly model: string;
}

export function nowIso(): string {
  return new Date().toISOString();
}
