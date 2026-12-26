# Authorly — Improvement Roadmap (`ROADMAP.md`)

> **Status:** Updated 2026-12-26 following the Authorly remapping overhaul (Phases A–H).
> Governed by [DECISIONS.md](./DECISIONS.md).

---

## Completed Milestones

### Stage 2 Phase 1 (Environment, Security & Critical Round-Trip Fixes)
- **Phase 1.0:** Standardized on `pnpm` (`pnpm-lock.yaml`, `packageManager`), removed `package-lock.json`.
- **Phase 1.1:** Centralized DOMPurify + hardened Node SSR tokenizer in `src/serialization/sanitize.ts`; URL/embed/SVG allowlists enforced.
- **Phase 1.2:** Deprecated browser-side `S3Config` credentials, added HTTPS presigned URL validation + `AbortSignal`, verified ESM & CJS production warning suppression.
- **Phase 1.3:** Fixed Excalidraw `data-excalidraw-appstate`, Video, Checklist `checked` attribute, Nested mixed lists, Accordion, Callout icon, Quote, and LinkPreview round-trips.
- **Phase 1.4:** Security & stability verification gate passed.

### Remapping Overhaul (Phases A–H)
- **Phase A (Packaging & Lazy Excalidraw):** `authorly-editor` canonical manifest, `CHANGELOG.md`, deleted `.npmignore` & `dist/vite.config.d.ts`, externalized `dompurify`/`prism-react-renderer`/`@excalidraw/excalidraw`, lazy-loaded `ExcalidrawModal` + dynamic `@excalidraw/excalidraw` import, fixed `MetadataPanel` loop.
- **Phase B (Serialization & Renderer):** Per-instance `CachedPurifier` WeakMap, `pdf-export.ts` resource/print hardening, `html-parser.ts` / `html-serializer.ts` semantic callout markers, pure TS+Prism SSR-safe `src/renderer/process-html.ts`, `AuthorlyRenderer` (zero inline `<style>` tags), `AuthorlyTOC` (`CSS.escape` + duplicate heading ID guard), `renderer.css` single source of truth.
- **Phase C (Core Engine, Inline & Media):** Zero-`any` `src/core/types.ts`, `createBlockRegistry()` factory, deterministic DOM Range `src/core/commands.ts` (zero `document.execCommand`), multi-editable `selection.ts`, `TreeWalker`-based `src/inline/hashtag.ts` (`BUG-016`), `src/inline/{marks,tokens,text-case}.ts`, `src/media/` adapters & opt-in `onFetchLinkPreview`.
- **Phase D (Blocks):** Remapped into `src/blocks/{text,lists,rich,media,embeds}/` with `0.x` shims, deduplicated `headingBlock` (`BUG-014`).
- **Phase E (UI & Barrels):** Shared `src/ui/shared/*` popovers, registry-driven `BlockMenu`, refactored `SelectionToolbar` & `Toolbar` (~760 lines), stable `Editor` `editorInstance` (`onReady` once), `initDragDrop` cleanup, delegated handlers surviving undo/redo, explicit barrel exports.
- **Phase F (Design Tokens & CSS):** `src/styles/tokens.css` (`--cb-*` + `--authorly-*` aliases), `.cb-link-tooltip` separation, `.cb-status-chars`, print & mobile fixes, Phase E component utilities.
- **Phase G (Demo App & Tooling):** Consolidated `test/` into `Playground`, `Examples`, and `TestSuitePage` with shared header/theme/ErrorBoundary; enabled TypeScript & ESLint on `test/`.
- **Phase H (Docs & Verification Gate):** Archived legacy docs to `.md/archive/`, moved upload guides to `docs/`, renamed `DECISIONS.md`, rewrote `README.md`, added `CONTRIBUTING.md`.

---

## Remaining / Future Work (Post-`0.1.x`)

### Next Stabilization (`0.2.0`)
1. Remove `@deprecated` `ContentBlocks*` / `TableOfContents` / `BlockWrapper` aliases and `0.x` top-level re-export shims if breaking `0.2.0` minor is announced (keep `cb-*` CSS classes until `1.0.0`).
2. External Excalidraw scene storage (`DEC-003` upload adapter persistence for scene JSON + preview image).
3. Optional `authorly-editor/excalidraw` subpath export (`DEC-002`).
4. Add real-browser Playwright E2E + `@axe-core/playwright` accessibility suite (checklist pointer toggling, native focus/selection restoration, drag-and-drop, print-to-PDF preview, mobile 390px layout).
5. Replace full-DOM `innerHTML` undo/redo snapshots with incremental block-level structural sharing for very large documents.
6. Expand `AuthorlyTOC` scroll-offset tests in real browsers (`scrollOffset` and `injectStyles` props are already implemented in `src/renderer/AuthorlyTOC.tsx`).
7. Non-mutating CI release script for mirroring `@aadityahasabnis/authorly` to GitHub Packages (`DEC-001`) and evaluating `"type": "module"` + `.cjs` rename.
8. Complete deferred SSR edge-case items (e.g., full HTML5 parser replacement if untrusted third-party HTML is processed server-side outside browser DOMPurify).

### Product Roadmap (Post-Stabilization)
- Interactive Q&A / MCQ blocks (carried over from `.md/archive/todos.md`).
- Paste dump normalization & AI editing scopes (document-level & selection-level).
- Real-time collaboration adapter evaluation (Yjs / CRDT).
