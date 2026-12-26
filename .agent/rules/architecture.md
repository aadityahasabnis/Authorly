# Rule: Architecture & Module Boundaries

1. **Know the 3 Separated Concerns:**
   - **Editing** (`AuthorlyEditor`, `src/core/`, `src/blocks/`) owns live interactive editing.
   - **Rendering** (`AuthorlyRenderer`, `processHtml`, `AuthorlyTOC`) owns read-only display and must remain independent of editor UI, Excalidraw, and upload services.
   - **Media/Storage** (`src/media/`) owns file validation and cloud adapter uploads.
2. **Do Not Widen Monoliths:** Never add new subsystems directly into `src/components/Editor.tsx` or `src/components/Toolbar.tsx`. Extract cohesive helpers or dedicated modules—but leave tightly coupled React-state logic in place rather than inventing wide callback bags.
3. **Eliminate Duplicate Implementations:** Before adding helpers for selection, date/time formatting, image controls, or text-case transforms, check `src/core/selection.ts`, `src/inline/tokens.ts`, `src/blocks/rich/date.ts`, `src/blocks/media/image.ts`, `src/ui/shared/*`, `Toolbar.tsx`, and `SelectionToolbar.tsx`, and unify rather than copy-pasting.
4. **No Unchecked Global Singletons:** Avoid adding module-level mutable state (`headingIdCounts`, global `blockRegistry` mutations) that leaks across SSR requests or multiple `<AuthorlyEditor />` instances on the same page.
5. **Respect Approved Decisions in `.md/DECISIONS.md`:** Do not switch editor engines (e.g., Lexical/ProseMirror), add runtime dependencies, or change package names without explicit maintainer approval.
