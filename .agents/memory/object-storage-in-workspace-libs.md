---
name: Object storage web lib as a workspace package
description: Pitfalls copying the object-storage skill's client template into lib/ as a new pnpm workspace package (Uppy v5 + tsc project references).
---

When following the `object-storage` skill and copying `templates/lib/object-storage-web` into `lib/object-storage-web` as a real workspace package:

- The template's `tsconfig.json` is missing `composite: true` / `declarationMap` / `emitDeclarationOnly`. Any other package that adds it as a project reference (e.g. the root `tsconfig.json`, or an artifact's `tsconfig.json`) fails with `TS6306: Referenced project must have setting "composite": true`. Add those three options, matching the pattern used by `lib/api-client-react/tsconfig.json`.
- The template's `package.json` only lists `react` as a `peerDependency`. Peer deps aren't installed into the package's own `node_modules` by pnpm, so `tsc --build` on that package alone fails with `Cannot find module 'react'` even though `@types/react` resolves fine. Add `"react": "catalog:"` under `devDependencies` too (keep the peerDependency for the consuming app).
- `pnpm --filter X add ...` silently fails (`ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL`) if a prior `pnpm add`/`pnpm install` failed earlier in the same session (e.g. from a bad `pnpm.overrides` entry) — always check the tail of `pnpm install`/`pnpm add` output for `ERROR`/`ERR_PNPM` even when the shell command "succeeds", and re-run the install once the blocker is fixed. Don't assume a dependency landed just because a later step didn't complain about a missing module until typecheck.
- Root-level `pnpm.overrides` with the `$packageName` self-reference syntax (`"react": "$react"`) only resolves if the root `package.json` itself lists that package as a direct dependency — it errors otherwise. If the workspace's catalog `react` version already satisfies a new dependency's peer range (e.g. Uppy v5 wants React ≥19 and the catalog already pins 19.x), skip the override entirely.
- Orval (OpenAPI → zod codegen) turns `type: string, format: uri` into `zod.url()` (a Zod v4-only top-level method) even when the installed `zod` is v3, breaking `tsc --build` with `Property 'url' does not exist on type typeof zod`. Avoid `format: uri` on generated-schema string fields when the repo pins Zod v3; use plain `type: string` instead.
