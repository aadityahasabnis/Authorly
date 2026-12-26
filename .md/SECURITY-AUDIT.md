# Authorly — Security Audit (`SECURITY-AUDIT.md`)

> **Classification:** `STAGE 2 UPDATED (Phases 1.1–1.2 + Remapping Phases A–H)`
> **Update (2026-12-26):** `src/serialization/sanitize.ts` now uses a per-instance `CachedPurifier` WeakMap (removing `removeAllHooks()`), validates `sizes`/`width`/`height` on media/iframe elements, allows `data-callout-*`, `data-divider-style`, `data-list-type`, `data-public-id`, `iframe[loading]`, `blockquote[cite]`, and `c++`/`c#` `data-language`, handles YouTube `/live/` & Vimeo `?h=`, and backs the pure-TS SSR `src/renderer/process-html.ts` pipeline. `src/media/opengraph.ts` replaced fake client-side `fetchLinkPreview` with an opt-in `onFetchLinkPreview` backend adapter. Browser-side `S3Config` credentials remain deprecated/ignored (`process.env.NODE_ENV === 'production'` check without `import.meta`, leaving `NODE_ENV` to the consuming bundler in `lib` mode), and `test/Playground.tsx` Raw HTML tab runs through `processHtml()`. Historical Stage 1 baseline details below are preserved for audit traceability and are superseded by this banner where remediated.

---

## 1. Executive Summary

Although [src/paste/sanitize.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/paste/sanitize.ts#L5-L19) documents a security model claiming that *"all external content (paste, drag-drop, initial HTML) MUST flow through this sanitization module before being set via innerHTML"*, **the codebase does not enforce that invariant**. Only clipboard paste (`Editor.tsx#L4334`) invokes `sanitizePaste()`. `initialContent`, `setHTML()`, `AuthorlyRenderer`, `processHtml()`, `linkPreview`, `createCropModal()`, and `getHTML()` code serialization all contain unguarded HTML sinks or incomplete validation.

**Historical Stage 1 Assessment (Remediated in Stage 2 — see banner above):** Before Stage 2 remediation, Authorly was vulnerable to Stored/Reflected DOM XSS if untrusted HTML entered those sinks.

---

## 2. Detailed Vulnerability & Surface Analysis

### SEC-001 — Unsanitized `initialContent` & `setHTML()` Ingestion (`P0` — `CONFIRMED`)
- **Surface:** `AuthorlyEditor` `initialContent` prop and imperative `setHTML(html)` ref/instance API.
- **Evidence:**
  - [Editor.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Editor.tsx#L394): `tempDiv.innerHTML = initialContent;`
  - [Editor.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Editor.tsx#L821): `tempDiv.innerHTML = html;`
  - [paragraph.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/paragraph.ts#L30), [heading.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/heading.ts#L32), [list.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/list.ts#L29), [quote.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/quote.ts#L29), [callout.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/callout.ts#L97), [accordion.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/accordion.ts#L85), [table.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/table.ts#L45): all assign `data.content` straight to `innerHTML`.
  - [helpers.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/utils/helpers.ts#L278-L287): `safeSetInnerHTML()` literally executes `element.innerHTML = html;` without sanitizing.
- **Preconditions & Impact:** Loading any saved or third-party HTML containing `<img src=x onerror=...>`, `<svg onload=...>`, or `<a href="javascript:...">` executes arbitrary JS in the editor's origin immediately upon `tempDiv.innerHTML` assignment (even before block creation).
- **Mitigation:** Enforce strict HTML sanitization (e.g., DOMPurify with an explicit schema allowlist or canonical AST parser) at every HTML ingress boundary (`initialContent`, `setHTML`, `paste`, `block.create`), and fix or remove the misleading `safeSetInnerHTML` wrapper.

### SEC-002 — `AuthorlyRenderer` & `processHtml()` Unsanitized `dangerouslySetInnerHTML` (`P0` — `CONFIRMED`)
- **Surface:** Public `AuthorlyRenderer` (`src/components/Renderer.tsx`) and `processHtml()` (`L94-110`), plus `test/PreviewPage.tsx` (`L148`).
- **Evidence:**
  - [Renderer.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Renderer.tsx#L1033): `<div dangerouslySetInnerHTML={{ __html: processedHtml }} />` (and `L1042`, `L1076`, `L1098`).
  - `_processHtmlDom` (`L236-343`) and `_processHtmlRegex` (`L346-441`) never strip `<script>`, `<iframe>`, `on*` event attributes, or `javascript:`/`vbscript:`/`data:` URLs.
  - Note: `AuthorlyRenderer` also parses `processedHtml` via `new DOMParser().parseFromString(processedHtml, 'text/html')` (`L1038`) only when `enableSyntaxHighlighting` is true, and still injects the resulting `doc.body.innerHTML` into `dangerouslySetInnerHTML`.
- **Preconditions & Impact:** Any multi-user CMS/blog rendering saved HTML through `AuthorlyRenderer` or `processHtml()` is exposed to stored XSS if a user bypassed the editor (e.g., direct API POST) or exploited an editor bypass (such as SEC-001, SEC-003, or SEC-005).
- **Mitigation:** Run strict sanitization inside `processHtml()` / `AuthorlyRenderer` by default (or require explicit trusted opt-out) and avoid raw HTML string reconstruction where React components can render structured blocks.

### SEC-003 — Unescaped `innerHTML` Template Interpolation in `linkPreview` & `createCropModal` (`P0` — `CONFIRMED`)
- **Surface:** `linkPreviewBlock` (`src/blocks/linkPreview.ts`) and `createCropModal` (`src/blocks/image.ts`).
- **Evidence:**
  - [linkPreview.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/linkPreview.ts#L45-L102): Unescaped `${preview.url}`, `${preview.image}`, `${preview.title}`, `${preview.description}`, `${domain}`, `${data.url}` inside `container.innerHTML = \`...\``.
  - [image.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/image.ts#L315): `<img src="${imageSrc}" ...>` inside `modal.innerHTML = \`...\``.
- **Preconditions & Impact:** A malicious URL containing `"` (e.g., `" onerror="alert(1)`), or malicious OpenGraph metadata (`og:title`, `og:description`, `og:image`) returned by `fetchLinkPreviewFromBackend`, breaks out of HTML attributes/tags and executes JS.
- **Mitigation:** Construct DOM elements via `document.createElement` + `textContent` and validated `URL` attributes (`http:`/`https:` only)—never interpolate strings into `innerHTML`.

### SEC-004 — Unescaped Code Content in `getHTML()` & `getCleanSelectionHTML()` (`P0` — `CONFIRMED`)
- **Surface:** Code block HTML serialization (`Editor.tsx`).
- **Evidence:**
  - [Editor.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Editor.tsx#L797-L798): `` html += `<pre data-language="${lang}"><code>${codeEl.textContent}</code></pre>\n`; ``
  - [Editor.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Editor.tsx#L960-L961) & `L1080-1081` (clipboard copy/cut): identical unescaped `${codeEl.textContent}` and `${lang}` interpolation.
  - Same issue in `getCleanSelectionHTML()` for images (`L975`, `L1095`: `<img src="${img.src}" alt="${img.alt || ''}" />`).
- **Preconditions & Impact:** Typing `<img src=x onerror=alert(1)>` inside a code block looks safe while editing (`code.ts` uses `textContent`), but `getHTML()` emits unescaped `<img src=x onerror=alert(1)>` inside `<code>...</code>`! When saved and rendered in `AuthorlyRenderer` (with `enableSyntaxHighlighting={false}` or SSR `processHtml`), or pasted back, the browser parses it as live DOM and executes the payload.
- **Mitigation:** Always escape `codeEl.textContent` and attribute values (`lang`, `img.src`, `img.alt`), or serialize using `clone.outerHTML` / DOM serialization.

### SEC-005 — Misleading AWS S3 Client Credentials in Types, Helpers, Docs & `.env.example` (`P0` — `RESOLVED (Phase 1.2)`)
- **Surface:** Client-side S3 upload configuration API & documentation.
- **Evidence:**
  - [src/types/upload.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/types/upload.ts#L79-L89): `S3Config.accessKeyId` and `S3Config.secretAccessKey` previously required in client config.
  - [src/utils/uploadConfigHelpers.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/utils/uploadConfigHelpers.ts#L85-L189): `createS3Config` previously threw if keys were omitted.
  - [src/services/s3Upload.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/services/s3Upload.ts#L14-L118): Never reads `accessKeyId` or `secretAccessKey`; sends `{ fileName, fileType, bucket, region, key }` to `config.apiEndpoint || '/api/s3/presigned-url'`.
  - [.env.example](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/.env.example#L20-L53): Previously recommended `VITE_AWS_ACCESS_KEY_ID` and `VITE_AWS_SECRET_ACCESS_KEY`.
- **Impact:** Pressured library consumers into exposing long-lived AWS IAM secret keys in client-side JavaScript bundles, leading to full S3/AWS account compromise.
- **Mitigation (Phase 1.2):** `accessKeyId` and `secretAccessKey` are now optional and `@deprecated` (scheduled for removal in `1.0.0`), stripped from `createS3Config()` output, ignored by `s3Upload.ts` / `ImageUploadService`, and trigger a dev-only warning without logging values. `.env.example`, `.md/S3-UPLOAD-GUIDE.md`, and `.md/UPLOAD-TESTING.md` updated to remove browser-side secrets.

### SEC-006 — URL Protocol & `javascript:` Injection Gaps (`P1` — `CONFIRMED`)
- **Evidence:**
  - [commands.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/core/commands.ts#L144-L148): `insertLink` uses `const hasProtocol = /^[a-z][a-z0-9+.-]*:/i.test(url);` — `javascript:alert(1)` matches this regex and is accepted directly into `<a href="javascript:alert(1)">`!
  - [video.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/video.ts#L46-L58) & `L213-219`: When `getEmbedUrl(src)` returns `null` (including for invalid protocols!), `videoBlock.create`/`update`/`setVideoSrc` fall back to `<video src={src}>` without checking `http:`/`https:`.
  - [sanitize.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/paste/sanitize.ts#L328-L337): Blocks `javascript:`, `vbscript:`, `data:text/html` after `.trim().toLowerCase()`, but:
    1. Does not strip ASCII control characters (`\x00-\x1f`, e.g., `java\x09script:`) before checking prefix (though modern browsers' HTML parser strips some whitespace/tabs when parsing `href`, explicitly stripping `[\u0000-\u001F\u007F\s]+` or parsing with `new URL()` against an `http:`/`https:`/`mailto:`/`tel:` allowlist is far safer).
    2. Allows `data:image/svg+xml` on `<img>` and `data:` / arbitrary `https:` origins on `<iframe>` (`L56`, `L330-335`).
    3. Does not sanitize `poster` on `<video>` (`L54`, `L328` checks only `href` and `src`).
  - [Renderer.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Renderer.tsx#L336-L340): Does not check or strip `javascript:` `href`s on `<a>` tags.

### SEC-007 — SVG & Data URL Handling (`P1` — `CONFIRMED`)
- **Evidence:**
  - [uploadService.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/services/uploadService.ts#L15): `DEFAULT_ALLOWED_TYPES` includes `'image/svg+xml'`.
  - If an application uses `ImageUploadService` with custom/S3/Cloudinary hosting that serves uploaded `.svg` files inline from the app's domain or same-origin CDN, SVG files can contain embedded `<script>` or `onload` payloads (stored XSS when opened directly).
  - Data URLs (`data:image/png;base64,...`) are allowed in base64 fallback, image crop output, and Excalidraw; `sanitize.ts` allows any `data:` except `data:text/html` (so `data:image/svg+xml` or `data:application/xhtml+xml` is not blocked).

### SEC-008 — Iframes & Embedded Content (`P1` — `CONFIRMED`)
- **Evidence:**
  - [sanitize.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/paste/sanitize.ts#L56): `allowIframes: true` by default in `DEFAULT_OPTIONS`, allowing `<iframe src="...">` from **any** `http:`/`https:` origin without `sandbox` or domain allowlisting.
  - [video.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/blocks/video.ts#L38-L45): YouTube/Vimeo/Dailymotion iframes do not set `sandbox` or `referrerpolicy`.

### SEC-009 — Inline Event Handlers & CSP Incompatibility (`P1` — `CONFIRMED`)
- **Evidence:**
  - [Renderer.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Renderer.tsx#L203-L207), `L297-301`, `L407-411`: `processHtml()` embeds inline `onclick="(function(b){...})(this)"` handlers inside rendered `.cbr-code-copy` buttons.
  - `AuthorlyRenderer` (`L1108`, `L1116`) and `AuthorlyTOC` (`TableOfContents.tsx#L306`, `L316`, `L342`) inject inline `<style>{styles}</style>` tags.
  - [Editor.tsx](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/components/Editor.tsx#L1689), `L1708` (upload filename / error message): interpolates `${filename}` and `${message}` unescaped into `container.innerHTML`.
- **Impact:** Inline `onclick` is blocked under strict Content Security Policy (`script-src 'self'`), breaking code copy buttons for `processHtml()` consumers and mixing active script syntax into serialized HTML. Inline `<style>` without `nonce` fails strict `style-src` CSPs.

### SEC-010 — CSS Injection & Style Sanitization Gaps (`P2` — `CONFIRMED`)
- **Evidence:** [sanitize.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/paste/sanitize.ts#L344-L370):
  - `declaration.split(':')` truncates values containing `:` (like `url(...)` check catches `javascript:`, though `url(` is blocked).
  - Does not strip CSS comments (`/*...*/`) or backslash escapes (`\75rl(`) before checking `url(` / `expression(`.
  - Only checks `span[style]` (since `style` is only in `ALLOWED_ATTRIBUTES['span']`).
- **Note on PDF Export (`Toolbar.tsx#L740-L873`):** `handleExportPDF` calls `iframeDoc.write(\`...<body>${html}</body>...\`)` using `editor.getHTML()` into a same-origin blank `iframe` without `sandbox`. Any unescaped payload in `html` (e.g., via SEC-001 or SEC-004) executes inside the iframe with same-origin access to `window.parent`.

### SEC-011 — Upload Validation, Presigned URL & Cloudinary Credentials (`P2` — `CONFIRMED`)
- **File validation (`uploadService.ts#L156-186`):** Checks `file.size` and client-reported `file.type` (MIME header spoofable on client; server-side magic-byte & size validation is required on S3 backend / Cloudinary upload preset).
- **S3 Presigned URL (`s3Upload.ts#L85-97`):** Sends client-controlled `bucket`, `region`, and `key` in the JSON body to `apiEndpoint` (`S3-UPLOAD-GUIDE.md#L59-66` example passes `bucket` and `key` straight into `PutObjectCommand` without authorization/prefix validation—risk of arbitrary key overwrite if backend copies that example verbatim).
- **Cloudinary (`cloudinaryUpload.ts#L56-58`, `upload.ts#L60`):** `CloudinaryConfig` exposes optional `apiKey` (safe as public identifier, though `uploadPreset` must be unsigned; `apiSecret` is rightly absent).

### SEC-012 — Sanitizer DOM Mutation Subtlety & SSR Behavior (`P2` — `CONFIRMED`)
- **Evidence:**
  - [sanitize.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/paste/sanitize.ts#L118-L119): `sanitizeHtml()` parses untrusted input via `container.innerHTML = html` in the active `document`! Setting `innerHTML` on an unattached `div` in the live `document` still triggers `<img>`/`<video>`/`<audio>` network requests or inline `onerror` in certain contexts before `sanitizeNode()` runs (better to use `DOMParser` or `<template>` / `document.implementation.createHTMLDocument('')`).
  - Furthermore, `sanitizeHtml()` uses `document.createElement('div')` directly—calling it in **Node.js SSR** throws `ReferenceError: document is not defined`.
  - [sanitize.ts](file:///d:/It%20begins%20Today/Projects/react-text-editor/authorly/src/paste/sanitize.ts#L234-L244): When unwrapping an unknown tag with children (`fragment`), `sanitizeNode` does **not** recurse into the unwrapped children (`L234-240`)—only the `div` branch (`L180-184`) recurses into unwrapped fragment children! So `<custom-tag><script>alert(1)</script></custom-tag>` unwraps `<custom-tag>` and leaves `<script>alert(1)</script>` unsanitized! (`P0` sanitizer bypass!)

---

## 3. Summary Checklist of Security Surfaces

| Surface | Status | Finding ID |
|---|---|---|
| Untrusted HTML ingestion (`initialContent`, `setHTML`, `stripHtml`) | **MITIGATED (Phase 1.1 Round 2)** — `initialContent`, `setHTML`, and public `stripHtml()` / `generateHeadingId()` sanitized via `sanitizeHtml()`/`extractTextFromHtml()`; `Editor` mount test awaits Phase 5/6 Excalidraw decoupling | SEC-001 |
| `innerHTML` / `dangerouslySetInnerHTML` | **MITIGATED (Phase 1.1 Round 2)** — `processHtml`, `safeSetInnerHTML`, `stripHtml`, blocks, upload/alt/crop UI, `linkPreview`, `mergeBlocks`, `getHTML` code/image serialization hardened; trusted `CALLOUT_ICONS` restored post-sanitize in `Renderer.tsx` | SEC-001, SEC-002, SEC-003, SEC-004, SEC-009 |
| Sanitizer unwrap recursion bypass (`!allowedTags.has(tag)`) | **RESOLVED (Phase 1.1 Round 2)** — DOMPurify + hardened SSR tokenizer (`noembed`/`noframes`/`plaintext`/`listing`, HTML5 `<!-->`/`--!>` comments, balanced non-void `/>`, first-wins attr precedence; not full HTML5 parser equivalence) | SEC-012 |
| Attribute & URL protocol injection (`javascript:`) | **RESOLVED (Phase 1.1 Round 2)** — `sanitizeUrl()` & HTML5-aware `sanitizeSrcset()` (supporting Cloudinary comma transforms & safe data URIs) enforced in sanitizer, `insertLink`, `video.ts`, `image.ts`, `linkPreview.ts`, `excalidraw.ts`, `Renderer.tsx` | SEC-006 |
| SVG & Data URL handling | **RESOLVED (Phase 1.1)** — `<svg>` & `<math>` stripped in HTML sanitizer (trusted callout icons rendered strictly from internal `CALLOUT_ICONS`); `data:image/svg+xml` blocked; `image/svg+xml` excluded from `DEFAULT_ALLOWED_TYPES` & `createImageFromFile` | SEC-007 |
| Iframes & embedded content | **RESOLVED (Phase 1.1 Round 2)** — restricted to YouTube, Vimeo, Dailymotion with validated player query params (`start`/`h`/etc.), cleared fallback children, mandatory `sandbox` and `referrerpolicy` | SEC-008 |
| Inline event handlers & CSP | **PARTIALLY MITIGATED (Phase 1.1)** — inline `onclick` removed from `processHtml()` (React delegation in `AuthorlyRenderer`); upload status & alt-input DOM updated safely; inline `<style>` tags remain for Phase 4 | SEC-009 |
| CSS injection | **MITIGATED (Phase 1.1 Round 2)** — CSS comments/escapes/`url()`/`expression()` blocked in `sanitizeCssText`; `img` allows only validated `width`/`height`/`max-width`; PDF export iframe sandboxed & sanitized | SEC-010 |
| Link previews & Crop modal HTML | **RESOLVED (Phase 1.1)** — DOM `createElement`/`textContent` + URL validation replaces raw template interpolation | SEC-003 |
| Upload validation & Presigned URLs | **MITIGATED IN DOCS (Phase 1.2)** — `S3-UPLOAD-GUIDE.md` hardened (auth, server-owned bucket/key, MIME/size limits, magic-byte & `createCustomUploadConfig` notes); server enforcement remains consumer responsibility | SEC-011 |
| AWS & Cloudinary credential handling | **RESOLVED (Phase 1.2)** — S3 client `accessKeyId`/`secretAccessKey` optional & `@deprecated` (ignored, stripped, dev-warned; removal in `1.0.0`); `.env.example` & guides cleaned | SEC-005, SEC-011 |
| External resource loading (`DOM` parse eager load, OG favicon) | **MITIGATED (Phase 1.1)** — DOMPurify inert parsing & `DOMParser` avoid eager execution while sanitizing/extracting text; OG favicon URL validated | SEC-012 |
| SSR behavior (`sanitizeHtml` & `stripHtml` in Node; `_processHtmlRegex`) | **MITIGATED (Phase 1.1 Round 2)** — SSR tokenizer & `stripHtml` fail closed in Node without DOM (`parseHeadings()` DOMParser SSR guard & `_processHtmlRegex` refactor remain Phase 4) | SEC-002, SEC-012 |
