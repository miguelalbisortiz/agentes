---
name: router-detail
description: Use when the compact `router` table leaves two candidates tied or the request is meta-routing (which agent or skill for X). Holds the full routing protocol, trigger conditions, free-tier override, anti-patterns and stack-reviewer notes. Loads on demand, never in a normal dispatch.
triggers: [router detail, routing protocol, anti-patterns, which agent, which skill, que agente uso, que skill uso, meta-routing]
---

# Router Detail

Full protocol behind the compact `router` table. Load only when the table ties or the request is about routing itself.

### When NOT to load
- Pure Q&A without implementation intent
- User already named the agent or skill explicitly ("run `code-reviewer`", "load `api-design`")
- One-liner edit the primary can do directly (typo fix, single-line change)
- User said "skip routing" or "just do it" in the current turn
### Anti-patterns (DO NOT skip routing for these reasons)
- **"X is simple enough I can answer directly"** → WRONG. If the answer requires reading > 1 file, route. Reading = exploration = route.
- **"I'll just write a meta-analysis about how the work would be done"** → WRONG. The user asked for the work, not for an analysis of how the work would be done.
- **"The verb is 'analyze' / 'explore' / 'overview' so it must be Q&A"** → WRONG. These are non-Q&A — they imply reading files and producing a report. Route to `explore` or `code-explorer`.
- **"Duda si aplica o no"** → If you must read > 1 file or the request implies work, route. Single-file Q&A and pure explanations do not need routing.

### Free-tier override (applies when on OpenCode Zen free / any quota-limited plan)
- Subagent dispatches burn the free tier quota fast. Default to **zero subagents** if the request can be answered from AGENTS.md + the in-context system prompt alone.
- Greetings ("hola", "hi", "gracias"), pure Q&A, definitions, "qué es X", "cómo funciona", single-file lookups, and tasks where the user named the agent/skill explicitly → **answer directly, no router load, no subagent dispatch**.
- Only load `router` and dispatch when the task is unmistakably implementation/fix/review/refactor/plan/audit work AND needs >1 file read.
- "If in doubt, route" → on free tier, **if in doubt, answer directly**. The user can re-ask with a slash command (`/route`, `/prd`) if they want full dispatch.

## When to Activate
- The user request implies work beyond pure Q&A
- The user describes a need in natural language without naming an agent/skill
- The primary agent is unsure which subagent to dispatch or which skill to load
- The request matches a known intent (auth bug, plan migration, review PR, add validation, etc.)
- A new agent or skill has been added and the agent needs to know when to use it

## Routing Process
### Step 1 — Classify the Request
Extract from the user request:
- **Stage**: plan | implement | fix | review | test | refactor | audit | doc | ship
- **Domain**: ui | api | db | security | auth | infra | config | ci | data | ml | perf
- **Stack**: react | ts | python | go | rust | java | swift | flutter | csharp | cpp | php | kotlin | dart | fsharp
- **Risk**: data loss | security | production | safe
### Step 2 — Match Against the Catalogs Below
Pick the highest-priority match. Ties: prefer specialist over generalist.
### Step 3 — Invoke
For implementation work, ALWAYS layer with `planner` → `tdd-guide` → reviewer (stack-specific) before invoking. Never dispatch implementation directly to a generic agent.
# Agent Catalog (by purpose)

## Notas de stack

| Request | Primary agent | Alternates |
| Request | Primary agent | Notes |
| Request | Primary agent | Alternates |
> **Antes de despachar:** confirma que el agente existe en `.opencode/agents/<nombre>.md`. El pack se instala con filtro de stack (marcado en `.opencode/.stack`), así que varios agentes de esta tabla pueden no estar instalados. **Si no existe**, usa `code-reviewer` con instrucción específica de ese lenguaje, o `build-error-resolver` para errores de build.
Use these INSTEAD of `code-reviewer` when the stack is known:
| Stack | Agent |
| Request | Primary agent | Notes |
| Request | Primary agent | Notes |
| Request | Primary agent | Notes |
| Request | Primary agent | Notes |
| Domain | Agent |
| Request | Primary agent | Notes |
| If the request mentions... | Load |

# Anti-Patterns
- **Don't dispatch implementation directly to a generic agent.** Use `planner` + `tdd-guide` first.
- **Don't load 5+ agents or 5+ skills for one request.** Top 1-3 each.
- **Don't skip the planner for non-trivial work.** Anything touching >1 file needs a plan.
- **Don't use `code-reviewer` for stack-specific code.** Use `{stack}-reviewer`.
- **Don't invoke `build-error-resolver` for specific languages.** The lang-specific resolver is faster and more accurate.
- **Don't load this router for pure Q&A.** The primary agent answers directly.
- **Don't use `prd-agent` for small fixes.** Use `/quick-prd` flow or skip PRD entirely.
- **Don't load every skill.** Pick the top 1-3 by trigger match.
- **Don't load a skill that doesn't match** (e.g. `frontend-patterns` for a deploy request just because "config" is a shared trigger).

# Integration
- `/route <request>` — command-level superset (routes across commands, agents, AND skills)
- `/list-agents <keyword>` — browse the full agent catalog
- `/list-skills` — browse the full skill catalog
- `.opencode/AGENTS_INDEX.md` — auto-generated full index of all agents (count via `node .opencode/bin/counts.js`)
- `.agents/skills/INDEX.md` — auto-generated full index of all skills
- This skill replaced `agent-router` + `skill-router` (merged in pack 1.1 — see CHANGELOG)

## Examples and agent+skill pairing

Viven en el comando `/route` (on-demand): ejemplos de decisión y la tabla de pareos agente+skill.
