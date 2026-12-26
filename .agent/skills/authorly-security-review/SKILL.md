---
name: authorly-security-review
description: Audit Authorly HTML ingestion, sanitization, DOM sinks, URL validation, rendering, CSP compliance, and cloud upload credential boundaries.
---

# Authorly Security Review Skill

Use this skill whenever touching HTML parsing, sanitization, links, embeds, uploads, `getHTML`, or `AuthorlyRenderer`.

## Inspection Targets
1. **Read `.md/SECURITY-AUDIT.md`** to verify known P0/P1 patterns (`SEC-001` through `SEC-011`).
2. **Trace Every Untrusted Input:**
   - `initialContent` & `setHTML()` → must sanitize before `innerHTML`.
   - `sanitizePaste()` / `sanitizeHtml()` (`src/serialization/sanitize.ts`) → must recurse into unwrapped `DocumentFragment` children and never call `purify.removeAllHooks()` on a shared singleton.
   - `AuthorlyRenderer` & `processHtml()` → must sanitize before `dangerouslySetInnerHTML`, must not emit inline `onclick=`.
   - `getHTML()` & `getCleanSelectionHTML()` → must HTML-escape `code.textContent` and attributes.
   - `linkPreview.ts`, `image.ts` (`createCropModal`), upload progress UI, and `test/` demo previews → zero unescaped template string `innerHTML` or raw `dangerouslySetInnerHTML`.
3. **Protocol, Upload & Artifact Checks:**
   - Validate `http:`/`https:`/`mailto:`/`tel:` on links (`insertLink`, including every `catch` fallback!) and `http:`/`https:` on `<video>`/`<iframe>`.
   - Never require or document AWS secret keys in browser-side `S3Config` or `VITE_*` env vars, never read `.env`/`.npmrc`, and scan `dist/` + `pnpm pack --dry-run`.
