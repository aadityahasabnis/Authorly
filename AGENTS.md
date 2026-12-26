# AGENTS.md — Authorly Coding & Architecture Guide

Welcome to **Authorly** (`authorly-editor` / `@aadityahasabnis/authorly`).  
Read this file and the linked governance documents before modifying any code, configuration, or tests.

---

## 1. Golden Rules

1. **Read the actual source code before editing.** Never rely on `README.md`, `.md/archive/todos.md`, or comments claiming something is fixed without verifying `src/`.
2. **Distinguish Current State from Target Blueprint.** Current behavior lives in `.md/ARCHITECTURE.md` and `.md/BLOCKS.md`; target design lives in `.md/ARCHITECTURE-IMPROVEMENTS.md` and `.md/CODEBASE-STRUCTURE.md`.
3. **Never introduce a second implementation of an existing subsystem** (e.g., selection save/restore, date formatting, image controls, sanitization) without auditing and consolidating the existing one.
4. **Never trust external or persisted HTML.** Any HTML entering `AuthorlyEditor` (`initialContent`, `setHTML`, `paste`) or `AuthorlyRenderer` / `processHtml` must flow through sanitization, and all code/text/attribute interpolations must be escaped.
5. **Preserve round-trip fidelity.** Every block and inline token must support creation, editing, `getHTML()` serialization, `setHTML()` deserialization, and `AuthorlyRenderer` rendering without silent data loss.
6. **Preserve selection and cursor position** across inline formatting, toolbar popovers, hashtag decoration, and undo/redo.
7. **Never place cloud storage secrets (`AWS_SECRET_ACCESS_KEY`, `VITE_AWS_*` secrets) in client-side types, `.env.example`, or browser bundles.**
8. **Never claim a bug is fixed or a check passes without running the command/test after your final edit and observing the output.**
9. **Respect approved strategic decisions** in [`.md/DECISIONS.md`](./.md/DECISIONS.md) before altering npm package names, Excalidraw bundling, or core editor engine architecture.
10. **Never read or print `.env` or `.npmrc`**, and never run `icacls ... /reset /T` on pnpm hard-linked `node_modules` (mutates the shared pnpm store).
11. **Verify built artifacts (`dist/` & `pnpm pack --dry-run`)**, not just source code, for export leaks, bundled dependencies, CJS builtins, and CSS bloat.

---

## 2. Verified Commands (`pnpm` only)

- Install (frozen): `pnpm install --frozen-lockfile`
- Typecheck: `pnpm run typecheck`
- Lint: `pnpm run lint`
- Focused test: `pnpm exec vitest run src/test/<file>.test.ts`
- Full tests (serial for SSR stability): `pnpm exec vitest run --no-file-parallelism`
- Build (lib / CDN): `pnpm run build` / `pnpm run build:cdn`
- Tarball audit: `pnpm pack --dry-run`

---

## 3. Where to Start

- **Documentation Index:** [`.md/README.md`](./.md/README.md)
- **Repository Inventory:** [`.md/00-PROJECT-INVENTORY.md`](./.md/00-PROJECT-INVENTORY.md)
- **Known Bugs & Security Risks:** [`.md/BUG-REGISTER.md`](./.md/BUG-REGISTER.md), [`.md/SECURITY-AUDIT.md`](./.md/SECURITY-AUDIT.md)
- **Source Layout (Current):** `src/core/`, `src/blocks/{text,lists,rich,media,embeds}/` (`src/blocks/*.ts` `@deprecated` shims), `src/inline/`, `src/serialization/` (`sanitize.ts`, `html-parser.ts`, `html-serializer.ts`, `pdf-export.ts`), `src/media/`, `src/renderer/`, `src/ui/shared/`, `src/components/` (`Renderer.tsx`, `TableOfContents.tsx` `@deprecated` shims), `src/drag/`, `src/icons/`, `src/styles/` (`tokens.css`, `editor.css`, `renderer.css`), `src/utils/` (`src/paste/`, `src/services/`, `src/types/upload.ts` `@deprecated` shims)
- **Agent Governance Directory:** [`.agent/README.md`](./.agent/README.md)

---

## 4. `.agent/` Governance Map

| Category | Location | Use When |
|---|---|---|
| **Rules** | `.agent/rules/` | Always — enforces Authorly module boundaries, DOM/selection safety, security, TypeScript, testing, CSS, and packaging rules. |
| **Workflows** | `.agent/workflows/` | Step-by-step checklists for fixing bugs, adding blocks, adding features, refactoring, security reviews, and releases. |
| **Skills** | `.agent/skills/` | Deep task playbooks (`authorly-architecture`, `authorly-block-development`, `authorly-debugging`, `authorly-security-review`, `authorly-testing`). |
