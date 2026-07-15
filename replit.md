# REPs — Recon & Exploitation Platform

## Overview
REPs is a private, invite-gated cyber security training platform. Users register, wait for
owner approval, accept a mandatory legal liability contract, then get access to a real,
sandboxed terminal plus a persistent set of collaboration tools: Team Chat, profile search
with follow/unfollow, a personal profile page, settings, and mutual-follow-gated private
rooms (each with its own isolated terminal + chat). Every terminal command — global or
inside a private room — is permanently logged (timestamp, user, exact command, room, IP
address) for forensic/legal evidence. The owner has a private admin dashboard to
approve/reject pending accounts and review the full forensic log.

## Architecture
- **Frontend**: `artifacts/reps` — React + Vite, Tailwind, wouter routing, `@xterm/xterm`
  terminal UI, TanStack Query + orval-generated hooks (`@workspace/api-client-react`).
  `PortalShell` (`src/components/portal-shell.tsx`) is the single gate + persistent nav
  wrapper for every authenticated page (pending/rejected/contract-not-accepted screens,
  then the `[TERMINAL] [TEAM_CHAT] [SEARCH_PROFILES] [USER_PROFILE] [SETTINGS]` nav plus a
  live list of the user's private rooms). `TerminalView` and `ChatPanel` are generic
  components parameterized by `roomId` (`null` = global) and reused for both the global
  portal and each private room page.
- **Backend**: `artifacts/api-server` — Express 5, bcrypt + server-side sessions, Drizzle
  ORM, Socket.IO for the terminal/chat realtime layer.
- **Auth**: custom bcrypt password hashing + session table (`lib/db`,
  `artifacts/api-server/src/lib/auth.ts`) — no Clerk integration wired up.
- **Owner/admin**: the email in the `ADMIN_EMAIL` shared env var is auto-approved and
  assigned `role = admin` the first time it signs in. Everyone else starts `status = pending`.
- **Terminal commands are really executed**, sandboxed via `realCommandRunner.ts`
  (`artifacts/api-server/src/lib/realCommandRunner.ts`) against an allowlist of safe
  read-only commands — not simulated. Every execution is logged to `command_logs`
  (nullable `roomId` — null for the global terminal, set for a private room) regardless of
  whether it happened in a private room, since forensic logging is a legal requirement, not
  a per-room privacy feature; only admins can read those logs.
- **Private rooms**: mutual-follow gated — you can only add someone (at creation or later)
  if you and they already follow each other. The creator manages membership (add/remove);
  any member (except the creator) can remove themselves to leave. Each room has its own
  Socket.IO-scoped terminal (`room:terminal:command`/`room:terminal:output`) and chat
  (`chat:message` with `roomId` set), isolated from the global Team Chat and from other
  rooms. See `artifacts/api-server/src/lib/realtime.ts` for the full socket contract
  (`terminal:*` for the global co-op terminal, `room:*` for private rooms, `chat:message`
  shared by both and disambiguated by `roomId`).
- **Chat**: supports `@username` mention highlighting (parsed client-side, not stored
  separately) and reply-threading via a nullable self-referencing `replyToId` on
  `chat_messages`.

## Design system
Pure monochrome (black/white) UI with a single "cyber blue" accent (`hsl(190 100% 50%)`) — no red, no icons, no emojis anywhere. Status/affordances are typographic (`[LABEL]` brackets, uppercase mono text) instead of icons. Scrollbars are hidden globally (still functional, just not rendered) to keep the terminal aesthetic clean — see the `@layer base` rule in `src/index.css`. A light/dark toggle (`useTheme` hook, `.light`/`.dark` classes on `<html>`, persisted in `localStorage`, defaults to dark) is available via `ThemeToggle`, including from the Settings page. The landing page is a compact access gateway, not a marketing page.

## Running
Three workflows serve the three artifacts and start automatically: `artifacts/reps: web` (frontend, `/`), `artifacts/api-server: API Server` (backend, `/api`), and `artifacts/mockup-sandbox: Component Preview Server` (canvas previews, `/__mockup`). Database schema is managed by `pnpm --filter @workspace/db run push` (drizzle-kit push, or `push-force` when a change needs it). OpenAPI-first workflow: edit `lib/api-spec/openapi.yaml`, then run `pnpm run --filter @workspace/api-spec codegen` to regenerate `@workspace/api-client-react` and `@workspace/api-zod` before wiring up backend routes or frontend hooks against the new shapes.

After importing from a zip/GitHub, run `pnpm install` at the repo root first (all three workflows fail with "vite: command not found" / missing `esbuild` until `node_modules` exists), then `pnpm --filter @workspace/db run push` to sync the schema, then restart the three workflows. `ADMIN_EMAIL` is an optional shared env var — if unset, no account is auto-approved as owner and every new signup starts `pending`.

## User preferences
None recorded yet beyond what's captured in the architecture above.
