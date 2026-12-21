---
type: epic
title: "Preventive Maintenance Schedules"
parent: "initiative-maintainly"
covers:
  - CAP-5
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-7
  - INV-9
sources:
  - _bmad-output/initiative-maintainly/initiative-maintainly.md
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/ux-system-maintainly.md
companions:
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
after:
  - epic-foundation-auth-facility-setup
  - epic-work-order-lifecycle-field-execution
  - epic-sla-engine-business-calendar
refined: false
risk: medium
---

# Preventive Maintenance Schedules

## Description

Delivers Admin-managed time-based `MaintenanceSchedule` rules per active asset with checklist templates, an idempotent nightly BullMQ job generating preventive `WorkOrder` records (`@@unique([scheduleId, scheduledFor])`), and the Technician checklist completion gate before *Complete*. Grounded in [initiative-maintainly.md](../../initiative-maintainly.md) and [prd-maintainly.md](../../../prd-maintainly/prd-maintainly.md#e04-preventive-maintenance-schedules).

## Outcome

Admins configure recurring asset maintenance schedules with checklists, and the nightly job idempotently generates preventive work orders that Technicians cannot close until every checklist item is checked.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | Pending slice |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | Pending slice |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | Pending slice |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-7 — SLA snapshot isolation:** The `work-orders` module shall snapshot `SlaPolicy` targets and calendar settings onto each `WorkOrder` at creation.
- **INV-9 — Idempotent PM generation:** The `maintenance` module shall generate at most one `WorkOrder` per `MaintenanceSchedule` and scheduled date.

## Done when

- Running the PM generation job twice for the same due date creates at most one `WorkOrder` with its checklist and SLA snapshot (`INV-7`, `INV-9`, `OKR-2`).
- Retired assets cannot be attached to new `MaintenanceSchedule` records (`E01` rule).
- Technicians cannot mark a preventive `WorkOrder` `Completed` until all checklist items are checked (`OKR-2`).
- Domain and integration tests for schedule interval calculation and idempotency pass in CI (`OKR-3`).

## Boundaries

- Non-goal: Meter-based PM (run-hours, usage counters) and asset maintenance history view (post-Day 10 stretch).
- Touch point: `Asset` registry (`E01`), `WorkOrder` creation & checklist UI (`E02`), and `SlaPolicy` snapshot (`E03`).

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E04: Preventive Maintenance Schedules
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
