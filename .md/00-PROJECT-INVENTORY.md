# Authorly — Repository & Module Inventory

> **Status:** `STAGE 1 HISTORICAL BASELINE` — Superseded by post-remapping layout (`src/{core,serialization,inline,blocks,media,renderer,ui,icons,utils,styles}/`, consolidated `test/{main,Playground,Examples,TestSuitePage}.tsx`, `docs/`, `.md/archive/`). Retained for audit history.

---

## 1. Repository State & Baseline Safety Record

- **Branch:** `main` (tracking `main/main`)
- **Pre-existing local working tree state:**
  - `M test/PreviewPage.tsx` — uncommitted removal of `import '../src/styles/editor.css'` and `import '../src/styles/renderer.css'` ([test/PreviewPage.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/test/PreviewPage.tsx#L1-L3)). Preserved untouched.
  - `?? CODEBASE_AUDIT_1.md` — untracked preliminary inspection notes in repo root. Preserved untouched.
- **Environment check limitations (unexecuted checks):**
  - Windows directory ownership belongs to an older SID (`S-1-5-21-1623944698-...`) rather than the current user (`AADIZZBOOK/DELL`, `S-1-5-21-2077538714-...`).
  - `git status` without `-c safe.directory=...` exits 128 (`fatal: detected dubious ownership`).
  - `npm run typecheck` (`tsc --noEmit`) and `npm run lint` (`eslint src --ext ts,tsx`) exited with `EPERM: operation not permitted` reading binaries inside `node_modules/.pnpm/`.
  - `npx vitest run` exited with `ERR_MODULE_NOT_FOUND` for `node_modules/.pnpm/vitest@.../node_modules/pathe/index.js`.
  - **Result:** All findings in Stage 1 are verified by direct source inspection, package metadata queries, and `npm pack --dry-run`; runtime test/build execution remains `UNVERIFIED` locally until dependencies are cleanly reinstalled.

---

## 2. Top-Level Configuration & Packaging Inventory

| File | Responsibility | Key Exports / Behavior | Architectural Placement & Coupling Notes |
|---|---|---|---|
| `package.json` | Package manifest, scripts, deps, exports | Default name `@aadityahasabnis/authorly@0.1.19`; `publishConfig.registry` is GitHub Packages; `publish:npm` mutates `name` to `authorly-editor` and back. | **Coupling / Risk:** Mutating `package.json` in `publish:npm` leaves dirty/wrong state on failure; lists missing `CHANGELOG.md` in `files`; `@excalidraw/excalidraw` is a required peer dependency despite docs claiming optionality (`L50-55`). |
| `vite.config.ts` | Dev server, Vitest config, `lib` & `cdn` builds | `lib` mode builds `dist/index.esm.js`, `dist/index.cjs.js`, `dist/authorly.css`, copies `renderer.css`, runs `vite-plugin-dts`; `cdn` mode builds `dist/cdn/authorly.umd.js`. | **Misalignment:** `lib` mode still sets `name: 'ContentBlocks'` (`L38`) vs `'Authorly'` (`L80`). `rollupOptions.external` excludes `@excalidraw/excalidraw` JS (`L43`) but not `@excalidraw/excalidraw/index.css`, pulling ~222 KB of Excalidraw CSS into `dist/authorly.css`. |
| `tsconfig.json` | TypeScript compiler & `dts` baseline | `strict: true`, `target: ES2020`, `include: ["src", "vite.config.ts"]` (`L29`). | **Pollution:** Including `vite.config.ts` causes `vite-plugin-dts` to emit `dist/vite.config.d.ts` into `dist/`. |
| `tsconfig.node.json` | Node/Vite config TS project | Extends `tsconfig.json` for `vite.config.ts`. | Correctly scoped, though `tsconfig.json` already includes `vite.config.ts`. |
| `eslint.config.js` | ESLint v10 flat config | `src/**/*.{ts,tsx}`, `@typescript-eslint/no-explicit-any: 'warn'`, `react-hooks/rules-of-hooks: 'error'`. | Ignores `test/**`, `dist/**`, config files. |
| `.npmignore` | npm tarball exclusion rules | Excludes `src/`, `test/`, `.md/`, `todos.md`, `pnpm-lock.yaml`, `.env*`. | `package.json` `files` allowlist (`L27-37`) controls published contents (51 files in `0.1.19`). |
| `.gitignore` | Git ignore rules | Ignores `node_modules/`, `dist/`, `.npmrc`, `.env`, `*.tgz`. | Both `package-lock.json` and `pnpm-lock.yaml` remain tracked. |
| `.env` / `.env.example` | Vite dev env vars | `.env` holds Cloudinary config; `.env.example` documents Cloudinary + S3 `VITE_*` vars. | **Critical Security Issue:** `.env.example` (`L31-35`) tells users to set `VITE_AWS_ACCESS_KEY_ID` and `VITE_AWS_SECRET_ACCESS_KEY`, which Vite embeds in client JS bundles. |
| `.npmrc` | GitHub Packages auth config | Scopes `@aadityahasabnis` to `npm.pkg.github.com` with token (gitignored). | Causes `npm whoami` without `--registry` or npmjs token to fail (`ENEEDAUTH`). |
| `index.html` | Vite dev entry HTML | Mounts `#root` and loads `/test/main.tsx`. | Dev playground entry only; excluded from package. |
| `README.md` | Public package README (641 lines) | Installation, quick start, props, blocks, CSS vars, FAQ. | Contains multiple inaccuracies vs code (see [BUG-REGISTER.md](./BUG-REGISTER.md)). |
| `NAMING-UPDATE.md` | Migration note (`ContentBlocks*` → `Authorly*`) | Documents backward-compatible exports and `cb-*` CSS retention. | Notes export tests failing due to Excalidraw CSS/import issues (`L96`). |
| `todos.md` | Internal bug/feature scratchpad | Lists user-reported bugs and feature ideas; many checked `✅`. | Checked status does not guarantee verified runtime behavior. |

---

## 3. Source Tree Inventory (`src/`)

Total source footprint: **47 files** across 12 subdirectories (plus 1 empty directory `src/inline/`).

### 3.1 Entrypoint & Barrels

| File | Bytes | Responsibility | Exports | Consumed By | Notes |
|---|---|---|---|---|---|
| `src/index.ts` | 2,935 | Library root entrypoint | Imports `editor.css` & `renderer.css`; re-exports components, core, blocks, utils, upload services/types, sanitizer, drag, icons. | Package consumers, `vite.config.ts`, `test/*`, `src/test/index.test.ts` | Side-effect imports both stylesheets on package import (`L9-10`). Missing `ExcalidrawModal` and `opengraph` direct export (`utils/index.ts` exports `opengraph`, `src/index.ts` exports `utils/helpers` + `utils/uploadConfigHelpers` directly instead of `utils/index.ts`). |
| `src/components/index.ts` | 956 | Component barrel | Components & prop types (except `SelectionToolbar`, `ExcalidrawModal`). | Unused by `src/index.ts` (which imports each component file directly). | Redundant/out-of-sync barrel (`ExcalidrawModal` and `SelectionToolbar` omitted). |
| `src/core/index.ts` | 180 | Core barrel | `types`, `blockRegistry`, `selection`, `commands`. | Unused by `src/index.ts`. | `src/index.ts` selectively re-exports `selection.ts` to rename `saveSelection` → `saveSelectionState` (`L46-47`). |
| `src/utils/index.ts` | 90 | Utils barrel | `helpers`, `opengraph`. | Unused by `src/index.ts`. | `uploadConfigHelpers.ts` is missing here, while `src/index.ts` exports `helpers` + `uploadConfigHelpers` and omits `opengraph`. |

### 3.2 Core Engine (`src/core/`)

| File | Bytes | Responsibility | Key Exports | Dependencies | Placement & Coupling |
|---|---|---|---|---|---|
| `src/core/types.ts` | 12,415 | All TS types for blocks, editor state, commands, props | `BlockType` (16), `BlockDefinition`, `BlockData`, `EditorConfig`, `EditorState`, `EditorInstance`, `AuthorlyEditorProps`, `ToolbarProps`, `BlockMenuProps`, etc. | `../types/upload` | **Gaps:** `BlockData` union (`L186-198`) omits `LinkPreviewData` and `ExcalidrawData`; `BlockDefinition` uses `any` (`L69-75`); `HistoryEntry` here (`L243-250`) differs from the local `HistoryEntry` inside `Editor.tsx` (`L113-123`) which adds `selectedBlockIds`, `operation`, `timestamp`. |
| `src/core/block-registry.ts` | 3,958 | Singleton `Map<BlockType, BlockDefinition>` registry & basic block factory | `blockRegistry`, `BlockRegistry` | `./types`, `../utils/helpers` | **Coupling/Bugs:** Singleton global state shared across editor instances; `transformBlock` (`L129-155`) is naive (`element.innerHTML` overwrite) and `Editor.tsx` bypasses it with its own `transformBlockType` (`L1559-1595`). |
| `src/core/selection.ts` | 10,115 | DOM `Selection` / `Range` helpers | `getSelectionState`, `saveSelection`, `restoreSelection`, `setCursorPosition`, `getCursorOffset`, `isCursorAtStart`, `isCursorAtEnd`, `wrapSelection`, `unwrapElement`, `findElementsInSelection`, etc. | `../utils/helpers` | **Duplication:** `Editor.tsx` re-implements cursor capture/restore (`L1115-1256`), `Toolbar.tsx` and `SelectionToolbar.tsx` re-implement `savedRangeRef` save/restore, and `helpers.ts` duplicates `saveSelection`/`restoreSelection`/`placeCursorAt*` (`L149-192`). |
| `src/core/commands.ts` | 17,459 | Inline formatting & block manipulation commands | `toggleBold`, `toggleItalic`, `toggleUnderline`, `toggleStrikethrough`, `toggleInlineCode`, `insertLink`, `removeLink`, `setTextColor`, `setHighlightColor`, `setFontFamily`, `setFontSize`, `setAlignment`, `clearFormatting`, `insertBlock`, `deleteBlock`, `moveBlockUp/Down`, `duplicateBlock`, `transformBlock`, `mergeBlocks`, `splitBlock`, `createCommandExecutor` | `./types`, `./block-registry`, `./selection`, `../utils/helpers` | **Split Brain:** Block commands (`insertBlock`, `deleteBlock`, `splitBlock`, etc.) are mostly unused by `Editor.tsx` (which builds `.cb-block` wrappers directly via `createBlockWithControls`). Inline commands heavily call deprecated `document.execCommand`. |

### 3.3 Blocks (`src/blocks/`)

All block modules export a `BlockDefinition` plus imperative DOM helper functions. They directly mutate DOM nodes, build UI controls via `innerHTML`, and attach inline DOM listeners in some blocks (`code.ts`, `accordion.ts`).

| File | Bytes | Block Name(s) | Tag(s) | Editable | Key Coupling / Issues |
|---|---|---|---|---|---|
| `src/blocks/index.ts` | 3,259 | Registry lists (`allBlocks`, `defaultBlocks`, `blockMap`) | — | — | Registers `heading1Block..heading6Block` all with `name: 'heading'`, overwriting `'heading'` 5 times (`L80-102`). |
| `src/blocks/paragraph.ts` | 2,003 | `paragraph` | `<p>` | Yes | Assigns `data.content` via `innerHTML` (`L30`, `L62`). |
| `src/blocks/heading.ts` | 2,925 | `heading` (`heading1Block`..`heading6Block`, `createHeading`) | `<h1>`–`<h6>` | Yes | All 6 definitions share `name: 'heading'`; `update()` updates `data-heading-level` without changing tag name (`L64-67`). |
| `src/blocks/list.ts` | 8,998 | `bulletList`, `numberedList`, `checkList` | `<ul>`, `<ol>` | Yes | `checkList` embeds `<input type="checkbox">` + `<span contenteditable="true">`; `Editor.tsx` duplicates list Enter/Tab/Backspace/Shift+Enter logic instead of calling `list.ts` helpers. |
| `src/blocks/quote.ts` | 3,198 | `quote` | `<blockquote>` | Yes | Wraps content in `<p class="cb-quote-content">` + optional `<cite>`, but `Editor.tsx` `extractBlockData` reads `element.innerHTML` (`L559`). |
| `src/blocks/code.ts` | 7,842 | `code` | `<div class="cb-code-wrapper">` wrapping `<pre><code>` | Yes (`<code>`) | `definition.tag` claims `'pre'` (`L38`) while `create()` returns a `<div>` wrapper (`L47`). Attaches `click` listeners and `langSelect.onchange` / `copyBtn.onclick` directly on DOM nodes. |
| `src/blocks/image.ts` | 23,034 | `image` (+ `cropImage`, `createCropModal`) | `<figure>` | Caption only | `create()` builds `.cb-image-controls` only when `data?.src` is initially set (`L95`); `createCropModal` interpolates `imageSrc` unescaped into `innerHTML` (`L315`) and attaches global `document` listeners. |
| `src/blocks/video.ts` | 7,300 | `video` (+ `getEmbedUrl`, `setVideoSrc`) | `<figure>` | Caption only | `getEmbedUrl` restricts to `http:`/`https:` YouTube/Vimeo/Dailymotion, but `create`/`update`/`setVideoSrc` fall back to `<video src=...>` for non-matching URLs without protocol validation (`L46-58`, `L213-219`). |
| `src/blocks/divider.ts` | 1,943 | `divider` | `<div class="cb-divider-wrapper"><hr>` | No | `definition.tag` is `'hr'`, actual element is `<div>`. |
| `src/blocks/callout.ts` | 7,804 | `callout` | `<aside>` | Yes (`.cb-callout-body`, optional title) | Embeds interactive `.cb-callout-type-selector` dropdown inside the block DOM. |
| `src/blocks/accordion.ts` | 4,486 | `accordion` | `<details>` | Yes (title + body) | Uses `document.execCommand('insertText', false, ' ')` inside `summary` `keydown` (`L64`). |
| `src/blocks/date.ts` | 2,986 | `date` | `<span class="cb-date-inline">` | No | Docs claim `<time>`, actual element is `<span>`. `Toolbar.tsx` and `Editor.tsx` duplicate `formatDate` and build `.cb-date-inline` manually instead of calling `dateBlock`. |
| `src/blocks/table.ts` | 10,093 | `table` | `<div class="cb-table-wrapper"><table>` | Yes (`<th>`/`<td>`) | `definition.tag` is `'table'`, actual root is `<div>`. |
| `src/blocks/linkPreview.ts` | 6,222 | `linkPreview` | `<div class="cb-link-preview">` | No | Interpolates URL & OpenGraph fields unescaped into `innerHTML` (`L45-102`). `create()` mutates DOM asynchronously; `getData()` omits `id` and `type` (`L149-153`). |
| `src/blocks/excalidraw.ts` | 9,495 | `excalidraw` | `<div class="cb-excalidraw">` | No | Stores base64 `<img>` + JSON `elements` (1 MB cap) + JSON `appState` (500 KB cap) in HTML attributes (`data-excalidraw-*`). |

### 3.4 React Components (`src/components/`)

| File | Bytes | Lines | Responsibility | Architectural Notes |
|---|---|---|---|---|
| `src/components/Editor.tsx` | 176,048 | 4,629 | Main `AuthorlyEditor` component | **Monolith:** Owns initialization, `getHTML`, `setHTML`, `getCleanSelectionHTML`, undo/redo history, keyboard shortcuts, markdown shortcuts, hashtag parser, image upload/resize/crop orchestration, Excalidraw modal orchestration, drag-drop init, paste/copy/cut, block menu. |
| `src/components/Toolbar.tsx` | 83,992 | 2,351 | Top/bottom formatting toolbar + 8 popovers + 3 hover portals (link, date calendar, time picker) + HTML/PDF export | Re-implements inline date/time creation, `formatDate`, text case toggling, and print-iframe PDF generation. |
| `src/components/Renderer.tsx` | 39,442 | 1,126 | `AuthorlyRenderer` component + `processHtml` (DOM & SSR regex) + `SyntaxHighlightedCode` (Prism) | Injects `<style>` inline via `generateStyles()` alongside `renderer.css`. Does not sanitize HTML before `dangerouslySetInnerHTML`. |
| `src/components/SelectionToolbar.tsx` | 26,977 | 875 | Floating contextual toolbar on text selection (portal) | Duplicates color palettes, link popover, alignment, text case (`execCommand('insertText')`), plus adds `fontFamily` (`execCommand('fontName')`) and `fontSize` (`<span style>`). |
| `src/components/TableOfContents.tsx` | 9,703 | 356 | `AuthorlyTOC` + `parseHeadings` | Self-contained `<style>` injection (`.cbtoc*`). Uses unescaped `#${id}` in `querySelector` (`L285`). |
| `src/components/BlockMenu.tsx` | 9,082 | 327 | Slash (`/`) command menu | Hardcodes 17 menu items (`BLOCK_MENU_ITEMS`); **omits `excalidraw`** (`L39-163`), does not read `blockRegistry.getAll()` (custom registered blocks never appear in `/` menu). |
| `src/components/MetadataPanel.tsx` | 8,496 | 267 | Standalone SEO/blog metadata form | Self-contained component; not integrated into `AuthorlyEditor`. |
| `src/components/ExcalidrawModal.tsx` | 7,027 | 220 | Portal modal wrapping `<Excalidraw>` & `exportToBlob` | Hard static import of `@excalidraw/excalidraw` and `@excalidraw/excalidraw/index.css`. |
| `src/components/BlockWrapper.tsx` | 4,315 | 154 | React wrapper UI for a block | **Unused dead/legacy component** by `Editor.tsx` (which builds `.cb-block` DOM imperatively via `createBlockWithControls`), though still publicly exported. |
| `src/components/StatusBar.tsx` | 4,239 | 136 | Word/char count, reading time, selected block count, `lastSaved` | `lastSaved` prop is never passed by `Editor.tsx`. |

### 3.5 Services, Paste, Drag, Inline, Icons, Styles, Types, Utils, Tests

| File / Dir | Bytes | Responsibility | Notes |
|---|---|---|---|
| `src/inline/` | — | **Empty directory** | Placeholder for inline formatting extraction; currently zero files. |
| `src/paste/sanitize.ts` | 16,584 | `sanitizeHtml`, `sanitizePaste`, `convertPlainTextToHtml`, `normalizeHtml` | Custom DOM-walker sanitizer. Only called on `paste` in `Editor.tsx` (`L4334`), never on `initialContent`, `setHTML`, or `AuthorlyRenderer`. Tag/attribute allowlists are out of sync with blocks. |
| `src/services/uploadService.ts` | 5,603 | `ImageUploadService`, `isUploadConfigValid` | Validates size/MIME (including `image/svg+xml`!) and routes to Cloudinary, S3, or custom handler. |
| `src/services/cloudinaryUpload.ts` | 6,108 | `uploadToCloudinary`, `optimizeCloudinaryUrl`, `generateCloudinarySrcset` | XHR upload with `AbortSignal` (though `uploadService.ts` never passes a `signal`) and Cloudinary URL transforms. |
| `src/services/s3Upload.ts` | 6,421 | `uploadToS3`, `generateS3Url`, `generateCloudFrontUrl` | Calls backend `apiEndpoint` for presigned URL then `PUT`s file via XHR; ignores `accessKeyId`/`secretAccessKey` on `S3Config`. |
| `src/types/upload.ts` | 3,425 | `UploadConfig`, `CloudinaryConfig`, `S3Config`, `UploadResult`, `UploadProgress`, `UploadError` | `S3Config` requires `accessKeyId` & `secretAccessKey` (`L80-83`). |
| `src/utils/uploadConfigHelpers.ts` | 6,885 | `createCloudinaryConfig`, `createS3Config`, `createCustomUploadConfig`, `validateCloudinaryEnv`, `validateS3Env` | `createS3Config` throws unless client passes `accessKeyId` & `secretAccessKey` (`L139`). |
| `src/utils/opengraph.ts` | 5,534 | `fetchLinkPreview`, `fetchLinkPreviewFromBackend`, `extractDomain`, `getFaviconUrl`, `isVideoUrl` | `fetchLinkPreview` does **not** fetch remote OG tags — it fabricates title/siteName locally from the URL string (`L83-88`). |
| `src/utils/helpers.ts` | 12,585 | IDs, debounce/throttle, selection, DOM, slugify, `safeSetInnerHTML`, `EventEmitter`, `storage` | `safeSetInnerHTML` (`L278-287`) is a no-op wrapper (`element.innerHTML = html`). `headingIdCounts` (`L226`) is module-global mutable state. |
| `src/drag/drag-handle.ts` | 13,609 | `initDragDrop`, `createDragHandle`, `isDragDropSupported` | Supports single & group block drag via mouse/touch; leaves verbose `console.log` calls in production code. |
| `src/icons/index.tsx` | 3,962 | `iconMap`, `getIcon`, Lucide re-exports | Maps icon string names (`'paragraph'`, `'callout'`, etc.) to Lucide icons; not used by `BlockMenu` or `Toolbar`. |
| `src/styles/editor.css` | 91,610 | Editor, toolbar, popover, modal, block, dark mode styles (`cb-*`) | 4,300 lines; dark mode uses `.cb-dark` class (not `data-dark-mode` as claimed in `.md/ARCHITECTURE.md`). |
| `src/styles/renderer.css` | 16,029 | Standalone stylesheet for `processHtml` / `.cbr-content` | 392 lines; duplicates the CSS rules generated in `Renderer.tsx` `generateStyles()`. |
| `src/test/setup.ts` | 37 | Vitest setup (`@testing-library/jest-dom`) | — |
| `src/test/index.test.ts` | 2,594 | Smoke tests (5 `sanitizeHtml` tests + 8 dynamic `import('../index')` export checks) | No tests for `AuthorlyEditor`, `AuthorlyRenderer`, `AuthorlyTOC`, blocks, undo/redo, selection, paste, or uploads. |
| `test/` | 6 files | Local Vite dev pages (`main.tsx`, `TestPage.tsx`, `Playground.tsx`, `DeveloperExample.tsx`, `NewDeveloperPage.tsx`, `PreviewPage.tsx`) | Excluded from package and ESLint; `PreviewPage.tsx` has pre-existing uncommitted diff. |

---

## 4. Architectural Placement & Coupling Summary

1. **Monolithic UI Ownership (`Editor.tsx`, `Toolbar.tsx`):** `Editor.tsx` (4,629 lines) directly owns DOM construction, event delegation, history, serialization, deserialization, upload UI, drag-drop, paste, copy/cut, and React modal state. Core modules (`core/commands.ts`, `core/selection.ts`, `core/block-registry.ts`, `components/BlockWrapper.tsx`) are partially bypassed or duplicated.
2. **Dual Block Representation:** Some modules treat `BlockDefinition.tag` as the root element (`paragraph`, `heading`, `quote`, `callout`, `accordion`), while others wrap it in a `<div>` (`code`, `divider`, `table`) or `<figure>` (`image`, `video`), and `Editor.tsx` wraps every block in an additional `<div class="cb-block">`.
3. **Duplicated Style Definitions:** `AuthorlyRenderer` generates CSS dynamically in JS (`generateStyles()`), while `src/styles/renderer.css` maintains a second static copy for SSR consumers.
4. **Build-Time Coupling to Optional Peer:** `@excalidraw/excalidraw` is imported eagerly in `ExcalidrawModal.tsx` (bundled directly by `Editor.tsx`), forcing every consumer and test environment to resolve `@excalidraw/excalidraw` and bloating `dist/authorly.css` by ~222 KB.
