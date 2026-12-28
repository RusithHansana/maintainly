---
id: 1
type: story
title: "Pure-domain schedule calculator, contracts, migration, and idempotent PM generator"
parent: "epic-preventive-maintenance-schedules"
covers:
  - E04-REQ-01
  - E04-REQ-02
  - E04-REQ-03
  - E04-REQ-04
  - E04-REQ-05
okrs:
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-7
  - INV-9
context:
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - apps/api/prisma/schema.prisma
  - apps/api/src/modules/work-orders/domain/work-order.aggregate.ts
  - apps/api/src/modules/work-orders/application/work-order.repository.ts
  - packages/contracts/src/enums.ts
after:
  - "1.1"
  - "1.2"
  - "2.1"
  - "2.2"
  - "3.1"
refined: true
hitl: false
risk: high
---

# Pure-domain schedule calculator, contracts, migration, and idempotent PM generator

## Description

The `maintenance` module gains pure-domain Luxon recurrence math, shared Zod contracts, the nullable `WorkOrderStatusHistory.actorId` migration, `WorkOrder.createPreventiveIfAbsent` catching `P2002` duplicates, and `RunPreventiveGenerationUseCase` with SLA snapshotting.

## Requirements

- **E04-REQ-01 (OKR-3) — Pure-domain schedule calculator:** `maintenance` domain shall compute `toBusinessDateString`, `isScheduleDue`, `computeNextDueDate`, and `advancePastOrEqual` using only `luxon`, `Clock`, and `IntervalUnit`.
- **E04-REQ-01a — Month-end clamping and catch-up:** WHEN `computeNextDueDate` adds months or `advancePastOrEqual` skips missed intervals, the calculator shall clamp month-end dates and return the first date after `minExclusiveDate`.
- **E04-REQ-02 — Shared PM contracts:** `packages/contracts` shall export `maintenance.ts` Zod schemas for schedule CRUD, checklist templates, query filters, and generation run results from `index.ts`.
- **E04-REQ-03 (OKR-2) — Preventive `WorkOrder` creation seam:** `WorkOrder.createPreventive` shall create a `PREVENTIVE` work order in `NEW` status with `requesterId: null`, `assigneeId: null`, `scheduleId`, `scheduledFor`, and `version: 0`.
- **E04-REQ-03a — Transactional `P2002` idempotency:** WHEN `createPreventiveIfAbsent` encounters a Prisma `P2002` unique violation on `(scheduleId, scheduledFor)`, `WorkOrderRepository` shall return `{ created: false }` without throwing.
- **E04-REQ-04 — Nullable history `actorId` migration:** `prisma` shall migrate `WorkOrderStatusHistory.actorId` from required UUID to nullable UUID (`AD-9`) and update `StatusHistoryWriteEntry.actorId` typing to `string | null`.
- **E04-REQ-05 (OKR-2) — Idempotent generation use case:** WHEN `RunPreventiveGenerationUseCase` executes, it shall load due active schedules, snapshot SLA targets via `SlaClockPort`, call `createPreventiveIfAbsent`, and advance `nextDueDate`.
- **E04-REQ-05a — Retired-asset skip and per-schedule fault isolation:** IF a due schedule's asset is `RETIRED` or a single schedule fails, THEN the use case shall increment `skippedRetired` or `errors` and continue remaining schedules.
- **E04-REQ-05b — After-commit event emission:** WHEN `createPreventiveIfAbsent` returns `{ created: true }`, `RunPreventiveGenerationUseCase` shall publish `WORK_ORDER_EVENTS.CREATED` with `actorId: null` after commit (`AD-8`).

## Invariants & Boundaries

- Binding invariants: `INV-1` (domain purity), `INV-2` (deterministic time via `Clock`), `INV-7` (SLA snapshot isolation at creation), `INV-9` (idempotent PM generation).
- Must not change: Existing `WorkOrder.createRequest` behavior, authorization guards, or optimistic concurrency behavior (`E02`); `apps/api/prisma/seed.ts` (owned by `4.3`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E04-REQ-01 / 01a | `computeNextDueDate('2026-01-31', 1, MONTH)`; `advancePastOrEqual` across missed runs | Returns `'2026-02-28'`; advances cleanly with zero historical storm (`>= 85%` coverage) | Jest unit test |
| E04-REQ-02 | Parse schedule create, update, query, and run-result schemas | Exports valid Zod schemas and inferred DTOs from `@maintainly/contracts` | Contracts build + typecheck |
| E04-REQ-03 / 03a | Call `createPreventiveIfAbsent` twice for same `(scheduleId, scheduledFor)` | First returns `{ created: true }`, second catches `P2002` and returns `{ created: false }` | API unit + integration test |
| E04-REQ-04 | Run Prisma migration on existing DB | `WorkOrderStatusHistory.actorId` accepts `NULL` without affecting existing rows | Prisma migrate + DB check |
| E04-REQ-05 / 05a / 05b | Run `RunPreventiveGenerationUseCase` with 1 active due, 1 duplicate, 1 retired, 1 error | Creates 1 WO with checklist + SLA snapshot, advances `nextDueDate`, emits event once, continues batch | API unit + integration test |

Verify: Run domain unit tests with coverage (`>= 85%`), `depcruise`, contracts build/typecheck, Prisma migration, and confirm `createPreventiveIfAbsent` + `RunPreventiveGenerationUseCase` enforce `INV-7` and `INV-9`.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/epic-preventive-maintenance-schedules.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md (AD-9, AD-10)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md#story-seam-contracts

## Notes

- High-risk extra check: Verify `WorkOrderEventPublisher` and any existing `work-order.created` listeners handle nullable `actorId` cleanly, and confirm `nextDueDate` still advances when `P2002` returns `{ created: false }` so stuck schedules don't re-run forever.
