# Rule: Performance

1. **Avoid Full-DOM `innerHTML` Snapshots on Every Keystroke:** When refactoring history, avoid storing 50 copies of multi-megabyte HTML strings (base64 images / Excalidraw JSON) in React state and refs simultaneously.
2. **Never Rebuild Block DOM on Input:** Text decorators (like `#hashtag` styling) must only update affected text nodes, never re-parse and replace the entire editable block's `innerHTML` per keystroke.
3. **Throttle Continuous Pointer/Selection Handlers:** Keep `selectionchange` and image resize `mousemove` handlers RAF-throttled (`requestAnimationFrame`) and clean up pending animation frames on unmount or pointer release.
4. **Cancel In-Flight Async Work:** Pass `AbortSignal` into `uploadToCloudinary` and `uploadToS3` and abort if the target block is deleted or the editor unmounts; ignore stale async `linkPreview` responses if the element was detached.
5. **Bundle & Metrics Hygiene:** Keep `AuthorlyRenderer` free of editor-only dependencies (`Excalidraw`, upload services) and keep optional-peer CSS out of core `dist/authorly.css`. Exclude editor chrome text (toolbars, language `<select>` options, placeholders) from word/char counts.
