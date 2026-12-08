---
description: "Configure package manager preference (npm/pnpm/yarn/bun) for the project. Detects from lock file or package.json; no external scripts."
agent: build
---

# Setup Package Manager Command

Configure the preferred package manager for this project.

## Usage

`/setup-pm [npm|pnpm|yarn|bun]`

## Steps

1. Detect current signal (first match wins):
   - `package.json` field `packageManager`
   - lock file: `pnpm-lock.yaml` -> pnpm, `yarn.lock` -> yarn, `bun.lockb`/`bun.lock` -> bun, `package-lock.json` -> npm
   - existing `.opencode/package-manager.json` (if present)
2. If `$ARGUMENTS` names a manager, use it; otherwise report the detected one and ask the user to confirm.
3. Persist by writing `.opencode/package-manager.json` (project-local, no secrets):
   ```json
   { "packageManager": "<name>" }
   ```
   Only write after the user confirms the name in this turn.
4. If `package.json` exists, suggest (do not auto-edit) adding `"packageManager": "<name>@<version>"` for team consistency.
5. Report: detected source, chosen manager, file written (or "not written").

## Notes

- Supported: npm, pnpm, yarn, bun.
- This command does not run installs and does not touch global home config.
