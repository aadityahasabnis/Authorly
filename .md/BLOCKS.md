# Authorly — Built-in Block & Inline Element Reference

> **Classification:** `STAGE 1 BASELINE RECORD` — In Remapping Phase D, canonical block modules moved under `src/blocks/{text,lists,rich,media,embeds}/` with thin `0.x` shims at `src/blocks/*.ts`, `headingBlock` was deduplicated in `blockRegistry` (`BUG-014`), and `checkList`, `quote`, `code`, `callout`, `accordion`, `video`, `linkPreview`, and `excalidraw` round-trip/escaping bugs were fixed. Historical Stage 1 details below are retained for traceability.

---

## 1. Summary Matrix (16 `BlockType`s + 2 Inline Interactive Elements)

| `BlockType` | Source | `BlockDefinition.tag` | Actual Root Element Created | Editable? | `getHTML()` Output (default options) | Round-Trips in `setHTML()`? |
|---|---|---|---|---|---|---|
| `paragraph` | `blocks/paragraph.ts` | `p` | `<p class="cb-paragraph" contenteditable="true">` | Yes | `<p>...</p>` | Yes |
| `heading` | `blocks/heading.ts` | `h1`..`h6` | `<h{1-6} class="cb-heading cb-h{1-6}" contenteditable="true">` | Yes | `<h{1-6}>...</h{1-6}>` | Yes (`level` parsed from tag) |
| `bulletList` | `blocks/list.ts` | `ul` | `<ul class="cb-list cb-bulletList">` | Yes (`<li>`) | `<ul><li>...</li></ul>` | Partial (nested `<ul>`/`<ol>` stripped on reload!) |
| `numberedList` | `blocks/list.ts` | `ol` | `<ol class="cb-list cb-numberedList">` | Yes (`<li>`) | `<ol><li>...</li></ol>` | Partial (nested lists stripped on reload!) |
| `checkList` | `blocks/list.ts` | `ul` | `<ul class="cb-list cb-checkList">` | Yes (`<span class="cb-checklist-content">`) | `<ul><li><div><input type="checkbox"><span>...</span></div></li></ul>` | Partial (nested lists stripped; `checkbox.checked` property not synced to `checked` attribute!) |
| `quote` | `blocks/quote.ts` | `blockquote` | `<blockquote class="cb-quote">` | Yes (`<p>`, `<cite>`) | `<blockquote><p>...</p>[<cite>...</cite>]</blockquote>` | Broken (`extractBlockData` puts `<p>` inside `<p>`, loses `<cite>`) |
| `code` | `blocks/code.ts` | `pre` | `<div class="cb-code-wrapper">` | Yes (`<code>`) | `<pre data-language="..."><code>...</code></pre>` | Yes (`<code>` textContent unescaped bug in `getHTML`) |
| `image` | `blocks/image.ts` | `figure` | `<figure class="cb-image">` | Caption only | `<figure><img ...><figcaption>...</figcaption></figure>` | Partial (`width`/`height`/`align` lost in `extractBlockData`) |
| `video` | `blocks/video.ts` | `figure` | `<figure class="cb-video">` | Caption only | `<figure><div><iframe\|video></div><figcaption>...</figcaption></figure>` | **No** (`extractBlockData` has no `video` case) |
| `divider` | `blocks/divider.ts` | `hr` | `<div class="cb-divider-wrapper"><hr>` | No | `<hr>` | Partial (`style` dashed/dotted lost) |
| `callout` | `blocks/callout.ts` | `aside` | `<aside class="cb-callout cb-callout-{type}">` | Yes (body/title) | `<aside data-callout-type="...">...</aside>` | Partial (strips `cb-callout-body`, `title` lost) |
| `accordion` | `blocks/accordion.ts` | `details` | `<details class="cb-accordion">` | Yes (summary span + body) | `<details><summary><span>...</span><svg>...</svg></summary><div>...</div></details>` | Partial (`cb-accordion-content` stripped → body lost on reload!) |
| `table` | `blocks/table.ts` | `table` | `<div class="cb-table-wrapper"><table>` | Yes (`<th>`/`<td>`) | `<div><table>...</table></div>` | Yes (detected via `table` or `div` fallback) |
| `linkPreview` | `blocks/linkPreview.ts` | `div` | `<div class="cb-link-preview">` | No | `<div data-url="...">...</div>` | **No** (`cb-link-preview` class stripped → becomes `paragraph`) |
| `date` | `blocks/date.ts` | `span` | `<span class="cb-date-inline" data-date="...">` | No | Inline `<span>Fri, 17 July 2024</span>` inside parent block | **No** (`cb-date-inline` stripped; not a block; docs claim `<time>`) |
| `excalidraw` | `blocks/excalidraw.ts` | `div` | `<div class="cb-excalidraw">` | No | `<div data-excalidraw-elements="..." data-excalidraw-appstate="..."><div><img ...><button>Edit Drawing</button></div></div>` | **No** (`cb-excalidraw` stripped, `detectBlockType` & `extractBlockData` miss it) |
| *Time (toolbar-only)* | `Toolbar.tsx` | — | `<span class="cb-time-inline" data-time ...>` | No | Inline `<span>12:00 AM IST</span>` | **No** (`cb-time-inline` class stripped) |

---

## 2. Detailed Block Specifications

### 2.1 `paragraph` (`src/blocks/paragraph.ts`)
- **Creation:** `<p class="cb-paragraph" contenteditable="true" data-block-id data-block-type="paragraph">`, sets `data-placeholder="Type something..."` when empty; sets `style.textAlign` if `align` provided (`L18-47`).
- **Data Extraction:** `{ id, type: 'paragraph', content: element.innerHTML, align, className }` (`L49-57`).
- **Paste/Markdown:** Default fallback block; markdown triggers at start of `<p>` (`- `, `* `, `1. `, `[] `, `> `, `# `, `## `, `### `) transform via `Editor.tsx#L3980-4041`.
- **Known Issues:** Assigns `data.content` via `innerHTML` without sanitization (`L30`, `L62`).

### 2.2 `heading` (`src/blocks/heading.ts`)
- **Creation:** Factory `createHeadingBlock(defaultLevel)` produces `heading1Block..heading6Block` (`L8-78`) and `createHeading(level, data)` (`L81-84`). Sets `data-heading-level` and `data-placeholder`.
- **Known Bug (`VERIFIED FINDING`):** All 6 definitions set `name: 'heading'` (`L10`). When `src/blocks/index.ts#L80-102` registers `allBlocks`, `blockRegistry` (`Map<BlockType, BlockDefinition>`) keeps only `heading6Block` (`heading1Block`..`heading5Block` are overwritten). Works in `Editor.tsx` only because `createBlockWithControls('heading', { level })` passes `data.level`, which `create()` reads (`L21`) before falling back to `defaultLevel` (`6`). Calling `blockRegistry.createBlock('heading')` without `level` creates `<h6>`.
- **Shortcuts:** `Ctrl/Cmd+1/2/3` (`Editor.tsx#L2816-2838`) bypasses `heading.ts` and injects raw HTML `<h{level} class="cb-heading cb-h{level}" contenteditable="true">${content}</h{level}>` (omitting `data-heading-level`, `data-block-id`, `data-block-type` on inner `<h>`).

### 2.3 `bulletList`, `numberedList`, `checkList` (`src/blocks/list.ts`)
- **Structure:** `<ul|ol class="cb-list cb-{type}">` with `<li class="cb-list-item" data-item-id>`. Nested lists use `.cb-nested-list.cb-{type}` inside parent `<li>` (`L44-51`).
- **Checklist DOM:** `<li>` contains `<div class="cb-checklist-wrapper">` → `<input type="checkbox" class="cb-checkbox" tabindex="-1">` + `<span class="cb-checklist-content" contenteditable="true">` (`L15-37`).
- **Known Bugs:**
  1. `Editor.tsx` `extractBlockData` (`L536`) executes `liClone.querySelectorAll('ul, ol').forEach(sub => sub.remove())` — **all nested lists are permanently discarded** on `initialContent` load, `setHTML()`, and paste!
  2. `Editor.tsx#L2076` toggles `li.classList.toggle('cb-checked', checkbox.checked)` on click, **without updating the HTML `checked` attribute** (`checkbox.setAttribute('checked', '')`). Since `innerHTML`/`outerHTML` serializes attributes rather than DOM `.checked` property, **checked state is lost** in `getHTML()`, `undo`/`redo` snapshots, and `AuthorlyRenderer`!

### 2.4 `quote` (`src/blocks/quote.ts`)
- **Structure:** `<blockquote class="cb-quote">` containing `<p class="cb-quote-content" contenteditable="true">` and optional `<cite class="cb-quote-citation" contenteditable="true">` (`L18-45`).
- **Known Bug:** `Editor.tsx#L558-560` sets `data.content = element.innerHTML`, so reloading `<blockquote><p>Text</p></blockquote>` nests `<p><p>Text</p></p>` inside the inner `<p class="cb-quote-content">`, and `<cite>` is folded into `content` rather than `citation`.

### 2.5 `code` (`src/blocks/code.ts`)
- **Structure:** `<div class="cb-code-wrapper" data-language="...">` → `.cb-code-toolbar` (Mac dots, `<select class="cb-code-language">`, `<button class="cb-code-copy">`) + `<pre class="cb-code-block"><code class="cb-code language-..." contenteditable="true" spellcheck="false">` (`L46-178`).
- **Security:** `create()` and `update()` write `code.textContent = data.content` (`L118`, `L196`) — safe against script injection inside the editor.
- **Known Bugs:**
  1. `Editor.tsx` `getHTML()` (`L798`) constructs `` `<pre data-language="${lang}"><code>${codeEl.textContent}</code></pre>` `` using unescaped `codeEl.textContent`! Any `<` or `>` in code (e.g., JSX/HTML/generics like `Array<string>`) is emitted as raw HTML tags instead of `&lt;`/`&gt;`, breaking output HTML and risking XSS when rendered.
  2. Same unescaped `codeEl.textContent` bug occurs in `getCleanSelectionHTML()` (`Editor.tsx#L961`, `L1081`).
  3. Imperative listeners (`langSelect.onchange`, `copyBtn.onclick`, `ensureCodeFocus`) are lost after `undo`/`redo` because `setEditorStateHTML` restores raw `innerHTML`.

### 2.6 `image` (`src/blocks/image.ts` + `Editor.tsx`)
- **Structure:** `<figure class="cb-image" data-align?>` → `<div class="cb-image-container">` (either `.cb-image-placeholder` with file `<input>` + URL `<input>`, or `.cb-image-resizable` with `<img>` + 6 `.cb-image-resize-handle`s) + optional `.cb-image-controls` + optional `.cb-image-alt-editor` + `<figcaption contenteditable="true">`.
- **Upload Lifecycle (`Editor.tsx#L1788-1928`):** File input change → `saveToHistoryImmediate()` → either Base64 `FileReader` (≤10 MB) or `ImageUploadService.upload()` → `setImageSrc()` → `addImageControls()`.
- **URL Input Lifecycle (`Editor.tsx#L2169-2218`):** `Enter` in `.cb-image-url-input` → `setImageSrc()` + duplicates `.cb-image-controls` inline (does **not** add `.cb-image-alt-editor`, unlike `addImageControls`).
- **Known Bugs:**
  1. `image.ts` `createCropModal` (`L315`) interpolates `imageSrc` unescaped into `innerHTML`.
  2. `extractBlockData` (`Editor.tsx#L567-573`) omits `width`, `height`, and `align`, losing image dimensions and alignment on reload.
  3. `getHTML()` (`L770-780`) defaults `width="800"` and `height="600"` for non-Cloudinary external URLs if `data-width`/`data-height` are absent, potentially distorting aspect ratios.
  4. `getHTML()` does not remove `.cb-image-placeholder` if an empty image block is saved.
  5. Cropping an image (`Editor.tsx#L2045`) sets `img.src` to a PNG base64 `data:` URL instead of re-uploading to Cloudinary/S3; external CORS images without `Access-Control-Allow-Origin` fail `cropImage()` due to `img.crossOrigin = 'anonymous'`.

### 2.7 `video` (`src/blocks/video.ts`)
- **Structure:** `<figure class="cb-video">` → `<div class="cb-video-container">` (placeholder, `<iframe class="cb-video-iframe">`, or `<video class="cb-video-element" controls>`) + `<figcaption contenteditable="true">`.
- **URL Handling (`getEmbedUrl`, `L148-191`):** Validates `http:`/`https:`, rewrites YouTube (`watch?v=`, `embed/`, `youtu.be/`), Vimeo, and Dailymotion URLs to embed URLs.
- **Known Bugs:**
  1. `extractBlockData` (`Editor.tsx#L509-622`) has **no `case 'video'`**, so reloading saved video HTML creates an empty placeholder instead of the video.
  2. Non-embed URLs (including `javascript:` if passed programmatically, or `youtube.com/shorts/...`) fall into `<video src={data.src}>` without URL protocol validation (`L48-58`, `L214-219`).

### 2.8 `divider` (`src/blocks/divider.ts`)
- **Structure:** `<div class="cb-divider-wrapper" contenteditable="false"><hr class="cb-divider" data-style?></div>`.
- **Known Bug:** `getHTML()` (`Editor.tsx#L804-806`) outputs `<hr>\n`, discarding `data-style` (`solid`/`dashed`/`dotted`), and `extractBlockData` hardcodes `data.style = 'solid'` (`L575`).

### 2.9 `callout` (`src/blocks/callout.ts`)
- **Structure:** `<aside class="cb-callout cb-callout-{type}" data-callout-type>` → `.cb-callout-icon-container` (clickable `.cb-callout-icon` + `.cb-callout-type-selector` dropdown for `info`, `success`, `warning`, `error`, `note`) + `.cb-callout-content` (optional `.cb-callout-title` + `.cb-callout-body`).
- **Known Issues:** `getHTML()` preserves `.cb-callout-icon` SVG inside the saved HTML, but strips `cb-*` classes—including `.cb-callout-body` and `.cb-callout-title`—so `extractBlockData` (`L579`) falls back to `element.innerHTML` and includes the SVG icon markup inside the editable body on reload! Also `aside` is not in `sanitizeHtml` `ALLOWED_TAGS`.

### 2.10 `accordion` (`src/blocks/accordion.ts`)
- **Structure:** `<details class="cb-accordion">` → `<summary class="cb-accordion-title">` (`.cb-accordion-title-text` `<span>` + `.cb-accordion-chevron` SVG) + `<div class="cb-accordion-content" contenteditable="true">`.
- **Known Bugs:**
  1. `getHTML()` strips `cb-accordion-content` class (`L715-732`), while `extractBlockData` (`L583`) queries `element.querySelector('.cb-accordion-content')` — returning `null`! Accordion body content is **lost on reload**.
  2. `summary` `keydown` (`L64`) calls `document.execCommand('insertText', false, ' ')` for Space; imperative `summary`/`chevron` listeners are lost after undo/redo.

### 2.11 `table` (`src/blocks/table.ts`)
- **Structure:** `<div class="cb-table-wrapper">` → `<table class="cb-table">` (`tr` with `th` for header row and `td` for body, `contenteditable="true"`) + `.cb-table-controls` (Row/Col add/delete buttons).
- **Known Issues:** `getHTML()` strips `.cb-table-controls` and `cb-*` classes, outputting `<div><table>...</table></div>`. Reloading `<div><table>...</table></div>` works only because `extractBlockData('table')` queries `tr` (`L590`), though `detectBlockType` on an unwrapped `<div>` relies on `className.includes('table')` (so `<div><table>...</table></div>` without `cb-table-wrapper` class falls back to `'paragraph'`!).

### 2.12 `linkPreview` (`src/blocks/linkPreview.ts` + `src/utils/opengraph.ts`)
- **Structure:** `<div class="cb-link-preview" data-url="..." contenteditable="false">` containing loading spinner, card `<a>`, or simple link fallback.
- **Known Bugs (`VERIFIED FINDING`):**
  1. **XSS:** `createLinkPreviewElement` (`L45-102`) interpolates `preview.url`, `preview.image`, `preview.title`, `preview.description`, `data.url` directly into `innerHTML` with zero HTML escaping.
  2. **Fake fetch:** `fetchLinkPreview` (`opengraph.ts#L64-98`) never performs network OpenGraph fetching; it derives `title` and `siteName` from `new URL(url)` locally.
  3. **Round-trip & type errors:** `getData()` (`L149-153`) returns only `{ url }` (missing `id`, `type`); `getHTML()` strips `cb-link-preview` class so reload falls back to `paragraph`; `getHTML()` leaves `.cb-link-preview-actions` edit/remove buttons in persisted HTML.

### 2.13 `excalidraw` (`src/blocks/excalidraw.ts` + `ExcalidrawModal.tsx`)
- **Structure:** `<div class="cb-excalidraw">` containing either `.cb-excalidraw-placeholder` or `.cb-excalidraw-wrapper` (`<img class="cb-excalidraw-image" src="data:image/png;base64,...">` + `<button class="cb-excalidraw-edit-btn">`) with `data-excalidraw-elements` (≤1 MB JSON) and `data-excalidraw-appstate` (≤500 KB JSON) on `.cb-excalidraw`.
- **Known Bugs (`VERIFIED FINDING`):**
  1. **Round-trip loss:** `getHTML()` strips `cb-excalidraw` class (`L715-732`), `detectBlockType` has no `.cb-excalidraw` check (`L496-502`), and `extractBlockData` has no `'excalidraw'` case (`L509-622`). Reloading saved HTML turns the drawing into a `paragraph` containing raw HTML/button.
  2. **UI leak in output:** `getHTML()` leaves `.cb-excalidraw-edit-btn` ("Edit Drawing" button) and `.cb-excalidraw-placeholder` in published HTML.
  3. **Omission from `/` menu:** `BlockMenu.tsx` omits `excalidraw` from `BLOCK_MENU_ITEMS` (only reachable via Toolbar Insert popover or `insertBlock('excalidraw')`).
  4. **Docs mismatch:** `README.md` and `BLOCKS.md` document `<figure>` with SVG/PNG, whereas implementation emits `<div>` with base64 PNG `<img>` + JSON attributes.

### 2.14 Inline `date` (`src/blocks/date.ts`), `time` (`Toolbar.tsx`), and `#hashtag` (`Editor.tsx`)
- **Inline Date:** Created by `Toolbar.tsx` (`L914-918`) and `Editor.tsx` (`L4453-4457`) as `<span class="cb-date-inline" data-date="..." contenteditable="false">Fri, 17 July 2024</span>` (does **not** use `dateBlock` or `<time>`). `getHTML()` strips `.cb-date-inline`; `sanitizeHtml()` strips `data-date`.
- **Inline Time:** Created only in `Toolbar.tsx` (`L960-968`) as `<span class="cb-time-inline" data-time data-hour data-minute data-period data-timezone contenteditable="false">`. Not represented in `BlockType` or `src/blocks/`. `getHTML()` strips `.cb-time-inline`; `sanitizeHtml()` strips all `data-*` attributes.
- **Hashtags:** `Editor.tsx#L3804-3969` wraps `#[\w\d_]+` in `<span class="cb-hashtag">`, rebuilding the containing editable element's `innerHTML` from `plainText` and destroying inline formatting in that block. `getHTML()` strips `.cb-hashtag`.
