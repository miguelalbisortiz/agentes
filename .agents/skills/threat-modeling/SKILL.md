---
name: threat-modeling
description: Use when designing a feature, service or integration and you need to find what can go wrong before code exists - STRIDE over a data-flow diagram, trust boundaries, ranked threats with mitigations and a verification hook per threat. Triggers on threat model, STRIDE, DFD, attack surface, security design review, data flow.
triggers: [threat model, threat modeling, STRIDE, DFD, data flow diagram, attack surface, trust boundary, security design, security review, design review, riesgo de seguridad, modelo de amenazas, superficie de ataque, límite de confianza]
origin: starter-pack
---

# Threat Modeling

Find the design flaws that code review cannot see, **before** the code exists, in 30–60 minutes and with a bounded artifact.

## When to Activate

- Designing a feature that touches auth, money, PII, files, third parties, multi-tenancy or an LLM
- Adding a new trust boundary: public endpoint, webhook receiver, upload, admin panel, background worker, external API
- A `/prd` exists and the next step is `/spec-lint` or `/plan` (this skill sits between them)
- Before a security review of a design doc, architecture proposal or ADR
- After a `/change-request` that moves data or adds a caller

Not for: pure Q&A, one-line fixes, or a repo with no users/data. A threat model with nothing to protect is a ceremony.

## Core Principle

**A threat model is a short list of decisions, not a document.** Each threat must name the element it attacks, the boundary it crosses, and the test or gate that proves the mitigation exists. A threat you cannot verify is a wish; a threat with no element is a horror story.

Two rules keep it honest:

1. **Scope first.** One flow, one feature, one diagram. A "whole company" model is unreadable and therefore unused.
2. **Every threat ends in one of four states**: eliminated (design change), mitigated (control + verification), transferred (contract/vendor), or accepted (written, with owner and date). "Pending" is not a state.

## Workflow

### 1. Scope (5 min)

Write three lines at the top of the artifact:

- **What**: the flow being modeled, in one sentence.
- **Assets**: what an attacker wants here (session token, card data, tenant data, compute, reputation).
- **Out of scope**: what you are explicitly not modeling today, so the gap is visible.

### 2. Draw the DFD (10 min)

Five element types, nothing else:

| Element | Draw as | Example |
|---|---|---|
| External entity | rectangle | browser, mobile app, partner API, admin |
| Process | circle | API handler, worker, Lambda |
| Data store | open rectangle | Postgres, S3 bucket, Redis, queue |
| Data flow | numbered arrow | `F1: login credentials → API` |
| Trust boundary | dashed line | internet ↔ VPC, service ↔ service, tenant ↔ tenant |

Rules: number every flow, label protocols where it matters (`HTTPS`, `SQL`, `S3 presigned`), and draw the boundary **between** elements, never through one. Cap the diagram at ~15 elements: past that, split it into two models.

### 3. Apply STRIDE (15 min)

STRIDE maps threats to the property that fails. Apply it per element and per boundary crossing, not once to the whole diagram.

| Threat | Property violated | Ask on | Typical example |
|---|---|---|---|
| **S**poofing | Authentication | external entities, flows, processes | forged JWT, spoofed webhook, replayed session |
| **T**ampering | Integrity | data stores, flows | client-sent price, unsigned payload, mutable audit log |
| **R**epudiation | Non-repudiation | processes, stores | action with no attributable actor or timestamp |
| **I**nformation disclosure | Confidentiality | stores, flows, logs | tenant A reads tenant B, PII in logs, verbose errors |
| **D**enial of service | Availability | processes, flows | unbounded query, expensive LLM call per request, retry storm |
| **E**levation of privilege | Authorization | processes, boundaries | user reaches admin route, IDOR, tool call beyond role |

Not every cell applies: a data store does not spoof. Skipping a cell is fine — **skipping the question is not**.

### 4. Rank (5 min)

Score `likelihood × impact`, each 1–5, and sort. Keep the top 10; the rest goes to an "accepted/monitor" list with a date. Do not use CVSS here: you are comparing design risks, not scoring a CVE.

### 5. Decide the mitigation and its verification (10 min)

Each threat gets **one** mitigation and **one** verification hook:

| State | Means | Verification hook |
|---|---|---|
| Eliminated | the element is gone (no upload, no shared DB) | the element is absent from the design |
| Mitigated | a control is added | a test, a gate or a runtime assertion that fails if the control is removed |
| Transferred | vendor/contract owns it | clause reference + what is still ours |
| Accepted | we live with it | owner, date, and the signal that would reopen it |

The verification column is what makes this skill different from a checklist. "Use parameterized queries" is not a mitigation; "`tests/security/idor.spec.ts` proves tenant B gets 404 on tenant A's id" is.

### 6. Feed the spec, not the backlog

Turn the top threats into **measurable acceptance criteria** in the PRD before `/spec-lint`, so the gate can check them:

```
AC-07 (T-03, Elevation): un usuario autenticado del tenant B que pide /invoices/{id} del tenant A recibe 404, y el intento queda en el audit log con actor, tenant y timestamp.
```

That sentence survives `/spec-lint` (it is observable) and becomes a test in `/verify`. A threat that never reaches an AC is a threat that never gets built.

## Artifact Template

`docs/security/threat-models/{YYYY-MM-DD_HHMM}-{slug}.threat-model.md`

```markdown
# Threat model — {feature}
Scope: {one sentence} · Assets: {…} · Out of scope: {…}

## DFD
```mermaid
flowchart LR
  U[Browser] -->|F1 HTTPS| API((API))
  API -->|F2 SQL| DB[(Postgres)]
  API -->|F3| EXT[Partner API]
```
Boundaries: B1 internet↔service (F1), B2 service↔data (F2)

## Threats
| ID | Element | STRIDE | Scenario | L | I | Score | Mitigation | Verification | State |
|----|---------|--------|----------|---|---|-------|------------|--------------|-------|
| T-01 | F1/F2 | E | IDOR on invoice id | 4 | 5 | 20 | tenant-scoped query | tests/security/idor.spec.ts | mitigated |
```

## Rules

- One scope, one diagram, ≤15 elements, ≤10 ranked threats.
- Every threat names an element and a flow or boundary; "the app could be hacked" is not a threat.
- Every mitigation has a verification hook: test, gate, runtime assertion or explicit acceptance.
- Model the **paths you wrote**, including retries, webhooks, workers and admin tools — attackers use the same code you forgot.
- Re-run the model on `/change-request` when data moves, a caller is added or a boundary is crossed. Dated models are cheap; stale ones lie.
- Ask for authorization and data classification from the PRD instead of inventing them; if the PRD does not say, that is a finding.

## Surfaces Worth Checking Every Time

- **Auth flows**: session fixation, token in URL, refresh without rotation, logout that does not revoke.
- **API/multi-tenant**: IDOR, missing ownership filter, mass assignment, tenant id from the client.
- **Uploads/files**: content-type trust, path traversal, presigned URL scope and expiry, image parsing.
- **Queues/workers**: unauthenticated message injection, replay without idempotency, DLQ containing PII.
- **Third parties/webhooks**: signature verification, replay window, SSRF from a user-supplied URL.
- **LLM features**: prompt injection from retrieved documents, tool calls beyond the user's role, data exfiltration in outputs (see `llm-app-patterns`).
- **Logs/errors**: secrets and PII in traces, stack traces to the client, verbose 500s.
- **CI/CD and admin**: long-lived tokens, unrestricted deploy keys, admin route reachable from the public host.

## Anti-Patterns

- **Threat model as a launch checklist** — run at design time; at launch it can only block, not improve.
- **Unbounded scope** — 60 elements, 4 pages, nobody reads it, threats stay unmitigated.
- **Threats without elements** — a list of scary words that cannot be traced to a control.
- **Mitigations without verification** — "we validate input" with no test proves nothing at the next refactor.
- **Copy-pasted OWASP list** — generic items hide the two real flaws in this flow.
- **Scoring theatre** — a DREAD average to two decimals instead of a ranked top 10.
- **Public-docs disclosure** — storing the model in a public repo with live endpoints and named weaknesses; keep it internal or redact.
- **One model forever** — the design changed twice and the model still describes the old flow.

## Output Format

Report: **scope and assets**, **DFD** (mermaid) with numbered flows and boundaries, **threat table** (ID, element, STRIDE, scenario, L×I, mitigation, verification, state), **top 3 by score with the AC each one adds**, **accepted risks with owner and date**, and **what the model does not cover**.

## Integration

- `security-review` — the code-level half; this skill is the design-level half.
- `compliance-checker` — data classification, retention and consent that the model assumes.
- `api-design` — auth model, error contract, rate limits that mitigate Spoofing and DoS.
- `llm-app-patterns` — injection surface of retrieved content and tool authorization.
- `message-queue-patterns` — idempotency and replay windows for async flows.
- `observability` — audit log and trace fields that make Repudiation mitigable.
- `architecture-decision-records` — record a design change made to eliminate a threat.
- `feature-flags` — ship a mitigation off and turn it on after the test proves it.

## Quick Example

Scope: "Invoice download for authenticated users". Assets: invoice PDFs of other tenants.

| ID | Element | STRIDE | Scenario | L | I | Mitigation | Verification |
|----|---------|--------|----------|---|---|---|------------|
| T-01 | F3 API→S3 | I | presigned URL of another tenant, no ownership check | 4 | 5 | check ownership before signing; scope key to tenant | `idor.spec.ts`: 404 for foreign id |
| T-02 | F1 | E | session cookie replayed after logout | 3 | 4 | rotate session id on login, revoke on logout | `logout.spec.ts`: old cookie → 401 |
| T-03 | Process | D | PDF render on every request | 3 | 2 | cache by invoice version, cap concurrency | load test: p95 < 300 ms, no queue growth |

Resulting AC: `AC-07 (T-01): el usuario del tenant B recibe 404 al pedir el invoice del tenant A y el intento queda auditado.` That AC goes into the PRD before `/spec-lint`.
