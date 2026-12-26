# Rule: Editor DOM, Selection & History Safety

1. **Preserve Selection Across UI Interactions:** Toolbar buttons and popovers (`Toolbar.tsx`, `SelectionToolbar.tsx`) must capture the `Range` on `onMouseDown` (before focus shifts) and restore both the `Range` and `[contenteditable="true"]` focus before applying commands.
2. **Never Wipe `innerHTML` on Editable Blocks During Typing:** Features like `#hashtag` decoration (`applyHashtagStyling`) or text-case transforms must operate on text nodes (`TreeWalker`) / ranges, never by reconstructing `element.innerHTML` from `plainText` (which destroys `<strong>`, `<em>`, `<a>`, `<span style>`, and inline dates/times).
3. **No `document.execCommand` Calls:** `execCommand` is deprecated and emits inconsistent tags (`<font>`). All legacy `execCommand` sites have been migrated; implement inline operations with DOM `Range` / `Selection` APIs (`src/inline/marks.ts`, `src/core/commands.ts`).
4. **Atomic History Transactions:**
   - Multi-step operations (multi-block paste, multi-block delete, block transform) must push **one** undo snapshot, not one per loop iteration.
   - All user-visible mutations (including toolbar formatting, text color, highlight, alignment, text case, inline date/time insertion, image crop/resize) must update history and call `onChange` (`emitChange`).
   - Use `saveToHistoryImmediate()` before structural changes, never after partial mutations.
5. **Safe Undo/Redo Event Restoration:** Because `setEditorStateHTML` replaces `contentRef.current.innerHTML`, prefer event delegation on `contentRef.current` over per-element closures (like `copyBtn.onclick` or `summary.addEventListener`) that silently disappear after undo/redo.
6. **Multi-Editable Block Cursor Capture:** When capturing/restoring cursor state in blocks with multiple editables (`table` cells, `callout` title/body, `accordion` title/body, `quote` content/citation), record which editable sub-element held focus rather than assuming `block.querySelector('[contenteditable="true"]')`.
7. **Behavior-Preserving Extractions:** Never silently mix behavior changes into structural refactors (fix behavior in dedicated commits/tests), and always audit **all** remaining call sites before removing an import from the source file.
