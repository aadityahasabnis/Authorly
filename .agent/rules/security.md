# Rule: Application Security

1. **Sanitize Every Untrusted HTML Entry Point:** `initialContent`, `setHTML()`, `paste`, and `AuthorlyRenderer` / `processHtml()` must sanitize incoming HTML before inserting into the DOM or passing to `dangerouslySetInnerHTML`.
2. **Ban Unescaped `innerHTML` Template Interpolation:** Never build HTML strings containing dynamic values (URLs, OpenGraph titles/descriptions/images, filenames, error messages, `imageSrc`, code content) and assign to `innerHTML`. Use `document.createElement` + `textContent` or strict escaping.
3. **Enforce Strict URL Protocol Allowlists:**
   - For links (`insertLink`, `linkPreview`, `sanitizeHtml`, `Renderer`): allow only `http:`, `https:`, `mailto:`, `tel:` (or relative `/` / `#` paths where appropriate). Reject `javascript:`, `vbscript:`, `data:text/html`, and control-character obfuscations.
   - For `<video>`, `<img>`, and `<iframe>`: validate protocols explicitly in all fallback paths (`video.ts`), block `data:image/svg+xml` in untrusted HTML, and restrict/sandbox `<iframe>` sources.
4. **Recursive Sanitization & Safe Fallbacks:** Whenever a sanitizer unwraps a disallowed element into a `DocumentFragment`, recursively sanitize every child node. Never call `purify.removeAllHooks()` on a shared `DOMPurify` singleton. Never fall back to a raw unsanitized URL inside `catch` branches (use the pre-validated `safeUrl` or abort).
5. **No Inline JS Event Handlers in Rendered HTML:** Do not emit `onclick="..."` in `processHtml()` output (breaks strict CSP and blurs code/content boundaries).
6. **Zero Cloud Secrets on the Client:** Never require or document `accessKeyId`, `secretAccessKey`, or `VITE_AWS_*` secrets in client-side TypeScript types, helpers, `.env.example`, or docs. S3 uploads must only talk to a backend presigned-URL endpoint.
7. **SVG Upload Caution:** Document and enforce safe handling for `image/svg+xml` (keep excluded from `DEFAULT_ALLOWED_IMAGE_TYPES` by default).
8. **Demo & Secret Hygiene:** Demo/playground pages (`test/`) must sanitize rendered HTML via `sanitizeHtml()` or `processHtml()` (never teach raw `dangerouslySetInnerHTML`). Never read, print, or commit `.env` or `.npmrc`.
