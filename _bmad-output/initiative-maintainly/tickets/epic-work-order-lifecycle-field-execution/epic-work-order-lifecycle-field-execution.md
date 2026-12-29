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
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution.md
  - apps/api/prisma/schema.prisma
companions:
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html
after:
  - epic-foundation-auth-facility-setup
refined: true
status: done
risk: high
---

# Work Order Lifecycle & Field Execution

## Description

Delivers the end-to-end `WorkOrder` state machine (`NEW`, `ASSIGNED`, `IN_PROGRESS`, `ON_HOLD`, `COMPLETED`, `VERIFIED`, `CANCELLED`), mobile-first Technician execution, Manager triage/verify/reject, checklist completion UI, comments, S3-proxied photo attachments, immutable status history, and after-commit domain events. Grounded in [initiative-maintainly.md](../../initiative-maintainly.md), [arch-epic-work-order-lifecycle-field-execution.md](arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md), and [ux-epic-work-order-lifecycle-field-execution.md](ux-epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution.md).

## Outcome

Requesters, Managers, and Technicians complete a full request-to-verified work order flow in the browser with photo uploads, comments, and `409 Conflict` optimistic concurrency protection.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | S1, S2, S3 |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | S1, S2, S3 |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | S1, S2 |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript.
- **INV-5 — Work order immutability:** The `work-orders` module shall never hard-delete a `WorkOrder`, instead transitioning cancelled records to `Cancelled` with a required reason.
- **INV-6 — Optimistic concurrency:** IF a client submits a `WorkOrder` update with a stale `version`, THEN `apps/api` shall reject the request with HTTP `409 Conflict`.
- **INV-8 — Work order changelog:** The `work-orders` and `audit` modules shall append an immutable history and `AuditEntry` record for every `WorkOrder` state change.

## Requirements

- **E02-REQ-01 (OKR-3) — Pure-domain aggregate & SLA seam:** `work-orders` shall enforce transitions in pure TypeScript using `Clock` and `SlaClockPort` with a 24x7 fallback adapter.
- **E02-REQ-02 (OKR-1) — Work order creation:** WHEN a `REQUESTER`, `MANAGER`, or `ADMIN` submits `/work-orders/new`, `work-orders` shall create a `NEW` order with SLA snapshot and initial history.
- **E02-REQ-03 — Retired asset guard:** IF a `POST /work-orders` request references a `RETIRED` asset, THEN `work-orders` shall reject it with HTTP `409 Conflict` (`ASSET_RETIRED`).
- **E02-REQ-04 — Role-scoped queue & detail:** `work-orders` shall scope `GET /work-orders` and `GET /work-orders/:id` by role, returning `403 Forbidden` outside actor scope.
- **E02-REQ-05 — Responsive queue & detail shell:** `apps/web` shall render mobile cards and a desktop table on `/work-orders`, plus history and role-gated actions on `/work-orders/[id]`.
- **E02-REQ-06 — Triage and assignment:** WHEN a `MANAGER` or `ADMIN` assigns priority (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) and an active `TECHNICIAN`, `work-orders` shall set `ASSIGNED`.
- **E02-REQ-07 — Work order cancellation:** WHEN an authorized actor cancels a non-terminal order with a required reason, `work-orders` shall transition it to `CANCELLED` without deletion.
- **E02-REQ-08 — Start, hold, and resume transitions:** WHEN an assigned `TECHNICIAN` starts, holds with a reason, or resumes an order, `work-orders` shall update status and `respondedAt` or `holdStartedAt`.
- **E02-REQ-09 — Checklist toggle & completion gate:** IF a required `ChecklistItem` is incomplete on `POST /work-orders/:id/complete`, THEN `work-orders` shall reject completion with `409 Conflict` (`CHECKLIST_INCOMPLETE`).
- **E02-REQ-10 — Verify and reject transitions:** WHEN a `MANAGER` or `ADMIN` verifies or rejects a `COMPLETED` order, `work-orders` shall set `VERIFIED` or return it to `IN_PROGRESS` with a reason.
- **E02-REQ-11 (OKR-2) — Optimistic concurrency & draft preservation:** IF a transition submits a stale `expectedVersion`, THEN `work-orders` shall return `409` (`VERSION_CONFLICT`) while preserving unsaved UI drafts.
- **E02-REQ-12 — After-commit domain events:** WHEN a work order is created, assigned, or changes status, `work-orders` shall emit domain events only after transaction commit.
- **E02-REQ-13 — Immutable comments:** WHEN a scoped actor submits a comment on `/work-orders/[id]`, `work-orders` shall append a `Comment` without incrementing `WorkOrder.version`.
- **E02-REQ-14 (OKR-2) — Constrained photo uploads & download proxy:** `work-orders` shall accept JPEG/PNG/WebP uploads (max 10 MB, max 10 files) via binary BFF proxy with S3 rollback on DB failure.
- **E02-REQ-15 — Attachment staging, retry & deletion:** `/work-orders/new` and `/work-orders/[id]` shall support staged uploads, per-photo retry preserving the created order, lightbox preview, and authorized deletion.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Work order creation, role-scoped queue, and triage/assignment | E02-REQ-01, E02-REQ-02, E02-REQ-03, E02-REQ-04, E02-REQ-05, E02-REQ-06, E02-REQ-07, E02-REQ-12 | INV-1, INV-2, INV-3, INV-5, INV-8 | OKR-1, OKR-2, OKR-3 |
| **S2** | Field execution lifecycle, checklist gate, and optimistic concurrency | E02-REQ-08, E02-REQ-09, E02-REQ-10, E02-REQ-11, E02-REQ-12 | INV-1, INV-2, INV-3, INV-6, INV-8 | OKR-1, OKR-2, OKR-3 |
| **S3** | Comments and S3-proxied photo attachments with retry | E02-REQ-13, E02-REQ-14, E02-REQ-15 | INV-1, INV-2, INV-3, INV-5 | OKR-1, OKR-2 |

## Done when

- Requester, Manager, and Technician complete a full `New` → `Assigned` → `In progress` → `On hold` → `Completed` → `Verified` (and `Reject` / `Cancel`) flow in Playwright (`OKR-2`).
- S3-proxied photo uploads (10 MB cap, per-photo retry) and comments work on `/work-orders/[id]` (`OKR-2`).
- Stale `version` updates return HTTP `409 Conflict` with the inline reload banner preserving unsaved drafts (`INV-6`, `OKR-2`).
- Domain state-machine unit tests achieve `>= 85%` coverage with zero illegal imports (`INV-1`, `OKR-3`).

## Boundaries

- Non-goal: SLA clock math and business-hours calendar (`E03`), PM schedule generation (`E04`), and Manager analytics dashboard / notification center / audit UI (`E05`).
- Non-goal (seed-only for 10-day demo): Admin `Category` management UI.
- Touch point: `FileStorage` port (SeaweedFS / Garage) from `E01`; emits after-commit domain events consumed by `E03` and `E05`.

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E02: Work Order Lifecycle & Field Execution
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md, section Story seam contracts
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution.md, section Screens and IA
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md#screens-and-ia
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html

## Notes

- Decision (2026-12-25): Adopted `arch-epic-work-order-lifecycle-field-execution` and `ux-epic-work-order-lifecycle-field-execution` as finalized E02 companions (user confirmed UX docs are final despite `status: draft` frontmatter); no `prd-epic` needed.
- Decision (2026-12-25): `Priority` enum follows `arch-epic` and `packages/contracts/src/enums.ts` (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`).
- Decision (2026-12-25): `completionNotes` on `POST /work-orders/:id/complete` is optional on both API and UI; only required `ChecklistItem` items gate completion.
- Decision (2026-12-25): Admin `Category` management UI remains seed-only for the 10-day demo (out of scope for E02).
- Decision (2026-12-25): Sliced E02 into 3 sequential vertical stories (`1 -> 2 -> 3`) keeping `/work-orders/[id]` edits in one ordered code lane.
