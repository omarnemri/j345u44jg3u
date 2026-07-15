---
name: REPs approval-gate pattern
description: How access control for gated/training platforms layers app state (status/contractAccepted) on top of whatever auth mechanism is in place, and why owner assignment is env-driven.
---

# Approval-gate pattern on top of auth

Correction (2026-07-13): REPs' actual auth is a custom bcrypt password hash + server-side
session table (`lib/db`, `artifacts/api-server/src/lib/auth.ts`) — there is no Clerk
integration wired up despite earlier docs/notes suggesting one. Verify the current auth
mechanism in code before assuming Clerk; the pattern below still applies regardless of which
auth mechanism sits underneath.

For invite-only or approval-gated products, do not try to block sign-in at the auth layer.
Let the auth mechanism authenticate anyone; gate access in the app layer instead:

- A local `users` table is the source of truth for app-specific state: `role`
  (`user`/`admin`), `status` (`pending`/`approved`/`rejected`), `contractAccepted` (+
  `contractAcceptedAt` timestamp for a history/audit view).
- The frontend routes every signed-in user through one shared gate component (in REPs,
  `PortalShell`) that branches UI based on `status`/`contractAccepted` (pending screen /
  rejected screen / legal modal / real app + persistent nav) before rendering any
  authenticated page — there's no separate backend route per state.

**Why:** Most auth providers don't have a native "pending approval" concept, and trying to
bolt one onto the sign-in flow itself is brittle. Doing the gating in application code is
simpler, fully under our control, and still satisfies "user cannot use the product until
approved" — they can authenticate, they just see a waiting screen instead of the product.

**How to apply:** For the owner/first-admin account, compare the account's email against an
`ADMIN_EMAIL`-style env var at provisioning time; auto-set `role = admin`, `status = approved`
for that one match. Do not hardcode the owner email in source — keep it as a shared env var so
it can be rotated without a code change.
