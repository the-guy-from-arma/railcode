# Failure Recovery

## First miss after a click

1. Stop issuing blind retries.
2. Run `observe`.
3. Check focus, window position, and whether the UI changed.

## Multiple similar windows

1. Run `find-window`.
2. Inspect candidate titles.
3. Re-run the action with `match-index`.

## Typing goes to the wrong place

1. `focus-window`
2. Validate the active window
3. Re-run text input

## UIA lookup returns nothing

1. Re-check the target window title.
2. Reduce `max-depth` and add a tighter selector.
3. Switch back to screenshot-driven relative clicks if needed.

## App still loading

1. Add `wait`
2. Re-observe
3. Continue only after the expected page or control appears
