# Changelog

All notable changes to `authorly-editor` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-28

### Breaking Changes (Clean v2 Architecture Reset)
- Removed all `0.x` deprecated compatibility shims and aliases (`ContentBlocks*`, `TableOfContents`, `BlockWrapper`, top-level `src/blocks/*.ts`, `src/paste/`, `src/services/`, `src/types/upload.ts`, `src/utils/{opengraph,uploadConfigHelpers}.ts`).
- Unified CSS class prefix on `authorly-*` and design tokens on `--authorly-*` wrapped inside `@layer authorly.*`.
- Switched `package.json` to `"type": "module"` with dual `.js` / `.cjs` subpath exports (`.`, `./core`, `./react`, `./renderer`, `./toc`, `./markdown`, `./pdf`, `./media`, `./excalidraw`, `./collab`, `./server`, `./styles/*`).
- Removed deprecated client-side `S3Config.accessKeyId` / `secretAccessKey` completely — use `createS3PresignedAdapter({ presignEndpoint })` paired with `createS3PresignHandler()` from `authorly-editor/server`.
- Widened `lucide-react` peerDependency to `>=0.400.0` and declared `@excalidraw/excalidraw`, `katex`, `mermaid`, and `yjs` as optional peer dependencies.

### Added
- **Model-first hybrid engine (`./core`)**: immutable `AuthorlyDocument` / nested `BlockNode` tree (`schemaVersion: 2`), atomic invertible CRDT-ready `Operation`s, delta `HistoryManager` (structural sharing, coalescing by `groupKey`, configurable `maxHistory`), centralized `readOnly` transaction gate, isolated `createDefaultRegistry()`, pure `getDocumentMetrics()` (always `0 words / 0 chars` when empty), and full command bus.
- **Bidirectional codecs (`./markdown` & `./core`)**: lossless HTML ⇄ JSON ⇄ Markdown with YAML frontmatter, GFM tables, checklists, GitHub/Obsidian callouts (`> [!NOTE]`), fenced code metadata (`title`, `{lines}`, `lineNumbers`, `wrap`, `diff`), math (`$$...$$`), Mermaid, footnotes (`[^1]`), and complete live Markdown input rules (`#..######`, `[ ]`, `[x]`, `> [!TYPE]`, ```` ```lang ````, `---`, `$$`).
- **20 blocks & full inline schema**: upgraded all 15 blocks + added `toggleHeading`, `columns`, `footnotes`, `math` (optional KaTeX), and `mermaid` (optional Mermaid), plus inline marks (`sup`, `sub`, `comment`, `suggestion`) and tokens (`date`, `time`, `hashtag`, `mention`, `emoji`, `inlineMath`, `footnoteRef`).
- **Shared Prism syntax engine**: 40+ canonical languages with alias normalization (`ts`/`tsx`/`js`/`py`/`sh` never reset to `plaintext`), live Editor highlight overlay, line numbers, line highlights, wrap toggle, and diff mode.
- **CSS `@layer` design system**: zero `!important` outside `print.css`, zero hardcoded hex outside `tokens.css`, WCAG 2.1 AA contrast, Light/Dark/System/High-Contrast themes, `color-scheme`, `prefers-reduced-motion`, unified `prose.css` + `blocks.css` across Editor/Renderer/PDF, overlay margin gutters (reclaiming ~216px desktop / ~159px mobile), CSP-safe external `toc.css`, and unified `print.css`.
- **Floating UI & UX presets**: `@floating-ui/dom` collision/flip portals (`SlashMenu`, `SelectionToolbar`, `Toolbar` popovers, callout menu), `Escape` closes all popovers, presets (`full`, `minimal`, `floating`, `headless`), working `attachCopyHandlers()` for processed HTML, dark-mode `ImageCropModal`, real image drag-drop + working Retry button, inline `Video` & `LinkPreview` forms, and live-ticking `StatusBar`.
- **Subpaths**: `StorageAdapter` (memory, `localStorage`, IndexedDB + named snapshots), `authorly-editor/excalidraw` (lazy dark-theme canvas preserving `files`), `authorly-editor/collab` (Yjs CRDT adapter), `authorly-editor/server` (`parse5` HTML5 SSR sanitizer, S3 presign handler, SSRF-safe OG Link Preview handler), and Promise-based `authorly-editor/pdf`.
- **Quality gates**: strict `tsconfig` (`noUnusedLocals`/`noUnusedParameters`), ESLint (`no-explicit-any: error`), Stylelint, Vitest (`parse5` vs `DOMPurify` parity + Yjs 2-client convergence), and Playwright + `@axe-core/playwright` harness.

### Fixed
- Local image upload `NotFoundError: insertBefore` crash & dead `Try Again` button.
- Code block `tsx`/`typescript` silent overwrite to `plaintext`.
- Double `Ctrl+Z` / `Ctrl+Y` and stale Renderer preview on redo.
- Checklist `checked` sync & disabled state in `AuthorlyRenderer`.
- Accordion `padding: 0px` typo and missing chevron SVG in published output.
- Empty Video block emitting a 290px blank box in published output.
- `SelectionToolbar` viewport left-edge clipping, mobile overflow, and activation inside code blocks.
- `LinkPreview` empty non-editable card & unwired `onFetchLinkPreview`.
- `AuthorlyTOC` sticky scroll clipping (`scroll-margin-top`) & inline `<style>` CSP hazard.
- `AuthorlyRenderer` `<div>`-splitting corruption & `code.trim()` leading-indent loss.
- StatusBar counting placeholders & hidden UI chrome.
- Table header-row deletion guard & active-cell focus loss.
- IME composition (`isComposing`) safety.
- `/favicon.ico` 404 in playground.

## [0.1.19] - 2026-02-01
- Baseline release prior to v2.0.0 architecture reset.
