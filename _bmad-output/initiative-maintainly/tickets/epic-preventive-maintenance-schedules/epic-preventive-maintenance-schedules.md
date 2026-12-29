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
  - INV-3
  - INV-7
  - INV-9
sources:
  - _bmad-output/initiative-maintainly/initiative-maintainly.md
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/ux-system-maintainly.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules.md
  - apps/api/prisma/schema.prisma
companions:
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/schedules-desktop-and-sheet.html
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/preventive-work-order-checklist.html
after:
  - epic-foundation-auth-facility-setup
  - epic-work-order-lifecycle-field-execution
  - epic-sla-engine-business-calendar
refined: true
risk: medium
---

# Preventive Maintenance Schedules

## Description

Delivers Admin-managed time-based `MaintenanceSchedule` rules per active asset with checklist templates, an idempotent hourly BullMQ job generating preventive `WorkOrder` records (`@@unique([scheduleId, scheduledFor])`), and the Technician checklist completion gate before *Complete*. Grounded in [initiative-maintainly.md](../../initiative-maintainly.md), [arch-epic-preventive-maintenance-schedules.md](arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md), and [ux-epic-preventive-maintenance-schedules.md](ux-epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules.md).

## Outcome

Admins configure recurring asset maintenance schedules with checklists, and the background job or manual run idempotently generates preventive work orders that Technicians cannot close until every required checklist item is checked.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | S2, S3 |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | S1, S2, S3 |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | S1 |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript.
- **INV-7 — SLA snapshot isolation:** The `work-orders` module shall snapshot `SlaPolicy` targets and calendar settings onto each `WorkOrder` at creation.
- **INV-9 — Idempotent PM generation:** The `maintenance` module shall generate at most one `WorkOrder` per `MaintenanceSchedule` and scheduled date.

## Requirements

- **E04-REQ-01 (OKR-3) — Pure-domain schedule calculator:** `maintenance` shall compute `toBusinessDateString`, `isScheduleDue`, `computeNextDueDate`, and `advancePastOrEqual` in pure TypeScript using `luxon` and `Clock`.
- **E04-REQ-02 — Shared PM contracts:** `packages/contracts` shall export `maintenance.ts` Zod schemas for schedule CRUD, checklist templates, query filters, and generation run results.
- **E04-REQ-03 (OKR-2) — Preventive `WorkOrder` creation seam:** `work-orders` shall expose `createPreventive` and transactional `createPreventiveIfAbsent` catching `P2002` duplicates on `(scheduleId, scheduledFor)`.
- **E04-REQ-04 — Nullable history `actorId` migration:** `prisma` shall migrate `WorkOrderStatusHistory.actorId` to nullable UUID for system-generated preventive work-order transitions (`AD-9`).
- **E04-REQ-05 (OKR-2) — Idempotent generation use case:** `RunPreventiveGenerationUseCase` shall snapshot SLA policies, create at most one `WorkOrder` per due schedule, advance `nextDueDate`, and skip retired assets.
- **E04-REQ-06 (OKR-2) — Hourly BullMQ PM worker:** `PmGenerationProcessor` shall run an hourly `pm-generation-tick` job gated to `>= 01:00` in the business timezone, disabled when `NODE_ENV=test`.
- **E04-REQ-07 (OKR-1) — PM REST API & RBAC:** `maintenance` shall expose `/maintenance/schedules` CRUD, soft delete, and `POST /run` with `ADMIN` write access, `MANAGER` reads, and `409 ASSET_RETIRED`.
- **E04-REQ-08 (OKR-1) — `/admin/schedules` management UI:** `/admin/schedules` shall render schedule list, create/edit side `Sheet` with checklist template editor, and **Generate due now** banner via `/api/maintenance/schedules/*`.
- **E04-REQ-09 (OKR-2) — Preventive badge & schedule link:** `/work-orders` and `/work-orders/[id]` shall display the **Preventive** pill, `X/Y req done` counter, scheduled date, and role-gated schedule link.
- **E04-REQ-10 (OKR-2) — Checklist completion gate & `409`:** `/work-orders/[id]` shall disable **Complete** while required checklist items remain unchecked and show an inline amber alert on `409 CHECKLIST_INCOMPLETE`.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Pure-domain schedule calculator, contracts, migration, preventive `WorkOrder` seam & idempotent generator | E04-REQ-01, E04-REQ-02, E04-REQ-03, E04-REQ-04, E04-REQ-05 | INV-1, INV-2, INV-7, INV-9 | OKR-2, OKR-3 |
| **S2** | Schedules REST API, `/admin/schedules` UI, and Preventive work-order badges & checklist gate | E04-REQ-07, E04-REQ-08, E04-REQ-09, E04-REQ-10 | INV-1, INV-3, INV-9 | OKR-1, OKR-2 |
| **S3** | Hourly BullMQ PM generation worker & idempotent demo seed schedules | E04-REQ-06 | INV-1, INV-2, INV-9 | OKR-1, OKR-2 |

## Done when

- Running the PM generation job twice for the same due date creates at most one `WorkOrder` with its checklist and SLA snapshot (`INV-7`, `INV-9`, `OKR-2`).
- Retired assets cannot be attached to new `MaintenanceSchedule` records (`409 ASSET_RETIRED`, `E01` rule) and are skipped during generation runs.
- `/admin/schedules` supports `ADMIN` CRUD, checklist templates, and **Generate due now**, `MANAGER` read-only view, and `403` denial for `REQUESTER`/`TECHNICIAN` (`AD-11`, `OKR-1`).
- Technicians cannot mark a preventive `WorkOrder` `Completed` until all required checklist items are checked (`409 CHECKLIST_INCOMPLETE`, `OKR-2`).
- Domain and integration tests for schedule interval calculation (month-end clamping, lead time, catch-up) and idempotency pass in CI with `>= 85%` domain coverage (`OKR-3`).

## Boundaries

- Non-goal: Meter-based PM (run-hours, usage counters), drag-and-drop checklist reordering, and asset maintenance history timeline (post-Day 10 stretch).
- Touch point: `Asset` registry (`E01`), `WorkOrder` creation & checklist UI (`E02`), and `SlaPolicy` snapshot (`E03`).

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E04: Preventive Maintenance Schedules
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- architecture — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md, section Story seam contracts
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
- design — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules.md, section Screens and IA
- design — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/EXPERIENCE.md#screens-and-ia
- design — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/schedules-desktop-and-sheet.html
- design — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/preventive-work-order-checklist.html

## Notes

- Decision (2026-12-28): Adopted `arch-epic-preventive-maintenance-schedules` (`AD-9`–`AD-11`) and `ux-epic-preventive-maintenance-schedules` (`EXPERIENCE.md`, 2 mockups) as finalized E04 companions; no `prd-epic` needed.
- Decision (2026-12-28): One additive Prisma migration makes `WorkOrderStatusHistory.actorId` nullable UUID (`AD-9`) for system-generated preventive work-order transitions.
- Decision (2026-12-28): Proposed 3-story slice (`S1 -> S2`, `S1 -> S3`) mirroring Epic 3 so schedules API/UI (`S2`) and hourly BullMQ worker (`S3`) share `RunPreventiveGenerationUseCase` from `S1` without coupling to each other.
