# Authorly — Internal Engineering Documentation Index

> **Status:** Post-Remapping Architecture Baseline (Phases A–H)
> **Source of Truth:** `src/`, `test/`, `package.json`, `vite.config.ts`, `tsconfig.json`.

---

## Recommended Reading Order

### 1. Decisions & Roadmap
1. **[DECISIONS.md](./DECISIONS.md)** — Locked strategic, security, compatibility, and toolchain decisions (`DEC-001`–`DEC-008`).
2. **[ROADMAP.md](./ROADMAP.md)** — Completed remapping milestones and remaining post-`0.1.x` work.

### 2. Architecture & Specification
3. **[00-PROJECT-INVENTORY.md](./00-PROJECT-INVENTORY.md)** — Module inventory (note: updated baseline reflects Stage 1 audit; see `CODEBASE-STRUCTURE.md` and `src/` for current layout).
4. **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Stage 1 baseline architecture reference; see `DECISIONS.md` and root `README.md` for post-remapping changes.
5. **[BLOCKS.md](./BLOCKS.md)** — Built-in block catalog and serialization notes.
6. **[CODEBASE-STRUCTURE.md](./CODEBASE-STRUCTURE.md)** — Target directory layout (implemented under `src/{core,serialization,inline,blocks,media,renderer,ui,icons,utils,styles}/`).
7. **[ARCHITECTURE-IMPROVEMENTS.md](./ARCHITECTURE-IMPROVEMENTS.md)** — Subsystem design rationale.

### 3. Security, Bugs, Debt & Testing
8. **[SECURITY-AUDIT.md](./SECURITY-AUDIT.md)** — Security findings and mitigations (`SEC-001`–`SEC-011`).
9. **[BUG-REGISTER.md](./BUG-REGISTER.md)** — Bug register (`BUG-001`–`BUG-030`).
10. **[TECHNICAL-DEBT.md](./TECHNICAL-DEBT.md)** — Remaining structural and tooling debt (`TD-001`–`TD-014`).
11. **[TESTING-STRATEGY.md](./TESTING-STRATEGY.md)** — Vitest (`jsdom` + Node SSR) and future Playwright E2E strategy.

### 4. User-Facing Upload Guides
- **[docs/upload-testing.md](../docs/upload-testing.md)** — Cloudinary, S3, and Base64 upload testing guide.
- **[docs/s3-upload-guide.md](../docs/s3-upload-guide.md)** — Presigned S3 backend API and security guide.

### 5. Historical Archive
- `.md/archive/CODEBASE_AUDIT_1.md` — Initial preliminary inspection notes.
- `.md/archive/todos.md` — Historical scratchpad (open future items tracked in `ROADMAP.md`).
- `.md/archive/NAMING-UPDATE.md` — Historical `ContentBlocks*` → `Authorly*` rename note.

---

## Agent & Developer Governance
- Entry point: **[AGENTS.md](../AGENTS.md)**
- Detailed rules, workflows, and skills: **[.agent/README.md](../.agent/README.md)**
- Contributor guide: **[CONTRIBUTING.md](../CONTRIBUTING.md)**
