---
type: epic
title: "Work Order Lifecycle & Field Execution"
parent: "initiative-maintainly"
covers:
  - CAP-3
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-5
  - INV-6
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
  - epic-foundation-auth-facility-setup
refined: false
risk: high
---

# Work Order Lifecycle & Field Execution

## Description

Delivers the end-to-end `WorkOrder` state machine (`New`, `Assigned`, `In progress`, `On hold`, `Completed`, `Verified`, `Cancelled`), mobile-first Technician execution, Manager triage/verify/reject, checklist completion UI, comments, S3-proxied photo attachments, immutable status history, and after-commit domain events. Grounded in [initiative-maintainly.md](../../initiative-maintainly.md) and [prd-maintainly.md](../../../prd-maintainly/prd-maintainly.md#e02-work-order-lifecycle--field-execution).

## Outcome

Requesters, Managers, and Technicians complete a full request-to-verified work order flow in the browser with photo uploads, comments, and `409 Conflict` optimistic concurrency protection.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | Pending slice |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | Pending slice |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | Pending slice |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript.
- **INV-5 — Work order immutability:** The `work-orders` module shall never hard-delete a `WorkOrder`, instead transitioning cancelled records to `Cancelled` with a required reason.
- **INV-6 — Optimistic concurrency:** IF a client submits a `WorkOrder` update with a stale `version`, THEN `apps/api` shall reject the request with HTTP `409 Conflict`.
- **INV-8 — Work order changelog:** The `work-orders` and `audit` modules shall append an immutable history and `AuditEntry` record for every `WorkOrder` state change.

## Done when

- Requester, Manager, and Technician complete a full `New` → `Assigned` → `In progress` → `On hold` → `Completed` → `Verified` (and `Reject` / `Cancel`) flow in Playwright (`OKR-2`).
- S3-proxied photo uploads (10 MB cap, per-photo retry) and comments work on `/work-orders/[id]` (`OKR-2`).
- Stale `version` updates return HTTP `409 Conflict` with the inline reload banner preserving unsaved drafts (`INV-6`, `OKR-2`).
- Domain state-machine unit tests achieve `>= 85%` coverage with zero illegal imports (`INV-1`, `OKR-3`).

## Boundaries

- Non-goal: SLA clock math and business-hours calendar (`E03`), PM schedule generation (`E04`), and Manager analytics dashboard / notification center / audit UI (`E05`).
- Touch point: `FileStorage` port (SeaweedFS / Garage) from `E01`; emits after-commit domain events consumed by `E03` and `E05`.

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E02: Work Order Lifecycle & Field Execution
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
