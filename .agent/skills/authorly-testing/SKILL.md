---
name: authorly-testing
description: Design and run Vitest, Testing Library, serialization round-trip, XSS security, and SSR tests for Authorly while accurately reporting verification scope.
---

# Authorly Testing Skill

Use this skill when writing or executing tests in `authorly`.

## Standards
1. **Follow `.md/TESTING-STRATEGY.md`** for layer placement and required test matrix coverage.
2. **Always Include Round-Trip Assertions for Block/Serialization Work:**
   - `editor.setHTML(input)` → `editor.getHTML()` → `newEditor.setHTML(output)` → `newEditor.getHTML()`
   - Render output through `<AuthorlyRenderer />` and Node SSR `processHtml()`.
3. **Mocking & Cleanup:**
   - Clean up document portals (`document.body.innerHTML = ''`) and reset `blockRegistry` between tests.
   - Mock `XMLHttpRequest` / `fetch` for Cloudinary, S3 presigned URLs, and OpenGraph tests.
4. **Honest Reporting:**
   - Run `pnpm run typecheck`, `pnpm run lint`, `pnpm exec vitest run --no-file-parallelism`, and `pnpm run build` after the final edit; inspect `dist/` bundles and `pnpm pack --dry-run` for packaging/export changes.
   - Triage SSR `jsdom` timeouts serially (`--no-file-parallelism`), use real `block.create()` markup in round-trip tests, and clearly disclose JSDOM limits (e.g., native pointer clicks, `focus()` range reset).
   - If local environment permissions (`EPERM` / `.pnpm` store issues) block execution, report the exact failing command and error rather than claiming tests passed.
