# Memory Index

- [REPs approval-gate pattern](reps-approval-gate.md) — Clerk owns credentials; app-layer `status`/`contractAccepted` on a local `users` row gates access, not Clerk itself.
- [Artifact registration gap after import](artifact-registration-after-import.md) — listArtifacts/listWorkflows empty despite existing artifact.toml files; fix via verifyAndReplaceArtifactToml no-op rewrite.
- [REPs private rooms & command validators](reps-private-rooms.md) — mutual-follow room gating, forensic logs are never room-exempt, and a recurring multi-flag shell-validator bug pattern.
- [Object storage web lib as a workspace package](object-storage-in-workspace-libs.md) — tsconfig composite flags, react devDependency, orval zod.url() bug, and pnpm override pitfalls when adding lib/object-storage-web.
