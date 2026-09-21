from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from desktop_operator_core import DesktopRuntime  # noqa: E402


def _runtime() -> DesktopRuntime:
    return DesktopRuntime()


def _json_dump(payload: dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False, indent=2)


def _emit(payload: dict[str, Any], *, exit_code: int = 0) -> int:
    sys.stdout.write(_json_dump(payload))
    sys.stdout.write("\n")
    return exit_code


def _fatal(command: str, exc: Exception) -> dict[str, Any]:
    return {
        "ok": False,
        "command": command,
        "summary": f"Command '{command}' failed before a runtime result was produced.",
        "error": {
            "kind": exc.__class__.__name__,
            "message": str(exc),
            "suggestion": "Check the command arguments, JSON payload, and desktop state before retrying.",
        },
    }


def _model_dump(value: Any) -> dict[str, Any]:
    return value.model_dump() if hasattr(value, "model_dump") else value


def _parse_key_list(values: list[str] | None) -> list[str]:
    if not values:
        return []
    if len(values) == 1:
        raw = values[0].strip()
        if not raw:
            return []
        if raw.startswith("["):
            parsed = json.loads(raw)
            if not isinstance(parsed, list):
                raise ValueError("keys JSON must decode to a list")
            return [str(item) for item in parsed]
        if "+" in raw:
            return [part.strip() for part in raw.split("+") if part.strip()]
        if "," in raw:
            return [part.strip() for part in raw.split(",") if part.strip()]
    return [item.strip() for item in values if item.strip()]


def _parse_json_dict(raw: str | None, *, default: dict[str, Any] | None = None) -> dict[str, Any]:
    if not raw:
        return default or {}
    payload = json.loads(raw)
    if not isinstance(payload, dict):
        raise ValueError("JSON value must decode to an object")
    return payload


def _parse_json_list(raw: str | None) -> list[dict[str, Any]]:
    if not raw:
        raise ValueError("actions JSON payload is required")
    payload = json.loads(raw)
    if not isinstance(payload, list):
        raise ValueError("JSON value must decode to a list")
    return payload


def _parse_json_string_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    payload = json.loads(raw)
    if not isinstance(payload, list):
        raise ValueError("JSON value must decode to a list")
    return [str(item) for item in payload]


def _load_actions(args: argparse.Namespace) -> list[dict[str, Any]]:
    if bool(args.actions_file) == bool(args.actions_json):
        raise ValueError("Provide exactly one of --actions-file or --actions-json")
    if args.actions_file:
        return _parse_json_list(Path(args.actions_file).read_text(encoding="utf-8"))
    return _parse_json_list(args.actions_json)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m desktop_operator_cli",
        description="CLI JSON interface for local Windows desktop operation.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    observe = subparsers.add_parser("observe", help="Capture desktop state and screenshot artifacts.")
    observe.add_argument("--label", default="observe")
    observe.add_argument("--window-title-contains", default="")
    observe.add_argument("--window-title-regex", default="")
    observe.add_argument("--match-index", type=int, default=0)
    observe.add_argument("--max-windows", type=int, default=30)
    observe.add_argument("--include-window-crop", action=argparse.BooleanOptionalAction, default=True)
    observe.add_argument("--include-uia", action=argparse.BooleanOptionalAction, default=False)
    observe.add_argument("--uia-limit", type=int, default=20)
    observe.add_argument("--uia-depth", type=int, default=1)

    get_last = subparsers.add_parser("get-last-artifacts", help="Return the latest artifact manifest.")

    cleanup = subparsers.add_parser("cleanup-artifacts", help="Delete temporary task artifacts.")

    list_windows = subparsers.add_parser("list-windows", help="List visible windows.")
    list_windows.add_argument("--limit", type=int, default=30)

    find_window = subparsers.add_parser("find-window", help="Find candidate windows by title.")
    find_window.add_argument("--title-contains", default="")
    find_window.add_argument("--title-regex", default="")
    find_window.add_argument("--limit", type=int, default=10)

    focus_window = subparsers.add_parser("focus-window", help="Focus a matching window.")
    focus_window.add_argument("--title-contains", default="")
    focus_window.add_argument("--title-regex", default="")
    focus_window.add_argument("--match-index", type=int, default=0)

    launch_app = subparsers.add_parser("launch-app", help="Launch a command, app, URI, or shortcut.")
    launch_app.add_argument("--command", dest="launch_command", default="")
    launch_app.add_argument("--app", default="")
    launch_app.add_argument("--arguments-json", default="")
    launch_app.add_argument("--uri", default="")
    launch_app.add_argument("--working-directory", default="")
    launch_app.add_argument("--wait", type=float, default=1.5)

    click_absolute = subparsers.add_parser("click-absolute", help="Click screen coordinates.")
    click_absolute.add_argument("--x", type=int, required=True)
    click_absolute.add_argument("--y", type=int, required=True)
    click_absolute.add_argument("--button", default="left")
    click_absolute.add_argument("--clicks", type=int, default=1)
    click_absolute.add_argument("--interval", type=float, default=0.0)

    click_relative = subparsers.add_parser("click-relative", help="Click at a relative position inside a window.")
    click_relative.add_argument("--title-contains", default="")
    click_relative.add_argument("--title-regex", default="")
    click_relative.add_argument("--match-index", type=int, default=0)
    click_relative.add_argument("--x-ratio", type=float, default=0.5)
    click_relative.add_argument("--y-ratio", type=float, default=0.5)
    click_relative.add_argument("--button", default="left")

    send_keys = subparsers.add_parser("send-keys", help="Send one key or a key sequence.")
    send_keys.add_argument("--keys", nargs="+", required=True)
    send_keys.add_argument("--presses", type=int, default=1)
    send_keys.add_argument("--interval", type=float, default=0.0)

    type_text = subparsers.add_parser("type-text", help="Type plain text.")
    type_text.add_argument("--text", required=True)
    type_text.add_argument("--interval", type=float, default=0.0)
    type_text.add_argument("--press-enter", action="store_true")

    paste_text = subparsers.add_parser("paste-text", help="Paste text through the clipboard.")
    paste_text.add_argument("--text", required=True)
    paste_text.add_argument("--select-all-first", action="store_true")
    paste_text.add_argument("--press-enter", action="store_true")

    scroll = subparsers.add_parser("scroll", help="Scroll the focused area.")
    scroll.add_argument("--clicks", type=int, required=True)
    scroll.add_argument("--x", type=int)
    scroll.add_argument("--y", type=int)

    wait_cmd = subparsers.add_parser("wait", help="Pause for a fixed number of seconds.")
    wait_cmd.add_argument("--seconds", type=float, required=True)

    uia_query = subparsers.add_parser("uia-query", help="Query UI Automation controls.")
    for sub in (uia_query,):
        sub.add_argument("--window-title-contains", default="")
        sub.add_argument("--window-title-regex", default="")
        sub.add_argument("--match-index", type=int, default=0)
        sub.add_argument("--control-text", default="")
        sub.add_argument("--auto-id", default="")
        sub.add_argument("--control-type", default="")
        sub.add_argument("--max-depth", type=int, default=2)
        sub.add_argument("--limit", type=int, default=20)

    uia_click = subparsers.add_parser("uia-click", help="Click a UIA control.")
    uia_click.add_argument("--window-title-contains", default="")
    uia_click.add_argument("--window-title-regex", default="")
    uia_click.add_argument("--match-index", type=int, default=0)
    uia_click.add_argument("--control-text", default="")
    uia_click.add_argument("--auto-id", default="")
    uia_click.add_argument("--control-type", default="")
    uia_click.add_argument("--timeout", type=float, default=10.0)

    uia_type = subparsers.add_parser("uia-type", help="Type into a UIA control.")
    uia_type.add_argument("--window-title-contains", default="")
    uia_type.add_argument("--window-title-regex", default="")
    uia_type.add_argument("--match-index", type=int, default=0)
    uia_type.add_argument("--control-text", default="")
    uia_type.add_argument("--auto-id", default="")
    uia_type.add_argument("--control-type", default="")
    uia_type.add_argument("--text", required=True)
    uia_type.add_argument("--clear-first", action="store_true")
    uia_type.add_argument("--interval", type=float, default=0.0)
    uia_type.add_argument("--timeout", type=float, default=10.0)

    run_macro = subparsers.add_parser("run-macro", help="Run a built-in macro or list the macro catalog.")
    run_macro.add_argument("--macro-id", required=True)
    run_macro.add_argument("--inputs-json", default="")
    run_macro.add_argument("--dry-run", action="store_true")

    validate = subparsers.add_parser("validate-state", help="Validate the current UI state.")
    validate.add_argument("--active-window-contains", default="")
    validate.add_argument("--active-window-regex", default="")
    validate.add_argument("--visible-window-contains", default="")
    validate.add_argument("--uia-window-title-contains", default="")
    validate.add_argument("--uia-control-text", default="")
    validate.add_argument("--uia-auto-id", default="")
    validate.add_argument("--uia-control-type", default="")

    execute = subparsers.add_parser("execute-actions", help="Execute a list of action specs.")
    execute.add_argument("--actions-file", default="")
    execute.add_argument("--actions-json", default="")
    execute.add_argument("--label", default="action_run")
    execute.add_argument("--dry-run", action="store_true")

    return parser


def _dispatch(args: argparse.Namespace) -> dict[str, Any]:
    runtime = _runtime()

    if args.command == "observe":
        return _model_dump(
            runtime.observe(
                label=args.label,
                window_title_contains=args.window_title_contains,
                window_title_regex=args.window_title_regex,
                match_index=args.match_index,
                max_windows=args.max_windows,
                include_window_crop=args.include_window_crop,
                include_uia=args.include_uia,
                uia_limit=args.uia_limit,
                uia_depth=args.uia_depth,
            )
        )
    if args.command == "get-last-artifacts":
        return _model_dump(runtime.get_last_artifacts())
    if args.command == "cleanup-artifacts":
        return _model_dump(runtime.cleanup_artifacts())
    if args.command == "list-windows":
        return _model_dump(runtime.list_windows(limit=args.limit))
    if args.command == "find-window":
        return _model_dump(runtime.find_window(title_contains=args.title_contains, title_regex=args.title_regex, limit=args.limit))
    if args.command == "focus-window":
        return _model_dump(
            runtime.focus_window(title_contains=args.title_contains, title_regex=args.title_regex, match_index=args.match_index)
        )
    if args.command == "launch-app":
        return _model_dump(
            runtime.launch_app(
                command=args.launch_command or "",
                app=args.app,
                arguments=_parse_json_string_list(args.arguments_json),
                uri=args.uri,
                working_directory=args.working_directory,
                wait=args.wait,
            )
        )
    if args.command == "click-absolute":
        return _model_dump(
            runtime.click_absolute(x=args.x, y=args.y, button=args.button, clicks=args.clicks, interval=args.interval)
        )
    if args.command == "click-relative":
        return _model_dump(
            runtime.click_relative(
                title_contains=args.title_contains,
                title_regex=args.title_regex,
                match_index=args.match_index,
                x_ratio=args.x_ratio,
                y_ratio=args.y_ratio,
                button=args.button,
            )
        )
    if args.command == "send-keys":
        return _model_dump(runtime.send_keys(keys=_parse_key_list(args.keys), presses=args.presses, interval=args.interval))
    if args.command == "type-text":
        return _model_dump(runtime.type_text(text=args.text, interval=args.interval, press_enter=args.press_enter))
    if args.command == "paste-text":
        return _model_dump(
            runtime.paste_text(text=args.text, select_all_first=args.select_all_first, press_enter=args.press_enter)
        )
    if args.command == "scroll":
        return _model_dump(runtime.scroll(clicks=args.clicks, x=args.x, y=args.y))
    if args.command == "wait":
        return _model_dump(runtime.wait(seconds=args.seconds))
    if args.command == "uia-query":
        return _model_dump(
            runtime.uia_query(
                window_title_contains=args.window_title_contains,
                window_title_regex=args.window_title_regex,
                match_index=args.match_index,
                control_text=args.control_text,
                auto_id=args.auto_id,
                control_type=args.control_type,
                max_depth=args.max_depth,
                limit=args.limit,
            )
        )
    if args.command == "uia-click":
        return _model_dump(
            runtime.uia_click(
                window_title_contains=args.window_title_contains,
                window_title_regex=args.window_title_regex,
                match_index=args.match_index,
                control_text=args.control_text,
                auto_id=args.auto_id,
                control_type=args.control_type,
                timeout=args.timeout,
            )
        )
    if args.command == "uia-type":
        return _model_dump(
            runtime.uia_type(
                window_title_contains=args.window_title_contains,
                window_title_regex=args.window_title_regex,
                match_index=args.match_index,
                control_text=args.control_text,
                auto_id=args.auto_id,
                control_type=args.control_type,
                text=args.text,
                clear_first=args.clear_first,
                interval=args.interval,
                timeout=args.timeout,
            )
        )
    if args.command == "run-macro":
        if args.macro_id == "__catalog__":
            return {
                "ok": True,
                "action": "desktop_run_macro",
                "summary": "Returned the built-in macro catalog.",
                "data": {"macros": runtime.macro_catalog()},
            }
        return _model_dump(
            runtime.run_macro(macro_id=args.macro_id, inputs=_parse_json_dict(args.inputs_json), dry_run=args.dry_run)
        )
    if args.command == "validate-state":
        return _model_dump(
            runtime.validate_state(
                active_window_contains=args.active_window_contains,
                active_window_regex=args.active_window_regex,
                visible_window_contains=args.visible_window_contains,
                uia_window_title_contains=args.uia_window_title_contains,
                uia_control_text=args.uia_control_text,
                uia_auto_id=args.uia_auto_id,
                uia_control_type=args.uia_control_type,
            )
        )
    if args.command == "execute-actions":
        actions = _load_actions(args)
        return _model_dump(runtime.execute_actions(actions, dry_run=args.dry_run, label=args.label))
    raise RuntimeError(f"unknown command: {args.command}")


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    original_command_arg = args.command
    try:
        payload = _dispatch(args)
        return _emit(payload)
    except Exception as exc:
        return _emit(_fatal(original_command_arg, exc), exit_code=1)
