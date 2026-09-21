# Shell-Agent Setup

Use this file when the current agent can execute local shell commands but does not have a structured local tool protocol.

## Minimum assumptions

The agent must be able to:

- run local commands
- read UTF-8 JSON from stdout
- inspect absolute screenshot file paths returned by `observe`

## Project root rule

Use the folder that directly contains:

- `desktop_operator_core`
- `desktop_operator_cli`

If this repository was cloned straight into a skills directory, that clone root is usually the project root.

## Runtime bootstrap

Run:

```powershell
.\scripts\setup_runtime.ps1
```

Then validate the CLI:

```powershell
python -m desktop_operator_cli observe
```

## Recommended command pattern

Use this loop:

1. `python -m desktop_operator_cli observe`
2. inspect screenshot path + JSON payload
3. run one next-step command
4. re-run `observe` or `validate-state`
5. after success, run `cleanup-artifacts`

## OpenClaw-style usage

For agents like OpenClaw, prefer:

- one command per reasoning step
- CLI JSON over ad-hoc text parsing
- `click-relative` before `click-absolute`
- `paste-text` for non-English text
- `run-macro` for repeated flows

Avoid:

- batching many blind actions without a fresh `observe`
- relying on unstated window focus
- stacking retries without checking screenshot evidence
