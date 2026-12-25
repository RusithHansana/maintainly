---
id: 1
type: story
title: "Work order creation, role-scoped queue, and triage/assignment"
parent: "epic-work-order-lifecycle-field-execution"
covers:
  - E02-REQ-01
  - E02-REQ-02
  - E02-REQ-03
  - E02-REQ-04
  - E02-REQ-05
  - E02-REQ-06
  - E02-REQ-07
  - E02-REQ-12
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-5
  - INV-8
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html
  - apps/api/prisma/schema.prisma
  - packages/contracts/src/enums.ts
after:
  - "1.1"
  - "1.2"
refined: true
hitl: false
risk: high
---

# Work order creation, role-scoped queue, and triage/assignment

## Description

Requesters submit maintenance requests with cascading location and asset pickers on `/work-orders/new` while Managers view, triage, assign, or cancel orders in the role-scoped `/work-orders` queue and `/work-orders/[id]` detail page.

## Requirements

- **E02-REQ-01 (OKR-3) — Pure-domain aggregate & SLA seam:** `work-orders` shall enforce transitions in pure TypeScript using `Clock` and `SlaClockPort` with a 24x7 fallback adapter.
- **E02-REQ-02 — Work order creation:** WHEN a `REQUESTER`, `MANAGER`, or `ADMIN` submits `POST /work-orders`, `work-orders` shall persist a `NEW` order with SLA snapshot and initial status history.
- **E02-REQ-02a — Technician create denial:** IF a `TECHNICIAN` submits `POST /work-orders` or visits `/work-orders/new`, THEN the API and UI shall return a `403` error or notice.
- **E02-REQ-03 — Retired asset guard:** IF a `POST /work-orders` request references a `RETIRED` asset, THEN `work-orders` shall reject it with HTTP `409 Conflict` (`ASSET_RETIRED`).
- **E02-REQ-04 — Role-scoped queue & detail:** `work-orders` shall scope `GET /work-orders` to own requests (`REQUESTER`) or assigned orders (`TECHNICIAN`) and allow all for `MANAGER`/`ADMIN`.
- **E02-REQ-04a — Out-of-scope detail denial:** IF a `REQUESTER` or `TECHNICIAN` calls `GET /work-orders/:id` for another user's order, THEN `work-orders` shall return HTTP `403 Forbidden`.
- **E02-REQ-05 — Responsive queue & detail shell:** `/work-orders` shall render stacked mobile cards (`< 768px`) and a desktop TanStack Table (`>= 768px`) with skeletons and empty states.
- **E02-REQ-05a — Cascading picker & detail base:** `apps/web` shall cascade `Site -> Building -> Floor -> Room` with retired assets disabled on `/work-orders/new` and show history on `/work-orders/[id]`.
- **E02-REQ-06 — Triage and assignment:** WHEN a `MANAGER` or `ADMIN` calls `POST /work-orders/:id/assign` with priority (`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`) and an active `TECHNICIAN`, `work-orders` shall set `ASSIGNED`.
- **E02-REQ-06a — Reassignment support:** WHEN a `MANAGER` or `ADMIN` reassigns an `ASSIGNED`, `IN_PROGRESS`, or `ON_HOLD` order, `work-orders` shall update `assigneeId` and increment `version`.
- **E02-REQ-07 — Work order cancellation:** WHEN a `REQUESTER` cancels their own `NEW` order or a `MANAGER`/`ADMIN` cancels a non-terminal order with a reason, `work-orders` shall set `CANCELLED`.
- **E02-REQ-07a — Cancellation guards:** IF a cancellation omits a trimmed reason or targets a terminal order, THEN `work-orders` shall reject it with `400` or `409`.
- **E02-REQ-12 — After-commit domain events:** WHEN a work order is created, assigned, or cancelled, `work-orders` shall emit the domain event via `@nestjs/event-emitter` after commit.

## Invariants & Boundaries

- Binding invariants: `INV-1 — Domain purity`, `INV-2 — Deterministic time`, `INV-3 — Cookie-only browser auth`, `INV-5 — Work order immutability`, `INV-8 — Work order changelog`.
- Must not change: `schema.prisma` (`0001_init` already contains all E02 tables); `packages/contracts/src/enums.ts` priority values (`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`). `Category` management UI stays seed-only.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-01 | Run `depcruise` and domain unit tests | `0` illegal imports; `SlaClockPort` fallback computes 24x7 due dates via `Clock` (`OKR-3`) | CI / Jest |
| E02-REQ-02, E02-REQ-02a, E02-REQ-03 | Submit valid request as `REQUESTER`; submit with `RETIRED` asset; visit `/work-orders/new` as `TECHNICIAN` | Valid order returns `201` (`NEW`, history row, SLA snapshot); retired asset returns `409` (`ASSET_RETIRED`); `TECHNICIAN` sees `403` | Supertest + Playwright |
| E02-REQ-04, E02-REQ-04a, E02-REQ-05 | List orders as `REQUESTER`, `TECHNICIAN`, `MANAGER`; fetch another user's order ID | Scoped results only; out-of-scope ID returns `403`; mobile `< 768px` shows cards, desktop shows table | Supertest + Playwright |
| E02-REQ-06, E02-REQ-06a | `MANAGER` opens *Triage & Assign* `Dialog`, sets `HIGH` + active `TECHNICIAN`, then reassigns | Status moves `NEW -> ASSIGNED`; `version` increments; `work-order.assigned` fires after commit | Jest + Playwright |
| E02-REQ-07, E02-REQ-07a, E02-REQ-12 | Cancel `NEW` order as `REQUESTER` with reason; attempt empty reason or terminal order cancel | Order becomes `CANCELLED` (row retained); empty reason/terminal rejected; `work-order.status-changed` fires after commit | Supertest + Playwright |

Verify: Sign in as Requester to create a work order on `/work-orders/new`, confirm a retired asset is rejected with `409`, sign in as Manager to triage/assign a Technician on `/work-orders/[id]`, cancel a `NEW` order with a reason, and confirm Jest + `depcruise` pass.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/epic-work-order-lifecycle-field-execution.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md (AD-12, AD-13, AD-15)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md#screens-and-ia
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html

## Notes

- High-risk check beyond criteria: Run a Testcontainers test proving `work-order.created` and `work-order.status-changed` do **not** fire when the Prisma transaction rolls back.
