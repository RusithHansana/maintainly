---
title: "SLA Engine & Business Calendar — Epic UX Design"
template: ux-epic
label: "Epic UX Design"
version: 1.1.0
category: ux-product
status: final
created: "2026-12-27"
updated: "2026-12-27"
sources:
  - "../epic-sla-engine-business-calendar.md"
  - "../arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md"
  - "../../../../ux-system-maintainly/DESIGN.md"
  - "../../../../ux-system-maintainly/EXPERIENCE.md"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../../apps/web/src/components/work-orders/badges.tsx"
  - "../../../../../apps/web/src/components/shell/app-shell.tsx"
  - "../../../../../apps/web/src/app/(app)/admin/layout.tsx"
  - "../../../../../apps/web/src/components/work-orders/work-order-detail.tsx"
companions:
  - "EXPERIENCE.md"
---

# SLA Engine & Business Calendar — Epic UX Design

## Table of Contents

- [Context and inherited system](#context-and-inherited-system)
- [Screens and IA](#screens-and-ia)
- [Flows and journeys](#flows-and-journeys)
- [States and edge cases](#states-and-edge-cases)
- [Component and visual deltas](#component-and-visual-deltas)
- [Microcopy and accessibility](#microcopy-and-accessibility)
- [Mockups and visual references](#mockups-and-visual-references)
- [System impact and deferred](#system-impact-and-deferred)
- [Open questions](#open-questions)

## Context and inherited system

This document is the run summary and router for [epic-sla-engine-business-calendar.md](../epic-sla-engine-business-calendar.md) (`CAP-4`: SLA Policy & Business-Hours Engine). The full builder-ready contract lives in [EXPERIENCE.md](./EXPERIENCE.md).

- **Parent visual system:** Inherits [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md) (Graphite & Signal Teal) and [EXPERIENCE.md](../../../../ux-system-maintainly/EXPERIENCE.md) read-only. `{run}/DESIGN.md` is omitted because this epic requires zero net-new color, spacing, or typography tokens.
- **Governing architecture:** [arch-epic-sla-engine-business-calendar.md](../arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md) (`AD-16` strict creation-time snapshot isolation, `AD-17` server-computed SLA status, `AD-18` async `SlaClockPort`, `AD-19` 1-minute BullMQ flag-claim monitor).
- **Precedence:** Parent `DESIGN.md`, `EXPERIENCE.md`, and `arch-epic-sla-engine-business-calendar.md` win on any conflict with HTML mockups.

## Screens and IA

Detailed surface inventory and route gates live in [EXPERIENCE.md#information-architecture](./EXPERIENCE.md#information-architecture):

| Surface | Reached from | Purpose | Covers |
| --- | --- | --- | --- |
| `/admin/sla` | Desktop sidebar / Mobile bottom nav (`SLA Policies`) | Configure singleton `BusinessCalendarSetting` and per-priority `SlaPolicy` rows (`ADMIN` edits; `MANAGER` read-only) | `CAP-4`, `INV-7`, `OKR-2` |
| `/work-orders` SLA badge delta | Existing queue (desktop table + mobile cards) | Render one compact server-computed `SlaPill` per row/card (`ON_TRACK`, `AT_RISK`, `BREACHED`, `ON_HOLD`, `MET`, `CANCELLED`) | `CAP-4`, `AD-17`, `OKR-2` |
| `/work-orders/[id]` SLA Snapshot & Clocks card | Work order detail route | Show dual response/resolution clocks, calendar mode, paused working minutes, and locked-at-creation note | `CAP-4`, `AD-16`, `AD-17`, `OKR-2` |
| Non-UI: `BusinessCalendar`, `SlaClockPort`, BullMQ monitor | `apps/api` domain & worker | Pure-domain working-hours math and idempotent at-risk/breached event emission (`E05` owns alert delivery UI) | `INV-1`, `INV-2`, `AD-18`, `AD-19`, `OKR-3` |

## Flows and journeys

Three named-protagonist journeys (`Admin configures calendar & policies`, `Manager audits SLA read-only & triages without resetting snapshot`, `Technician tracks server-computed SLA across hold & resume`) are detailed in [EXPERIENCE.md#key-flows](./EXPERIENCE.md#key-flows).

## States and edge cases

Cold load, empty/missing seed recovery, inline validation errors, `403` permission gate, read-only Manager mode, `ON_HOLD` pause state, rejection resume, and offline/save-failure retry are specified in [EXPERIENCE.md#state-patterns](./EXPERIENCE.md#state-patterns), including keyframe storyboards (`K0 -> K1 -> K2`).

## Component and visual deltas

- **`SlaPill` (`apps/web/src/components/work-orders/badges.tsx`):** Consumes server-computed `status`, `responseStatus`, and `remainingWorkingMinutes` from `SlaSnapshotDto` instead of browser wall-clock math (`AD-17`). Adds distinct `Met` and `Cancelled` labels and preserves the single compact pill on queues and cards.
- **SLA Snapshot & Clocks card (`/work-orders/[id]`):** Replaces the 2-line `SLA Due Dates` block with a compact two-row clock card plus calendar mode chip and paused-time readout.
- **Triage priority helper:** Adds one calm helper line under the priority selector in Assign/Triage stating that changing priority does not reset SLA targets (`AD-16`).
- **Admin SLA route gate delta:** [admin/layout.tsx](../../../../../apps/web/src/app/(app)/admin/layout.tsx) currently restricts all `/admin/*` routes to `Role.ADMIN`; `/admin/sla` must allow `Role.MANAGER` read-only access (move the `ADMIN`-only guard to `/admin/users/page.tsx` or a scoped route group).

## Microcopy and accessibility

Natural-language labels, Do/Don't copy rules, error messages, and basic legibility checks (`44px` mobile targets, paired text + color pills, tabular monospace timers) live in [EXPERIENCE.md#voice-and-microcopy](./EXPERIENCE.md#voice-and-microcopy).

## Mockups and visual references

- [mockups/sla-epic-mockup.html](./mockups/sla-epic-mockup.html) — Interactive styled HTML prototype inheriting Graphite & Signal Teal tokens covering `/admin/sla` (Admin edit, Manager read-only, 403), `/work-orders` compact `SlaPill` states, and `/work-orders/[id]` SLA Snapshot & Clocks card. Linked from [EXPERIENCE.md](./EXPERIENCE.md).

## System impact and deferred

- **Navigation update for parent `EXPERIENCE.md`:** Add `SLA Policies` (`/admin/sla`) to Manager and Admin navigation lists (and keep mobile bottom nav at 5 items maximum by using a `"More"` sheet when `Schedules` and `Notifications` arrive in `E04`/`E05`).
- **Deferred past `E03`:**
  - Notification inbox, Mailpit email templates, and SLA compliance charts (`E05`).
  - Holiday calendars and per-site calendar overrides (`AD-4`).
  - Interactive "Preview due date" simulator widget (optional nice-to-have for `bmad-build`).

## Open questions

- None blocking. Ready to review mockup & contract, then finalize for `bmad-agent-po` slicing and `bmad-build`.
