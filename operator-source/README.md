<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:1E3A5F,50:4C1D95,100:7F1D1D&height=200&section=header&text=CUA%20Desktop%20Operator%20CLI%20Skill&fontSize=34&fontColor=ffffff&animation=fadeIn&fontAlignY=40&desc=Windows-first%20%C2%B7%20CLI-native%20%C2%B7%20Agent-neutral&descAlignY=58&descSize=18" width="100%"/>

<br/>

[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=16&duration=3000&pause=800&color=7C3AED&center=true&vCenter=true&width=720&lines=One+execution+layer.+Any+shell-capable+agent.;No+extra+protocol+bridge.+No+cloud+planner.;OpenClaw+%C2%B7+Codex+%C2%B7+Claude+Code+%C2%B7+Cursor)](https://github.com/Marways7/cua_desktop_operator_cli_skill)

<br/>

![Visitor counter](https://count.getloli.com/@cua_desktop_operator_cli_skill?name=cua_desktop_operator_cli_skill&theme=moebooru&padding=7&offset=0&align=top&scale=1&pixelated=1&darkmode=auto)

<br/>

[![Windows](https://img.shields.io/badge/Windows-10%2B-0078D4?style=for-the-badge&logo=windows&logoColor=white)](#)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](#)
[![CLI JSON](https://img.shields.io/badge/CLI-JSON%20stdout-111827?style=for-the-badge)](#)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blueviolet?style=for-the-badge&logo=gnu&logoColor=white)](./LICENSE)
[![Agent Neutral](https://img.shields.io/badge/Agent-Neutral-0F766E?style=for-the-badge)](#)

<br/>

<p>
  <a href="./README.md"><img alt="English" src="https://img.shields.io/badge/English-2563EB?style=for-the-badge&labelColor=1E3A5F"></a>
  <a href="./README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-16A34A?style=for-the-badge&labelColor=14532D"></a>
  <a href="./README.zh-Hant.md"><img alt="繁體中文" src="https://img.shields.io/badge/%E7%B9%81%E9%AB%94%E4%B8%AD%E6%96%87-0D9488?style=for-the-badge&labelColor=134E4A"></a>
  <a href="./README.ja.md"><img alt="日本語" src="https://img.shields.io/badge/%E6%97%A5%E6%9C%AC%E8%AA%9E-DC2626?style=for-the-badge&labelColor=7F1D1D"></a>
  <a href="./README.ko.md"><img alt="한국어" src="https://img.shields.io/badge/%ED%95%9C%EA%B5%AD%EC%96%B4-7C3AED?style=for-the-badge&labelColor=4C1D95"></a>
</p>

</div>

---

## What Is This?

`CUA Desktop Operator CLI Skill` is a standalone, clone-ready Windows desktop operation skill for AI agents that can execute local shell commands.

The repository root is the skill package. Clone it into a local skills or tools folder, point the agent at `SKILL.md`, and drive the desktop through `python -m desktop_operator_cli ...`.

```text
agent (OpenClaw / Codex / Claude Code / Cursor / ...)
    └─► local shell command execution
            └─► desktop_operator_cli
                    └─► desktop_operator_core
                            └─► Windows Desktop
```

---

## Why This Exists

Desktop-agent stacks often assume either brittle scripts or a custom runtime integration layer. This repository targets the missing middle:

- the agent can run local commands
- the agent can read JSON
- the agent can inspect screenshot paths
- the user still wants a disciplined observe → plan → act → verify loop

That is exactly what `desktop_operator_cli` provides.

---

## Key Capabilities

- Launch applications, focus windows, and click at absolute or relative coordinates
- Send hotkeys, type text, paste multilingual text, scroll, and wait
- Capture screenshots, window crops, visible-window inventories, and structured state JSON
- Use bounded UI Automation queries and actions when accessibility metadata is available
- Reuse built-in macros for search, chat panel toggles, media control, browser navigation, and settings
- Operate entirely through CLI JSON without any extra protocol bridge

---

## Architecture

```mermaid
flowchart TB
    A["AI Agent"] -->|"local shell commands"| B["desktop_operator_cli"]
    B --> C["desktop_operator_core"]
    C --> D["Windows Desktop"]
```

| Layer | Role |
|---|---|
| **Skill layer** | Tells the agent when and how to use this skill |
| **CLI layer** | Exposes a stable command surface and UTF-8 JSON stdout |
| **Runtime layer** | Performs desktop actions, screenshots, UIA, macros, and artifact management |

---

## Repository Layout

```text
cua_desktop_operator_cli_skill/
├── SKILL.md
├── README*.md
├── LICENSE
├── SECURITY.md
├── requirements.txt
├── agents/
├── references/
│   ├── cli-command-catalog.md
│   ├── shell-agent-setup.md
│   ├── compatibility.md
│   ├── interaction-patterns.md
│   ├── macro-catalog.md
│   └── failure-recovery.md
├── scripts/
│   ├── setup_runtime.ps1
│   ├── run_cli_command.ps1
│   ├── verify_real_tasks.ps1
│   └── verify_real_tasks.py
├── desktop_operator_core/
└── desktop_operator_cli/
```

---

## Quick Start

Recommended models: this skill works with any shell-capable agent, but the best results usually come from frontier models with stronger computer-use and tool-use performance, such as OpenAI GPT-5.4 and the latest Claude Opus model available in your client.

### Step 1 — Clone into a local skill-accessible folder

```powershell
# For Codex / Claude Code / Cursor
git clone https://github.com/Marways7/cua_desktop_operator_cli_skill "$HOME\.codex\skills\cua_desktop_operator_cli_skill"

# For OpenClaw or any shell-native agent
git clone https://github.com/Marways7/cua_desktop_operator_cli_skill "<your local skills or tools folder>"
```

### Step 2 — Install dependencies

```powershell
cd cua_desktop_operator_cli_skill
.\scripts\setup_runtime.ps1
```

### Step 3 — Validate the CLI path

```powershell
python -m desktop_operator_cli observe
```

### Step 4 — Point the agent at `SKILL.md`

The agent should read the root `SKILL.md`, then use the CLI commands described there.

No extra protocol wiring is required.

---

## CLI Command Reference

Core commands:

- `observe`
- `find-window`
- `focus-window`
- `click-relative`
- `paste-text`
- `run-macro`
- `validate-state`
- `cleanup-artifacts`

Advanced commands:

- `execute-actions`
- `uia-query`
- `uia-click`
- `uia-type`

Full descriptions: [`references/cli-command-catalog.md`](./references/cli-command-catalog.md)

---

## Design Principles

| Principle | Meaning |
|---|---|
| **Observation first** | Look before acting, and validate after mutating steps |
| **Shell-native interface** | Agents call local commands and receive structured JSON |
| **Local execution only** | No cloud planner, no remote executor |
| **Small reversible steps** | Prefer short command sequences over blind batching |
| **Macro when stable** | Reuse macros for repeated flows instead of re-planning them every time |

---

## Recommended Workflow for Agents

1. Run `observe`.
2. Inspect screenshot path, active window, visible windows, and state JSON.
3. Narrow the target with `find-window` or `focus-window`.
4. Prefer `run-macro`, `click-relative`, or `uia-*` over fragile absolute clicks.
5. Validate with `observe` or `validate-state`.
6. After success, run `cleanup-artifacts` unless the user wants traces preserved.

---

## Artifact Management

Artifacts are stored outside the repository in a task-scoped local runtime folder.

Typical artifacts include:

- full screenshots
- target-window crops
- state JSON payloads
- execution logs
- failure screenshots

After a successful task, clean them with:

```powershell
python -m desktop_operator_cli cleanup-artifacts
```

---

## Validation

Run:

```powershell
.\scripts\verify_real_tasks.ps1 --task observe
```

Available validation targets:

| Target | What it tests |
|---|---|
| `observe` | Screenshot capture and window detection |
| `notepad` | Launch, type, save in Notepad |
| `browser` | Browser launch and navigation |
| `settings` | Open Windows Settings via macro |
| `media` | Media search/play flow via CLI + macros |
| `chat` | Chat panel toggle and message send |
| `all` | Run all supported targets in sequence |

To keep artifacts for inspection after validation:

```powershell
.\scripts\verify_real_tasks.ps1 --task all --keep-artifacts
```

---

## Acknowledgements

We are grateful to the open-source community and the researchers whose work informed this repository. Special thanks to:

- **[microsoft/cua_skill](https://github.com/microsoft/cua_skill)** — for shaping reusable Computer Use Agent skill packaging ideas.
- **[bytedance/UI-TARS-desktop](https://github.com/bytedance/UI-TARS-desktop)** — for influencing observation-first desktop agent interaction patterns.

---

## License

This project is distributed under the [GNU Affero General Public License v3.0](./LICENSE).

AGPL is used here so that redistributed or hosted modified versions remain open under the same license.

Copyright (C) 2026 Marways7 and contributors.

---

## Star History

If this project helps you, please consider giving it a star on GitHub.

[![Star History Chart](https://api.star-history.com/svg?repos=Marways7/cua_desktop_operator_cli_skill&type=Date)](https://star-history.com/#Marways7/cua_desktop_operator_cli_skill&Date)

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:7F1D1D,50:4C1D95,100:1E3A5F&height=120&section=footer" width="100%"/>