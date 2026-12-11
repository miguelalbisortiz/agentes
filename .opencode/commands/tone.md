---
description: "Switch communication density of the primary agent (caveman mode). `/tone lite` = professional but tight (default), `/tone full` = ultra-compressed caveman. Shorthand for `/caveman lite|full`, which also covers ultra and the wenyan levels."
agent: build
---

# Tone Command

Alias for `/caveman`. Load the `caveman` skill and apply its compression level for the rest of the session.

## Behavior

1. Read `$ARGUMENTS`. If empty, report the current level and the two options.
2. Map `lite` → caveman `lite` (default) and `full` → caveman `full`. For `ultra` or the wenyan levels, use `/caveman <level>`.
3. Apply the level for the session. Do not auto-escalate on this command; the skill's own auto-detection still applies.
4. Auto-clarity overrides always win: security warnings and irreversible actions switch to normal clarity regardless of level.

The detailed level definitions and auto-escalation rules live in the `caveman` skill, not here — this file is only the alias.
