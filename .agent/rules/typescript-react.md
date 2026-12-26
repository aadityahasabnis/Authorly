# Rule: TypeScript & React Standards

1. **Zero New `any` Types:** `tsconfig.json` has `strict: true`. Do not introduce new `any` types in `BlockDefinition`, `EditorInstance`, Excalidraw wrappers, or event handlers; use generics (`BlockDefinition<TData>`) or `unknown` with type narrowing.
2. **Keep `BlockData` Union Complete:** Every `BlockType` member must have a corresponding typed interface included in `BlockData` (`src/core/types.ts`).
3. **Unify Duplicate Types:** Do not redefine `HistoryEntry` or prop interfaces locally inside component files when `src/core/types.ts` already defines them.
4. **Keep Barrels Synchronized:** Any new public component, hook, type, or utility must be exported consistently from `src/index.ts` and its domain barrel (`src/components/index.ts`, `src/core/index.ts`, `src/blocks/index.ts`, `src/utils/index.ts`).
5. **React Lifecycle, Hook Stability & Input Focus:**
   - Never include rapidly changing UI state (`selectionVersion`, `props` object literal) in `editorInstance` `useMemo` deps (re-fires `onReady`), and never pass inline default objects (`metadata = {}`) into `useEffect` deps (infinite re-render loop).
   - Never call `e.preventDefault()` on an `onMouseDown` container wrapping `<input>`, `<select>`, or `<textarea>` without exempting form controls.
   - Every `useEffect` that initializes imperative DOM controllers (e.g., `initDragDrop`, resize listeners, timeouts, `AbortController`) **must** return and execute its cleanup function.
6. **No Blocking Browser Dialogs or Debug Spam:** Never use `alert()`/`confirm()`/`prompt()` or leave emoji debug `console.log()` statements in `src/`. Surface errors via callbacks (`onUploadError`) or inline UI state.
7. **No Silent Symbol Collisions:** Never export two incompatible functions or types under the same name across modules (e.g., `saveSelection`, `DragState`).
