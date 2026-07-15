---
name: REPs private rooms & command validators
description: Mutual-follow gating design for private rooms/chat, forensic-logging scope, and a recurring bug pattern in shell-command allowlist validators.
---

# Private rooms are mutual-follow gated, not invite/accept

In REPs, a private room's membership can only include people who already mutually follow
the creator (checked both at room creation and whenever a member is added later). There is
no separate invite/accept flow — the creator directly adds/removes members.

**Why:** mutual-follow is a cheap, already-available trust signal (both parties opted into
following each other) so it doubles as room-eligibility without building a whole invite
system.

**How to apply:** any new room/DM/group feature in this app should reuse the same mutual-
follow check rather than inventing an invite flow, unless the user explicitly asks for one.

# Forensic command logs are never room-scoped for privacy purposes

Commands run inside a private room's terminal still get written to the same global
`command_logs` table as the public co-op terminal (just with a nullable `roomId` set).
Privacy for private rooms is UI-level only — only members can *see* the room's terminal
output live — not a logging exemption. Admins can read all forensic logs regardless of
room.

**Why:** the forensic/legal logging requirement for this app is explicitly about
guaranteeing there's always an audit trail of every command run, by whom; letting "private"
rooms opt out of that would defeat the purpose.

# Recurring bug pattern: multi-flag shell command validators

A command allowlist validator that joins all args with `.join(" ")` and checks the joined
string against a small set of exact strings will silently reject valid combinations (e.g.
`ls -l -a` failing when only `ls -la` was allowlisted).

**Why:** users combine flags in any order/grouping; an exact-string check can never enumerate
all valid combinations.

**How to apply:** when reviewing or writing a shell-command validator, validate each argument
individually against a pattern (e.g. `/^-[la]+$/`) and pass the args through as an array to
`execFile` (never build a shell string) rather than concatenating and comparing against a
fixed set of allowed full strings.
