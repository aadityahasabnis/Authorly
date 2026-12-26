---
name: authorly-architecture
description: Navigate and reason about Authorly's DOM-first editor, block system, HTML serialization pipeline, renderer, and upload architecture without drifting from actual source behavior.
---

# Authorly Architecture Skill

Use this skill before designing or modifying any module in Authorly.

## Mandatory Reading Sequence
1. Read `.md/00-PROJECT-INVENTORY.md` to locate the real owner of the functionality (note: `Editor.tsx` currently bypasses parts of `core/commands.ts` and `BlockWrapper.tsx`).
2. Read `.md/ARCHITECTURE.md` to trace the 4 HTML representations:
   - Editor live DOM (`contentRef.current`)
   - Persisted HTML (`getHTML()`)
   - Pasted HTML (`sanitizePaste()`)
   - Rendered HTML (`processHtml()` / `AuthorlyRenderer`)
3. Check `.md/DECISIONS.md` to respect approved strategic decisions (package name, Excalidraw lazy-loading, incremental modularization, `pnpm`).

## Core Architectural Invariants
- Never assume `BlockWrapper.tsx` is wired up—check `Editor.tsx` first (and note `src/inline/hashtag.ts` and `src/serialization/*` are already active).
- Never add new subsystems into `Editor.tsx` or `Toolbar.tsx`; place new domain logic in `core/`, `blocks/`, `inline/`, `serialization/`, `media/`, `renderer/`, or `ui/shared/`.
- Keep `AuthorlyRenderer` decoupled from editor UI, Excalidraw, and upload services.
