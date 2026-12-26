# Authorly `.agent/` Governance System

This directory defines Authorly-specific engineering rules, repeatable workflows, and specialized skills for both AI coding agents and human contributors.

> **Format Convention (Antigravity):** `AGENTS.md` at the repo root is the auto-discovered directory rule. Inside `.agent/`, `rules/` and `workflows/` are plain Markdown conventions (no custom frontmatter), while `skills/*/SKILL.md` use Antigravity YAML frontmatter (`name`, `description`).

## Structure

- **`rules/`** — Mandatory engineering standards grounded in Authorly's codebase:
  - [`architecture.md`](./rules/architecture.md)
  - [`typescript-react.md`](./rules/typescript-react.md)
  - [`editor-dom.md`](./rules/editor-dom.md)
  - [`blocks.md`](./rules/blocks.md)
  - [`serialization.md`](./rules/serialization.md)
  - [`security.md`](./rules/security.md)
  - [`testing.md`](./rules/testing.md)
  - [`styling.md`](./rules/styling.md)
  - [`performance.md`](./rules/performance.md)
  - [`accessibility.md`](./rules/accessibility.md)
  - [`package-management.md`](./rules/package-management.md)
- **`workflows/`** — Step-by-step operational procedures:
  - [`bug-fix.md`](./workflows/bug-fix.md)
  - [`new-block.md`](./workflows/new-block.md)
  - [`new-feature.md`](./workflows/new-feature.md)
  - [`refactoring.md`](./workflows/refactoring.md)
  - [`security-review.md`](./workflows/security-review.md)
  - [`release.md`](./workflows/release.md)
- **`skills/`** — Deep domain playbooks (`SKILL.md`):
  - [`authorly-architecture`](./skills/authorly-architecture/SKILL.md)
  - [`authorly-block-development`](./skills/authorly-block-development/SKILL.md)
  - [`authorly-debugging`](./skills/authorly-debugging/SKILL.md)
  - [`authorly-security-review`](./skills/authorly-security-review/SKILL.md)
  - [`authorly-testing`](./skills/authorly-testing/SKILL.md)
