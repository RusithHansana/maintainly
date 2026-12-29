---
id: 3
type: story
title: "Hourly BullMQ PM generation worker and demo seed schedules"
parent: "epic-preventive-maintenance-schedules"
covers:
  - E04-REQ-06
okrs:
  - OKR-1
  - OKR-2
invariants:
  - INV-1
  - INV-2
  - INV-9
context:
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts
  - apps/api/prisma/seed.ts
  - docker-compose.yaml
after:
  - 1
refined: true
hitl: false
risk: medium
---

# Hourly BullMQ PM generation worker and demo seed schedules

## Description

`PmGenerationProcessor` runs an hourly repeatable BullMQ tick gated to `>= 01:00` in `BusinessCalendarSetting.timeZone` (disabled when `NODE_ENV=test`) calling `RunPreventiveGenerationUseCase`, and `prisma/seed.ts` idempotently seeds sample active schedules with checklists.

## Requirements

- **E04-REQ-06 (OKR-2) — Repeatable hourly BullMQ worker:** `PmGenerationProcessor` shall register an hourly `pm-generation-tick` scheduler on the `pm-generation` queue calling `RunPreventiveGenerationUseCase` (`AD-10`).
- **E04-REQ-06a — Business-timezone hour gate:** WHEN `pm-generation-tick` fires before `01:00` in `BusinessCalendarSetting.timeZone`, `PmGenerationProcessor` shall skip generation without mutating schedules or work orders.
- **E04-REQ-06b — Test-mode safety & clean shutdown:** WHEN `NODE_ENV === 'test'`, `PmGenerationProcessor` shall skip Redis/Queue/Worker startup and close clients cleanly on destroy or error.
- **E04-REQ-06c (OKR-1) — Idempotent demo seed schedules:** WHEN `prisma/seed.ts` runs, it shall idempotently upsert 2–3 sample active `MaintenanceSchedule` rows with checklist templates attached to seeded active assets.

## Invariants & Boundaries

- Binding invariants: `INV-1` (BullMQ/`ioredis` confined to `maintenance/infrastructure/`), `INV-2` (deterministic time via `Clock`), `INV-9` (idempotent generation across repeated hourly ticks).
- Must not change: Existing `SlaMonitorProcessor` queue name, scheduler ID, or behavior (`E03`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E04-REQ-06 | Invoke tick handler when business-zone hour is `>= 01:00` twice | Calls `RunPreventiveGenerationUseCase`; creates at most 1 WO per due schedule | Jest unit + e2e test |
| E04-REQ-06a | Invoke tick handler when business-zone hour is `00:30` | Skips generation; zero calls to `RunPreventiveGenerationUseCase` | Jest unit test |
| E04-REQ-06b | Boot `AppModule` with `NODE_ENV=test` | `Queue.prototype.upsertJobScheduler` is not called | API e2e test |
| E04-REQ-06c | Run `pnpm db:seed` twice | Exact same count of seeded `MaintenanceSchedule` rows (no duplicates) | CLI seed check |

Verify: Run unit and E2E tests confirming business-timezone gating, `NODE_ENV=test` guard, clean shutdown, `depcruise`, and repeat `pnpm db:seed` idempotency.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/epic-preventive-maintenance-schedules.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md (AD-10)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md#component-and-state-flows

## Notes

- Mirror `apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts` for `IORedis` error listeners and startup failure cleanup.
