---
name: router
description: Use when a non-Q&A request must be dispatched to a subagent or knowledge skill. Compact dispatch table (triggers -> destination); the routing protocol and anti-patterns live in `router-detail`.
triggers: [build, create, add, implement, fix, refactor, review, audit, test, debug, document, deploy, plan, analyze, verify, crear, agregar, arreglar, revisar, planear, implementar, desplegar, "this project", "me ayudas", "que skill uso", "que agente uso", route, dispatch]
---

# Router

- Route non-Q&A requests needing >1 file read; greetings and single-file lookups go direct.
- Top 1-3 destinations, never 5+; `planner` before implementation, stack-specific reviewer over generic.
- Quota-limited: zero subagents unless the work is unmistakably multi-file.
- Antes de despachar, confirma que el destino existe: el pack se instala con filtro de stack (`.opencode/.stack`) y varios agentes pueden no estar. Si no existe, usa `code-reviewer` o `build-error-resolver`.

| Triggers | Destination |
|---|---|
| "build X" / "add feature" (new work) | `prd-agent` `planner` `code-architect` |
| "plan implementation of X" | `planner` `code-architect` `architect` |
| "design the system" / architecture decision | `code-architect` `architect` `network-architect` |
| "explore how Y works" / map codebase | `code-explorer` `code-architect` |
| "mine specs" / código heredado sin PRD | `spec-miner` `code-explorer` `prd-agent` |
| "generate diagram of the system" | `diagram-generator` `flow-visualizer` |
| "show database ERD" | `diagram-generator` `db-schema-visualizer` |
| "review the PRD" | `prd-reviewer` `planner` |
| "break down X into tasks" | `planner` `task-decomposition` |
| "migrate X to Y" | `migration-planner` `planner` |
| "review / design monorepo (Turborepo, Nx, pnpm)" | `monorepo-architect` `monorepo-patterns` |
| "generate spec for X" (autonomous loop) | `gan-planner` `prd-agent` |
| "implement X" (after PRD/plan) | `build` |
| "build fullstack app" | `fullstack-builder` |
| "create MVP" / "scaffold project" | `fullstack-builder` |
| "add auth" / "login system" | `auth-builder` |
| "integrate payments" / "stripe" | `payment-integrator` |
| "deploy to production" | `devops-deploy` |
| "create mobile app" | `mobile-builder` |
| "integrate API" / "connect service" | `api-integrator` |
| "supabase" / "RLS policy" / "migración SQL" | `supabase-builder` |
| "graphql api" / "apollo server" | `graphql-builder` |
| "realtime" / "chat" / "websockets" | `realtime-builder` |
| "generate tests" / "write tests" | `testing-auto` |
| "migrate framework" / "modernize" | `legacy-modernizer` |
| "fix this build error" | `build-error-resolver` `/build-fix` |
| Language-specific build error | `/react-build` `react-build-resolver` `/go-build` `/rust-build` |
| "implement feature via autonomous loop" | `gan-generator` `gan-evaluator` |
| "review this code" / "code review" | `code-reviewer` |
| "review this PR" | `code-reviewer` |
| "audit report vs PRD" | `report-auditor` |
| "security review" / "is this secure" | `security-reviewer` `security-review` |
| "silent failures" / "error handling review" | `code-reviewer` `error-handling` |
| "review comments / are docs accurate" | `code-reviewer` `doc-updater` |
| "review types / type design" | `code-reviewer` |
| "simplify this code" | `code-reviewer` `refactoring-patterns` |
| "is this accessible" | `a11y-architect` |
| "review SQL / schema" | `database-reviewer` |
| "review ML code" | `mle-reviewer` |
| "review healthcare code" | `healthcare-reviewer` |
| "is this config correct" | `network-config-reviewer` `network-architect` |
| "review Dockerfile / docker-compose" | `docker-reviewer` `docker-patterns` |
| "review CI/CD pipeline" | `ci-cd-reviewer` `github-actions` |
| "review GraphQL schema / resolvers" | `graphql-reviewer` `graphql-builder` |
| TypeScript / JS | `typescript-reviewer` |
| Angular | `angular-reviewer` |
| React / TSX | `react-reviewer` |
| Vue 3 / Nuxt | `vue-reviewer` |
| Svelte 5 / SvelteKit | `svelte-reviewer` |
| Python | `python-reviewer` |
| Go | `go-reviewer` |
| Rust | `rust-reviewer` |
| C++ | `cpp-reviewer` |
| C# | `csharp-reviewer` |
| Java | `java-reviewer` |
| Kotlin / Android | `kotlin-reviewer` |
| Swift / iOS | `swift-reviewer` |
| Flutter / Dart | `flutter-reviewer` |
| PHP | `php-reviewer` |
| F# | `fsharp-reviewer` |
| Django | `django-reviewer` |
| FastAPI | `fastapi-reviewer` |
| HarmonyOS | `harmonyos-app-resolver` |
| Terraform / Pulumi / CFN / Ansible | `iac-reviewer` |
| Kubernetes / Helm / Kustomize | `k8s-reviewer` |
| "write tests for X" / "TDD" | `tdd-guide` `tdd-workflow` |
| "run E2E tests" | `e2e-runner` |
| "improve test coverage" | `tdd-guide` |
| "refactor X" / "clean up" | `refactor-cleaner` `coding-standards` |
| "simplify this code" | `code-reviewer` `refactoring-patterns` |
| "find dead code" | `refactor-cleaner` |
| "remove duplicate Y" | `code-reviewer` |
| "update docs" / "regenerate codemaps" | `doc-updater` |
| "generate user manual" | `manual-writer` |
| "find docs for library X" | `docs-lookup` |
| "generate API docs" (OpenAPI, GraphQL schema, TS types) | `api-docs` `code-explorer` |
| "find existing skill for X" | `find-skills` |
| "run full audit" / "audit everything" | `audit-orchestrator` |
| "audit report against PRD" | `report-auditor` |
| "security audit" | `security-reviewer` `security-review` |
| "check compliance" (GDPR, SOC2, HIPAA) | `compliance-checker` |
| "audit dependencies" | `dependency-audit` |
| "validate API contract" | `api-contract-tester` |
| "check performance budget" | `performance-budget` |
| "check dependency health (audit + outdated + unused)" | `deps-health` `dependency-audit` |
| Network design (enterprise) | `network-architect` |
| Network troubleshooting | `network-troubleshooter` |
| Home / small lab network | `homelab-architect` |
| Performance optimization | `performance-optimizer` |
| Marketing / copy / launch | `marketing-agent` |
| SEO | `seo-specialist` |
| GAN Harness loop | `gan-planner` `gan-generator` `gan-evaluator` |
| Autonomous loop operation | `loop-operator` |
| Harness tuning | `harness-optimizer` |
| "triage my messages" / comms | `chief-of-staff` |
| "fork this for open source" | `opensource-forker` `opensource-sanitizer` `opensource-packager` |
| "sanitize the fork" | `opensource-sanitizer` |
| "package for open source release" | `opensource-packager` |
| "analyze conversation for hooks" | `conversation-analyzer` |
| "what did I learn" / pattern extraction | `learn` |
| "save plan" / "resume plan" / "continue the plan" | `plan-persistence` |
| "checkpoint" / "guarda el avance" / crash recovery | `checkpoint-mode` |
| "extract learnings from this session" | `project-learning` |
| "sync .env.example with real env vars" | `env-sync` `environment-config` |
| JSX, TSX | `frontend-patterns` |
| Express, DI | `backend-patterns` |
| REST, route URL | `api-design` |
| OpenAPI, API spec | `api-contract-tester` |
| JWT, CSRF | `security-review` |
| TDD, RED | `tdd-workflow` |
| error, try/catch | `error-handling` |
| library, API docs | `documentation-lookup` |
| MCP, model-context-protocol | `mcp-server-patterns` |
| commit, PR | `git-workflow` |
| verify, check | `verification-loop` |
| PRD, requirement | `intent-driven-development` |
| task graph, DAG | `task-decomposition` |
| KISS, DRY | `coding-standards` |
| refactor, refactoring | `refactoring-patterns` |
| bug, debugging | `debugging-patterns` |
| log, logger | `observability` |
| terse, brief | `caveman` |
| pack, where do PRDs go | `pack-reference` |
| npm, CVE | `dependency-audit` |
| diagram, flow | `flow-visualizer` |
| schema, ERD | `db-schema-visualizer` |
| manual, usuario | `user-manual-generator` |
| LCP, FID | `performance-budget` |
| GDPR, SOC2 | `compliance-checker` |
| stripe, payment | `stripe-integration` |
| clerk, authentication | `clerk-auth` |
| supabase, postgres | `supabase-patterns` |
| firebase, firestore | `firebase-patterns` |
| docker, dockerfile | `docker-patterns` |
| github-actions, ci-cd | `github-actions` |
| vercel, deployment | `vercel-deploy` |
| railway, deployment | `railway-deploy` |
| turso, libsql | `turso-libsql` |
| drizzle, orm | `drizzle-patterns` |
| i18n, locale | `i18n-sync` |
| DESIGN.md, UI audit | `design-system` |
| hexagonal, ports and adapters | `hexagonal-architecture` |
| ADR, docs/adr | `architecture-decision-records` |
| onboarding, unfamiliar codebase | `codebase-onboarding` |
| "find a skill", "is there a skill for" | `find-skills` |
| kubernetes, k8s | `kubernetes-specialist` |
| queue, event-driven | `message-queue-patterns` |
| microservices, circuit breaker | `microservices-patterns` |
| CDN, HTTP cache | `caching-patterns` |
| database migration, schema change | `database-migrations` |
| postgres, postgresql | `postgresql-optimization` |
| python async, asyncio | `python-async-patterns` |
| monorepo, turborepo | `monorepo-patterns` |
| feature flag, A/B test | `feature-flags` |
| typescript advanced, zod | `typescript-advanced-patterns` |
| ripgrep, rg | `file-search` |
| dev/staging/prod settings, CI variables | `environment-config` |
| AAA pattern, e2e playwright | `testing-patterns` |
| skill quality, skill audit | `skill-optimizer` |
| STRIDE, DFD | `threat-modeling` |
| LLM, AI feature | `llm-app-patterns` |
| infra/cloud/network topology, standalone HTML diagram | `archify` |
| checkpoint, guarda el avance | `checkpoint-mode` |
| save plan, resume plan, plans on disk | `plan-persistence` |
| extract learnings, LEARNING.md | `project-learning` |
| router detail, routing protocol | `router-detail` |
