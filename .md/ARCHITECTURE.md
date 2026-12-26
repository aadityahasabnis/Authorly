# Authorly — Architecture Baseline (`ARCHITECTURE.md`)

> **Classification:** `STAGE 1 BASELINE RECORD` — For the post-remapping architecture (`src/{core,serialization,inline,blocks,media,renderer,ui,icons,utils,styles}/`, deterministic Range ops, DOMPurify + SSR `process-html.ts`, lazy Excalidraw), see [DECISIONS.md](./DECISIONS.md), [ROADMAP.md](./ROADMAP.md), and root [README.md](../README.md).

---

## 1. High-Level Architecture & Data Flow

Authorly is a **DOM-first, `contentEditable`-based rich-text editor** wrapped in React components. There is no canonical virtual AST or schema-validated document store during editing; the live DOM inside `contentRef.current` (`<div class="cb-content">`) **is** the source of truth.

```
┌───────────────────────────────────────────────────────────────────────────┐
│                         React Presentation Shell                          │
│  AuthorlyEditor (Editor.tsx)                                              │
│   ├── Toolbar (Toolbar.tsx) ──► portals (popovers, link, calendar, time)  │
│   ├── <div ref={contentRef} class="cb-content">                           │
│   │     └── <div class="cb-block" data-block-id data-block-type>          │
│   │           ├── .cb-block-controls (add, drag handle)                   │
│   │           ├── .cb-block-content ──► blockRegistry.createBlock(...)    │
│   │           └── .cb-block-actions (move up/down, delete)                │
│   ├── BlockMenu (BlockMenu.tsx)                                           │
│   ├── StatusBar (StatusBar.tsx)                                           │
│   ├── SelectionToolbar (SelectionToolbar.tsx) ──► portal                  │
│   └── ExcalidrawModal (ExcalidrawModal.tsx) ──► portal                    │
└───────────────────────────────────────────────────────────────────────────┘
         │
         ├── Edits mutate DOM directly (browser contentEditable + execCommand + Range API)
         ├── Undo/Redo snapshots capture contentRef.current.innerHTML strings
         ├── getHTML() clones each .cb-block's inner block, strips UI/classes, outputs HTML
         └── AuthorlyRenderer / processHtml() transforms saved HTML for display
```

### Actual Editing-to-Publishing Pipeline

1. **Initialization:** `initialContent` is parsed via `tempDiv.innerHTML = initialContent` (**unsanitized**), iterated by direct `tempDiv.children`, classified by `detectBlockType()`, extracted via `extractBlockData()`, and recreated as `.cb-block` DOM wrappers ([Editor.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Editor.tsx#L385-L410)).
2. **User Input:** Native `contentEditable` edits fire `onInput` → markdown shortcut check → `applyHashtagStyling()` → `updateState()` (word/char counts) → debounced `emitChange()` (300 ms, calls `getHTML()`) → debounced `saveToHistory()` (1,000 ms, snapshots `contentRef.current.innerHTML`).
3. **Persistence (`getHTML`):** Clones each block element inside `.cb-block-content`, strips editor controls/attributes/classes, optionally adds Cloudinary optimization & `srcset` attributes, and serializes concatenated `outerHTML` ([Editor.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Editor.tsx#L643-L813)).
4. **Rendering (`AuthorlyRenderer` / `processHtml`):** Enhances `<pre><code>` (Prism highlighting or copy wrapper), adds heading IDs, marks checked checklist `<li>`s, strips leftover editor-only classes, and renders via `dangerouslySetInnerHTML` ([Renderer.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Renderer.tsx#L94-L1120)).

---

## 2. Editor Lifecycle (`src/components/Editor.tsx`)

### 2.1 Mount & Initialization
- `allBlocks` are registered into singleton `blockRegistry` on mount (`L171-175`).
- `isMounted` flips to `true` after first render (`L178-180`) so `editorInstance` (`useMemo`, `L1606-1661`) can populate with `contentRef.current`.
- Initial content effect (`L385-454`) guards against re-running via `initialContentLoadedRef` (making `initialContent` truly initial-only; subsequent prop changes are ignored). Its dependency array is `[readOnly]`.
  - If `contentRef.current.children.length === 0`, an empty `paragraph` block is inserted (`L407-410`).
  - Saves initial history snapshot after a `100 ms` `setTimeout` (`L415-419`).
  - Initializes `initDragDrop(...)` when `!readOnly` (`L427-452`), **without storing or calling its cleanup function**.

### 2.2 Block Detection & Extraction (`detectBlockType` / `extractBlockData`)
Used by initial mount (`L398-399`), `setHTML()` (`L825-826`), and `handlePaste()` (`L4367-4368`):
- `detectBlockType(element)` (`L469-506`) maps HTML tag names (`h1`-`h6`, `ul`, `ol`, `blockquote`, `pre`, `figure`, `hr`, `table`, `aside`, `details`) and `div` class substrings (`code`, `callout`, `divider`, `table`, `link-preview`). **Unrecognized elements default to `'paragraph'`**, including `.cb-excalidraw` and inline `.cb-date-inline`/`.cb-time-inline`.
- `extractBlockData(element, type)` (`L509-622`) pulls content/metadata for `heading`, `paragraph`, lists, `quote`, `code`, `image`, `divider`, `callout`, `accordion`, `table`, and `linkPreview`. **`video` and `excalidraw` have no `case` branches**, returning `{ type }` without data.

### 2.3 Event Delegation & Keyboard Handling
- React synthetic handlers on `<div class="cb-content">` (`L4563-4584`): `onClick` (`handleBlockClick`, `handleBlockControlClick`), `onKeyDown`, `onInput`, `onCopy`, `onCut`, `onPaste`, `onFocus`, `onBlur`, `onMouseOver`, `onMouseOut`.
- Imperative DOM listeners on `contentRef.current` (`L1968-2307` & `L2310-2429`):
  - `change` on `.cb-image-input`
  - `input` on `.cb-image-alt-input`
  - `click` for image align/crop/retry, checklist `.cb-checkbox`, `.cb-excalidraw-placeholder`, `.cb-excalidraw-edit-btn`, and callout icon/dropdown (`handleClickCallout`)
  - `keydown` for `Enter` in `.cb-video-url-input` and `.cb-image-url-input`
  - Capture-phase `paste` guard (`handleInputPaste`, `L2225-2236`) calling `e.preventDefault()` on non-`INPUT`/`TEXTAREA` targets so only React `onPaste` processes clipboard data
  - Image resize `mousedown` on `.cb-image-resize-handle` + `document` `mousemove`/`mouseup` with `requestAnimationFrame` throttling.
- Container-level `onKeyDown` (`handleContainerKeyDown`, `L4059-4119`) handles `Escape` (clear multi-block selection), `Ctrl/Cmd+Shift+A` (select all blocks), and `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y` when no `contenteditable` child is focused.

### 2.4 History & Undo/Redo (`L113-128`, `L1115-1459`)
- **Snapshot format:** Full `contentRef.current.innerHTML` (`getEditorStateHTML`), `{ blockId, offset, isCollapsed }` (`captureCursorPosition`), `selectedBlockIds[]`, `operation`, and `timestamp`.
- **Two save paths:**
  - `saveToHistoryImmediate()` (`L1259-1307`): skips identical `html`, throttles edits `< 50 ms` apart if `|len diff| < 10`, caps `undoStackRef` at **50 entries**, clears `redoStackRef`.
  - `saveToHistory()` (`L1321-1323`): debounced by **1,000 ms** (`debouncedSaveToHistory`).
- **Restore (`handleUndo` / `handleRedo`):** Cancels pending debounced save, pushes current HTML to opposite stack if changed, sets `contentRef.current.innerHTML = entry.html`, and uses double `requestAnimationFrame` to restore cursor offset and `selectedBlockIds`.
- **Limitation (`VERIFIED FINDING`):** Replacing `contentRef.current.innerHTML` directly during undo/redo drops imperative closures attached inside `codeBlock.create` (`copyBtn.onclick`, `langSelect.onchange`, `ensureCodeFocus`) and `accordionBlock.create` (`summary` `click`/`keydown`, `chevron` `click`).

### 2.5 `getHTML`, `setHTML`, Cleanup & Unmount
- `getHTML(options)` (`L643-813`): See Section 5.
- `setHTML(html, restoreFocus)` (`L816-846`): Clears `contentRef.current`, parses `html` via `tempDiv.innerHTML` (unsanitized), recreates blocks, optionally focuses first `[contenteditable="true"]`. Does **not** push to history or call `updateState()`/`emitChange()`.
- **Unmount cleanup:** Cancels `debouncedSaveToHistory` and `emitChange` (`L1326-1332`, duplicated at `L4536-4540`), removes image/click/resize listeners (`L2297-2306`, `L2422-2428`). `initDragDrop` listeners on `contentRef.current` are **not** cleaned up.

---

## 3. Block Architecture (`src/core/block-registry.ts`, `src/blocks/`)

### 3.1 `BlockDefinition` Contract (`src/core/types.ts#L48-76`)
Each block exports an object with:
`name: BlockType`, `tag: string`, `editable: boolean`, `allowedChildren`, `className?`, `icon?`, `label`, `shortcut?`, `create(data?) => HTMLElement`, `getData(element) => any`, `update(element, data) => void`.

### 3.2 Registration & Built-in vs Custom Blocks
- `blockRegistry` (`src/core/block-registry.ts`) stores definitions in `Map<BlockType, BlockDefinition>`.
- Built-in blocks are listed in `allBlocks` (`src/blocks/index.ts#L80-102`, 21 entries across 16 `BlockType` names; `heading1Block..heading6Block` all use `name: 'heading'`, so only `heading6Block` remains in the map).
- Custom blocks can be registered via `blockRegistry.register(def)` or `editorInstance.registerBlock(def)`.
- **`VERIFIED FINDING`:** `BlockMenu` (`src/components/BlockMenu.tsx#L39-163`) uses a static `BLOCK_MENU_ITEMS` array instead of reading `blockRegistry.getAll()`, so custom registered blocks are **not** discoverable in the `/` menu (and `excalidraw` is missing from `BLOCK_MENU_ITEMS`).
- Detailed per-block behavior is documented in [BLOCKS.md](./BLOCKS.md).

---

## 4. Selection & Inline Formatting

### 4.1 Selection Management
Three separate selection helpers exist across the codebase:
1. `src/core/selection.ts`: `getSelectionState`, `saveSelection`, `restoreSelection`, `setCursorPosition`, `getCursorOffset`, `isCursorAtStart`, `isCursorAtEnd`, `wrapSelection`, `unwrapElement`, `findElementsInSelection`.
2. `src/components/Editor.tsx`: `captureCursorPosition` / `restoreCursorPosition` (`L1115-1256`) using `TreeWalker` over text nodes, plus `applyHashtagStyling` cursor counting (`L3808-3968`).
3. `src/components/Toolbar.tsx` & `SelectionToolbar.tsx`: `savedRangeRef` captured on `onMouseDown` before popovers steal focus, restored via `selection.removeAllRanges(); selection.addRange(savedRangeRef.current)`.

### 4.2 Inline Formatting Commands (`src/core/commands.ts`, `Toolbar.tsx`, `SelectionToolbar.tsx`)

| Format | Mechanism | Tag / Attribute Produced | Notes |
|---|---|---|---|
| Bold / Italic / Underline / Strikethrough | `document.execCommand('bold' \| 'italic' \| 'underline' \| 'strikeThrough')` | Browser-dependent (`<b>`/`<strong>`, `<i>`/`<em>`, `<u>`, `<s>`/`<strike>`) | Deprecated DOM API; `Toolbar` tracks state via `document.queryCommandState(...)` (`L149-154`). |
| Inline Code | `toggleFormat('code', container)` (`commands.ts#L53-85`) | `<code>...</code>` | Uses `findElementsInSelection` + `unwrapElement` to avoid nesting; `Editor.tsx` escapes trailing `<code>` on `ArrowRight`/`Space` (`L2844-2916`) using `\u200B` or space text node. |
| Link | `insertLink()` (`commands.ts#L126-218`) | `<a href="..." class="cb-link" target="_blank" rel="noopener noreferrer">` | Auto-prepends `https://` if no scheme regex matches; accepts `javascript:` if explicitly typed (`^[a-z][a-z0-9+.-]*:` matches `javascript:`!). |
| Text Color / Highlight | `document.execCommand('foreColor' \| 'hiliteColor')` | `<font color>` or `<span style="color/background-color">` | Browser-dependent markup; `SelectionToolbar` & `Toolbar` duplicate color palettes. |
| Font Family | `document.execCommand('fontName')` (`SelectionToolbar` only) | `<font face="...">` | `<font>` is not in `sanitizeHtml` `ALLOWED_TAGS` and is stripped on paste. |
| Font Size | `setFontSize()` (`commands.ts#L282-306`, `SelectionToolbar` only) | `<span style="font-size: ...">` | `font-size` is not in `sanitizeHtml` `ALLOWED_CSS_PROPERTIES` and is stripped on paste. |
| Text Case | `Toolbar.tsx#L985-1062` vs `SelectionToolbar.tsx#L410-435` | Plain text replacement | `Toolbar` sets `data-original-text` / `data-text-case` on the ancestor element (breaks for multiple selections in one block); `SelectionToolbar` calls `execCommand('insertText')` without toggle support. Both strip nested inline HTML tags in selection. |
| Hashtags | `applyHashtagStyling()` (`Editor.tsx#L3804-3969`) | `<span class="cb-hashtag">#word</span>` | Runs on every `input`; rebuilds `element.innerHTML` from `plainText`, **erasing** existing inline formatting inside that block when hashtags are present. |
| Inline Date / Time | `Toolbar.tsx` (`L876-982`), `Editor.tsx` (`L4428-4498`) | `<span class="cb-date-inline" data-date="..." contenteditable="false">` / `<span class="cb-time-inline" data-time data-hour data-minute data-period data-timezone contenteditable="false">` | Hover portals on `.cb-date-inline` and `.cb-time-inline` are owned by `Toolbar.tsx` (`L350-494`)—they stop working if `showToolbar={false}`. |

---

## 5. HTML Representations, Persistence & Rendering

Authorly produces **four distinct HTML representations** across its lifecycle:

1. **Editor Live DOM HTML (`getEditorStateHTML`):**
   - Full `<div class="cb-block" data-block-id data-block-type>` wrappers, `.cb-block-controls`, `.cb-block-actions`, `contenteditable="true"`, `data-placeholder`, `.cb-image-controls`, `.cb-image-alt-editor`, `.cb-image-resize-handle`, `.cb-table-controls`, `.cb-code-toolbar`, `.cb-callout-type-selector`.
   - Stored in `undoStack` / `redoStack`.
2. **Persisted / Output HTML (`getHTML(options)`):**
   - With default options (`stripEditorUI: true, stripDataAttributes: true, optimizeImages: true, addResponsiveImages: true`):
     - Strips `data-placeholder`, `contenteditable`, `data-block-id`, `data-width`, `data-height`, `data-public-id`.
     - Removes `.cb-code-toolbar`, `.cb-image-controls`, `.cb-table-controls`, `.cb-callout-type-selector`, `.cb-image-uploading`, `.cb-image-error`, `.cb-image-alt-editor`, unwraps `.cb-image-resizable` and `.cb-image-container`.
     - Strips **every CSS class starting with `cb-`** across the block and all descendants (`L715-732`).
     - Special serialization: `code` → `<pre data-language="${lang}"><code>${codeEl.textContent}</code></pre>` (**note:** unescaped `codeEl.textContent` inside template string at `L798`!), `divider` → `<hr>`.
     - Note: `.cb-image-placeholder` / `.cb-video-placeholder` / `.cb-excalidraw-placeholder` / `.cb-excalidraw-edit-btn` are **not** stripped by `getHTML()` if a block has no content yet.
3. **Pasted HTML (`sanitizePaste` in `src/paste/sanitize.ts`):**
   - Cleans Office/Google Docs tags, then filters DOM nodes against `ALLOWED_TAGS` and `ALLOWED_ATTRIBUTES`.
4. **Rendered HTML (`processHtml` / `AuthorlyRenderer` in `src/components/Renderer.tsx`):**
   - Browser path uses `DOMParser`; Node/SSR path uses regexes (`_processHtmlRegex`).
   - Adds `id="heading-${index}"` to headings without IDs, wraps `<pre><code>` in `.cbr-code-wrapper` (or splits out `<SyntaxHighlightedCode />` in React), adds `cbr-checked-item` to checked `<li>`s, removes `.cb-image-controls`, `.cb-image-placeholder`, `.cb-video-placeholder`, `.cb-image-resize-handle`, `.cb-callout-type-selector`, and forces `target="_blank" rel="noopener noreferrer"` on `<a>` without `target`.
   - **Data loss on round-trip (`getHTML` → `setHTML`):** Stripping `cb-*` classes removes `.cb-excalidraw`, `.cb-link-preview`, `.cb-date-inline`, `.cb-time-inline`, `.cb-hashtag`, `.cb-callout`, `.cb-quote-content`, `.cb-accordion-content`. `detectBlockType`/`extractBlockData` lose Excalidraw, Video, Quote citations, and Divider styles on reload.

---

## 6. Media, Uploads & Excalidraw

- **Routing (`src/services/uploadService.ts`):** `ImageUploadService` validates `maxSizeBytes` (default 10 MB) and `allowedTypes` (`jpeg`, `png`, `gif`, `webp`, `svg+xml`), then dispatches to `'cloudinary'`, `'s3'`, or `'custom'`.
- **Cloudinary (`src/services/cloudinaryUpload.ts`):** Client-side `POST` via `XMLHttpRequest` to `https://api.cloudinary.com/v1_1/${cloudName}/image/upload` using unsigned `uploadPreset` (supports `folder`, `tags`, optional `apiKey`, and `onProgress`).
- **S3 (`src/services/s3Upload.ts`):** `POST`s metadata to `config.apiEndpoint || '/api/s3/presigned-url'`, receives `{ presignedUrl, publicUrl, key }`, then `PUT`s the file directly to `presignedUrl` via XHR and reads natural image dimensions via `URL.createObjectURL`.
- **Fallback (`Editor.tsx#L1819-1867`):** When `imageUploadConfig` is omitted, reads file as base64 Data URL via `FileReader` (`createImageFromFile`), enforcing a 10 MB cap.
- **Resize & Crop (`Editor.tsx#L2310-2429`, `image.ts#L248-680`):** Drag handles set inline `width` on `<img>`; `createCropModal` renders an imperative DOM modal, draws crop to `<canvas>`, and exports `canvas.toDataURL('image/png')` (replacing cloud URLs with PNG base64 on crop!).
- **Excalidraw (`excalidraw.ts`, `ExcalidrawModal.tsx`):** Saves exported PNG data URL as `<img class="cb-excalidraw-image" src="data:image/png;base64,...">`, `elements` JSON in `data-excalidraw-elements` (1 MB limit), and `appState` JSON in `data-excalidraw-appstate` (500 KB limit) directly inside the HTML DOM.

---

## 7. Public API & Customization (`src/index.ts`)

- **Primary Components:** `AuthorlyEditor` (ref `EditorRef`), `AuthorlyRenderer` (`AuthorlyRendererProps`), `AuthorlyTOC` (`AuthorlyTOCProps`), `Toolbar`, `BlockMenu`, `BlockWrapper`, `StatusBar`, `MetadataPanel`.
- **Deprecated Aliases:** `ContentBlocksEditor`, `ContentBlocksRenderer`, `TableOfContents` (+ prop types).
- **Note on `Editor.tsx` unused/unimplemented props:** `AuthorlyEditorProps` declares `blocks`, `inlineFormats`, `toolbarPosition: 'floating'` (`'floating'` is not rendered in `Editor.tsx#L4559-4588`), while `EditorInstance.registerCommand` and `EditorInstance.executeCommand` are empty no-ops (`Editor.tsx#L1656-1657`).
- **Styling Entrypoints (`package.json#L21-25`):** `./styles` / `./styles.css` → `dist/authorly.css`; `./styles/renderer` / `./styles/renderer.css` → `dist/renderer.css`.
- **Customizability Today:** CSS variables (`--cb-*` in `src/styles/editor.css#L7-55`), `.cb-dark` class, `classPrefix` prop (partially wired: `Editor.tsx#L543-544` uses `classPrefix` on root/content, while inner blocks and CSS hardcode `cb-`), `blockRegistry.register()`, and `customUpload`.
