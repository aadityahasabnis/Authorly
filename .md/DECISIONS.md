# Authorly — Approved Architectural & Distribution Decisions (`DECISIONS.md`)

> **Status:** `APPROVED` (Updated 2026-12-26 after the Authorly remapping overhaul).
> All future work must follow these locked decisions without re-litigating them or introducing unapproved deviations.

---

## Decision Summary Matrix

| ID | Topic | Approved Decision | Status |
|---|---|---|---|
| **DEC-001** | Canonical NPM Package & Registry | Make `authorly-editor` on `registry.npmjs.org` primary in `package.json`; publish `@aadityahasabnis/authorly` to GitHub Packages only via a non-mutating CI/release script. Defer `"type": "module"` + `.cjs` rename (Node 24 `MODULE_TYPELESS_PACKAGE_JSON` warning accepted). | **Implemented** (`package.json` updated; GH mirror script deferred) |
| **DEC-002** | Excalidraw Packaging & CSS | Make `@excalidraw/excalidraw` optional (`peerDependenciesMeta.optional: true`) and lazy-load `ExcalidrawModal` + dynamic `import('@excalidraw/excalidraw')` (+ CSS) so core JS & `dist/authorly.css` have zero Excalidraw CSS bloat. | **Implemented** (Phase A; subpath `./excalidraw` optional future work) |
| **DEC-003** | Excalidraw Persistence | Use `UploadAdapter`/asset handler when configured (CDN URL for preview image + external JSON/URL reference for scene data), with safe compressed inline fallback only when no storage adapter is configured. | **Partial** (inline `data-excalidraw-elements` / `data-excalidraw-appstate` round-trip fixed; external scene upload deferred) |
| **DEC-004** | Editor Engine Architecture | Incrementally modularize Authorly's existing DOM-first `contentEditable` engine (`core/`, `serialization/`, `inline/`, `blocks/`, `media/`, `renderer/`, `ui/`, `styles/`) and replace `document.execCommand` with deterministic DOM Range operations before considering any framework rewrite. | **Implemented** (Phases B–F) |
| **DEC-005** | Document Model & Persistence | Keep lossless semantic HTML (`getHTML`/`setHTML`/`AuthorlyRenderer`) as the primary public format; adopt an internal canonical structured JSON document model (`getJSON`/`setJSON`) only if future product needs justify it. | **Deferred** (semantic HTML + `data-callout-*` markers active) |
| **DEC-006** | Legacy Compatibility Policy | Preserve `0.x` public API compatibility via thin re-export shims and `@deprecated` aliases (`ContentBlocks*`, `TableOfContents`, `BlockWrapper`, `cb-*` CSS classes). Introduce `--authorly-*` tokens with `--cb-*` fallbacks. Remove deprecated JS aliases in `0.2.0`/`1.0.0` (keep `cb-*` until `1.0.0`). | **Implemented** (shims & tokens active; removals scheduled for `0.2.0`/`1.0.0`) |
| **DEC-007** | HTML Sanitization | Adopt DOMPurify behind `src/serialization/sanitize.ts` with a hardened Node SSR tokenizer and strict tag, attribute, URL, `srcset`, CSS, and embed allowlists. | **Implemented** (Phase 1.1 + Phase B) |
| **DEC-008** | Package Manager & Toolchain | Standardize on **`pnpm`** (`pnpm-lock.yaml`, `"packageManager"` in `package.json`, no `package-lock.json`). | **Implemented** (Phase 1.0) |

---

## Additional Approved Security & Maintenance Policies

- **S3 Client Credentials (`SEC-005`):** `accessKeyId` and `secretAccessKey` remain optional and `@deprecated` in `S3Config` / `createS3Config` during `0.x` (stripped, ignored, dev-only warning via `process.env.NODE_ENV === 'production'` without `import.meta`, so CJS has zero `require("url")` and Vite `lib` build leaves `NODE_ENV` to the consuming bundler; removal in `1.0.0`). See [`docs/s3-upload-guide.md`](../docs/s3-upload-guide.md).
- **SVG & Iframe Sanitization (`SEC-007` / `SEC-008`):** `image/svg+xml` excluded from `DEFAULT_ALLOWED_TYPES` (opt-in only); `<iframe>` restricted to YouTube (incl. `/live/`), Vimeo (incl. `?h=`), and Dailymotion with `sandbox` and `referrerpolicy`.
- **Link Preview Security:** Fake client-side `fetchLinkPreview()` replaced with opt-in `onFetchLinkPreview` backend adapter + honest URL fallback card.
- **Demo Consolidation & Archive Policy:** Consolidated `test/` into `Playground`, `Examples`, and `TestSuitePage` (`#preview` aliased to Playground Raw HTML tab, sanitized via `processHtml()`). Legacy root docs (`CODEBASE_AUDIT_1.md`, `todos.md`, `NAMING-UPDATE.md`) archived under `.md/archive/`.
- **Verification Standard:** Report Vitest (`jsdom` + Node SSR) results separately from real-browser manual/Playwright verification; never claim JSDOM proves native pointer focus, print preview, or visual layout behavior.
