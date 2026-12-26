# Changelog

All notable changes to `authorly-editor` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security
- Replaced custom paste sanitizer with centralized DOMPurify + hardened Node SSR tokenizer (`src/serialization/sanitize.ts`).
- Enforced strict URL protocol allowlists, iframe provider restrictions (`YouTube`, `Vimeo`, `Dailymotion`) with `sandbox`/`referrerpolicy`, and SVG upload exclusion by default.
- Fixed `insertLink()` fallback passing raw unsanitized URLs inside `catch`.
- Deprecated browser-side `S3Config.accessKeyId`/`secretAccessKey` (ignored, stripped, dev-warned) and removed `VITE_AWS_*` secrets from `.env.example` and guides.
- Added presigned URL HTTPS validation (localhost-only HTTP) and `AbortSignal` propagation.

### Fixed
- Fixed infinite re-render loop in uncontrolled `MetadataPanel`.
- Fixed unfocusable link URL input in `SelectionToolbar`.
- Fixed `.cb-link-preview` vs `.cb-link-tooltip` CSS collision.
- Fixed `TableOfContents` SSR `DOMParser` crash, `CSS.escape()` anchor navigation, and duplicate heading IDs.
- Fixed callout icon round-trip preservation across serializer, sanitizer, parser, and renderer.
- Fixed Excalidraw `data-excalidraw-appstate`, checklist `checked` attribute, nested mixed lists, and Accordion/Quote/LinkPreview round-trips.
- Fixed `AuthorlyEditor` `editorInstance` instability (`onReady` firing repeatedly) and `initDragDrop` listener leak.

### Changed
- Standardized toolchain on `pnpm` (`pnpm-lock.yaml`).
- Lazy-loaded `@excalidraw/excalidraw` and removed static Excalidraw CSS from core `dist/authorly.css`.
- Externalized `dompurify` and `prism-react-renderer` in library build output.
- Eliminated `require("url")` in CJS build and internal `.d.ts` / `dist/vite.config.d.ts` leakage.
- Remapped codebase modules across `core/`, `serialization/`, `inline/`, `blocks/`, `media/`, `renderer/`, and `ui/` while retaining `0.x` compatibility shims.

## [0.1.19] - 2026-02-01
- Baseline release prior to Stage 2 hardening and remapping overhaul.
