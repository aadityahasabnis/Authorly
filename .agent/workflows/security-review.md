# Workflow: Security Review

1. **Audit Every HTML Sink:** Search for `innerHTML`, `outerHTML`, `dangerouslySetInnerHTML`, `document.write` / `iframeDoc.write`, and `insertAdjacentHTML`. Verify each input is either sanitized or escaped.
2. **Audit Every URL Sink:** Check `<a href>`, `<img src>`, `<video src|poster>`, `<iframe src>`, `catch` fallbacks, and `fetch()` endpoints for `http:`/`https:`/`mailto:`/`tel:` allowlisting and control-character stripping.
3. **Audit Sanitizer Changes:** Verify `src/serialization/sanitize.ts` handles nested/unwrapped tags recursively, SVG blocking, CSS injection (`url()`, `expression()`, escapes), no `purify.removeAllHooks()` on a shared singleton, and SSR behavior.
4. **Audit Credentials & Config:** Confirm zero AWS secrets, API secrets, or `VITE_*` secret instructions exist in `src/`, `.env.example`, or docs. Never read `.env` or `.npmrc`.
5. **Audit CSP & Demo Hygiene:** Ensure rendered output contains no inline `onclick=` or executable script attributes, avoid CSP-blocking inline `<style>` tags by default, and confirm `test/` demos sanitize HTML.
6. **Add Security Regression Tests:** Test concrete XSS payloads (`<img onerror>`, `<svg onload>`, `javascript:`, `<custom><script>`) across `initialContent`, `setHTML`, `paste`, `code` blocks, `linkPreview`, and `AuthorlyRenderer`.
