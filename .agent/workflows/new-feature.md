# Workflow: Implementing a New Feature

1. **Check Strategic Alignment:** Verify the feature does not conflict with `.md/DECISIONS.md` or `.md/ROADMAP.md`.
2. **Inspect Existing Subsystems:** Read `.md/ARCHITECTURE.md` and `.md/00-PROJECT-INVENTORY.md` to confirm where the feature belongs (do not grow `Editor.tsx` or `Toolbar.tsx` monoliths further).
3. **Design Boundaries:**
   - Keep `AuthorlyRenderer` independent of editing/upload runtime.
   - Keep `Toolbar` and `SelectionToolbar` sharing underlying commands and popover primitives.
   - Route state mutations through selection preservation, history (`saveToHistoryImmediate` or atomic transaction), and `emitChange()`.
4. **Security & Accessibility Check:** Follow `.agent/rules/security.md` and `.agent/rules/accessibility.md` (keyboard nav, ARIA, URL/HTML sanitization).
5. **Implement & Test:** Add unit and integration tests covering happy path, edge cases, undo/redo, and HTML serialization.
6. **Verify & Document:** Run `pnpm run typecheck`, `pnpm run lint`, `pnpm exec vitest run --no-file-parallelism`, and `pnpm run build`; update `.md/` and `README.md` if public APIs changed.
