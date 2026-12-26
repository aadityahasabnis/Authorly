# Workflow: Adding or Updating a Block

1. **Check Existing Blocks:** Read `.md/BLOCKS.md` and `.agent/rules/blocks.md`. Ensure no `BlockType` name collision exists in `blockRegistry`.
2. **Define Types:** Add/update the typed data interface in `src/core/types.ts` and include it in the `BlockData` union.
3. **Implement Block Definition:** Create `src/blocks/<category>/<block>.ts` implementing `create`, `getData`, and `update` without unescaped `innerHTML` string interpolation.
4. **Register & Expose in Menus:**
   - Export and register in `src/blocks/index.ts`.
   - Ensure the block appears in `BlockMenu` (`/`) and `Toolbar` (if applicable) without duplicating block lists manually once registry-driven.
5. **Wire Serialization & Round-Trip:**
   - Verify `getHTML()` strips editor UI controls while preserving semantic structure and required `data-*` attributes.
   - Add `detectBlockType()` and `extractBlockData()` support in `src/serialization/html-parser.ts` so `setHTML(getHTML())` round-trips cleanly.
   - Update `src/serialization/sanitize.ts` allowlists for all emitted tags, attributes, and CSS properties (`src/paste/sanitize.ts` is a `@deprecated` shim).
6. **Wire Rendering & Styles:** Add styling in `src/styles/editor.css` (`.cb-*`) and `src/styles/renderer.css` + `src/renderer/AuthorlyRenderer.tsx`, including dark mode (`.cb-dark`, `.cbr-dark`).
7. **Test:** Add unit, real-markup round-trip (`block.create()` → `getHTML()` → `setHTML()`), XSS/sanitization, and `AuthorlyRenderer` tests.
8. **Document:** Update `.md/BLOCKS.md` and `README.md`.
