# Workflow: Safe Refactoring

1. **Confirm Target Blueprint:** Check `.md/CODEBASE-STRUCTURE.md` and `.md/ARCHITECTURE-IMPROVEMENTS.md` so incremental moves converge on the approved target layout.
2. **Establish Baseline Tests First:** Before extracting logic out of `Editor.tsx`, `Toolbar.tsx`, or `src/renderer/AuthorlyRenderer.tsx`, write characterization tests locking down current expected behavior and round-trips.
3. **Refactor in Small, Reversible Steps:**
   - Extract one cohesive concern at a time (e.g., `serialization`, `selection`, `history`, `keyboard`).
   - Delete superseded dead duplicates (e.g., unused helpers in `helpers.ts` or stale closures) rather than leaving two implementations.
4. **Preserve Public API:** Keep `src/index.ts` exports, `EditorRef` methods, and `cb-*` CSS classes backward-compatible unless an approved breaking-change release is scheduled.
5. **Verify After Each Step:** Audit all remaining call sites before removing imports, avoid mixing behavior changes into extractions, and run `pnpm run typecheck`, `pnpm run lint`, `pnpm exec vitest run --no-file-parallelism`, and `pnpm run build`.
6. **Update Inventory & Docs:** Update `.md/00-PROJECT-INVENTORY.md`, `.md/ARCHITECTURE.md`, and `.md/TECHNICAL-DEBT.md`.
