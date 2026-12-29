---
type: epic
title: "SLA Engine & Business Calendar"
parent: "initiative-maintainly"
covers:
  - CAP-4
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-7
sources:
  - _bmad-output/initiative-maintainly/initiative-maintainly.md
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/ux-system-maintainly.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar.md
  - apps/api/prisma/schema.prisma
companions:
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/mockups/sla-epic-mockup.html
after:
  - epic-foundation-auth-facility-setup
  - epic-work-order-lifecycle-field-execution
refined: true
risk: high
status: done
---

# SLA Engine & Business Calendar

## Description

Delivers the pure-domain `BusinessCalendar` (configurable Mon–Fri working hours + IANA timezone + `ALWAYS_ON` 24x7), Admin-configured per-priority `SlaPolicy` settings, `WorkOrder` SLA snapshotting (`INV-7`), response/resolution clock math across holds and rejections, server-computed SLA badges and clocks UI, and idempotent BullMQ at-risk/breached alerts. Grounded in [initiative-maintainly.md](../../initiative-maintainly.md), [arch-epic-sla-engine-business-calendar.md](arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md), and [ux-epic-sla-engine-business-calendar.md](ux-epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar.md).

## Outcome

Work orders carry deterministic, snapshot-isolated SLA response and resolution clocks that pause on hold, resume on rejection, render consistently from server-computed state, and trigger at-risk/breached alerts at most once.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | S1 |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | S1, S2, S3 |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | S1 |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript.
- **INV-7 — SLA snapshot isolation:** The `work-orders` module shall snapshot `SlaPolicy` targets and calendar settings onto each `WorkOrder` at creation.

## Requirements

- **E03-REQ-01 (OKR-3) — Pure-domain business calendar:** `sla` shall compute `addWorkingMinutes`, `workingMinutesBetween`, and `evaluateStatus` in pure TypeScript using `luxon` and `Clock`.
- **E03-REQ-02 — Shared SLA contracts:** `packages/contracts` shall export `SlaStatus`, `sla.ts` Zod schemas, and server-computed status fields on `SlaSnapshotDto`.
- **E03-REQ-03 (OKR-2) — Async SLA clock & creation snapshot:** `sla` shall implement async `SlaClockPort` via `DatabaseSlaClockAdapter`, snapshotting policy and calendar strictly at creation.
- **E03-REQ-04 (OKR-2) — Clock transitions across hold & reject:** `work-orders` shall stop response on start, pause resolution on hold, and shift `resolutionDueAt` on resume and reject.
- **E03-REQ-05 (OKR-1) — Idempotent SLA seed defaults:** `prisma/seed.ts` shall upsert default `BusinessCalendarSetting` (`UTC`, Mon–Fri `08:00–17:00`) and all four `SlaPolicy` rows.
- **E03-REQ-06 — SLA settings REST API & RBAC:** `sla` shall expose `GET/PUT /sla/policies` and `GET/PUT /sla/calendar` with `ADMIN` write access, `MANAGER` read access, and IANA validation.
- **E03-REQ-07 — Admin SLA settings UI & route gate:** `/admin/sla` shall allow `ADMIN` edits via `/api/sla/*` BFF, show `MANAGER` read-only view, and deny others with `403`.
- **E03-REQ-08 — Server-computed `SlaPill` badge:** `apps/web` shall render one compact `SlaPill` from server-computed `SlaSnapshotDto` fields without client business-hours math.
- **E03-REQ-09 — Dual SLA Clocks detail card:** `/work-orders/[id]` shall display Response and Resolution clocks, calendar mode chip, paused working minutes, and alert timestamps.
- **E03-REQ-10 — Triage priority helper notice:** The Assign/Triage priority selector shall display helper text stating that changing priority does not reset SLA targets.
- **E03-REQ-11 (OKR-2) — Repeatable BullMQ SLA monitor:** `sla` shall run a 1-minute BullMQ job scanning eligible open orders, excluding `ON_HOLD` and terminal orders from resolution alerts.
- **E03-REQ-12 (OKR-2) — At-most-once alert emission:** IF a response or resolution threshold is crossed with null `*NotifiedAt`, THEN `sla` shall atomically claim it and emit once.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Pure-domain `BusinessCalendar`, async `SlaClockPort` wiring & seed defaults | E03-REQ-01, E03-REQ-02, E03-REQ-03, E03-REQ-04, E03-REQ-05 | INV-1, INV-2, INV-7 | OKR-1, OKR-2, OKR-3 |
| **S2** | SLA settings API, `/admin/sla` UI & server-computed SLA badges | E03-REQ-06, E03-REQ-07, E03-REQ-08, E03-REQ-09, E03-REQ-10 | INV-1, INV-3, INV-7 | OKR-2 |
| **S3** | BullMQ 1-minute SLA alert monitor & idempotent event emission | E03-REQ-11, E03-REQ-12 | INV-1, INV-2 | OKR-2 |

## Done when

- Unit tests verify weekend, after-hours, IANA timezone, DST, hold-pause, and rejection-resume SLA math via `Clock` with `>= 85%` domain coverage (`INV-1`, `INV-2`, `OKR-3`).
- Creating a `WorkOrder` snapshots the active `SlaPolicy` and calendar (`INV-7`), triage priority updates do not reset SLA targets (`AD-16`), and seed upserts default SLA configuration (`OKR-1`).
- `/admin/sla` supports `ADMIN` edits, `MANAGER` read-only view, and `403` denial for `REQUESTER`/`TECHNICIAN`, while `SlaPill` and **SLA Clocks** render server-computed fields (`OKR-2`).
- Crossing the at-risk or breached threshold triggers at most one `sla.at-risk` or `sla.breached` event (`atRiskNotifiedAt`, `breachedNotifiedAt`) with `ON_HOLD` orders excluded from resolution alerts (`OKR-2`).

## Boundaries

- Non-goal: Multi-tenant or per-site calendar overrides (`AD-4`), holiday calendars beyond configurable working days/hours, and dashboard/notification inbox/email delivery UI (`E05`).
- Touch point: Redis (`BullMQ`) from `E01`; `WorkOrder` creation and transition hooks from `E02`.

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E03: SLA Engine & Business Calendar
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md, section Story seam contracts
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
- design — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar.md, section Screens and IA
- design — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/EXPERIENCE.md#information-architecture
- design — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/mockups/sla-epic-mockup.html

## Notes

- Decision (2026-12-27): Adopted `arch-epic-sla-engine-business-calendar` (`AD-16`–`AD-19`, `contract.yaml`) and `ux-epic-sla-engine-business-calendar` (`EXPERIENCE.md`, `sla-epic-mockup.html`) as finalized E03 companions; no `prd-epic` needed.
- Decision (2026-12-27): Strict creation-time SLA snapshot isolation (`AD-16`): triage priority updates and reassignments do not alter existing SLA snapshot columns or due dates (`INV-7` governs over `UJ-2` wording).
- Decision (2026-12-27): Zero Prisma schema migrations required; all `SlaPolicy`, `BusinessCalendarSetting`, and `WorkOrder` SLA columns/indexes already exist in `apps/api/prisma/schema.prisma`.
- Decision (2026-12-27): Proposed 3-story slice (`S1 -> S2`, `S1 -> S3`) so `S2` (settings API + UI) and `S3` (BullMQ monitor) can run sequentially or in parallel once `S1` establishes the domain calendar, contracts, and async `SlaClockPort` seam.
