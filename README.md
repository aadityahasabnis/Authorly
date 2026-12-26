<h1 align="center">Authorly — Rich Text Editor for Blogs &amp; Publishing</h1>

<p align="center">
  <strong>A DOM-first React rich text editor producing clean, sanitized semantic HTML.</strong><br>
  Zero proprietary document AST. Optional Excalidraw lazy-loaded on demand.
</p>

<p align="center">
  <a href="#installation">Installation</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#components">Components</a> •
  <a href="#api-reference">API</a> •
  <a href="#bundle-sizes">Bundle Sizes</a> •
  <a href="#security">Security</a> •
  <a href="#contributing">Contributing</a>
</p>

---

## Highlights

- **Semantic HTML output** — store plain HTML strings directly in your database without a JSON AST.
- **16 built-in `BlockType`s** — paragraphs, headings (`h1`–`h6`), bullet/numbered/checklist lists, quotes, code blocks, images, videos, tables, dividers, callouts, accordions, inline dates, link previews, and lazy-loaded Excalidraw drawings.
- **Hardened HTML sanitization** — centralized DOMPurify + fail-closed Node SSR tokenizer (`src/serialization/sanitize.ts`) with strict tag, attribute, URL, `srcset`, CSS, and iframe embed allowlists (YouTube, Vimeo, Dailymotion).
- **Deterministic Range commands** — inline formatting uses DOM `Range` helpers rather than `document.execCommand`.
- **Cloud image uploads** — Cloudinary, presigned AWS S3 (backend-only credentials; see [docs/s3-upload-guide.md](./docs/s3-upload-guide.md)), and custom upload adapters with `AbortSignal` cancellation.
- **Read-only renderer & TOC** — `AuthorlyRenderer` (zero inline `<style>` tags for CSP friendliness), SSR-safe `processHtml()`, and `AuthorlyTOC` (with `scrollOffset`, `CSS.escape`, and duplicate heading ID protection).
- **Design tokens & dark mode** — `--cb-*` custom properties with `--authorly-*` aliases and `.cb-dark` dark mode.
- **Optional Excalidraw** — `@excalidraw/excalidraw` is declared as an optional peer dependency and dynamically imported only when a drawing modal is opened.

---

## Bundle Sizes

Measured from the current `pnpm run build` and `pnpm run build:cdn` output (`authorly-editor@0.1.19`, SI decimal kB):

| Artifact | Raw Size | Gzipped | Notes |
|---|---|---|---|
| `dist/index.esm.js` | `394.28 kB` | `90.20 kB` | Externalizes `react`, `react-dom`, `lucide-react`, `dompurify`, `prism-react-renderer`, and `@excalidraw/excalidraw` |
| `dist/index.cjs.js` | `294.01 kB` | `79.23 kB` | Zero `require("url")` calls |
| `dist/authorly.css` | `84.83 kB` | `12.84 kB` | Includes `tokens.css`, `editor.css`, and `renderer.css` (zero third-party `.excalidraw` CSS) |
| `dist/renderer.css` | `18.52 kB` | `3.54 kB` | Standalone stylesheet for read-only rendering (`authorly-editor/styles/renderer.css`) |
| `dist/cdn/authorly.umd.js` | `411.07 kB` | `117.66 kB` | CDN UMD bundle (`window.Authorly`); Excalidraw requires an import map or is unavailable in plain `<script>` UMD mode |
| `dist/cdn/authorly.css` | `84.83 kB` | `12.84 kB` | Companion CDN stylesheet |

---

## Installation

```bash
pnpm add authorly-editor
# or
npm install authorly-editor
# or
yarn add authorly-editor
```

Peer dependencies:

- `react` (`^18.0.0 || ^19.0.0`)
- `react-dom` (`^18.0.0 || ^19.0.0`)
- `lucide-react` (`^0.577.0`)
- `@excalidraw/excalidraw` (`^0.18.0`, **optional** — only required if users open the drawing modal)

Import styles once in your app entry:

```tsx
import 'authorly-editor/styles.css';
// Or for read-only rendering pages only:
import 'authorly-editor/styles/renderer.css';
```

---

## Quick Start

```tsx
import { useState } from 'react';
import { AuthorlyEditor } from 'authorly-editor';
import 'authorly-editor/styles.css';

export function App() {
  const [content, setContent] = useState('<p>Hello World!</p>');

  return (
    <AuthorlyEditor
      initialContent={content}
      onChange={setContent}
      onSave={async (html) => {
        const res = await fetch('/api/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: html }),
        });
        if (!res.ok) throw new Error(`Save failed: HTTP ${res.status}`);
      }}
      placeholder='Type "/" for commands...'
    />
  );
}
```

---

## Components

### 1. `AuthorlyEditor`

```tsx
import { AuthorlyEditor } from 'authorly-editor';
import 'authorly-editor/styles.css';

<AuthorlyEditor
  initialContent="<p>Start writing...</p>"
  onChange={(html) => setContent(html)}
  onSave={(html) => saveToDatabase(html)}
  toolbarPosition="top" // 'top' | 'bottom' | 'floating'
  showStatusBar={true}
  darkMode={false}
/>
```

### 2. `AuthorlyRenderer`

Displays sanitized HTML with Prism syntax highlighting, copy buttons, heading IDs, and semantic callout icons without injecting inline `<style>` tags:

```tsx
import { AuthorlyRenderer } from 'authorly-editor';
import 'authorly-editor/styles/renderer.css';

<AuthorlyRenderer
  html={savedHtml}
  darkMode={false}
  enableCodeCopy={true}
  enableHeadingIds={true}
  enableChecklistStyles={true}
  enableSyntaxHighlighting={true}
/>
```

For non-React or SSR pipelines, `processHtml(html, options)` produces sanitized, enhanced HTML directly.

### 3. `AuthorlyTOC`

Auto-generates nested heading navigation from HTML (SSR-safe, `CSS.escape()` selector navigation, duplicate heading ID disambiguation):

```tsx
import { AuthorlyTOC, AuthorlyRenderer } from 'authorly-editor';

<div style={{ display: 'flex', gap: '1.5rem' }}>
  <aside style={{ width: 220 }}>
    <AuthorlyTOC html={content} title="Contents" maxLevel={3} scrollOffset={72} />
  </aside>
  <main style={{ flex: 1 }}>
    <AuthorlyRenderer html={content} enableHeadingIds={true} />
  </main>
</div>
```

---

## Block Types (`BlockType`)

16 built-in `BlockType` values:

| BlockType | HTML Output | Notes |
|---|---|---|
| `paragraph` | `<p>` | Default text block |
| `heading` | `<h1>`–`<h6>` | Single parameterized `headingBlock` in `blockRegistry` (`level: 1–6`) |
| `bulletList` | `<ul><li>` | Supports nested mixed lists |
| `numberedList` | `<ol><li>` | Supports nested mixed lists |
| `checkList` | `<ul><li><input type="checkbox">` | Syncs `checked` HTML attribute |
| `quote` | `<blockquote><p>[<cite>]` | Supports optional citation |
| `code` | `<pre data-language="..."><code>` | Escaped content, language picker, delegated copy handler |
| `image` | `<figure><img ...><figcaption>` | Alt-text editor, align/resize/crop, optional Cloudinary `srcset` |
| `video` | `<figure><iframe>` or `<video>` | Embed allowlist: YouTube (incl. `/live/`), Vimeo (incl. `?h=`), Dailymotion |
| `divider` | `<hr data-divider-style="...">` | Solid / dashed / dotted |
| `callout` | `<aside data-callout-type="...">` | Semantic marker preserved across parse/serialize/render |
| `accordion` | `<details><summary>...<div>` | Delegated toggle/keydown survives undo/redo |
| `table` | `<div><table>...</table></div>` | Row/column controls and Tab cell navigation |
| `linkPreview` | `<div data-url="...">` | Opt-in `onFetchLinkPreview` backend adapter + URL fallback card |
| `date` | `<span class="cb-date-inline" data-date="...">` | Inline date token (also inline time via toolbar) |
| `excalidraw` | `<div data-block-type="excalidraw" data-excalidraw-elements="..." data-excalidraw-appstate="...">` | Lazy-loaded optional peer dependency |

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + B` | Bold |
| `Ctrl/Cmd + I` | Italic |
| `Ctrl/Cmd + U` | Underline |
| `Ctrl/Cmd + K` | Insert / edit link |
| `Ctrl/Cmd + 1 / 2 / 3` | Transform block to Heading 1 / 2 / 3 |
| `Ctrl/Cmd + D` | Duplicate selected block(s) (when multi-block selection is active) |
| `Ctrl/Cmd + S` | Save (triggers `onSave` and updates status bar `lastSaved`) |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` | Redo |
| `/` | Open registry-driven block menu |
| `Tab` / `Shift + Tab` | Indent / outdent list item or navigate table cells |

---

## API Reference

### `AuthorlyEditorProps`

| Prop | Type | Default | Description |
|---|---|---|---|
| `initialContent` | `string` | `''` | Initial HTML content (sanitized on ingest) |
| `blocks` | `BlockType[]` | all enabled | Restrict enabled blocks in toolbar and slash menu |
| `inlineFormats` | `InlineFormat[]` | all enabled | Restrict enabled inline formatting controls |
| `placeholder` | `string` | `'Type "/" for commands...'` | Placeholder text |
| `readOnly` | `boolean` | `false` | Disable editing and toolbar mutations |
| `classPrefix` | `string` | `'cb'` | Container CSS class prefix |
| `className` | `string` | `''` | Custom container class |
| `style` | `CSSProperties` | - | Inline container styles |
| `showToolbar` | `boolean` | `true` | Show fixed toolbar |
| `toolbarPosition` | `'top' \| 'bottom' \| 'floating'` | `'top'` | `'floating'` hides fixed toolbar and keeps `SelectionToolbar` active |
| `showStatusBar` | `boolean` | `true` | Show bottom word/character/reading-time/save status bar |
| `darkMode` | `boolean` | `false` | Enable `.cb-dark` theme tokens |
| `autoFocus` | `boolean` | `false` | Focus editor on mount |
| `spellCheck` | `boolean` | `true` | Browser spellcheck attribute |
| `onFetchLinkPreview` | `(url: string, signal?: AbortSignal) => Promise<LinkPreviewMeta \| null>` | - | Opt-in backend metadata adapter for link previews |
| `onChange` | `(html: string) => void` | - | Debounced content change callback |
| `onSave` | `(html: string) => void` | - | Save callback (`Ctrl/Cmd+S`) |
| `onFocus` / `onBlur` | `() => void` | - | Focus/blur lifecycle callbacks |
| `onReady` | `(editor: EditorInstance) => void` | - | Fires once with stable `EditorInstance` |
| `imageUploadConfig` | `UploadConfig` | - | Cloudinary, presigned S3, or custom upload config |
| `onUploadStart` | `(filename: string) => void` | - | Called when upload begins |
| `onUploadProgress` | `(progress: UploadProgress) => void` | - | Called during upload progress |
| `onUploadSuccess` | `(result: UploadResult) => void` | - | Called on upload completion |
| `onUploadError` | `(error: Error) => void` | - | Called on upload error |

### `EditorRef`

| Method | Signature | Description |
|---|---|---|
| `getHTML` | `(options?: GetHTMLOptions) => string` | Returns sanitized/serialized HTML |
| `setHTML` | `(html: string) => void` | Replaces content (sanitized), updates state & history |
| `getText` | `() => string` | Returns plain text content |
| `focus` / `blur` | `() => void` | Focus or blur editor |
| `insertBlock` | `(type: BlockType, data?: Partial<BlockData>) => HTMLElement \| null` | Insert block at selection |
| `getEditor` | `() => EditorInstance \| null` | Access `undo()`, `redo()`, `destroy()`, `registerCommand()`, `executeCommand()`, etc. |

### `AuthorlyRendererProps`

| Prop | Type | Default | Description |
|---|---|---|---|
| `html` | `string` | *(required)* | HTML content to sanitize and render |
| `darkMode` | `boolean` | `false` | Dark theme (`cbr-dark`) |
| `classPrefix` | `string` | `'cbr-content'` | Validated CSS class prefix |
| `enableCodeCopy` | `boolean` | `true` | Code copy button |
| `enableChecklistStyles` | `boolean` | `true` | Checked checklist item styling |
| `enableHeadingIds` | `boolean` | `true` | Deterministic heading IDs |
| `enableSyntaxHighlighting` | `boolean` | `true` | Prism syntax highlighting |
| `className` / `style` | `string` / `CSSProperties` | - | Wrapper class / styles |

### `AuthorlyTOCProps`

| Prop | Type | Default | Description |
|---|---|---|---|
| `html` | `string` | *(required)* | HTML to extract headings from |
| `darkMode` | `boolean` | `false` | Dark theme |
| `title` | `string` | `'Table of Contents'` | Optional heading text |
| `minLevel` / `maxLevel` | `number` | `1` / `6` | Heading range (`1`–`6`) |
| `scrollOffset` | `number` | `0` | Sticky-header scroll offset in pixels |
| `smoothScroll` | `boolean` | `true` | Smooth scrolling |
| `collapsible` / `defaultCollapsed` | `boolean` | `false` / `false` | Collapsible TOC |
| `targetContainer` | `HTMLElement \| string \| null` | `null` | Scope element for navigation/scroll tracking |
| `className` / `style` | `string` / `CSSProperties` | - | Wrapper class / styles |
| `onNavigate` | `(id: string, item: TocItem) => void` | - | Custom click handler |
| `injectStyles` | `boolean` | `true` | Set `false` under strict CSP if styling externally |

---

## Uploads & Security

- **Never put AWS access keys or secret keys in browser code.** `S3Config.accessKeyId` and `S3Config.secretAccessKey` are `@deprecated`, ignored, stripped by `createS3Config()`, and emit a dev-only warning (`NODE_ENV !== 'production'`).
- **Presigned URLs** must use `https:` (HTTP allowed only for localhost development) and support `AbortSignal`.
- **SVG uploads** (`image/svg+xml`) are excluded from default allowed MIME types.
- **Guides:** [docs/upload-testing.md](./docs/upload-testing.md) and [docs/s3-upload-guide.md](./docs/s3-upload-guide.md).
- **Sanitization:** Browser rendering uses DOMPurify; Node SSR uses a fail-closed tokenizer in `src/serialization/sanitize.ts`. Note that the Node SSR tokenizer is not a full HTML5 parser — sanitize untrusted third-party HTML with a full HTML5 sanitizer on your backend when storing user-submitted content.

---

## Customization & Custom Blocks

Override `--cb-*` (or `--authorly-*`) variables from `src/styles/tokens.css`:

```css
.cb-editor {
  --authorly-primary: #2563eb;
  --authorly-bg: #ffffff;
  --authorly-text: #111827;
  --authorly-border: #e5e7eb;
}
```

Register a custom block safely (sanitize HTML strings or use `textContent`):

```tsx
import { blockRegistry, sanitizeHtml, type BlockDefinition, type BaseBlockData } from 'authorly-editor';

interface NoteData extends BaseBlockData {
  content: string;
}

const noteBlock: BlockDefinition<NoteData> = {
  name: 'custom-note' as BlockDefinition['name'],
  tag: 'div',
  editable: true,
  allowedChildren: ['text', 'inline'],
  label: 'Custom Note',
  icon: 'info',
  create: (data) => {
    const el = document.createElement('div');
    el.className = 'my-note';
    el.contentEditable = 'true';
    el.innerHTML = sanitizeHtml(data?.content ?? '');
    return el;
  },
  getData: (el) => ({
    id: el.dataset.blockId ?? '',
    type: 'paragraph',
    content: el.innerHTML,
  }),
  update: (el, data) => {
    el.innerHTML = sanitizeHtml(data.content);
  },
};

blockRegistry.register(noteBlock as unknown as BlockDefinition);
```

---

## Deprecations (`DEC-006`)

To preserve `0.x` compatibility, legacy aliases remain exported and marked `@deprecated`:

| Deprecated Symbol / Path | Replacement | Target Removal |
|---|---|---|
| `ContentBlocksEditor` / `ContentBlocksEditorProps` | `AuthorlyEditor` / `AuthorlyEditorProps` | `0.2.0` |
| `ContentBlocksRenderer` / `ContentBlocksRendererProps` | `AuthorlyRenderer` / `AuthorlyRendererProps` | `0.2.0` |
| `TableOfContents` / `TableOfContentsProps` | `AuthorlyTOC` / `AuthorlyTOCProps` | `0.2.0` |
| `BlockWrapper` | Editor block controls | `0.2.0` |
| `S3Config.accessKeyId` / `secretAccessKey` | Backend `apiEndpoint` presigned URLs | `1.0.0` |
| Top-level `src/blocks/*.ts`, `src/components/{Renderer,TableOfContents}.tsx`, `src/paste/sanitize.ts`, `src/services/*`, `src/types/upload.ts`, `src/utils/{opengraph,uploadConfigHelpers}.ts` shims | Canonical `src/{blocks/*,renderer,serialization,media}/*` paths | `0.2.0` |
| `cb-*` CSS class prefix | Keep for `0.x` compatibility (`--authorly-*` token aliases available) | `1.0.0` |

---

## Accessibility & Verification Notes

- Controls include `type="button"`, `aria-label`, `role="toolbar"`, combobox ARIA on `BlockMenu`, dialog ARIA on crop/Excalidraw modals, and `:focus-visible` outlines.
- **Honest status:** Automated tests run in **Vitest (`jsdom` + Node SSR)**. Real-browser WCAG compliance (`axe`), native pointer-driven checklist toggling, browser focus/selection restoration, drag-and-drop, and print-to-PDF preview have **not** yet been verified in an automated Playwright suite; treat accessibility as *improved with ARIA/keyboard semantics* rather than certified WCAG compliant until browser audits complete.

---

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for local setup (`pnpm`), architecture boundaries, and PR verification commands.

## License

MIT © Aaditya Hasabnis
