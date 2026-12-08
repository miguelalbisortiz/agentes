---
description: "Run a deterministic repository harness audit and return a prioritized scorecard. Use pre-commit or pre-release as a health check."
agent: build
---

# Harness Audit Command

Run a deterministic repository harness audit using the pack's real validators (no ad-hoc scoring).

## Usage

`/harness-audit [--json]`

- default: human-readable summary
- `--json`: include raw JSON from counts where useful

## Deterministic checks (source of truth)

Run these from the repo root and report PASS/FAIL with the exact command output summary:

```bash
node .opencode/bin/validate-frontmatter.js
node .opencode/bin/lint-docs.js
node .opencode/bin/counts.js --check
node .opencode/bin/wiring-test.js
node .opencode/bin/smoke-test.js
node .opencode/bin/scan-secrets.js
node .opencode/bin/eval-static.js
```

## Scorecard (report)

Report a simple scorecard:
- Frontmatter: PASS/FAIL (validate-frontmatter)
- Docs lint (R1-R7): PASS/FAIL (lint-docs)
- Counts drift: PASS/FAIL (counts --check)
- Wiring: PASS/FAIL (wiring-test)
- Smoke: PASS/FAIL (smoke-test)
- Secrets: PASS/FAIL (scan-secrets)
- Eval static: PASS/FAIL (eval-static)

Overall = number of PASS categories / 7.

## Output format

1. Overall score (`N/7 PASS`).
2. Failing categories with the exact failing lines/paths.
3. Top 3 actions (smallest fixes first), citing file paths.

## Rules

- Use script output directly; do not invent checks or scores.
- Do not write files. This command is read-only/reporting.
- If a script is missing, report it as FAIL with the missing path.

## Arguments

$ARGUMENTS:
- `--json` (optional)
