# CLI Command Catalog

All commands are invoked through:

```powershell
python -m desktop_operator_cli <command> [flags...]
```

Each command prints UTF-8 JSON to stdout.

## Observe

- `observe`
  - Capture a full screenshot.
  - Optionally include a cropped target window image and bounded UIA metadata.
  - Returns screenshot paths, active window, visible windows, and a JSON state artifact.

- `get-last-artifacts`
  - Load the latest screenshot, state, execution, and failure artifact paths.

- `cleanup-artifacts`
  - Remove task-scoped temporary screenshots, JSON state files, and logs after success.

## Windows

- `list-windows`
  - Use when you need a quick inventory of visible windows.

- `find-window`
  - Use when a title filter can identify candidate windows before focusing or clicking.

- `focus-window`
  - Use before typing, pasting, or sending hotkeys to an app.

- `launch-app`
  - Launch a shell command, executable, URI, or shortcut path.
  - Prefer `--app` with `--arguments-json '["arg1","arg2"]'` for GUI executables that should not rely on shell built-ins.

## Primitive actions

- `click-absolute`
  - Last resort for screen-coordinate clicks.

- `click-relative`
  - Preferred click method when the target stays in a stable position within a window.

- `send-keys`
  - Press a single key or a hotkey sequence.

- `type-text`
  - Type short plain text.

- `paste-text`
  - Paste clipboard-backed text. Use this for Chinese or long text.

- `scroll`
  - Scroll the focused area.

- `wait`
  - Explicit wait for UI loading.

## UIA commands

- `uia-query`
  - Bounded UIA enumeration with optional selectors.

- `uia-click`
  - Click a UIA control by text, automation id, or control type.

- `uia-type`
  - Focus a UIA control and type into it.

## Workflow commands

- `run-macro`
  - Run a reusable macro or inspect the catalog with `--macro-id __catalog__`.

- `validate-state`
  - Check whether a window or UIA control is present after an action.

- `execute-actions`
  - Execute a list of action specs from `--actions-json` or `--actions-file`.
