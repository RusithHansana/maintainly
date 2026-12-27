---
id: 3
type: story
title: "BullMQ 1-minute SLA alert monitor and idempotent event emission"
parent: "epic-sla-engine-business-calendar"
covers:
  - E03-REQ-11
  - E03-REQ-12
okrs:
  - OKR-2
invariants:
  - INV-1
  - INV-2
context:
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
  - apps/api/src/shared/infrastructure/env.ts
  - docker-compose.yaml
after:
  - 1
refined: true
hitl: false
risk: high
---

# BullMQ 1-minute SLA alert monitor and idempotent event emission

## Description

A repeatable 1-minute BullMQ worker scans eligible open work orders via `BusinessCalendar`, excluding `ON_HOLD` and terminal orders from resolution alerts, and atomically claims alert flags to emit `sla.at-risk` and `sla.breached` at most once.

## Requirements

- **E03-REQ-11 (OKR-2) — Repeatable 1-minute BullMQ monitor:** `sla` shall schedule a repeatable 1-minute BullMQ job scanning open work orders with `BusinessCalendar` and `Clock`.
- **E03-REQ-11a — Pause and terminal exclusion:** `SlaMonitorProcessor` shall exclude `ON_HOLD`, `COMPLETED`, `VERIFIED`, and `CANCELLED` work orders from resolution alerts, and evaluate response alerts only on `NEW`/`ASSIGNED`.
- **E03-REQ-11b — Test environment safety:** `sla` shall validate `REDIS_URL` in environment config and disable automatic BullMQ worker startup when `NODE_ENV === 'test'`.
- **E03-REQ-12 (OKR-2) — Atomic flag-claim emission:** IF a response or resolution threshold is crossed with null `*NotifiedAt`, THEN `sla` shall conditionally set the flag and emit once when `count === 1`.
- **E03-REQ-12a — Duplicate tick suppression:** IF another tick or worker already claimed `*NotifiedAt` (`count === 0`), THEN `SlaMonitorProcessor` shall emit zero domain events.

## Invariants & Boundaries

- Binding invariants: `INV-1` (domain purity; `bullmq` and `ioredis` stay inside `infrastructure/`), `INV-2` (deterministic time via `Clock`).
- Must not change: Notification persistence and Mailpit email delivery (owned by `E05` consuming `sla.at-risk` and `sla.breached`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-11 / 11a | Tick with `ON_HOLD`, `COMPLETED`, `VERIFIED`, `CANCELLED` overdue orders | Zero resolution alerts emitted for excluded statuses | Jest unit test |
| E03-REQ-11a | Tick with `NEW` order past response at-risk threshold | Claims `responseAtRiskNotifiedAt` and emits `sla.at-risk` (`kind: 'RESPONSE'`) | Jest unit test |
| E03-REQ-11b | Boot Nest app with `NODE_ENV=test` | No open Redis worker handle leaks; unit/e2e suites exit cleanly | Jest / e2e run |
| E03-REQ-12 / 12a | Run monitor tick twice (or simulate `updateMany` returning `count: 0`) | `sla.at-risk` / `sla.breached` emitted exactly once | Jest unit + integration test |

Verify: Run unit and integration tests simulating duplicate ticks, overlapping claims, and `ON_HOLD`/`COMPLETED` exclusion; confirm each `*NotifiedAt` flag is claimed once, events emit only when `count === 1`, and worker auto-start stays disabled under `NODE_ENV=test`.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/epic-sla-engine-business-calendar.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md (AD-19)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml

## Notes

- High-risk extra check: Verify `depcruise` passes with `0` illegal imports confirming `bullmq` and `ioredis` live strictly inside `apps/api/src/modules/sla/infrastructure/`.
