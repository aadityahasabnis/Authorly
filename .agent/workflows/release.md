# Workflow: Package Build & Release

1. **Pre-Flight Checks:**
   - Clean git working tree on the release branch.
   - Run `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run lint`, `pnpm exec vitest run --no-file-parallelism`, `pnpm run build`, and `pnpm run build:cdn`.
   - Confirm `CHANGELOG.md` and `README.md` are updated for the release version.
2. **Inspect Built Artifacts & Tarball (`pnpm pack --dry-run`):**
   - Confirm all entries in `package.json` `files` exist.
   - Verify `dist/index.d.ts`, `dist/index.esm.js`, `dist/index.cjs.js`, `dist/authorly.css`, and `dist/renderer.css` are present and valid; confirm runtime deps (`dompurify`, `prism-react-renderer`) are externalized in `lib` mode, no unexpected `require("url")` appears in CJS, and no Excalidraw CSS bloats `dist/authorly.css`.
   - Confirm no `.env`, `.npmrc`, `vite.config.d.ts`, internal `.d.ts`, `.md/`, or test files leaked into the tarball.
3. **Consumer Smoke Test:** Install packed `.tgz` into a sample React/Next.js consumer (verifying ESM/CJS/CSS imports without optional Excalidraw installed).
4. **Publish Safely:**
   - Never mutate tracked `package.json` in place; follow the approved registry strategy in `.md/DECISIONS.md` (`DEC-001`: `authorly-editor` on npmjs; `@aadityahasabnis/authorly` GitHub Packages mirror via a future non-mutating release script).
   - Tag the release (`git tag vX.Y.Z`) and verify published metadata on npmjs (`authorly-editor`).
