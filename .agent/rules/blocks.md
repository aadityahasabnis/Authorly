# Rule: Block Development & Registry Standards

1. **Unique Block Names:** Every registered `BlockDefinition` must have a unique `name` key in `blockRegistry`. Never register multiple definitions with the same `name` (such as `heading1Block..heading6Block` all claiming `'heading'`).
2. **Full Lifecycle Completeness:** Every built-in or custom block must explicitly support all 5 stages:
   1. `create(data)` (DOM construction + placeholder/editable state)
   2. Live editing & keyboard behavior (`Enter`, `Backspace`, `Tab`, `ArrowUp`/`ArrowDown`)
   3. `getHTML()` clean serialization (stripping editor controls/buttons/placeholders)
   4. `detectBlockType()` + `extractBlockData()` / `setHTML()` round-trip deserialization
   5. `AuthorlyRenderer` / `processHtml()` + `renderer.css` display styling
3. **`BlockMenu` Synchronization:** `BlockMenu` (`/`) must reflect registered and enabled blocks (`blockRegistry` + `enabledBlocks`), not a disconnected hardcoded list.
4. **Tag & Attribute Accuracy:** Keep `BlockDefinition.tag` aligned with the element created (or document wrapper semantics clearly), and sync HTML/semantic attributes (`checked` on checklist `<input type="checkbox">`, `data-language` on `<pre>`, `data-callout-type` and `data-callout-*` markers on `<aside>`) whenever DOM state changes.
5. **Consistent Image Controls:** File upload, URL input, and initial-content loading for `image` blocks must share one helper (`addImageControls`) so alignment, crop, and alt-text inputs are always attached consistently.
6. **Avoid Dead Parallel Abstractions:** Do not leave superseded components (like `BlockWrapper.tsx`, slated for `0.2.0` deprecation/removal) wired inconsistently against live Editor DOM. Test round-trips using real `block.create()` → `getHTML()` → `setHTML()` / `Renderer` output, not synthetic markup.
