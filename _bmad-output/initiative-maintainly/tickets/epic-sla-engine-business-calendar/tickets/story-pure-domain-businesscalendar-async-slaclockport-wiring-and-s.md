---
id: 1
type: story
title: "Pure-domain BusinessCalendar, async SlaClockPort wiring, and SLA seed defaults"
parent: "epic-sla-engine-business-calendar"
covers:
  - E03-REQ-01
  - E03-REQ-02
  - E03-REQ-03
  - E03-REQ-04
  - E03-REQ-05
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-7
context:
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
  - apps/api/prisma/schema.prisma
  - apps/api/prisma/seed.ts
  - packages/contracts/src/enums.ts
after:
  - "1.1"
  - "2.1"
  - "2.2"
refined: true
hitl: false
risk: high
---

# Pure-domain BusinessCalendar, async SlaClockPort wiring, and SLA seed defaults

## Description

Work orders snapshot active `SlaPolicy` and `BusinessCalendarSetting` strictly at creation via an async `SlaClockPort` powered by pure-domain Luxon working-hours math, shifting due dates across holds and rejections.

## Requirements

- **E03-REQ-01 (OKR-3) — Pure-domain `BusinessCalendar`:** `sla` domain shall compute `addWorkingMinutes`, `workingMinutesBetween`, and `evaluateStatus` using only `luxon`, `Clock`, and `CalendarKind`.
- **E03-REQ-01a — Non-positive interval guard:** IF `end <= start` in `workingMinutesBetween`, THEN `BusinessCalendar` shall return `0`.
- **E03-REQ-01b — DST and weekend boundary fidelity:** WHEN adding or counting `BUSINESS_HOURS` minutes across nights, weekends, or DST transitions, `BusinessCalendar` shall advance only inside configured windows.
- **E03-REQ-02 — Shared SLA contracts:** `packages/contracts` shall export `SlaStatus`, `sla.ts` Zod schemas, and server-computed status fields on `SlaSnapshotDto`.
- **E03-REQ-03 (OKR-2) — Async `SlaClockPort` creation snapshot:** WHEN a work order is created, `DatabaseSlaClockAdapter` shall load active `SlaPolicy` and `BusinessCalendarSetting` and persist its SLA snapshot.
- **E03-REQ-03a — Triage snapshot immutability:** WHEN a manager updates priority or reassigns a work order, `work-orders` shall keep the existing SLA snapshot unchanged.
- **E03-REQ-04 (OKR-2) — Start and hold transitions:** WHEN a technician starts or holds a work order, `work-orders` shall record `respondedAt` or `holdStartedAt` via async `SlaClockPort`.
- **E03-REQ-04a — Resume and reject due-date shift:** WHEN a work order resumes from hold or returns from completed after reject, `work-orders` shall persist `pausedWorkingMinutes` and shifted `resolutionDueAt`.
- **E03-REQ-05 (OKR-1) — Idempotent SLA seed:** WHEN the database seed runs, `prisma/seed.ts` shall upsert singleton `BusinessCalendarSetting` (`UTC`, Mon–Fri `08:00–17:00`) and all four `SlaPolicy` rows.

## Invariants & Boundaries

- Binding invariants: `INV-1` (domain purity), `INV-2` (deterministic time via `Clock`), `INV-7` (SLA snapshot isolation at creation).
- Must not change: `apps/api/prisma/schema.prisma` (zero migrations required); existing `WorkOrder` state-machine authorization and optimistic concurrency behavior (`E02`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-01 | `addWorkingMinutes` over Fri 16:30 + 60m (`Mon–Fri 08:00–17:00`) | Returns Mon `08:30` in calendar timezone | Jest unit test |
| E03-REQ-01a | `workingMinutesBetween(t2, t1)` where `t2 > t1` | Returns `0` | Jest unit test |
| E03-REQ-01b | `BUSINESS_HOURS` span crossing spring/fall DST change | Exact working minutes in IANA zone (`>= 85%` coverage) | Jest unit test |
| E03-REQ-02 | `SlaSnapshotDto` parse with server-computed fields | Exports `SlaStatus`, `sla.ts` schemas, and extended snapshot | Contracts build + typecheck |
| E03-REQ-03 | `POST /work-orders` with `HIGH` policy set to `BUSINESS_HOURS` | Persists snapshot matching active policy and calendar | API unit + e2e test |
| E03-REQ-03a | `POST /work-orders/:id/assign` changes priority `MEDIUM -> HIGH` | `responseDueAt`, `resolutionDueAt`, and targets stay unchanged | API unit + e2e test |
| E03-REQ-04 / 04a | Hold 90 working min then resume; complete then reject 45 min later | `pausedWorkingMinutes` increments and `resolutionDueAt` shifts forward | API unit + e2e test |
| E03-REQ-05 | Run `prisma/seed.ts` twice | Exactly 1 `BusinessCalendarSetting` (`id = 1`) and 4 `SlaPolicy` rows | CLI seed check |

Verify: Run domain unit tests with coverage (`>= 85%`), `depcruise`, contracts build/typecheck, and repeat seed to confirm default calendar/policies and `WorkOrder` SLA snapshot behavior.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/epic-sla-engine-business-calendar.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md (AD-16, AD-17, AD-18)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml

## Notes

- High-risk extra check: Verify `RejectWorkOrderUseCase` persists all three fields (`resolvedAt: null`, `pausedWorkingMinutes`, and shifted `resolutionDueAt`) in the same atomic transaction, and verify `depcruise` reports `0` illegal imports after installing `luxon`.
