# Authorly — Target Codebase Organization Blueprint (`CODEBASE-STRUCTURE.md`)

> **Classification:** `PROPOSED FUTURE DESIGN`
> **Scope Rule:** This is a target blueprint for Stage 2+. **No files have been moved or created in `src/` during Stage 1.**

---

## 1. Proposed Directory Structure

```text
src/
├── core/                        # Framework-agnostic editor engine & abstractions
│   ├── engine/                  # EditorController lifecycle, event bus, config resolution
│   ├── document/                # Canonical BlockNode / DocumentNode types & tree helpers
│   ├── selection/               # Selection capture/restore (blockId + editable path + offset)
│   ├── history/                 # Transaction-aware undo/redo stack & batching
│   ├── commands/                # Atomic command definitions & transaction dispatcher
│   ├── registry/                # Scoped BlockRegistry & InlineMarkRegistry
│   └── types/                   # Core public & internal TypeScript contracts
│
├── blocks/                      # Built-in block plugins (one cohesive module per block)
│   ├── text/                    # paragraph, heading, quote
│   ├── lists/                   # bullet-list, numbered-list, check-list (+ shared list ops)
│   ├── rich/                    # code, table, divider, callout, accordion
│   ├── media/                   # image (+ crop/resize helpers), video, link-preview
│   ├── embeds/                  # excalidraw (lazy/optional adapter)
│   └── index.ts                 # Built-in block registration bundle
│
├── inline/                      # Deterministic Range-based inline mark & token engine
│   ├── marks/                   # bold, italic, underline, strike, code, link, color, highlight, font
│   ├── tokens/                  # inline date, inline time, hashtag decorator (text-node safe)
│   └── text-case.ts             # Selection-preserving case transforms
│
├── serialization/               # Single source of truth for HTML I/O & security
│   ├── sanitize.ts              # Schema-aligned HTML & URL & CSS sanitizer
│   ├── parse-html.ts            # Untrusted HTML -> sanitized BlockNode[] / editor DOM
│   ├── serialize-html.ts        # Editor blocks -> clean persisted HTML (escaped)
│   └── clipboard.ts             # Copy/cut clean HTML + Office/Google Docs paste adapter
│
├── renderer/                    # Read-only publishing & navigation (zero editor runtime)
│   ├── AuthorlyRenderer.tsx     # React renderer + Prism syntax highlighting
│   ├── process-html.ts          # SSR-safe HTML processor (CSP-safe, sanitized)
│   └── AuthorlyTOC.tsx          # Heading extraction & scroll-offset-aware TOC
│
├── media/                       # Upload & media pipeline (provider-independent)
│   ├── upload-service.ts        # Validation, AbortController, provider routing
│   ├── adapters/                # cloudinary.ts, s3-presigned.ts, custom.ts
│   ├── config-helpers.ts        # Safe config factories (no client AWS secrets)
│   └── types.ts                 # UploadConfig, UploadResult, UploadProgress, UploadError
│
├── ui/                          # React editor presentation layer (thin over core/)
│   ├── AuthorlyEditor.tsx       # Thin React shell + ref bridge (~300-400 lines target)
│   ├── Toolbar.tsx              # Configurable main toolbar + popovers
│   ├── SelectionToolbar.tsx     # Floating selection toolbar (shares palette/link primitives)
│   ├── BlockMenu.tsx            # Registry-driven slash (/) menu
│   ├── BlockControls.tsx        # Block wrapper/controls/drag-handle integration
│   ├── StatusBar.tsx            # Word/char/reading-time/save status
│   ├── MetadataPanel.tsx        # Optional post metadata form
│   ├── portals/                 # Shared LinkPreviewCard, DateCalendar, TimePicker popovers
│   └── modals/                  # ExcalidrawModal (lazy-loaded), ImageCropModal
│
├── interactions/                # Imperative browser interactions (with strict cleanup)
│   ├── drag-drop.ts             # Block drag-and-drop reordering
│   ├── keyboard.ts              # Keyboard shortcut & navigation router
│   ├── markdown-shortcuts.ts    # Input-time block transforms (- , 1. , > , # , [] )
│   └── image-resize.ts          # RAF-throttled image resize handles
│
├── styles/                      # Single-source stylesheets & tokens
│   ├── tokens.css               # CSS variables (--authorly-* / --cb-* compatibility)
│   ├── editor.css               # Editor & UI chrome styles
│   ├── renderer.css             # Renderer styles (shared by AuthorlyRenderer & SSR)
│   └── toc.css                  # TOC styles
│
├── icons/                       # Lucide icon registry
├── utils/                       # Pure utilities (id, debounce, escapeHtml, slugify, opengraph)
├── test/                        # Unit, integration, security, round-trip, SSR test suites
└── index.ts                     # Clean public entrypoint (+ optional ./excalidraw subpath)
```

---

## 2. Responsibility Boundaries

- **`core/`**: Owns document structure, block/mark registries, selection state, history transactions, and command execution. Must **not** import React components or UI popovers.
- **`serialization/`**: Owns **all** `innerHTML` / `DOMParser` parsing, HTML escaping, attribute allowlists, Office paste cleanup, and `getHTML` / `setHTML` codecs. No block or UI component should assemble raw HTML via unescaped string interpolation.
- **`renderer/`**: Depends only on `serialization/sanitize.ts`, `prism-react-renderer`, and `styles/renderer.css`. Must never import `Editor`, `Toolbar`, `Excalidraw`, or upload code (enables clean tree-shaking and SSR).
- **`media/`**: Owns file validation, upload cancellation, and provider adapters. Never requires cloud secrets in browser types.
- **`ui/`**: Thin React wrappers dispatching commands to `core/`; shares popover primitives (`DateCalendar`, `TimePicker`, `ColorGrid`, `LinkInput`) between `Toolbar` and `SelectionToolbar`.

---

## 3. Current-to-Target File Mapping

| Current Path | Target Path(s) | Notes |
|---|---|---|
| `src/components/Editor.tsx` (4,629 lines) | `ui/AuthorlyEditor.tsx` + `core/engine/` + `core/history/` + `serialization/parse-html.ts` + `serialization/serialize-html.ts` + `serialization/clipboard.ts` + `interactions/keyboard.ts` + `interactions/markdown-shortcuts.ts` + `interactions/image-resize.ts` + `inline/tokens/` | Decompose monolith into testable single-purpose modules. |
| `src/components/Toolbar.tsx` (2,351 lines) + `SelectionToolbar.tsx` | `ui/Toolbar.tsx` + `ui/SelectionToolbar.tsx` + `ui/portals/` + `inline/text-case.ts` | Deduplicate color grids, link popovers, alignment, text case, and selection saving; move hover pickers out of `Toolbar` so they work even with `showToolbar={false}`. |
| `src/components/BlockWrapper.tsx` | Merge into `ui/BlockControls.tsx` or deprecate/remove if imperative block wrappers stay | Eliminates dead unused component drift. |
| `src/components/BlockMenu.tsx` | `ui/BlockMenu.tsx` | Read registered blocks dynamically from `core/registry/`. |
| `src/components/Renderer.tsx` + `src/styles/renderer.css` | `renderer/AuthorlyRenderer.tsx` + `renderer/process-html.ts` + `styles/renderer.css` | Single CSS source of truth; sanitize before rendering; SSR-safe parser. |
| `src/components/TableOfContents.tsx` | `renderer/AuthorlyTOC.tsx` + `styles/toc.css` | Add `CSS.escape` and `scrollOffset` prop. |
| `src/components/ExcalidrawModal.tsx` | `ui/modals/ExcalidrawModal.tsx` (exposed via optional subpath) | Dynamic import / separate CSS so core bundle drops ~222 KB. |
| `src/components/StatusBar.tsx`, `MetadataPanel.tsx` | `ui/StatusBar.tsx`, `ui/MetadataPanel.tsx` | Wire `lastSaved` cleanly from editor engine. |
| `src/core/types.ts`, `block-registry.ts`, `commands.ts`, `selection.ts` | `core/types/`, `core/registry/`, `core/commands/`, `core/selection/` | Unify `HistoryEntry`, replace `any` with typed `BlockDefinition<T>`, remove unused duplicate helpers in `helpers.ts`. |
| `src/inline/` (empty) | `inline/marks/`, `inline/tokens/`, `inline/text-case.ts` | Populate with Range-based inline mark engine replacing `execCommand`. |
| `src/blocks/*.ts` | `blocks/{text,lists,rich,media,embeds}/*.ts` | Fix `heading1..6` name collision; co-locate `toHTML`/`fromHTML` per block. |
| `src/paste/sanitize.ts` | `serialization/sanitize.ts` + `serialization/clipboard.ts` | Align allowlists with blocks; fix recursive unwrap bug; add SSR safety. |
| `src/services/*` + `src/types/upload.ts` + `src/utils/uploadConfigHelpers.ts` | `media/*` | Remove client AWS secret requirements; pass `AbortSignal` through `uploadService`. |
| `src/drag/drag-handle.ts` | `interactions/drag-drop.ts` | Store cleanup handle in `AuthorlyEditor` unmount; strip debug logs. |
| `src/utils/helpers.ts`, `opengraph.ts`, `icons/index.tsx` | `utils/`, `icons/` | Fix `safeSetInnerHTML` (or remove), scope `headingIdCounts` per call instead of global singleton. |
