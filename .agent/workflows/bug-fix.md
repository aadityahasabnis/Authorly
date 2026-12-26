# Workflow: Investigating and Fixing a Bug

1. **Check the Audit Registers First:** Read `.md/BUG-REGISTER.md` and `.md/SECURITY-AUDIT.md` to see if the bug is already documented and whether related subsystems are affected.
2. **Trace All Four HTML Representations:** Inspect the live DOM (`Editor.tsx` / block file), `getHTML()` (`src/serialization/html-serializer.ts`), `sanitizeHtml()` (`src/serialization/sanitize.ts`), `setHTML()` (`src/serialization/html-parser.ts`), and `AuthorlyRenderer` / `processHtml()`.
3. **Reproduce Before Editing:** Write a failing regression test in `src/test/` (using Vitest + Testing Library) using real `block.create()` markup that reproduces the exact symptom.
4. **Fix Root Cause Without Duplication:**
   - Do not add a second local helper if one exists in `src/core/` or `src/utils/`.
   - Ensure undo/redo history, `emitChange()`, and selection/cursor restoration work with the fix.
5. **Verify:** Run `pnpm run typecheck`, `pnpm run lint`, `pnpm exec vitest run --no-file-parallelism`, and `pnpm run build` after the final edit.
6. **Update Docs:** Update `.md/BUG-REGISTER.md` (status → `FIXED` with test evidence) and `.md/BLOCKS.md` / `.md/ARCHITECTURE.md` if behavior changed.
