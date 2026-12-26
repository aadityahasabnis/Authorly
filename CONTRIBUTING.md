# Contributing to Authorly

Thank you for contributing to `authorly-editor`!

## Prerequisites

- **Node.js** 20+ (LTS recommended; Node 24 works with a benign `MODULE_TYPELESS_PACKAGE_JSON` warning for `eslint.config.js` while `"type": "module"` is deferred)
- **pnpm** 11+ (managed via `packageManager` in `package.json`)

## Local Setup

```bash
git clone https://github.com/aadityahasabnis/Authorly.git
cd Authorly
pnpm install --frozen-lockfile
```

> Do **not** use `npm` or `yarn` — `pnpm-lock.yaml` is the single lockfile.

## Common Scripts

| Command | Purpose |
|---|---|
| `pnpm run dev` | Start the Vite demo app (`#playground`, `#examples`, `#test`) |
| `pnpm run typecheck` | Run `tsc --noEmit` across `src/` and `test/` |
| `pnpm run lint` | Run ESLint across `src/` and `test/` |
| `pnpm run test:run` | Run Vitest suite once (`pnpm exec vitest run --no-file-parallelism` for serial runs) |
| `pnpm run build` | Build library bundles (`dist/index.esm.js`, `dist/index.cjs.js`, `dist/authorly.css`, `dist/renderer.css`, `dist/index.d.ts`) |
| `pnpm run build:cdn` | Build UMD CDN bundle (`dist/cdn/authorly.umd.js`) |

## Architecture & Module Boundaries

- `src/core/` — Framework-agnostic types, `blockRegistry` / `createBlockRegistry()`, Range selection, and deterministic commands (zero `document.execCommand`, zero React imports).
- `src/serialization/` — Single source of truth for HTML sanitization (`sanitize.ts`), parsing (`html-parser.ts`), serialization (`html-serializer.ts`), and print-iframe PDF export (`pdf-export.ts`).
- `src/inline/` — Text-node-safe inline marks, hashtag styling, tokens (date/time), and text-case helpers.
- `src/blocks/` — Built-in blocks organized under `text/`, `lists/`, `rich/`, `media/`, and `embeds/` (with `0.x` compatibility shims at top-level `src/blocks/*.ts`).
- `src/media/` — Upload service, config helpers, presigned S3 & Cloudinary adapters, and opt-in OpenGraph backend adapter.
- `src/renderer/` — Read-only `AuthorlyRenderer`, SSR-safe `processHtml()`, and `AuthorlyTOC`.
- `src/ui/` & `src/components/` — React editor shell, shared popover primitives, toolbars, menus, and lazy-loaded `ExcalidrawModal`.
- `src/styles/` — Design tokens (`tokens.css`), editor styles (`editor.css`), and renderer styles (`renderer.css`).

## Pull Request Checklist

1. Keep changes scoped and avoid unrelated refactors.
2. Never introduce raw unsanitized `innerHTML`, `dangerouslySetInnerHTML`, or browser-side cloud credentials.
3. Preserve `0.x` public API compatibility (keep `@deprecated` aliases/shims until `0.2.0`/`1.0.0`).
4. Add or update focused Vitest regression tests (including Node SSR tests when touching renderer, TOC, or sanitization).
5. Run:
   ```bash
   pnpm run typecheck && pnpm run lint && pnpm exec vitest run --no-file-parallelism && pnpm run build
   ```
6. Note honestly in your PR description which behaviors were verified in JSDOM vs. a real browser.

## Engineering Governance

See [AGENTS.md](./AGENTS.md), [.agent/README.md](./.agent/README.md), and [.md/README.md](./.md/README.md) for detailed architecture rules, security policies, and testing workflows.
