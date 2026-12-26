# Authorly — Testing Strategy (`TESTING-STRATEGY.md`)

> **Status:** Updated 2026-12-26 after Remapping Overhaul (Phases A–H).
> Vitest (`jsdom` + Node SSR) runs cleanly under `pnpm`; real-browser Playwright E2E and `axe` verification remain planned for `0.2.0` (do not treat JSDOM results as proof of native browser focus, pointer toggling, print preview, or visual layout).

---

## 1. Current Test Baseline (`CURRENT IMPLEMENTATION`)

- **Framework configured:** Vitest (`^4.0.18`), `jsdom` (`^28.1.0`), `@testing-library/react` (`^16.3.2`), `@testing-library/jest-dom` (`^6.9.1`) in `vite.config.ts`.
- **Current test suite:** **19 test files, 103 tests** under `src/test/` (covering browser DOMPurify + Node SSR sanitization, SSR renderer & TOC, callout/round-trip data integrity, deterministic Range commands, `TreeWalker` hashtag styling, selection restoration, PDF export, lazy Excalidraw & `onReady` stability, `MetadataPanel`, `SelectionToolbar`, upload adapters, and S3 credential hardening).
- **Historical Stage 1 note:** Previously only `src/test/index.test.ts` (13 smoke assertions) existed and failed locally under `.pnpm` ACL issues.
  - Per [archive/NAMING-UPDATE.md](./archive/NAMING-UPDATE.md), export tests previously failed when `@excalidraw/excalidraw` CSS/import resolution failed in test environments. (Resolved in Phase A via lazy dynamic import.)
- **Coverage gaps:** Zero tests exist for `AuthorlyEditor`, `AuthorlyRenderer`, `processHtml` (DOM or SSR), `AuthorlyTOC`, all 16 block implementations, inline formatting, selection/cursor restoration, undo/redo, clipboard paste/copy/cut, drag-drop, or upload services.

---

## 2. Multi-Layer Test Architecture (`PROPOSED FUTURE DESIGN`)

| Layer | Tooling | Environment | What It Verifies |
|---|---|---|---|
| **Unit Tests** | Vitest | `jsdom` + `node` (for SSR) | Pure functions: `sanitizeHtml`, `parseHTML`, `serializeHTML`, `blockRegistry`, `selection` offset math, `commands`, `processHtml` (Node SSR vs browser DOM), `opengraph`, `uploadService` validation & mocks. |
| **React Component & Integration Tests** | Vitest + React Testing Library | `jsdom` | `AuthorlyEditor` props/ref, `Toolbar` & `SelectionToolbar` interactions, `BlockMenu` filtering/custom blocks, `AuthorlyRenderer` Prism splitting, `AuthorlyTOC` navigation & escaping, upload state UI transitions. |
| **Serialization Round-Trip Tests** | Vitest | `jsdom` | Golden HTML fixtures for all 16 blocks + inline marks/dates/times/hashtags tested across `setHTML` → `getHTML` → `setHTML` → `getHTML` idempotency and `getHTML` → `AuthorlyRenderer`. |
| **Security & Fuzz Tests** | Vitest | `jsdom` + `node` | XSS payload corpus across `initialContent`, `setHTML`, `sanitizePaste`, `linkPreview`, `createCropModal`, `code` blocks, `video` URLs, `insertLink`, `AuthorlyRenderer`, `processHtml`. |
| **Real Browser / E2E Tests** | Playwright (recommended) | Chromium / Firefox / WebKit | Real `contentEditable` behavior that `jsdom` cannot emulate accurately: IME composition, `Range` selection geometry, `Ctrl+A` x2, `Ctrl+Z`/`Ctrl+Y` cursor placement, nested list `Tab`/`Shift+Tab`/`Enter`/`Backspace`, drag-and-drop, image resize, PDF print iframe, Excalidraw modal. |
| **Accessibility Tests** | `vitest-axe` / `@axe-core/playwright` | `jsdom` + Browser | WCAG 2.1 AA checks, keyboard-only navigation, focus restoration after popovers/modals. |
| **Performance Benchmarks** | Vitest bench / Playwright trace | Chromium | Typing latency & memory footprint with 500–2,000 blocks and undo/redo stack of 50 entries. |

---

## 3. Feature-to-Test Matrix

| Feature / Subsystem | Existing Tests | Required Proposed Tests |
|---|---|---|
| **HTML Sanitization (`sanitize.ts`)** | 5 smoke tests | Unwrapped unknown tag recursion (`<x><script>`); `javascript:` / `vbscript:` / control-char URLs; `data:image/svg+xml`; `iframe` origin/sandbox; CSS `url()`/`expression()`/escapes; `aside`/`input`/`cite`/`time` preservation; Office/Docs paste cleanup; SSR safety. |
| **Editor Init & `setHTML` / `getHTML`** | None | Sanitization of `initialContent` & `setHTML`; `getHTML` options (`stripEditorUI`, `stripDataAttributes`, `optimizeImages`); `code` HTML escaping (`<script>` inside `<code>`); `onReady` firing stability. |
| **All 16 Blocks (Round-Trip)** | None | Creation, `getData`, `update`, `getHTML`, and `setHTML` reload for: `paragraph`, `heading` (H1–H6!), `bulletList`, `numberedList`, `checkList` (checked state!), `quote` (+ citation), `code` (+ language), `image` (width/height/align/alt/caption), `video` (YouTube/Vimeo/MP4), `divider` (style), `callout` (type/title/body), `accordion` (title/body/open), `table`, `linkPreview`, `date`, `excalidraw`. |
| **Inline Formatting & Nested Marks** | None | Bold/italic/underline/strikethrough toggle & nesting; inline `<code>` non-nesting + Right-Arrow/Space escape; `insertLink` protocol validation; text color & highlight; font family & size; `textCase` preserving inner `<strong>`/`<a>` and revert; `#hashtag` preserving surrounding bold/links. |
| **Lists & Nested Lists** | None | `Enter` on empty nested `<li>` exits one level without orphan `<li>`; `Shift+Enter` creates nested item; `Tab`/`Shift+Tab` indent/outdent; `Backspace` at start outdents or merges; arrow navigation across levels; nested list reload via `setHTML`. |
| **Tables** | None | `Tab`/`Shift+Tab` cell navigation + auto-add row at last cell; `addRow`/`addCol`/`deleteRow`/`deleteCol` boundary checks; undo cursor restoration inside specific `(row, col)` cell. |
| **Selection & Cursor Restoration** | None | `Ctrl+A` once (block) vs twice (all); `Toolbar` & `SelectionToolbar` preserve selection across popovers; cursor restoration on `undo`/`redo` in empty blocks, formatted blocks, tables, callouts, accordions. |
| **Undo / Redo** | None | Typing debounce coalescing; structural immediate snapshots; paste as **single** undo step; toolbar formatting actions recorded in history; code copy/language and accordion toggle still work after `undo`/`redo`. |
| **Paste & Drag-and-Drop** | None | Word/Google Docs HTML paste; multi-block paste replaces active selection; plain text paste in `code` block; `INPUT`/`TEXTAREA` paste unaffected; single & group drag-drop; unmount listener cleanup. |
| **Media & Uploads** | None | `ImageUploadService` MIME/size validation; Cloudinary XHR mock (progress, error, abort on block delete); S3 presigned URL mock (without client secrets); custom upload adapter; Base64 >10 MB guard; image resize & crop (XSS-safe `imageSrc`). |
| **Excalidraw** | None | Lazy loading / optional peer absence does not crash core editor or tests; save updates block; saved HTML round-trips; size-limit warning UI. |
| **Renderer, TOC & SSR** | None | `AuthorlyRenderer` with XSS payloads; literal `___CODE_BLOCK_0___` in prose; `processHtml` in Node (`window === undefined`) with nested `.cb-image-placeholder` divs; CSP check (no inline `onclick`); `AuthorlyTOC` with special/numeric heading IDs. |
| **Custom Blocks & Registry** | None | Register custom block → appears in `BlockMenu` `/` → inserts → edits → serializes → reloads cleanly; per-editor isolated registry. |
| **Packaging & Exports** | 8 export checks | `npm pack --dry-run` file verification; ESM + CJS import smoke test in consumer app; CSS import without Excalidraw installed; TypeScript `tsc --noEmit` consumer check. |
