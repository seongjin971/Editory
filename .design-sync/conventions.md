# Editory — design system usage

Editory is a Korean AI story-writing / analysis web app. Tone: calm and focused, a
paper-like manuscript editor, minimal, teal accent. Desktop-first; supports **light and
dark**. This system is **tokens-first** — color, surface, and spacing live in CSS custom
properties, not hardcoded values.

## Theme & tokens

All values are CSS variables, reachable from `styles.css` → `_ds_bundle.css`. Light is the
default on `:root`; **dark is the same token names redefined under `[data-theme="dark"]`**.
Switch theme by setting `data-theme="dark"` on `<html>`. **Never hardcode a hex color** —
always reference a token, so both themes work automatically.

Token vocabulary (all defined in the stylesheet):

- Surfaces: `--background`, `--panel` (cards/panels), `--panel-soft` (subtle fill), `--field` (inputs)
- Text: `--foreground` (primary), `--muted` (secondary / icons)
- Borders: `--line`
- Accent (teal): `--accent`, `--accent-strong` (hover), `--accent-soft` (selected/active fill), `--accent-text` (text/icon on accent-soft)
- Status: `--danger` + `--danger-soft`; `--warning` + `--warning-soft`
- Editor: `--editor-paper`, `--editor-shell`, `--editor-foreground`
- Relationship-graph edges: `--rel-family`, `--rel-ally`, `--rel-hostile`, `--rel-romance`, `--rel-neutral`
- Elevation: `--shadow-soft` (the single shadow level)

## Styling idiom

Editory is built with **Tailwind CSS v4 + these tokens**. Apply tokens through Tailwind
arbitrary-value utilities — that is the house idiom:

`bg-[var(--panel)]`, `text-[var(--foreground)]`, `text-[var(--muted)]`,
`border-[var(--line)]`, `bg-[var(--accent)]`, `hover:bg-[var(--accent-strong)]`,
`bg-[var(--accent-soft)]`, `text-[var(--accent-text)]`.

Radius: 8px inputs/buttons, 18px editor paper, 999px pills. Use only `--shadow-soft` for
elevation. Generous whitespace, low density (writing-focused). UI font is Geist (sans); the
manuscript editor offers a Korean Myeongjo serif (host-provided).

## Reusable classes (shipped in the stylesheet)

- `.field-input` / `.field-textarea` — form fields (border `--line`, bg `--field`, 8px radius, accent focus ring).
- `.field-label` — form field label (0.875rem, 600 weight, `--foreground`).
- `.alert-danger` — error box (border `--line`, bg `--danger-soft`, text `--danger`).

## Buttons (composed from utilities)

All buttons: `h-10 rounded-md px-4 text-sm font-semibold`, then:

- Primary: `bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)]`
- Secondary: `border border-[var(--line)] bg-[var(--panel)] text-[var(--foreground)]`
- Danger: `border border-[var(--line)] bg-[var(--panel)] text-[var(--danger)] hover:bg-[var(--danger-soft)]`
- Cost/warning: `border border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]`

## Nav active state

Active item: `bg-[var(--accent-soft)] text-[var(--accent-text)]`. Inactive:
`text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--foreground)]`.

## Where the truth lives

Read `styles.css` and its `@import` target `_ds_bundle.css` for the full token and class
definitions before styling anything.
