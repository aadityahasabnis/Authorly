---
name: authorly-debugging
description: Systematically diagnose Authorly editor bugs across DOM mutations, selection/cursor restoration, undo/redo snapshots, list nesting, paste, and serialization.
---

# Authorly Debugging Skill

Use this skill when investigating editor, selection, history, or block bugs.

## Diagnostic Procedure
1. **Check Known Register:** Search `.md/BUG-REGISTER.md` first—many symptoms share a verified root cause (e.g., `applyHashtagStyling` wiping inline markup, `getHTML()` stripping `cb-*` classes needed by `extractBlockData()`, or undo `innerHTML` dropping imperative listeners).
2. **Isolate the Failing Boundary:**
   - **Typing / Formatting:** Check `handleInput`, `applyHashtagStyling`, `Toolbar` vs `SelectionToolbar` (`savedRangeRef`), and `commands.ts` (`execCommand`).
   - **Selection / Cursor Jump:** Check `captureCursorPosition` / `restoreCursorPosition` (`src/core/selection.ts`)—note multi-editable blocks (`table`, `callout`, `accordion`, `quote`) need focus-target tracking rather than only the first `[contenteditable="true"]`.
   - **Undo / Redo:** Check `saveToHistoryImmediate` (50 ms throttle + `< 10` char skip) vs 1,000 ms `debouncedSaveToHistory` vs missing history calls in `Toolbar`.
   - **Reload / Paste Loss:** Diff `getHTML()` output against `detectBlockType()` / `extractBlockData()` (`src/serialization/html-parser.ts`) and `src/serialization/sanitize.ts` allowlists.
3. **Lock Down With a Failing Test:** Reproduce in `src/test/` before modifying any code.
