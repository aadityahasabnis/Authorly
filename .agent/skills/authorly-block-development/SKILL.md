---
name: authorly-block-development
description: Build, modify, or audit Authorly block types with full creation, editing, serialization, deserialization, sanitization, and renderer support.
---

# Authorly Block Development Skill

Use this skill whenever creating or modifying a block in `src/blocks/`.

## Checklist
1. **Types:** Add typed interface to `src/core/types.ts` and include it in `BlockData`. Avoid `any`.
2. **Unique Registration:** Register with a unique `name` in `src/blocks/index.ts` (note `headingBlock` is a single parameterized entry for `level: 1–6`).
3. **DOM Construction:** Build elements via `document.createElement` + `textContent` (never unescaped `innerHTML` templates). Prefer event delegation over per-element closures that break on `undo`/`redo`.
4. **Serialization (`getHTML`):** Strip editor-only UI controls/buttons/placeholders while keeping semantic tags and required `data-*` attributes (e.g., `checked` attribute on checklist inputs, `data-language` on `<pre>`).
5. **Deserialization (`setHTML`):** Ensure `detectBlockType()` and `extractBlockData()` reconstruct the block losslessly from `getHTML()` output.
6. **Sanitizer (`src/serialization/sanitize.ts`):** Confirm emitted tags, attributes (including semantic `data-callout-*` / `data-divider-style`), and styles are explicitly allowed (`src/paste/sanitize.ts` is a `@deprecated` shim).
7. **Menus & Rendering:** Ensure `BlockMenu` lists the block and `src/styles/renderer.css` + `src/renderer/AuthorlyRenderer.tsx` style it in both light and dark modes. Verify round-trip tests use actual `block.create()` output, not synthetic markup.
