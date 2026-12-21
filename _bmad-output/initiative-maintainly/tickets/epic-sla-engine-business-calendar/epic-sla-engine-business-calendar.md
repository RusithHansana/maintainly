---
type: epic
title: "SLA Engine & Business Calendar"
parent: "initiative-maintainly"
covers:
  - CAP-4
okrs:
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-7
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
refined: false
risk: high
---

# SLA Engine & Business Calendar

## Description

Delivers the pure-domain `BusinessCalendar` (configurable Mon–Fri working hours + IANA timezone + `ALWAYS_ON` 24x7), Admin-configured per-priority `SlaPolicy` settings, `WorkOrder` SLA snapshotting (`INV-7`), response/resolution clock math across holds and rejections, and idempotent BullMQ at-risk/breached alerts. Grounded in [initiative-maintainly.md](../../initiative-maintainly.md) and [prd-maintainly.md](../../../prd-maintainly/prd-maintainly.md#e03-sla-engine--business-calendar).

## Outcome

Work orders carry deterministic, snapshot-isolated SLA response and resolution clocks that pause on hold, resume on rejection, and trigger at-risk/breached alerts exactly once.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | Pending slice |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | Pending slice |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-7 — SLA snapshot isolation:** The `work-orders` module shall snapshot `SlaPolicy` targets and calendar settings onto each `WorkOrder` at creation.

## Done when

- Unit tests verify weekend, after-hours, IANA timezone, hold-pause, and rejection-resume SLA math via the `Clock` port (`INV-1`, `INV-2`, `OKR-3`).
- Creating a `WorkOrder` snapshots the active `SlaPolicy` and calendar (`INV-7`), and crossing the at-risk or breached threshold triggers at most one alert (`atRiskNotifiedAt`, `breachedNotifiedAt`) (`OKR-2`).
- SLA badges (`On Track`, `At Risk`, `Breached`, `On Hold`) render accurately on `WorkOrder` views (`OKR-2`).

## Boundaries

- Non-goal: Multi-tenant or per-site calendar overrides (`AD-4`), holiday calendars beyond configurable working days/hours, and dashboard/notification UI (`E05`).
- Touch point: Redis (`BullMQ`) from `E01`; `WorkOrder` creation and transition hooks from `E02`.

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E03: SLA Engine & Business Calendar
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
