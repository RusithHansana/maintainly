---
id: 2
type: story
title: "Schedules API, /admin/schedules UI, and Preventive work-order checklist UX"
parent: "epic-preventive-maintenance-schedules"
covers:
  - E04-REQ-07
  - E04-REQ-08
  - E04-REQ-09
  - E04-REQ-10
okrs:
  - OKR-1
  - OKR-2
invariants:
  - INV-1
  - INV-3
  - INV-9
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/schedules-desktop-and-sheet.html
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/preventive-work-order-checklist.html
  - apps/web/src/components/shell/app-shell.tsx
  - apps/web/src/components/work-orders/work-order-detail.tsx
after:
  - 1
refined: true
hitl: false
risk: medium
---

# Schedules API, /admin/schedules UI, and Preventive work-order checklist UX

## Description

Admins manage recurring `MaintenanceSchedule` rules and trigger manual generation on `/admin/schedules` via `/api/maintenance/schedules/*` while Managers view read-only schedules, and work order views display the **Preventive** pill, progress counter, schedule link, and checklist **Complete** gate.

## Requirements

- **E04-REQ-07 (OKR-1) — PM REST API & RBAC:** `MaintenanceController` shall expose `GET/POST /maintenance/schedules`, `GET/PATCH/DELETE /maintenance/schedules/:id` (soft deactivate), and `POST /maintenance/schedules/run` with `ADMIN` writes and `MANAGER` reads.
- **E04-REQ-07a — Retired-asset guard (`409 ASSET_RETIRED`):** IF `POST /maintenance/schedules` targets a `RETIRED` asset, THEN `maintenance` shall reject the request with HTTP `409 ASSET_RETIRED`.
- **E04-REQ-08 (OKR-1) — `/admin/schedules` page & BFF proxy:** `apps/web` shall expose `/admin/schedules` via `/api/maintenance/schedules/*` BFF routes (`INV-3`), adding the `Schedules` nav item for `ADMIN`/`MANAGER` and returning `403 ForbiddenNotice` to others.
- **E04-REQ-08a — Side `Sheet` editor & checklist builder:** `/admin/schedules` shall open a side `Sheet` (`max-w-[500px]`) supporting active toggle, lead-time preview, disabled retired assets, and checklist items.
- **E04-REQ-08b — Manual **Generate due now** trigger:** WHEN an `ADMIN` clicks **Generate due now**, `/admin/schedules` shall call `POST /api/maintenance/schedules/run` and render a dismissible inline summary banner with created, skipped, and error counts.
- **E04-REQ-08c — Manager read-only & form preservation:** WHEN a `MANAGER` views `/admin/schedules`, `/admin/schedules` shall hide write actions and disable inputs, preserving entered drafts on error.
- **E04-REQ-09 (OKR-2) — Preventive pill & schedule link:** `/work-orders` and `/work-orders/[id]` shall display the **Preventive** pill, `X/Y req done` counter, scheduled date, and source schedule link to `/admin/schedules` for `ADMIN`/`MANAGER`.
- **E04-REQ-10 (OKR-2) — Checklist **Complete** gate & `409`:** `/work-orders/[id]` shall disable **Complete** while required items remain unchecked and show an inline amber alert on `409 CHECKLIST_INCOMPLETE`.

## Invariants & Boundaries

- Binding invariants: `INV-1` (domain purity), `INV-3` (cookie-only browser auth via BFF), `INV-9` (manual run shares `RunPreventiveGenerationUseCase`).
- Must not change: Existing `/admin/users` strict `ADMIN`-only guard; existing `SlaPill` colors (amber/red stay reserved for SLA urgency; **Preventive** uses `{colors.sla-track-*}`); existing `WorkOrder` checklist persistence (`E02`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E04-REQ-07 / 07a | `POST /maintenance/schedules` as `ADMIN` on active vs `RETIRED` asset; `DELETE` existing | Active creates (`201`), retired returns `409 ASSET_RETIRED`, delete sets `active = false` | API e2e test |
| E04-REQ-08 / 08c | Visit `/admin/schedules` as `ADMIN`, `MANAGER`, `TECHNICIAN`, `REQUESTER` | `ADMIN` edits, `MANAGER` read-only, others see `403 ForbiddenNotice`; no nav item for non-admins/managers | Manual / UI check |
| E04-REQ-08a / 08b | Create schedule with checklist via `Sheet`; click **Generate due now** twice | First banner shows created > 0; second shows `Created 0 · Skipped N existing` | Manual / UI check |
| E04-REQ-09 | View preventive work order on `/work-orders` and `/work-orders/[id]` | Renders **Preventive** pill, `X/Y req done` counter, scheduled date, and role-gated link | Manual / UI check |
| E04-REQ-10 | Open preventive WO with unchecked required item; submit stale `complete` | **Complete** disabled with plain count hint; `409 CHECKLIST_INCOMPLETE` shows amber alert preserving notes | API e2e + UI check |

Verify: Confirm `/admin/schedules` CRUD, soft delete, `409 ASSET_RETIRED`, double **Generate due now** idempotency, RBAC gates (`ADMIN`/`MANAGER`/`403`), **Preventive** pill & progress counter, and `check:web-storage` exits `0`.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/epic-preventive-maintenance-schedules.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md (AD-10, AD-11)
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/EXPERIENCE.md#screens-and-ia
- design — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/schedules-desktop-and-sheet.html
- design — _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/preventive-work-order-checklist.html

## Notes

- Keep `44px` minimum touch targets on mobile buttons and checklist rows (`EXPERIENCE.md#microcopy-and-accessibility`).
- Reuse `ScheduleCalculator` lead-time helper formula (`nextDueDate - leadTimeDays`) in the `Sheet` preview.
