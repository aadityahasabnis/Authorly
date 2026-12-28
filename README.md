<h1 align="center">Authorly v2 — All-in-One Publishing Suite</h1>

<p align="center">
  <strong>Model-first React editor with typed <code>BlockNode</code> tree, bidirectional HTML ⇄ JSON ⇄ Markdown codecs, shared Prism engine, SSR renderer, CSP-safe TOC, PDF export, universal media adapters, and optional Yjs collaboration.</strong>
</p>

## Highlights

- **Hybrid model-first engine (`authorly-editor/core`)** — immutable `AuthorlyDocument` (`schemaVersion: 2`), atomic invertible CRDT-ready ops, delta undo/redo (zero `innerHTML` snapshots), strict centralized `readOnly` gate, and pure `getDocumentMetrics()`.
- **3-way lossless codecs (`authorly-editor/markdown` & `./core`)** — HTML ⇄ JSON ⇄ Markdown with YAML frontmatter, GFM tables, checklists, GitHub/Obsidian callouts (`> [!NOTE]`), code metadata, math, Mermaid, and footnotes.
- **20 blocks + full inline tokens** — `paragraph`, `heading` (`h1`–`h6`), `toggleHeading`, `quote`, `list` (`bullet`, `ordered`, `check`), `code`, `callout`, `accordion`, `table`, `columns`, `divider`, `image`, `video`, `linkPreview`, `excalidraw`, `math`, `mermaid`, `footnotes`, plus inline `date`, `time`, `hashtag`, `mention`, `emoji`, `inlineMath`, `footnoteRef`, `sup`, `sub`, `comment`, and `suggestion`.
- **Shared Prism engine** — 40+ canonical languages with alias normalization, live editor highlight overlay, line numbers, line highlights, filename header, wrap toggle, and diff mode.
- **Zero-drift `@layer` CSS design system** — Light / Dark / System / High-Contrast themes, WCAG AA contrast, overlay margin gutters, zero `!important` outside `print.css`, zero hardcoded hex outside `tokens.css`, shared `prose.css` across Editor, Renderer, TOC, and PDF.
- **Tree-shakeable subpath exports** — import only what each page needs (`./renderer` is ~20 kB raw / ~4.75 kB gzip; `./toc` is ~5.8 kB raw / ~2.25 kB gzip).
- **Security & SSR parity** — `DOMPurify` (browser) and real HTML5 `parse5` (Node SSR via `authorly-editor/server`) share identical allowlists.

## Installation

```bash
pnpm add authorly-editor
```

Peer dependencies: `react`, `react-dom`, `lucide-react` (`>=0.400.0`).  
Optional peer dependencies (lazy-loaded on demand): `@excalidraw/excalidraw`, `katex`, `mermaid`, `yjs`.

## Subpath Exports

| Import Path | Purpose |
|---|---|
| `authorly-editor` | Unified re-export barrel |
| `authorly-editor/core` | `AuthorlyStore`, `BlockNode` schema, commands, metrics, storage adapters, HTML codecs, Prism syntax engine |
| `authorly-editor/react` | `AuthorlyEditor`, presets (`full`, `minimal`, `floating`, `headless`), `Toolbar`, `SelectionToolbar`, `SlashMenu`, `StatusBar`, `MetadataPanel`, `ImageCropModal` |
| `authorly-editor/renderer` | SSR-safe `AuthorlyRenderer`, `processHtml`, `attachCopyHandlers` |
| `authorly-editor/toc` | CSP-safe `AuthorlyTOC` & `extractHeadingsFromDocument` / `extractHeadingsFromHtml` |
| `authorly-editor/markdown` | `parseMarkdownToDocument`, `serializeDocumentToMarkdown`, frontmatter & input rules |
| `authorly-editor/pdf` | Promise-based sandboxed `exportToPdf` |
| `authorly-editor/media` | `createCloudinaryAdapter`, `createS3PresignedAdapter`, `createLocalDataUrlAdapter`, `createLinkPreviewClient`, shared `xhrUpload` |
| `authorly-editor/excalidraw` | Lazy dark-theme-aware `ExcalidrawModal` |
| `authorly-editor/collab` | Optional `createYjsCollabAdapter` for Yjs CRDT synchronization |
| `authorly-editor/server` | `sanitizeHtmlServer` (`parse5`), `createS3PresignHandler`, SSRF-safe `createLinkPreviewHandler` |
| `authorly-editor/styles` | Complete `@layer` CSS bundle (`tokens`, `prose`, `blocks`, `chrome`, `overlays`, `toc`, `print`) |
| `authorly-editor/styles/{tokens,prose,editor,renderer,toc,print}.css` | Minified individual stylesheets |

## Quick Start

```tsx
import { AuthorlyEditor } from 'authorly-editor/react';
import { AuthorlyRenderer } from 'authorly-editor/renderer';
import { AuthorlyTOC } from 'authorly-editor/toc';
import 'authorly-editor/styles';

export function PostEditor() {
  return (
    <AuthorlyEditor
      preset="full"
      theme="system"
      initialMarkdown="# Hello Authorly v2\n\nWrite with **Markdown**, HTML, or JSON."
      onSave={async (html, doc) => {
        console.log('Saved HTML & canonical JSON', html, doc);
      }}
    />
  );
}
```

## Verification Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:css
pnpm run test:run
pnpm run build
pnpm run test:e2e
pnpm pack --dry-run
```

## License

MIT © Aaditya Hasabnis
