# Rule: Testing & Verification

1. **Required Coverage for Every Change:**
   - **Bug fixes:** Write a regression test reproducing the failure first, verify it fails, apply the fix, and verify it passes.
   - **New blocks / features:** Add unit tests, `getHTML()` ↔ `setHTML()` round-trip tests, `AuthorlyRenderer` tests, and security/XSS tests for new inputs.
2. **Test Both Environments for Renderer/Sanitizer:** Verify `processHtml` and `AuthorlyRenderer` behavior in both `jsdom` (browser `DOMParser` path) and Node (`window === undefined` SSR path).
3. **Never Claim Unrun Checks Passed:** Always run `pnpm run typecheck`, `pnpm run lint`, `pnpm exec vitest run --no-file-parallelism`, and `pnpm run build` after the final edit (triage any SSR timeout serially before classifying as a regression). If any tool cannot run, state the exact failing command and error.
4. **Never Relax Assertions or Leave Flaky Timers:** Avoid `setTimeout` race assertions in tests; clean up DOM portals and global registry state in `afterEach`.
5. **Test Real Markup & Report Environment Limits Honestly:** Feed actual `block.create()` → `getHTML()` → `setHTML()` / `Renderer` output rather than hand-written synthetic HTML that masks real DOM mismatches. Clearly distinguish JSDOM-verified behavior from native browser behavior (e.g., checkbox pointer toggles, `focus()` range preservation). Keep `test/` covered by typecheck and lint.
