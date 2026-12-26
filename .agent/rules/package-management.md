# Rule: Package Management, Build & Publishing

1. **Canonical Package & Dual-Registry Policy (`DEC-001`):** `authorly-editor` on `registry.npmjs.org` is the primary package in `package.json`. Publishing `@aadityahasabnis/authorly` to GitHub Packages must happen via a non-mutating CI/release script—never via `npm pkg set` mutating tracked `package.json` in place.
2. **Standardize on `pnpm` (`DEC-008`):** `pnpm-lock.yaml` is the sole lockfile. Never run `icacls ... /reset /T` on hard-linked `node_modules` on Windows; remove the generated directory directly instead.
3. **Verify Built Artifacts & Tarball Before Publishing:** Always run `pnpm pack --dry-run` and inspect `dist/`:
   - All files listed in `package.json` `files` exist (e.g., `CHANGELOG.md`).
   - Runtime `dependencies` (`dompurify`, `prism-react-renderer`) are externalized in `lib` mode; `dist/index.cjs.js` emits no unexpected Node builtins (e.g., `require("url")` from `import.meta`).
   - `process.env.NODE_ENV` checks avoid optional chaining so static bundler replacement works.
   - `src/index.ts` uses explicit named exports (no `export *` leaks of internal helpers), and `dist/` omits `vite.config.d.ts` and internal module `.d.ts` files.
   - No `.env`, `.npmrc`, `.md/`, or test files are included.
4. **Optional Excalidraw Peer Dependency (`DEC-002`):** Mark `@excalidraw/excalidraw` `"optional": true` in `peerDependenciesMeta` and ensure core imports, CSS, and Vitest pass without it installed.
5. **Consistent Library Global & Exports:** Keep `vite.config.ts` lib/CDN global names (`Authorly`) and `package.json` `exports` aligned with `README.md` documentation.
