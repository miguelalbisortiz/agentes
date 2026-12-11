---
description: "Activate or deactivate optional MCPs (GitHub, Postgres, etc). Opt-in only — these MCPs are NOT loaded by default. Verifies the required env vars (secrets never land in opencode.json) and patches the config."
agent: build
---

# Setup MCP Command

Activate an optional MCP from `.opencode/mcp.optional.json` and add it to `opencode.json` so opencode loads it on the next boot. Reversible.

## Usage

- `/setup-mcp` — interactive wizard: lists available optionals, asks which to activate, verifies secrets are exported, patches `opencode.json`
- `/setup-mcp --list` — show all available optional MCPs (read-only)
- `/setup-mcp --status` — show which optionals are currently active
- `/setup-mcp activate <name>` — activate a specific one (aborts if a required env var is missing)
- `/setup-mcp disable <name>` — remove from `opencode.json`
- `/setup-mcp --help` — usage

## What this does

1. Reads `.opencode/mcp.optional.json` (template of available opt-in MCPs).
2. For each MCP, the template declares:
   - `package` — npm package to install via `npx -y`
   - `command` — argv to run (supports `${VAR}` interpolation from collected settings)
   - `env` — environment variables; entries marked `secret` must already exist in the environment
3. Checks the secrets are exported (hidden input is not used: secrets never go in the config). If one is missing it aborts before writing anything.
4. Backs up `opencode.json` to `opencode.json.bak.<timestamp>`.
5. Patches the `mcp` block of `opencode.json`: secrets become `{env:VAR}` references that OpenCode resolves at load.
6. Tells the user to restart opencode (`opencode .`) to activate.

## Why opt-in (not loaded by default)

- **Cost** — each MCP costs ~10-30s on first boot (npx download) and burns context tokens on every turn.
- **Secrets** — GitHub PATs and DB connection strings should not be in a portable pack that gets copied to other projects.
- **Security** — active MCPs expand the agent's tool surface. Less is more by default.

The pack ships with 1 MCP always active (`context7`) because it has no secrets and is universally useful. The opt-ins require a user choice to enable.

## Default active MCPs (do not touch via this command)

| Name | Why default |
|------|-------------|
| `context7` | Library docs lookup, no secrets, useful for 90% of tasks |

## Available optional MCPs

The catalog lives in `.opencode/mcp.optional.json`, grouped in its `_meta.categories`.
The authoritative — and always current — list is:

```
node .opencode/bin/setup-mcp.js --list
```

Roughly: code-hosting (`github`, `gitlab`) · data (`postgres`, `filesystem`, `supabase`) · observability (`sentry`) · productivity (`linear`, `notion`, `slack`) · web (`brave-search`, `fetch`) · deploy (`vercel`) · payments (`stripe`) · testing (`playwright`).

No credentials needed: `playwright`, `fetch` and `anydoc`; the hosted remotes (`supabase`, `linear`, `vercel`, `stripe`) sign in with OAuth on first use; the rest read one or more environment variables that you must export before activating.

> This table used to enumerate the catalog by hand and silently went stale.
> Do not re-expand it: `--list` reads the file, so it cannot rot.

## Reversal

To remove an opt-in MCP:

```
/setup-mcp disable <name>
```

or manually delete the entry from `opencode.json > mcp`. Backups of previous versions are kept as `opencode.json.bak.<timestamp>`.

## Examples

### Interactive activation

```
> /setup-mcp

  Optional MCPs available to activate:

  1) github  —  Read GitHub issues, PRs, code search...
  2) postgres  —  SQL against PostgreSQL through DBHub (read-only role recommended)...
  d) disable an active one
  q) quit

  Choice (number / d / q): 1

  Activating MCP: github
  Read GitHub issues, PRs, code search, repo metadata directly from the agent.

  Missing required environment variable(s):
    - GITHUB_PERSONAL_ACCESS_TOKEN

  Export them first so OpenCode inherits them (secrets never go in opencode.json):
    PowerShell:  $env:GITHUB_PERSONAL_ACCESS_TOKEN = "<value>"
    bash/zsh:    export GITHUB_PERSONAL_ACCESS_TOKEN="<value>"

  Nothing was written. Re-run this command in the same terminal.
```

### Quick status

```
> /setup-mcp --status

  === MCP Status ===

  Active MCPs (1):
    • context7  (local)

  Optional MCPs (15):
    [ ]  github
    [ ]  postgres
```

## Behavior Notes

- This command is read-write. It modifies `opencode.json` and reads (never stores) secrets from the environment.
- Secrets are referenced as `{env:VAR}` and resolved by OpenCode at load; the literal value is never written to `opencode.json`.
- `opencode.json` is backed up before any modification.
- The command does NOT auto-restart opencode. The user must do that to apply changes.
- If a required variable is missing, the command aborts before touching `opencode.json`. It never writes a config that would fail at boot.
- Errors are explicit. The script does not silently retry.

## When to Use

- You need to query GitHub (issues, PRs, code search) from the agent.
- You're debugging a production data issue and need live SQL access.
- You want to audit which optional MCPs are active in a project.

## When NOT to Use

- You want to change the always-active MCP (`context7`). Edit `opencode.json` manually.
- You want to add a brand new MCP that isn't in the template. Edit `.opencode/mcp.optional.json` first, then run this command.
- You're unsure whether the MCP needs secrets. Read the template, then decide.

## Security Notes

- GitHub PATs should be fine-grained tokens with the minimum scope required.
- Postgres connection strings should use a **read-only** role. Never point this at a write-privileged database.
- The script does not validate that the secret is correct. It only checks that the variable exists. Restart opencode and try invoking the MCP to verify.
- If a secret leaks (committed to git, pasted in chat), rotate it immediately. There is no secret-revocation mechanism here.
