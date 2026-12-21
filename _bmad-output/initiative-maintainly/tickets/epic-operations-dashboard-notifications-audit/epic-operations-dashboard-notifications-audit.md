---
type: epic
title: "Operations Dashboard, Notifications & Audit"
parent: "initiative-maintainly"
covers:
  - CAP-6
okrs:
  - OKR-1
  - OKR-2
invariants:
  - INV-1
  - INV-3
  - INV-8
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
  - epic-work-order-lifecycle-field-execution
  - epic-sla-engine-business-calendar
refined: false
risk: medium
---

# Operations Dashboard, Notifications & Audit

## Description

Delivers the Manager operations dashboard (open counts by status/priority, overdue list, SLA compliance %, technician workload via Recharts & TanStack Table), in-app and Mailpit email notifications for work order and SLA events, and an immutable `WorkOrder` audit log view (`AuditEntry`). Grounded in [initiative-maintainly.md](../../initiative-maintainly.md) and [prd-maintainly.md](../../../prd-maintainly/prd-maintainly.md#e05-operations-dashboard-notifications--audit).

## Outcome

Managers monitor live operational health and SLA compliance from the dashboard while users receive timely alerts and inspect a complete, immutable work order audit trail.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | Pending slice |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | Pending slice |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript.
- **INV-8 — Work order changelog:** The `work-orders` and `audit` modules shall append an immutable history and `AuditEntry` record for every `WorkOrder` state change.

## Done when

- Manager dashboard counts, overdue list, SLA compliance %, and technician workload match seeded database state (`OKR-1`, `OKR-2`).
- Work order assignments, status changes, and SLA at-risk/breached events generate in-app notifications and Mailpit emails (`OKR-2`).
- The audit view lists who changed what and when for every `WorkOrder` state change (`INV-8`, `OKR-2`).

## Boundaries

- Non-goal: Real-time WebSocket push updates (post-Day 10 stretch; uses TanStack Query polling/refetch).
- Touch point: `EmailSender` port (Mailpit) from `E01`; after-commit domain events from `E02`; SLA status and alert events from `E03`.

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E05: Operations Dashboard, Notifications & Audit
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
