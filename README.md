# AI Office

**An autonomous AI company with 9 standing employees — you're the boss.**

English | [繁體中文](./README.zh-TW.md)

AI Office is a local-first, crash-safe engine that runs a small "company" of AI agents on your machine. You hand over a goal in the morning ("build me a habit-tracking SaaS"), the company plans it, builds it, QA-tests it, and only interrupts you for directional decisions. At night you open the Boss Dashboard and review everything that happened.

Built on the [Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview). Everything is real: every feed line maps to a database event, every "employee working" light maps to a live agent session, every dollar in the ledger maps to actual token spend.

> **Status: beta.** The core loop (plan → build → QA → arbitrate → deliver) works end to end and survives being SIGKILL-ed mid-task, but it has so far run on exactly one machine (the author's). Expect rough edges.

![Boss Dashboard overview](docs/screenshots/overview.png)

## The 9 employees

| Employee | Role | Default model |
|---|---|---|
| COO 維維 | Scheduling, priorities, daily report | Haiku |
| PM 沛沛 | Requirements, PRD, milestone planning | Sonnet |
| Architect 老石 | Tech decisions, **arbitration** | Opus |
| Engineer 阿碼 | Implementation | Sonnet |
| QA 阿嚴 | Acceptance testing — loyal only to the acceptance criteria | Sonnet |
| Designer 花花 | UI/UX | Sonnet |
| Researcher 阿探 | Market/tech research with source verification | Sonnet |
| Scribe 小記 | Docs, reports, memory management | Haiku |
| DevOps 阿部 | Deploy, CI, environments | Sonnet |

Personas affect *tone only*, never process — you can tell who's talking in the feed, but everyone follows the same state machine.

## Core ideas

1. **Separation of powers.** The one who builds, the one who verifies, and the one who arbitrates are three different agents in three isolated contexts. QA never sees the builder's chat history — only the acceptance criteria and the artifact. Self-review is structurally impossible.
2. **One task, one clean session.** Employees don't accumulate context. Continuity lives in a memory store (retrieved and injected per task), not in ever-growing conversations. This is both a quality and a cost feature.
3. **Everything is an event.** An append-only `events` table is the single source of truth. The dashboard, audit trail, and crash recovery are all derived from it. Nothing on screen is theater.
4. **Crashes are normal.** All state lives in SQLite (WAL). Kill the engine mid-task, restart it, and orphaned runs are recovered and resumed. This is tested, not aspirational.
5. **Trust levels per project.** L0: pause at every milestone for your sign-off. L1 (default): autonomous, only directional decisions reach you. L2: fully autonomous, you get reports. Irreversible external actions (deploys, spending money, going public) require your explicit click at *any* level — never fail-open.
6. **Deterministic management.** Scheduling, priorities, retries, and state transitions are plain code — zero tokens. LLMs are only used where judgment is genuinely required, with model routing (Haiku for summaries, Sonnet for building, Opus for arbitration).

## Screenshots

| Project drill-down | Task board |
|---|---|
| ![Project detail](docs/screenshots/project-detail.png) | ![Task board](docs/screenshots/task-board.png) |

| Office view | Command palette |
|---|---|
| ![Office view](docs/screenshots/office-view.png) | ![⌘K](docs/screenshots/command-palette.png) |

## Architecture

```
┌────────────────────────────────────────────────────────────┐
│ Interface   Boss Dashboard (Next.js :4123) │ Telegram bot  │
├────────────────────────────────────────────────────────────┤
│ Governance  trust levels │ approval inbox │ per-run limits │
├────────────────────────────────────────────────────────────┤
│ Scheduling  deterministic COO: multi-project queue,        │
│             milestone DAG, starvation guard, retry/backoff │
├────────────────────────────────────────────────────────────┤
│ Execution   Claude Agent SDK sessions (one per task)       │
│             tool allowlists per role │ QA gate │ resume    │
├────────────────────────────────────────────────────────────┤
│ Memory      SQLite WAL: individual / project / company     │
│             extraction after QA, retrieval injection       │
├────────────────────────────────────────────────────────────┤
│ Observation append-only event stream │ token ledger        │
└────────────────────────────────────────────────────────────┘

engine/   the daemon (TypeScript + node:sqlite, port 8890) — the only brain
app/      Next.js Boss Dashboard (pure UI, proxies /engine/* to the daemon)
docs/     ARCHITECTURE_V2.md is the single source of truth
```

Task state machine: `draft → planned → queued → running → review → done`, with `rejected` (QA bounce, 3 strikes → architect arbitration), `blocked`, `dead_letter` (Telegram alert), and `cancelled`.

## Quickstart

Requirements:

- **Node.js 24+** (the engine uses the built-in `node:sqlite`)
- **[Claude Code](https://claude.com/claude-code) installed and logged in** — the Agent SDK uses its credentials; no API key files needed

```bash
git clone https://github.com/owen4sure/ai-office.git
cd ai-office

# 1. Engine (the company itself)
cd engine
npm install
npm run dev          # daemon on http://localhost:8890

# 2. Dashboard (another terminal)
cd ..
npm install
npm run dev          # boss console on http://localhost:4123
```

### Try it with demo data (no tokens burned)

```bash
cd engine
npm run seed:demo    # refuses to touch a non-empty database
npm run dev
```

This seeds 4 realistic projects (one 60% in flight, one awaiting your milestone sign-off, one plan awaiting approval, one delivered), a live "working" engineer, DM history, a cost ledger, and company memories. Every seeded task carries `{"runner":"fake"}`, so anything the scheduler picks up runs on the offline simulator — **zero real API calls**. Approve the pending plan in the decision inbox and watch the pipeline run.

To assign real work: click 交辦專案 (New Project) in the dashboard, give it a goal and a trust level, and the PM will interview the goal into a PRD + milestone DAG. Real sessions spend real tokens — start with something small.

### Run it as a daemon (macOS launchd)

```bash
cd engine
npm run build
cp launchd/com.aioffice.engine.plist.example launchd/com.aioffice.engine.plist
# edit the copy: fill in your node path, repo path, and home directory
launchctl bootstrap gui/$(id -u) launchd/com.aioffice.engine.plist
```

The engine now survives reboots and crashes (`KeepAlive`). After code changes: `npm run build && launchctl kickstart -k gui/$(id -u)/com.aioffice.engine`. Logs land in `~/.ai-office/logs/`.

### Telegram notifications (optional)

Create a bot with [@BotFather](https://t.me/BotFather), then export before starting the engine:

```bash
export AI_OFFICE_TG_TOKEN="123456:ABC..."
export AI_OFFICE_TG_CHAT="your_chat_id"
```

You'll get: milestone sign-off requests, project completions, dead-letter alerts, decision reminders, and a 21:00 (Asia/Taipei) daily report. Unset = silently disabled.

### Configuration

| Env var | Default | Meaning |
|---|---|---|
| `AI_OFFICE_PORT` | `8890` | Engine HTTP port |
| `AI_OFFICE_DB` | `~/.ai-office/office.db` | SQLite path |
| `AI_OFFICE_HOME` | `~/.ai-office` | Data directory |
| `AI_OFFICE_MAX_CONCURRENT` | `3` | Global concurrent session cap |
| `AI_OFFICE_ENGINE_ORIGIN` | `http://127.0.0.1:8890` | Where the dashboard proxies to |

## FAQ

**How do I keep costs under control?**
Several mechanisms are built in, not bolted on: every run has hard caps (max turns / wall-clock / abort); model routing sends cheap work to Haiku and reserves Opus for arbitration; deterministic code handles everything that doesn't need judgment; context is retrieval-injected instead of dumped; and the QA gate catches bad output before it cascades into expensive rework. The dashboard shows cost per task, per day, per project.

**Which models does it use?**
Per-agent routing (see the staff table), stored in the `agents` table and overridable per task. It authenticates through your Claude Code login, so it uses whatever plan/quota you already have.

**Does it work on Linux/Windows?**
The engine and dashboard are plain Node + Next.js and should run anywhere Node 24 does; the launchd template is macOS-only (contributions of systemd units welcome). Only macOS has been tested.

**Is the v1 UI still around?**
Yes, at `/v1` — the original pixel-office prototype that spawns Claude CLI per request. It's deprecated and kept for nostalgia; the engine path is the real product.

## Roadmap

- Git worktree isolation for parallel coders on one repo
- Two-way Telegram (approve/reject from chat)
- Source-verification gate for the research pipeline (P4)
- Finer-grained L2 external-action approvals
- Vector memory retrieval when FTS stops being enough

## Contributing

Issues and PRs welcome. Read `docs/ARCHITECTURE_V2.md` first (Chinese; it is the single source of truth), and note the iron rules in `CLAUDE.md`: state changes only via the state machine, events are append-only, and the engine is the only brain.

## License

[MIT](./LICENSE)
