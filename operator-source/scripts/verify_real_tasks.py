from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import quote_plus


def resolve_project_root() -> Path:
    current = Path(__file__).resolve()
    candidates = [current.parent, *current.parents, Path.cwd()]
    for candidate in candidates:
        if (candidate / "desktop_operator_core").exists() and (candidate / "desktop_operator_cli").exists():
            return candidate
    raise RuntimeError("Could not locate desktop operator project root.")


PROJECT_ROOT = resolve_project_root()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run desktop operator CLI validation tasks.")
    parser.add_argument("--python", default=sys.executable or "python")
    parser.add_argument("--task", default="observe", choices=["observe", "notepad", "browser", "settings", "media", "chat", "all"])
    parser.add_argument("--text", default="Desktop operator CLI validation: hello, world.")
    parser.add_argument("--query", default="desktop operator cli")
    parser.add_argument("--shortcut-path", default="")
    parser.add_argument("--window-title", default="")
    parser.add_argument("--chat-message", default="Hello from desktop operator CLI validation.")
    parser.add_argument("--chat-toggle-keys", default="")
    parser.add_argument("--chat-open-x-ratio", type=float, default=0.92)
    parser.add_argument("--chat-open-y-ratio", type=float, default=0.05)
    parser.add_argument("--play-x-ratio", type=float, default=-1.0)
    parser.add_argument("--play-y-ratio", type=float, default=-1.0)
    parser.add_argument("--keep-artifacts", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    return parser.parse_args()


def cli_env() -> dict[str, str]:
    env = os.environ.copy()
    current = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = f"{PROJECT_ROOT}{os.pathsep}{current}" if current else str(PROJECT_ROOT)
    return env


def run_cli(python: str, *args: str) -> dict:
    completed = subprocess.run(
        [python, "-m", "desktop_operator_cli", *args],
        cwd=str(PROJECT_ROOT),
        env=cli_env(),
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    stdout = completed.stdout.strip()
    stderr = completed.stderr.strip()
    payload = json.loads(stdout) if stdout else {"ok": False, "summary": "CLI did not return JSON.", "stderr": stderr}
    if completed.returncode != 0:
        raise RuntimeError(f"CLI command failed: {' '.join(args)} :: {json.dumps(payload, ensure_ascii=False)}")
    return payload


def default_notepad_path() -> Path:
    stamp = time.strftime("%Y%m%d_%H%M%S")
    return Path(tempfile.gettempdir()).resolve() / "desktop-operator" / "verify" / f"verify_notepad_{stamp}.txt"


def maybe_dry_run_args(enabled: bool) -> list[str]:
    return ["--dry-run"] if enabled else []


def run_observe(python: str) -> dict:
    return {"observe": run_cli(python, "observe", "--label", "verify_observe")}


def run_notepad(python: str, text: str, dry_run: bool) -> dict:
    save_path = default_notepad_path()
    save_path.parent.mkdir(parents=True, exist_ok=True)
    save_path.write_text("", encoding="utf-8")
    actions = [
        {
            "action": "launch_app",
            "args": {"app": "notepad.exe", "arguments": [str(save_path)], "wait": 1.2},
            "wait_after": 1.0,
        },
        {
            "action": "paste_text",
            "args": {"text": text, "select_all_first": True},
            "wait_after": 0.4,
        },
        {
            "action": "send_keys",
            "args": {"keys": ["ctrl", "s"]},
            "wait_after": 1.0,
        },
    ]
    execution = run_cli(
        python,
        "execute-actions",
        "--label",
        "verify_notepad",
        "--actions-json",
        json.dumps(actions, ensure_ascii=False),
        *maybe_dry_run_args(dry_run),
    )
    observation = run_cli(python, "observe", "--label", "verify_notepad_after", "--window-title-contains", "Notepad")
    saved_text = save_path.read_text(encoding="utf-8", errors="ignore") if save_path.exists() else ""
    return {"execution": execution, "observation": observation, "save_path": str(save_path), "saved_text": saved_text}


def run_browser(python: str, query: str, dry_run: bool) -> dict:
    uri = f"https://www.bing.com/search?q={quote_plus(query)}"
    actions = [{"action": "launch_app", "args": {"uri": uri, "wait": 2.0}, "wait_after": 1.0}]
    execution = run_cli(
        python,
        "execute-actions",
        "--label",
        "verify_browser",
        "--actions-json",
        json.dumps(actions, ensure_ascii=False),
        *maybe_dry_run_args(dry_run),
    )
    observation = run_cli(python, "observe", "--label", "verify_browser_after")
    return {"execution": execution, "observation": observation, "uri": uri}


def run_settings(python: str, dry_run: bool) -> dict:
    execution = run_cli(python, "run-macro", "--macro-id", "open_windows_settings", *maybe_dry_run_args(dry_run))
    observation = run_cli(python, "observe", "--label", "verify_settings_after")
    return {"execution": execution, "observation": observation}


def run_media(
    python: str,
    shortcut_path: str,
    query: str,
    window_title: str,
    play_x_ratio: float,
    play_y_ratio: float,
    dry_run: bool,
) -> dict:
    if not shortcut_path or not window_title:
        raise RuntimeError("media task requires --shortcut-path and --window-title")
    setup_actions = [
        {"action": "launch_app", "args": {"uri": shortcut_path, "wait": 2.0}, "wait_after": 1.0},
        {"action": "focus_window", "target": {"title_contains": window_title}, "wait_after": 0.4},
    ]
    setup = run_cli(
        python,
        "execute-actions",
        "--label",
        "verify_media_setup",
        "--actions-json",
        json.dumps(setup_actions, ensure_ascii=False),
        *maybe_dry_run_args(dry_run),
    )
    search = run_cli(
        python,
        "run-macro",
        "--macro-id",
        "search_box_submit",
        "--inputs-json",
        json.dumps({"text": query}, ensure_ascii=False),
        *maybe_dry_run_args(dry_run),
    )
    playback = None
    if play_x_ratio >= 0.0 and play_y_ratio >= 0.0:
        playback = run_cli(
            python,
            "click-relative",
            "--title-contains",
            window_title,
            "--x-ratio",
            str(play_x_ratio),
            "--y-ratio",
            str(play_y_ratio),
        )
    observation = run_cli(python, "observe", "--label", "verify_media_after", "--window-title-contains", window_title)
    return {"setup": setup, "search": search, "playback": playback, "observation": observation}


def run_chat(
    python: str,
    window_title: str,
    chat_message: str,
    chat_toggle_keys: str,
    chat_open_x_ratio: float,
    chat_open_y_ratio: float,
    dry_run: bool,
) -> dict:
    if not window_title:
        raise RuntimeError("chat task requires --window-title")
    setup_actions = [{"action": "focus_window", "target": {"title_contains": window_title}, "wait_after": 0.4}]
    setup = run_cli(
        python,
        "execute-actions",
        "--label",
        "verify_chat_setup",
        "--actions-json",
        json.dumps(setup_actions, ensure_ascii=False),
        *maybe_dry_run_args(dry_run),
    )
    macro_inputs = (
        {"toggle_keys": chat_toggle_keys}
        if chat_toggle_keys
        else {"window_title_contains": window_title, "x_ratio": chat_open_x_ratio, "y_ratio": chat_open_y_ratio}
    )
    toggle = run_cli(
        python,
        "run-macro",
        "--macro-id",
        "chat_panel_toggle",
        "--inputs-json",
        json.dumps(macro_inputs, ensure_ascii=False),
        *maybe_dry_run_args(dry_run),
    )
    message_actions = [
        {
            "action": "paste_text",
            "args": {"text": chat_message, "press_enter": True},
            "wait_after": 0.8,
        }
    ]
    message = run_cli(
        python,
        "execute-actions",
        "--label",
        "verify_chat_message",
        "--actions-json",
        json.dumps(message_actions, ensure_ascii=False),
        *maybe_dry_run_args(dry_run),
    )
    observation = run_cli(python, "observe", "--label", "verify_chat_after", "--window-title-contains", window_title)
    return {"setup": setup, "toggle": toggle, "message": message, "observation": observation}


def main() -> int:
    args = parse_args()
    summary: dict[str, dict] = {}

    if args.task in {"observe", "all"}:
        summary["observe"] = run_observe(args.python)
    if args.task in {"notepad", "all"}:
        summary["notepad"] = run_notepad(args.python, text=args.text, dry_run=args.dry_run)
    if args.task in {"browser", "all"}:
        summary["browser"] = run_browser(args.python, query=args.query, dry_run=args.dry_run)
    if args.task in {"settings", "all"}:
        summary["settings"] = run_settings(args.python, dry_run=args.dry_run)
    if args.task in {"media", "all"} and args.shortcut_path:
        summary["media"] = run_media(
            args.python,
            shortcut_path=args.shortcut_path,
            query=args.query,
            window_title=args.window_title,
            play_x_ratio=args.play_x_ratio,
            play_y_ratio=args.play_y_ratio,
            dry_run=args.dry_run,
        )
    if args.task in {"chat", "all"} and args.window_title:
        summary["chat"] = run_chat(
            args.python,
            window_title=args.window_title,
            chat_message=args.chat_message,
            chat_toggle_keys=args.chat_toggle_keys,
            chat_open_x_ratio=args.chat_open_x_ratio,
            chat_open_y_ratio=args.chat_open_y_ratio,
            dry_run=args.dry_run,
        )

    if not args.keep_artifacts:
        summary["cleanup"] = run_cli(args.python, "cleanup-artifacts")

    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
