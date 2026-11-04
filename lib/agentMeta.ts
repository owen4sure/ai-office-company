import { AgentId } from '@/types'

// Map .claude/agents/ filename → AgentId type (camelCase used internally)
export const AGENT_FILE_TO_ID: Record<string, AgentId> = {
  coder: 'coder', designer: 'designer', qa: 'qa',
  uxtester: 'uxTester', scribe: 'scribe',
  researcher: 'researcher', devops: 'devops', writer: 'writer',
}

/**
 * Extract a single-line summary from an agent's full output for the public channel.
 * Full output is still saved to collectedSteps for the results panel.
 */
export function agentBriefMessage(output: string): string {
  // Strip code blocks and inline code
  const noCode = output
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]+`/g, '')

  const meaningful = noCode
    .split('\n')
    .map(l => l.trim())
    .filter(l =>
      l.length >= 15 &&
      !l.startsWith('#') &&       // markdown headers
      !l.startsWith('|') &&       // tables
      !l.startsWith('- [') &&     // checklists
      !/^\d+\.\s/.test(l) &&      // numbered lists
      !/^[-*]\s/.test(l) &&       // bullet lists
      !/<\/\w+>/.test(l) &&       // XML closing tags (usage leak)
      !/^\[WAVE:\d+:/.test(l)     // wave markers
    )

  const summary = meaningful.at(-1) ?? output.slice(0, 120)
  return summary.length > 180 ? summary.slice(0, 180) + '…' : summary
}
