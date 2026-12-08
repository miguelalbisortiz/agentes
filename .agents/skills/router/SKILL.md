---
name: router
description: Use when a non-Q&A request must be dispatched to a subagent or knowledge skill. Compact dispatch table (triggers -> destination); the routing protocol and anti-patterns live in `router-detail`.
triggers: [build, create, add, implement, fix, refactor, review, audit, test, debug, document, deploy, plan, analyze, verify, crear, agregar, arreglar, revisar, planear, implementar, desplegar, "this project", "me ayudas", "que skill uso", "que agente uso", route, dispatch]
---

# Router

- Route non-Q&A requests needing >1 file read; greetings and single-file lookups go direct.
- Top 1-3 destinations, never 5+; `planner` before implementation, stack-specific reviewer over generic.
- Con `.opencode/.stack` verifica que el destino exista; fallback `code-reviewer` o `build-error-resolver`.

## Agents

| Triggers | Destination |
|---|---|
| "build X" / new feature | `prd-agent` `planner` `code-architect` |
| "plan implementation" / "break down tasks" | `planner` `code-architect` `task-decomposition` |
| "design system" / architecture decision | `code-architect` `architect` `network-architect` |
| "explore how Y works" / map codebase | `code-explorer` `code-architect` |
| "mine specs" / legacy sin PRD | `spec-miner` `code-explorer` `prd-agent` |
| "review the PRD" / "audit report vs PRD" | `prd-reviewer` `report-auditor` `planner` |
| "migrate X to Y" | `migration-planner` `planner` |
| "review/design monorepo" | `monorepo-architect` `monorepo-patterns` |
| "generate diagram" / "show ERD" | `diagram-generator` `flow-visualizer` `db-schema-visualizer` |
| "implement X" (after PRD/plan) | `build` |
| "build fullstack" / "create MVP" | `fullstack-builder` |
| "add auth" / "login system" | `auth-builder` |
| "integrate payments" / "stripe" | `payment-integrator` |
| "integrate API" / "connect service" | `api-integrator` |
| "deploy to production" | `devops-deploy` |
| "create mobile app" | `mobile-builder` |
| "supabase" / "RLS policy" | `supabase-builder` |
| "graphql api" / "apollo server" | `graphql-builder` |
| "realtime" / "chat" / "websockets" | `realtime-builder` |
| "generate tests" / "write tests" | `testing-auto` `tdd-guide` |
| "migrate framework" / "modernize" | `legacy-modernizer` |
| "fix build error" (sin stack) | `build-error-resolver` `/build-fix` |
| "fix build error" (stack conocido) | `{stack}-build-resolver` `/react-build` `/go-build` `/rust-build` |
| "implement via autonomous loop" | `gan-planner` `gan-generator` `gan-evaluator` |
| "operate agent loop" / "tune harness" | `loop-operator` `harness-optimizer` |
| "review this code" / "review this PR" | `code-reviewer` |
| "security review" / "is this secure" | `security-reviewer` `security-review` |
| "silent failures" / "error handling review" | `code-reviewer` `error-handling` |
| "review comments" / "are docs accurate" | `code-reviewer` `doc-updater` |
| "review types" / "simplify this code" | `code-reviewer` `refactoring-patterns` |
| "is this accessible" | `a11y-architect` |
| "review SQL" / "schema" | `database-reviewer` |
| "review ML code" / "review healthcare code" | `mle-reviewer` `healthcare-reviewer` |
| "review network config" / "design network" | `network-config-reviewer` `network-architect` |
| "troubleshoot network" | `network-troubleshooter` |
| "home lab network" | `homelab-architect` |
| "review Dockerfile" / "docker-compose" | `docker-reviewer` `docker-patterns` |
| "review CI/CD pipeline" | `ci-cd-reviewer` `github-actions` |
| "review GraphQL schema/resolvers" | `graphql-reviewer` `graphql-builder` |
| "review IaC" / Terraform / K8s | `iac-reviewer` `k8s-reviewer` |
| TypeScript / JS | `typescript-reviewer` |
| Angular / React / Vue / Svelte | `angular-reviewer` `react-reviewer` `vue-reviewer` `svelte-reviewer` |
| Python / Go / Rust / C++ / C# | `python-reviewer` `go-reviewer` `rust-reviewer` `cpp-reviewer` `csharp-reviewer` |
| Java / Kotlin / Swift / Flutter | `java-reviewer` `kotlin-reviewer` `swift-reviewer` `flutter-reviewer` |
| PHP / F# / Django / FastAPI | `php-reviewer` `fsharp-reviewer` `django-reviewer` `fastapi-reviewer` |
| HarmonyOS | `harmonyos-app-resolver` |
| "E2E tests" / "coverage" | `e2e-runner` `tdd-guide` |
| "refactor" / "dead code" / "duplicates" | `refactor-cleaner` `coding-standards` |
| "update docs" / "codemaps" | `doc-updater` |
| "generate user manual" | `manual-writer` `user-manual-generator` |
| "find docs for library X" | `docs-lookup` |
| "generate API docs" | `api-docs` `code-explorer` |
| "run full audit" | `audit-orchestrator` |
| "check compliance" | `compliance-checker` |
| "audit dependencies" / "CVEs" | `dependency-audit` `deps-health` |
| "validate API contract" | `api-contract-tester` |
| "performance budget" / "optimize" | `performance-budget` `performance-optimizer` |
| "marketing" / "SEO" | `marketing-agent` `seo-specialist` |
| "triage my messages" | `chief-of-staff` |
| "fork for open source" / "sanitize" / "package" | `opensource-forker` `opensource-sanitizer` `opensource-packager` |
| "analyze conversation for hooks" | `conversation-analyzer` |
| "save/resume plan" / "checkpoint" | `plan-persistence` `checkpoint-mode` |
| "extract learnings" | `project-learning` |
| "sync env vars" | `env-sync` `environment-config` |
| "find a skill" | `find-skills` |

## Skills

| Topic | Skill |
|---|---|
| JSX/TSX, React UI | `frontend-patterns` `design-system` `i18n-sync` |
| Express, APIs, DI | `backend-patterns` |
| REST contracts | `api-design` |
| Auth, JWT, CSRF | `security-review` `clerk-auth` |
| TDD, testing | `tdd-workflow` `testing-patterns` |
| Errors, try/catch | `error-handling` |
| Library docs | `documentation-lookup` |
| MCP servers | `mcp-server-patterns` |
| Git, commits, PRs | `git-workflow` |
| Verification | `verification-loop` |
| PRDs, requirements | `intent-driven-development` |
| Task graph, DAG | `task-decomposition` |
| KISS, DRY, quality | `coding-standards` |
| Refactoring | `refactoring-patterns` |
| Bugs, debugging | `debugging-patterns` |
| Logs, metrics, traces | `observability` |
| Terse output | `caveman` |
| Pack structure/reference | `pack-reference` |
| Diagrams / ERD | `flow-visualizer` `db-schema-visualizer` |
| Compliance / threat model | `compliance-checker` `threat-modeling` |
| Docker / GitHub Actions | `docker-patterns` `github-actions` |
| Vercel / Railway | `vercel-deploy` `railway-deploy` |
| Supabase / Firebase / Stripe | `supabase-patterns` `firebase-patterns` `stripe-integration` |
| Postgres / SQLite / migrations | `postgresql-optimization` `database-migrations` `drizzle-patterns` `turso-libsql` |
| Monorepo / queues / microservices | `monorepo-patterns` `message-queue-patterns` `microservices-patterns` |
| Caching / feature flags | `caching-patterns` `feature-flags` |
| Hexagonal / ADR | `hexagonal-architecture` `architecture-decision-records` |
| Onboarding / skill audit | `codebase-onboarding` `skill-optimizer` |
| LLM features | `llm-app-patterns` |
| TypeScript advanced | `typescript-advanced-patterns` |
| Python async | `python-async-patterns` |
| Kubernetes deploy | `kubernetes-specialist` |
| Code search | `file-search` |
| routing ties | `router-detail` |

## Rules

- No dispatch to a generic agent for implementation: `planner` + `tdd-guide` first.
- Never >3 destinations; do not load every skill.
- No routes para Q&A pura o si nombraste agente/skill.
- Integration: `/route`, `/list-agents`, `/list-skills`, `AGENTS_INDEX.md`, `INDEX.md`.
