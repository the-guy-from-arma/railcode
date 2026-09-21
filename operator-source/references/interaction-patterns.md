# Interaction Patterns

## Standard GUI loop

1. `observe`
2. Decide the next minimal action
3. Execute one command or macro
4. `validate-state` or `observe`
5. Repeat

## Window-first pattern

Use for desktop apps that may not be focused:

1. `find-window`
2. `focus-window`
3. Action command
4. Validation

## Relative-click pattern

Use when a target is visually stable inside a known window:

1. `focus-window`
2. `click-relative`
3. `observe`

## Text-entry pattern

Use this order:

1. Focus the target window or control
2. `paste-text` for multilingual or long text
3. `type-text` for short plain text
4. Submit only after validation

## UIA-assisted pattern

Use when the app has reliable accessibility metadata:

1. `uia-query`
2. `uia-click` or `uia-type`
3. `validate-state`

## Macro-first pattern

Use for repeated flows:

1. Inspect macros with `run-macro --macro-id __catalog__`
2. Run the macro with small, explicit inputs
3. Observe again
