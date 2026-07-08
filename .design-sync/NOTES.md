# design-sync notes — Editory

- **Editory is a Next.js app, not a design-system package** (no Storybook, no compiled
  component `dist/`; components are coupled to server actions, Prisma types, and Next
  hooks). It is synced as a **tokens-only design system** (the supported shape: `styles.css`
  + empty-bodied `_ds_bundle.js`).
- **Zero-component trick:** a stub entry `.ds-stub-entry.mjs` at the **repo root** is passed
  as `--entry`. PKG_DIR is derived by walking up from the entry to the nearest named
  `package.json`, so the stub MUST live at the repo root (not in `.ds-sync/`, whose
  `package.json` would mis-set PKG_DIR to `ds-sync-deps`). With no `.d.ts` exports and a
  real entry, component discovery is empty → `cfg.cssEntry` set → tokens-only.
- **cssEntry** = `.design-sync/tokens.css`, a **hand-curated** file: the `:root` /
  `[data-theme="dark"]` token blocks copied from `src/app/globals.css`, plus the reusable
  `.field-input` / `.field-textarea` / `.field-label` / `.alert-danger` classes. The
  `@import "tailwindcss"` line and app-specific rules (`.story-editor-shell`/`.ProseMirror`,
  `.theme-toggle`, `.react-flow*`, dark input overrides) are deliberately excluded — they
  reference runtime-injected vars and aren't design-system primitives.
- **Build / validate:**
  ```
  node .ds-sync/package-build.mjs --config .design-sync/config.json \
    --node-modules ./node_modules --entry ./.ds-stub-entry.mjs --out ./ds-bundle
  node .ds-sync/package-validate.mjs ./ds-bundle --no-render-check
  ```
  `--no-render-check` is correct here: tokens-only DS has no component previews to render.
- **Known render warns (accepted):**
  - `[FONT_MISSING] "Geist", "Apple SD Gothic Neo"` — accepted system-font substitute. The
    brand fonts are host-provided (Geist via next/font, Korean system serif); a design
    system bundle intentionally does not ship them.
  - `[RENDER_SKIPPED]` — expected (no previews; `--no-render-check`).

## Re-sync risks

- `tokens.css` is **hand-curated from `globals.css`**. If the tokens in
  `src/app/globals.css` change, re-copy and re-curate `tokens.css` before re-syncing —
  it will not pick up token changes automatically.
- Tokens-only **by design** — there are no components/previews. If the team later extracts a
  real, bundlable presentational component library, revisit the full package shape.
