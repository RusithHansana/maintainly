---
id: 2
type: story
title: "Field execution lifecycle, checklist gate, and optimistic concurrency"
parent: "epic-work-order-lifecycle-field-execution"
covers:
  - E02-REQ-08
  - E02-REQ-09
  - E02-REQ-10
  - E02-REQ-11
  - E02-REQ-12
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-6
  - INV-8
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html
after:
  - 1
refined: true
hitl: false
risk: high
---

# Field execution lifecycle, checklist gate, and optimistic concurrency

## Description

Technicians execute assigned jobs with one-tap **Start Work**, **Put On Hold** / **Resume**, and checklist-gated completion while Managers verify or reject completed work, protected by `409 Conflict` optimistic concurrency and draft preservation.

## Requirements

- **E02-REQ-08 — One-tap start work:** WHEN an assigned `TECHNICIAN` calls `POST /work-orders/:id/start` or taps *Start Work*, `work-orders` shall set `IN_PROGRESS` and initial `respondedAt`.
- **E02-REQ-08a — Hold and resume:** WHEN an assigned `TECHNICIAN`, `MANAGER`, or `ADMIN` holds with a reason or resumes, `work-orders` shall toggle `IN_PROGRESS <-> ON_HOLD` and record hold timestamps.
- **E02-REQ-09 — Checklist item toggle:** WHEN an assigned `TECHNICIAN`, `MANAGER`, or `ADMIN` toggles `PATCH /work-orders/:id/checklist/:itemId` while `IN_PROGRESS`, `work-orders` shall persist `done`, `doneAt`, and `doneById`.
- **E02-REQ-09a — Checklist completion gate:** IF any required `ChecklistItem` has `done === false` on `POST /work-orders/:id/complete`, THEN `work-orders` shall reject completion with `409` (`CHECKLIST_INCOMPLETE`).
- **E02-REQ-09b — Optional completion notes:** WHEN all required checklist items are done, `work-orders` shall allow completing with optional `completionNotes`, setting `COMPLETED` and `resolvedAt`.
- **E02-REQ-10 — Verify and reject transitions:** WHEN a `MANAGER` or `ADMIN` verifies a `COMPLETED` order, `work-orders` shall set `VERIFIED`; rejecting with a required reason sets `IN_PROGRESS`.
- **E02-REQ-10a — Invalid transition & role guards:** IF an unauthorized role or illegal status transition is submitted, THEN `work-orders` shall return HTTP `403` or `409`.
- **E02-REQ-11 (OKR-2) — Optimistic concurrency lock:** IF a transition submits a stale `expectedVersion`, THEN `work-orders` shall return HTTP `409 Conflict` (`VERSION_CONFLICT`) without mutating state.
- **E02-REQ-11a — Conflict reload banner & draft safety:** WHEN `/work-orders/[id]` receives `VERSION_CONFLICT`, the UI shall show an inline reload banner preserving unsaved comment and completion note drafts.
- **E02-REQ-12 — Atomic history & after-commit events:** WHEN any execution transition commits, `work-orders` shall insert `WorkOrderStatusHistory` in the same transaction and emit `work-order.status-changed` after commit.

## Invariants & Boundaries

- Binding invariants: `INV-1 — Domain purity`, `INV-2 — Deterministic time`, `INV-3 — Cookie-only browser auth`, `INV-6 — Optimistic concurrency`, `INV-8 — Work order changelog`.
- Must not change: `create`, `assign`, `cancel`, and queue scoping from Story 1; `completionNotes` stays optional on both API and UI.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-08, E02-REQ-08a | Assigned `TECHNICIAN` taps *Start Work* (no modal), puts order *On Hold* with reason, then *Resume Work* | `ASSIGNED -> IN_PROGRESS -> ON_HOLD -> IN_PROGRESS`; `respondedAt` set once; history records each step | Jest + Playwright |
| E02-REQ-09, E02-REQ-09a, E02-REQ-09b | Call `complete` with unchecked required item; check item and complete without notes | First call returns `409` (`CHECKLIST_INCOMPLETE`) and scrolls to Checklist; second sets `COMPLETED` + `resolvedAt` | Supertest + Playwright |
| E02-REQ-10, E02-REQ-10a | `MANAGER` rejects `COMPLETED` order with reason, then verifies after re-completion | Reject returns to `IN_PROGRESS` (calls `SlaClockPort.onRejected`); verify sets terminal `VERIFIED` | Jest + Playwright |
| E02-REQ-11, E02-REQ-11a, E02-REQ-12 | Open order in two tabs at `v4`; submit transition in tab A, then submit from tab B with unsaved note draft | Tab B receives `409` (`VERSION_CONFLICT`), renders reload banner, keeps draft intact after *Reload latest* | Testcontainers + Playwright |

Verify: Walk a seeded work order through `ASSIGNED -> IN_PROGRESS -> ON_HOLD -> IN_PROGRESS -> COMPLETED -> Reject -> IN_PROGRESS -> COMPLETED -> VERIFIED` in Playwright, verify `CHECKLIST_INCOMPLETE` (`409`), and verify a stale-version `409` preserves unsaved note drafts.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/epic-work-order-lifecycle-field-execution.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md (AD-13)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md#key-flows
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html

## Notes

- High-risk check beyond criteria: Run concurrent `Promise.all` transitions with the same `expectedVersion` against Testcontainers Postgres and assert exactly one succeeds (`200`), one fails (`409 VERSION_CONFLICT`), and only one history row is appended.
