# Compatibility

This skill is written for shell-capable agents that can:

- run local Python or PowerShell commands
- read UTF-8 JSON from stdout
- inspect screenshot file paths returned by the CLI
- follow an iterative observe-plan-act-verify loop

## Expected agent behavior

- Keep reasoning in the agent.
- Keep desktop execution in the local CLI runtime.
- Prefer one command or one small batch before observing again.

## Typical client differences

- Some agents are better at planning one step at a time.
- Some agents can safely batch a few primitive actions through `execute-actions`.
- Some agents render image artifacts directly; others need the absolute file path surfaced in text.
- Some agents can read large JSON payloads comfortably; others work better with smaller, single-purpose commands.

These differences stay in the agent behavior layer. The runtime and command surface stay the same.
