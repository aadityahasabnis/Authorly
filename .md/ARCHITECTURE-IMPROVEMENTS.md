# Authorly — Architecture Improvement Blueprint (`ARCHITECTURE-IMPROVEMENTS.md`)

> **Classification:** `PROPOSED FUTURE DESIGN` & `RECOMMENDATION`
> **Guiding Principle:** Evolve Authorly into a reliable, extensible, security-hardened editor and renderer **without** an unnecessary big-bang rewrite unless the trade-offs explicitly warrant it. Separate **Editing** (`AuthorlyEditor`), **Rendering** (`AuthorlyRenderer` / `processHtml`), and **Storage/Media** (`UploadProvider`).

---

## 1. Strategic Architecture Evaluation

### 1.1 Should Authorly Keep DOM-First `contentEditable` or Migrate to ProseMirror / Tiptap / Lexical?

| Option | Strengths | Weaknesses / Risks | Fit for Authorly |
|---|---|---|---|
| **Option A: Hardened DOM-first `contentEditable` (in-place)** | Preserves existing bundle footprint, HTML-first mental model, and zero external editor-framework lock-in. | Cross-browser `contentEditable` quirks (IME/composition, multi-block selection, inline mark splitting), no structural transaction engine unless built manually. | Viable for small-to-medium docs if selection, commands, and serialization are extracted out of `Editor.tsx`. |
| **Option B: Hybrid Canonical Document Model + Controlled DOM (`RECOMMENDED` evolutionary path)** | Keeps Authorly's lightweight custom engine and zero-framework-dependency identity, **while** introducing a typed `DocumentNode[]` / `BlockNode` model, transaction-based history, centralized HTML codec (`parseHTML` / `serializeHTML`), and Range-based inline mark engine. | Requires refactoring `Editor.tsx` into modular core services (`engine/`, `document/`, `commands/`, `serialization/`) and replacing `execCommand`. | **Best balance** of minimal disruption, testability, round-trip determinism, and custom block extensibility. |
| **Option C: Migrate core to ProseMirror / Tiptap or Lexical** | Battle-tested selection, IME composition, transactions, collaborative CRDT readiness (Yjs), and multi-block editing. | Breaks Authorly's zero-editor-framework identity, introduces steep framework API coupling for custom blocks, increases bundle size, and invalidates existing `BlockDefinition` contracts. | Only justified if real-time collaboration or complex multi-block rich editing becomes a P0 requirement (`DECISION REQUIRED`). |

**`RECOMMENDATION`:** Adopt **Option B** first (modularize `Editor.tsx`, introduce explicit typed block schemas and centralized `parseHTML`/`serializeHTML` + transaction history), while keeping a clean `EditorEngine` boundary so Option C remains possible later without breaking React consumer props or output HTML contracts.

---

## 2. Core Subsystem Recommendations

### 2.1 Canonical Document Model vs. HTML Persistence
- **`CURRENT IMPLEMENTATION`:** Live DOM (`contentRef.current.innerHTML`) is the only model; `getHTML()` strips `cb-*` classes; `setHTML()` guesses block types from tags/classes.
- **`PROPOSED FUTURE DESIGN`:**
  - Distinguish **Internal Editing Model** (`AuthorlyDocument` JSON / typed `BlockNode<T>`), **Persistence Format** (versioned semantic HTML with explicit `data-authorly-block` or semantic schema contracts — or optional JSON export), and **Rendered Presentation** (`AuthorlyRenderer`).
  - Keep **semantic HTML** as the primary public I/O format (`initialContent`, `onChange`, `getHTML`, `setHTML`, `AuthorlyRenderer`), because clean HTML persistence is Authorly's core product differentiator—**but** make the HTML contract **lossless and deterministic** for every built-in block (`video`, `excalidraw`, `callout`, `accordion`, `quote`, `date`, `time`, `checkList`, `nested lists`).

### 2.2 Strongly Typed Block Schemas & Registry
- **`CURRENT IMPLEMENTATION`:** `BlockDefinition` uses `any`; `heading1..6` collide on `name: 'heading'`; `BlockMenu` ignores `blockRegistry`.
- **`PROPOSED FUTURE DESIGN`:**
  - Parameterize `BlockDefinition<TData extends BaseBlockData = BaseBlockData>` with:
    - `type: BlockType | (string & {})` (allowing custom block names without modifying core union).
    - `schema` / `defaultData()`
    - `renderEditor(data, ctx)` / `mount` / `unmount` (or React-driven block rendering)
    - `toHTML(data)` and `fromHTML(element): TData | null` (making every block explicitly own its round-trip serialization!)
    - `menu?: { label, description, icon, keywords, group, inline? }` so `BlockMenu` is **dynamically generated** from the registry (`enabledBlocks` prop actually filters both registry/menu and paste!).
  - Replace the single global `blockRegistry` singleton with a default `createDefaultRegistry()` factory plus per-editor registry override support (preventing cross-instance and SSR test pollution).

### 2.3 Centralized Serialization, Parsing & Sanitization
- **`CURRENT IMPLEMENTATION`:** Sanitization only runs on paste; `getHTML` strips `cb-*` classes indiscriminately; `detectBlockType`/`extractBlockData` live inside `Editor.tsx` and drop blocks.
- **`PROPOSED FUTURE DESIGN`:**
  - Centralize into `src/serialization/`:
    - `sanitize.ts`: Schema-driven HTML sanitizer (backed by a proven parser/DOMPurify or hardened `DOMParser` allowlist with recursive fragment sanitization, strict `URL` protocol allowlists `http:`/`https:`/`mailto:`/`tel:`, CSS parser without `url()`/`expression()`, and SSR compatibility).
    - `parseHTML.ts`: Runs `sanitizeHTML()` **first** on all untrusted inputs (`initialContent`, `setHTML`, `paste`), then delegates element-to-`BlockNode` conversion to registered block `fromHTML()` handlers.
    - `serializeHTML.ts`: Escapes all text/attribute interpolations (especially `code`, `linkPreview`, `image`), preserves semantic markers (`data-block-type` optional or semantic tags + `data-*` attributes needed for round-trip such as `data-callout-type`, `data-language`, `data-date`, `data-time`, `data-url`, `checked` attribute on checklist inputs), and **never** leaks editor buttons (`Edit Drawing`, upload placeholders, resize handles) into persisted HTML.

### 2.4 Commands, Selection & History Decoupling
- **`CURRENT IMPLEMENTATION`:** `Toolbar`, `SelectionToolbar`, `commands.ts`, and `Editor.tsx` each touch `document.execCommand`, `window.getSelection()`, and `savedRangeRef` independently, and toolbar actions skip history/change events.
- **`PROPOSED FUTURE DESIGN`:**
  - **Command Bus (`commands/`):** Every mutation (typing commit, toolbar bold/color/case, block insert/delete/transform, paste, drag reorder, image upload completion) flows through an explicit command/transaction dispatcher that:
    1. Captures before/after selection (`blockId`, nested `editableSelector` or path, character offset),
    2. Applies DOM/model change,
    3. Records a single atomic history entry (batching multi-block paste into **one** undo step),
    4. Emits `onChange` and updates word/char counts + `lastSaved`.
  - **Replace `document.execCommand`:** Implement deterministic Range-based inline mark toggling/unwrapping (`<strong>`, `<em>`, `<u>`, `<s>`, `<code>`, `<a>`, `<span style="color|background-color|font-family|font-size">`) so inline code, colors, fonts, text-case (preserving inner tags!), and `#hashtag` highlighting compose cleanly without wiping markup.

### 2.5 Editor vs. Renderer Separation & SSR
- **`CURRENT IMPLEMENTATION`:** `AuthorlyRenderer` uses `DOMParser` unconditionally when `enableSyntaxHighlighting=true` (crashing SSR), while `processHtml` uses fragile regexes in Node.js and injects inline `onclick` scripts.
- **`PROPOSED FUTURE DESIGN`:**
  - `AuthorlyRenderer` must **always sanitize** before `dangerouslySetInnerHTML` (unless explicitly opted out by a documented `sanitize={false}` flag for pre-verified trusted pipelines).
  - Replace inline `onclick="..."` in `processHtml()` with CSP-safe event delegation or React-rendered copy buttons, and make SSR `processHtml()` use a real lightweight HTML tokenizer/parser (or `linkedom`/`parse5` if approved) rather than nested-`<div>`-breaking regexes.
  - Eliminate CSS duplication between `Renderer.tsx`'s `generateStyles()` template string and `src/styles/renderer.css` (single source of truth).
  - Make `AuthorlyTOC` escape selectors (`CSS.escape(id)`) and support configurable scroll offset (`scrollMarginTop` / `topOffset` prop requested in `todos.md`).

### 2.6 Media & Upload Provider Independence
- **`CURRENT IMPLEMENTATION`:** `S3Config` asks for AWS secrets on the client; `ExcalidrawModal` hard-bundles Excalidraw CSS and stores up to 1.5 MB JSON + base64 PNG inside HTML attributes.
- **`PROPOSED FUTURE DESIGN`:**
  - **Provider-agnostic `UploadAdapter` interface** (`upload(file, { signal, onProgress }) => Promise<UploadResult>`), supporting Cloudinary, backend-presigned S3 (with **zero** AWS credentials in client types/env), and custom handlers.
  - Support `AbortSignal` end-to-end (cancelling in-flight uploads if a block is deleted or editor unmounts).
  - **Excalidraw decoupling:** Lazy-load `@excalidraw/excalidraw` via dynamic `import()` or expose an optional `@authorly/excalidraw` / `authorly-editor/excalidraw` adapter, keeping Excalidraw CSS out of core `authorly.css` (~222 KB savings) and supporting optional external storage (uploading exported PNG/SVG + JSON asset via `UploadAdapter` instead of embedding 1 MB+ data URLs/attributes in HTML when configured).

### 2.7 Theming, CSS Isolation & Accessibility
- **`CURRENT IMPLEMENTATION`:** `cb-` classes for editor, `cbr-` for renderer, `cbtoc-` for TOC; `classPrefix` prop only partially applied; z-index collisions (`10000` vs `10001`).
- **`PROPOSED FUTURE DESIGN`:**
  - Standardize CSS custom properties (`--authorly-*` with `--cb-*` fallbacks for backward compatibility), scope all styles under root container classes to avoid leaking into host apps, and centralize z-index scale tokens.
  - Fix ARIA semantics: avoid `role="textbox"` on outer non-editable wrapper containing buttons; add `aria-expanded`/`aria-haspopup`/focus return on all toolbar popovers; support keyboard block reordering and full `BlockMenu` ARIA (`aria-activedescendant`).

### 2.8 Large-Document Performance
- Replace full `innerHTML` string cloning on every undo entry with structural/block-level diffs or `Map<blockId, serializedBlock>` structural sharing (so unchanged blocks—especially images/Excalidraw—aren't re-cloned 50 times in memory).
- Stabilize `editorInstance` ref so `onReady` fires **once** per mount rather than on every `selectionVersion` change.
- Debounce/scope hashtag detection to the modified text node/block instead of rebuilding `element.innerHTML` on every keystroke.
