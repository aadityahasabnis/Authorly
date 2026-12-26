# Rule: Styling, Theming & CSS Isolation

1. **Single Legacy CSS Layer (`DEC-006`):** Keep `cb-*` CSS classes as the single backward-compatibility layer through `0.x` (until `1.0.0`). Do not keep multiple parallel legacy layers: unify `cbr-*` and `cbtoc-*` inconsistencies cleanly in `0.2.0` alongside `--authorly-*` CSS custom properties (with `--cb-*` fallbacks).
2. **Remove Deprecated JS Component Aliases in `0.2.0` (`DEC-006`):** Remove `ContentBlocksEditor`, `ContentBlocksRenderer`, `TableOfContents`, and `*ContentBlocks*Props` aliases in `0.2.0` per the single-legacy rule.
3. **Single Source of Truth for Renderer CSS:** Keep `AuthorlyRenderer` styles and `src/styles/renderer.css` synchronized; avoid injecting CSP-blocking inline `<style>` tags in runtime components by default.
4. **No Optional-Peer CSS Bloat in Core Bundle (`DEC-002`):** Never statically import `@excalidraw/excalidraw/index.css` into the main library bundle (`dist/authorly.css`). Load Excalidraw styles only via dynamic lazy import inside `ExcalidrawModal` (subpath export deferred).
5. **Centralized Z-Index Scale:** Document and maintain explicit z-index layering (`--cb-z-*`) so Toolbar popovers (`> 10000`) always sit above `SelectionToolbar` (`10000`), hover cards, `BlockMenu`, and modals (`ExcalidrawModal` / crop modal).
6. **Dark Mode, Tokens & Unique Selectors:** Support dark mode classes consistently across all components and portals. Never reference undefined CSS custom properties, and never reuse a block class name for an unrelated tooltip/portal (e.g., `.cb-link-preview` vs `.cb-link-tooltip`).
