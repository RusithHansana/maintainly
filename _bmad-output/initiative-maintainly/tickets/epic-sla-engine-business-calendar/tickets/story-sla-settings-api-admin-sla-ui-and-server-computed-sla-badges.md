---
id: 2
type: story
title: "SLA settings API, /admin/sla UI, and server-computed SLA badges"
parent: "epic-sla-engine-business-calendar"
covers:
  - E03-REQ-06
  - E03-REQ-07
  - E03-REQ-08
  - E03-REQ-09
  - E03-REQ-10
okrs:
  - OKR-2
invariants:
  - INV-1
  - INV-3
  - INV-7
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/mockups/sla-epic-mockup.html
after:
  - 1
refined: true
hitl: false
risk: medium
---

# SLA settings API, /admin/sla UI, and server-computed SLA badges

## Description

Admins configure business hours and per-priority SLA policies on `/admin/sla` while Managers view read-only rules, and work order views display single server-computed `SlaPill` badges and the dual **SLA Clocks** card.

## Requirements

- **E03-REQ-06 — SLA settings REST API & RBAC:** `sla` shall serve `GET /sla/policies` and `GET /sla/calendar` to `ADMIN` and `MANAGER`, and `PUT` mutations to `ADMIN` only.
- **E03-REQ-06a — Calendar & policy validation:** IF a `PUT` request sends an invalid IANA timezone, `endMinute <= startMinute`, empty `workingDays`, or `resolutionMinutes < responseMinutes`, THEN `sla` shall return `400`.
- **E03-REQ-06b — Existing snapshot preservation:** WHEN an `ADMIN` updates an `SlaPolicy` or `BusinessCalendarSetting`, `sla` shall leave existing `WorkOrder` snapshots unchanged.
- **E03-REQ-07 — Admin SLA UI & BFF proxy:** `/admin/sla` shall load and save settings through `/api/sla/*` BFF routes using `httpOnly` cookie auth with `44px` mobile targets.
- **E03-REQ-07a — Role access & error preservation:** `/admin/sla` shall show `MANAGER` a read-only banner with disabled inputs, deny `REQUESTER`/`TECHNICIAN` with `ForbiddenNotice`, and keep drafts on error.
- **E03-REQ-08 — Server-computed `SlaPill`:** `apps/web` shall render one compact `SlaPill` per row, card, and detail header from server-computed `SlaSnapshotDto` fields.
- **E03-REQ-08a — Legacy fallback safety:** IF server-computed `sla.status` is absent, THEN `SlaPill` shall render a neutral `Pending` pill instead of wall-clock guesses.
- **E03-REQ-09 — Dual SLA Clocks detail card:** `/work-orders/[id]` shall display Response and Resolution clocks, calendar mode chip, `Locked at creation` label, paused minutes, and alert-sent timestamps.
- **E03-REQ-10 — Triage priority helper notice:** The Assign/Triage priority selector shall display helper text stating *"Changing priority does not reset SLA targets."*

## Invariants & Boundaries

- Binding invariants: `INV-1` (domain purity), `INV-3` (cookie-only browser auth), `INV-7` (SLA snapshot isolation).
- Must not change: Existing `/admin/users` `ADMIN`-only guard (move strict check from shared `/admin/layout.tsx` onto `/admin/users`); no holiday calendars or multi-site overrides (`AD-4`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-06 / 06a | `PUT /sla/calendar` with `timeZone: "Not/Zone"` or `endMinute <= startMinute` | `400 Bad Request`; persisted row unchanged | API e2e test |
| E03-REQ-06b | `ADMIN` updates `HIGH` policy targets | Existing `HIGH` work order keeps original snapshot | API e2e test |
| E03-REQ-07 / 07a | Open `/admin/sla` as `ADMIN`, `MANAGER`, and `TECHNICIAN` | `ADMIN` edits/saves; `MANAGER` sees read-only; `TECHNICIAN` sees `403` | Manual / web test |
| E03-REQ-08 / 08a | Render `/work-orders` with `ON_HOLD`, `AT_RISK`, `BREACHED`, `MET`, missing status | Single compact text-paired pill matches server status (`Pending` fallback) | Web component / UI check |
| E03-REQ-09 | Open `/work-orders/[id]` with `pausedWorkingMinutes > 0` | **SLA Clocks** card shows both rows, mode chip, and paused duration | UI check |
| E03-REQ-10 | Open Assign/Triage dialog on `/work-orders/[id]` | Helper line appears beneath priority select | UI check |

Verify: Update calendar and policy as `ADMIN` via `/admin/sla` (confirming invalid values keep drafts and existing orders keep old snapshots), confirm `MANAGER` read-only and `REQUESTER`/`TECHNICIAN` `403`, and inspect `SlaPill` and **SLA Clocks** on `/work-orders` and `/work-orders/[id]`.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/epic-sla-engine-business-calendar.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md (AD-16, AD-17)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/mockups/sla-epic-mockup.html

## Notes

- Mobile bottom nav shows at most 5 items (`Dashboard`, `Work orders`, `Assets`, `Users`, `SLA`); keep the label concise (`SLA`).
