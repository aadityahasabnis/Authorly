# Rule: Serialization, Parsing & Round-Trip Fidelity

1. **Four-State Awareness:** Always trace changes across all four HTML states:
   - Editor live DOM (`getEditorStateHTML`)
   - Persisted output (`getHTML`)
   - Pasted/sanitized input (`sanitizePaste`)
   - Rendered output (`processHtml` / `AuthorlyRenderer`)
2. **Never Strip Required Semantic Markers:** `getHTML()` may strip editor UI chrome (`.cb-block-controls`, `.cb-image-controls`, `.cb-table-controls`, `.cb-callout-type-selector`, `.cb-excalidraw-edit-btn`, placeholders), **but** must preserve enough semantic structure or `data-*` attributes so `setHTML(getHTML())` faithfully reconstructs every block (`video`, `excalidraw`, `accordion`, `callout`, `quote`, `linkPreview`, `date`, `time`, `checkList`, nested lists).
3. **Always Escape Text & Attributes in String Serialization:** Whenever building HTML strings (e.g., `<pre data-language="..."><code>...</code></pre>` or `<img src="..." alt="...">`), escape `&`, `<`, `>`, `"`, and `'`—never interpolate raw `textContent`, URLs, or attributes.
4. **Keep `src/serialization/sanitize.ts` Aligned With Blocks:** Every tag, attribute, `data-*` attribute (including `data-callout-*`, `data-divider-style`, inline time attrs), and inline CSS property emitted by Authorly blocks or formatting commands must be explicitly evaluated in `src/serialization/sanitize.ts` (`src/paste/sanitize.ts` is a `@deprecated` compatibility shim). Keep `html-parser.ts`, `html-serializer.ts`, and `pdf-export.ts` synchronized without duplicating option interfaces.
5. **SSR Compatibility:** Any HTML parser or processor used in `processHtml()` or serialization must work in both browser (`DOMParser`) and Node.js (`window === undefined`) without regex bugs on nested elements.
