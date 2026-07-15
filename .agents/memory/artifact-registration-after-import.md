---
name: Artifact registration gap after GitHub import
description: listArtifacts()/listWorkflows() can return empty even though artifacts/<slug>/.replit-artifact/artifact.toml files already exist on disk (e.g. after importing a repo that already had the pnpm-workspace multi-artifact structure).
---

When a project is imported from GitHub and already has a full pnpm-workspace
multi-artifact layout (artifact.toml files present under
`artifacts/<slug>/.replit-artifact/`), the platform's artifact/workflow
registry can still be empty on first boot: `listArtifacts()` returns `[]` and
`listWorkflows()` returns `[]`, and `WorkflowsRestart` fails with "workflow
doesn't exist" even though the exact managed name is known.

`createArtifact()` cannot fix this — it refuses because the artifact
directory already exists (`ARTIFACT_DIR_EXISTS`).

**Fix:** re-run each artifact's `artifact.toml` through
`verifyAndReplaceArtifactToml()` (read the current file, write it byte-for-byte
to a sibling `artifact.edit.toml` temp file, then call
`verifyAndReplaceArtifactToml({ tempFilePath, artifactTomlPath })` — no content
changes needed). This triggers the platform to (re-)register the artifact and
its workflows. After that, `WorkflowsRestart` with the standard
`artifacts/<slug>: <service-name>` name works normally.

**Why:** the registration step is apparently tied to writes through the
artifact-toml-validation path, not just the file's presence on disk — a raw
git-imported file doesn't trigger it.

**How to apply:** whenever `listArtifacts()`/`listWorkflows()` come back empty
on a freshly imported project that already has `.replit-artifact/artifact.toml`
files, do this replace-in-place trick for every artifact before trying to
start workflows.
