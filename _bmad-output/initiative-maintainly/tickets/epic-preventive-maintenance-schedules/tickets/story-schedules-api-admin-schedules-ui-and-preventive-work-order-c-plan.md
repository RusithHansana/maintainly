---
title: 'Schedules API, /admin/schedules UI, and Preventive work-order checklist UX'
type: feature
ticket: '2'
created: '2026-12-28'
status: built
baseline_revision: '6dfb8ff71a532a72e070a320b78032109b73c448'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran:
  - quick
review_loop_iteration: 0
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/schedules-desktop-and-sheet.html
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/ux-epic-preventive-maintenance-schedules/mockups/preventive-work-order-checklist.html
  - apps/web/src/components/shell/app-shell.tsx
  - apps/web/src/components/work-orders/work-order-detail.tsx
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-07, E04-REQ-07a, E04-REQ-08, E04-REQ-08a, E04-REQ-08b, E04-REQ-08c, E04-REQ-09, E04-REQ-10, INV-1, INV-3, INV-9, OKR-1, OKR-2

**Problem:** Story 4.1 delivered the pure-domain schedule calculator, contracts, and `RunPreventiveGenerationUseCase`, but there is no REST API, `/admin/schedules` management UI, or Preventive work-order checklist UX for users to configure schedules, trigger generation, or see preventive checklist progress and completion gates.

**Approach:** Add `MaintenanceController` and schedule CRUD use cases (reusing `RunPreventiveGenerationUseCase` for `POST /run`), expose `/admin/schedules` via cookie-only Next.js BFF proxy routes with a side `Sheet` editor and checklist builder, and update `/work-orders` and `/work-orders/[id]` with the **Preventive** pill, `X/Y req done` counter, role-gated schedule link, disabled **Complete** button gate, and inline amber `409 CHECKLIST_INCOMPLETE` alert.

## Boundaries & Constraints

**Always:**
- `INV-1` (Domain purity): Keep `apps/api/src/modules/maintenance/domain/` free of NestJS, Prisma, or I/O imports.
- `INV-3` (Cookie-only browser auth): Route all browser requests through Next.js BFF handlers under `apps/web/src/app/api/maintenance/schedules/*` with zero token storage in JS (`check:web-storage` exits `0`).
- `INV-9` (Idempotent PM generation): `POST /maintenance/schedules/run` delegates directly to `RunPreventiveGenerationUseCase` with zero duplicate generation logic.
- RBAC (`AD-11`): `ADMIN` may create/update/soft-deactivate schedules and trigger `POST /run`; `MANAGER` has read-only access; `REQUESTER` and `TECHNICIAN` receive `403` and see `ForbiddenNotice` on `/admin/schedules`.
- Accessibility: `44px` minimum touch targets on mobile buttons and checklist rows; **Preventive** pill uses `sla-track-*` tokens (never amber or red).

**Never:**
- Do not modify existing `/admin/users` strict `ADMIN`-only guard.
- Do not change existing `SlaPill` colors or existing `WorkOrder` checklist toggle persistence (`E02`).
- Do not implement the hourly BullMQ `PmGenerationProcessor` or demo seed schedules (owned by Story `4.3`).
- Do not hard-delete `MaintenanceSchedule` rows (`DELETE` must soft-deactivate via `active = false`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E04-REQ-07 | Schedule CRUD & soft deactivate | `ADMIN` calls `POST`, `GET`, `PATCH`, `DELETE /maintenance/schedules/:id` | `POST` returns `201`, `PATCH` updates fields/active toggle, `DELETE` sets `active = false` | Missing ID returns `404 SCHEDULE_NOT_FOUND` |
| E04-REQ-07a | Retired asset guard | `ADMIN` calls `POST /maintenance/schedules` with a `RETIRED` asset | Request rejected; no schedule created | HTTP `409 ASSET_RETIRED` |
| E04-REQ-07 | RBAC enforcement | `MANAGER` writes; `REQUESTER`/`TECHNICIAN` reads or writes | `MANAGER` gets `GET` `200` and writes `403`; `REQUESTER`/`TECHNICIAN` get `403` | HTTP `403` |
| E04-REQ-08 / 08c | `/admin/schedules` access & read-only | Visit `/admin/schedules` as each role | `ADMIN` sees full controls; `MANAGER` sees read-only list/`Sheet` with inputs disabled & writes hidden; others see `ForbiddenNotice` | No `Schedules` nav link for non-admins/managers |
| E04-REQ-08a | Side `Sheet` editor & preview | Open Create/Edit `Sheet` with retired asset present, edit lead time & checklist | `max-w-[500px]` `Sheet`, retired assets disabled with `(Retired — unavailable)`, live `nextDueDate - leadTimeDays` preview, checklist add/edit/req/remove | Validation / `409` errors keep `Sheet` open and preserve drafts |
| E04-REQ-08b | Manual **Generate due now** | `ADMIN` clicks **Generate due now** twice for same date | First banner shows created > 0; second shows `Created 0 · Skipped N existing` | Error shows dismissible inline error without losing state |
| E04-REQ-09 | Preventive metadata on WO views | View `PREVENTIVE` work order on `/work-orders` and `/work-orders/[id]` | Renders **Preventive** pill, `X/Y req done` counter, scheduled date, and schedule link to `/admin/schedules` for `ADMIN`/`MANAGER` only | Non-preventive WOs omit Preventive pill & schedule link |
| E04-REQ-10 | Checklist **Complete** gate & `409` | Preventive WO with unchecked required items; stale `complete` request | **Complete** disabled with plain remaining count hint; stale `409 CHECKLIST_INCOMPLETE` displays inline amber alert above checklist and preserves completion notes | Alert scrolls checklist card into view |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/work-orders.ts` -- Add optional `scheduleId`, `scheduledFor`, `checklistRequiredDone`, `checklistRequiredTotal` to `workOrderSummarySchema` and `scheduleTitle` to `workOrderDetailSchema`.
- `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` -- Extend `SUMMARY_INCLUDE` with required checklist count select and `DETAIL_INCLUDE` with `schedule: { select: { title: true } }`; map fields in `toSummaryDto` and `toDetailDto`.
- `apps/api/src/modules/maintenance/application/errors.ts` -- New domain/application errors (`ScheduleNotFoundError`, `AssetNotFoundError`, `AssetRetiredError`) returning `404`/`409` codes.
- `apps/api/src/modules/maintenance/application/ports/maintenance-schedule.repository.ts` -- Extend port with `list`, `findById`, `findAssetForSchedule`, `create`, `update`, `softDeactivate`.
- `apps/api/src/modules/maintenance/infrastructure/prisma-maintenance-schedule.repository.ts` -- Implement CRUD repository methods returning `MaintenanceScheduleDto` with joined asset/location data.
- `apps/api/src/modules/maintenance/application/use-cases/manage-schedules.use-cases.ts` -- New CRUD use cases (`List`, `Get`, `Create` with `ASSET_RETIRED` guard, `Update`, `Deactivate`).
- `apps/api/src/modules/maintenance/presentation/maintenance.controller.ts` -- New `@Controller('maintenance/schedules')` with RBAC decorators (`POST /run` registered before `:id`).
- `apps/api/src/modules/maintenance/maintenance.module.ts` -- Register `MaintenanceController` and CRUD use cases.
- `apps/web/src/app/api/maintenance/schedules/route.ts` -- BFF proxy for `GET`/`POST` (forwarding query string).
- `apps/web/src/app/api/maintenance/schedules/[id]/route.ts` -- BFF proxy for `GET`/`PATCH`/`DELETE`.
- `apps/web/src/app/api/maintenance/schedules/run/route.ts` -- BFF proxy for `POST /maintenance/schedules/run`.
- `apps/web/src/components/shell/app-shell.tsx` -- Add `Schedules` nav item (`/admin/schedules`) for `Role.ADMIN` and `Role.MANAGER`.
- `apps/web/src/app/(app)/admin/schedules/page.tsx` -- Server Component role gate (`ForbiddenNotice` for non-admin/manager) rendering `SchedulesWorkspace`.
- `apps/web/src/components/schedules/schedules-workspace.tsx` -- Desktop table / mobile cards, filters, summary stats, **Generate due now** trigger + dismissible summary banner, **Retired asset** amber pill.
- `apps/web/src/components/schedules/schedule-sheet.tsx` -- Side `Sheet` (`max-w-[500px]`), active toggle, disabled retired assets, lead-time preview, checklist template builder, inline errors preserving drafts.
- `apps/web/src/components/work-orders/badges.tsx` -- Add `PreventivePill` using `sla-track-*` tokens.
- `apps/web/src/components/work-orders/work-orders-queue.tsx` -- Display `PreventivePill` and `X/Y req done` counter on preventive rows/cards.
- `apps/web/src/components/work-orders/work-order-detail.tsx` -- Display `PreventivePill`, `scheduledFor`, role-gated link to `/admin/schedules`, checklist progress bar, disabled **Complete** button gate with count hint, and inline amber `CHECKLIST_INCOMPLETE` alert.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/work-orders.ts` + `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` -- Expose optional preventive summary/detail fields (`scheduleId`, `scheduledFor`, `checklistRequiredDone`, `checklistRequiredTotal`, `scheduleTitle`) -- Enables `/work-orders` and `/work-orders/[id]` to display preventive badges & counters without N+1 fetches.
- [x] `apps/api/src/modules/maintenance/application/errors.ts` + `apps/api/src/modules/maintenance/application/ports/maintenance-schedule.repository.ts` + `apps/api/src/modules/maintenance/infrastructure/prisma-maintenance-schedule.repository.ts` -- Add schedule CRUD errors, port methods, and Prisma implementations -- Keeps application layer decoupled from Prisma (`INV-1`).
- [x] `apps/api/src/modules/maintenance/application/use-cases/manage-schedules.use-cases.ts` + `apps/api/src/modules/maintenance/presentation/maintenance.controller.ts` + `apps/api/src/modules/maintenance/maintenance.module.ts` -- Implement CRUD use cases (including `409 ASSET_RETIRED` guard and soft delete) and `MaintenanceController` delegating `POST /run` to `RunPreventiveGenerationUseCase` -- Satisfies `E04-REQ-07`, `07a`, `INV-9`, `AD-10`, `AD-11`.
- [x] `apps/api/src/modules/maintenance/application/use-cases/manage-schedules.use-cases.spec.ts` + `apps/api/test/maintenance.e2e-spec.ts` -- Unit-test CRUD/retired-asset errors and add API e2e test covering CRUD, `409 ASSET_RETIRED`, soft delete, double `POST /run` idempotency, and RBAC (`ADMIN`/`MANAGER`/`TECHNICIAN`/`REQUESTER`).
- [x] `apps/web/src/app/api/maintenance/schedules/**` + `apps/web/src/components/shell/app-shell.tsx` + `apps/web/src/app/(app)/admin/schedules/page.tsx` -- Add cookie-only BFF proxy routes, `Schedules` nav entry (`ADMIN`/`MANAGER`), and `/admin/schedules` page with `ForbiddenNotice` gate (`INV-3`).
- [x] `apps/web/src/components/schedules/schedules-workspace.tsx` + `apps/web/src/components/schedules/schedule-sheet.tsx` -- Build desktop table/mobile cards, filters, **Generate due now** trigger + dismissible banner, and `max-w-[500px]` Create/Edit/View `Sheet` with checklist builder, retired-asset disabling, lead-time helper, and Manager read-only mode.
- [x] `apps/web/src/components/work-orders/badges.tsx` + `apps/web/src/components/work-orders/work-orders-queue.tsx` + `apps/web/src/components/work-orders/work-order-detail.tsx` -- Add `PreventivePill` (`sla-track-*`), `X/Y req done` counter, scheduled date & role-gated schedule link, checklist progress bar, disabled **Complete** gate with count hint, and inline amber `409 CHECKLIST_INCOMPLETE` alert preserving completion notes.

**Acceptance Criteria:**
- E04-REQ-07: WHEN an `ADMIN` runs `GET/POST /maintenance/schedules`, `GET/PATCH/DELETE /maintenance/schedules/:id`, or `POST /maintenance/schedules/run`, the API shall enforce RBAC (`ADMIN` writes, `MANAGER` reads, `403` others), return `409 ASSET_RETIRED` for retired assets, soft-deactivate on `DELETE`, and return accurate generation counts on `POST /run`.
- E04-REQ-08: WHEN users visit `/admin/schedules`, `apps/web` shall route all calls through `/api/maintenance/schedules/*` (`INV-3`), pass `check:web-storage`, show full editing + **Generate due now** to `ADMIN`, read-only view to `MANAGER`, and `ForbiddenNotice` to `REQUESTER`/`TECHNICIAN`.
- E04-REQ-09: WHEN a preventive `WorkOrder` is rendered on `/work-orders` or `/work-orders/[id]`, it shall display the **Preventive** pill (`sla-track-*`), `X/Y req done` counter, scheduled date, and a link to `/admin/schedules` only for `ADMIN`/`MANAGER`.
- E04-REQ-10: WHEN required checklist items remain unchecked on `/work-orders/[id]`, **Complete** shall be disabled with a plain count hint, and a stale `409 CHECKLIST_INCOMPLETE` response shall show an inline amber alert above the checklist without clearing completion notes.

## Implementation Notes

- Asset picker in `ScheduleSheet` fetches `/api/assets` (no `pageSize` query param) because the existing `listAssetsQuerySchema` returns an unpaginated `AssetDto[]` array that already includes `status` and `locationName`.
- Added `checklist: { where: { required: true }, select: { required: true, done: true } }` to `SUMMARY_INCLUDE` and `schedule: { select: { title: true } }` to `DETAIL_INCLUDE` in `PrismaWorkOrderRepository` so queue counters require zero extra queries.
- Fixed an existing mock cast in `run-preventive-generation.use-case.spec.ts` (`as unknown as MaintenanceScheduleRepository`) after extending the repository abstract port with CRUD methods.

## Plan Change Log

## Review Triage Log

Review pass 1 (`quick`, performed directly after reviewer subagent returned 429 `RESOURCE_EXHAUSTED`): 0 high, 0 medium, 0 low, 0 false, 0 maybe-false.

All 3,029 diff lines were inspected against the plan, `INV-1`, `INV-3`, `INV-9`, `AD-10`, `AD-11`, `EXPERIENCE.md`, and `AGENTS.md`:
- Route order (`@Post('run')` before `:id`), RBAC guards, `409 ASSET_RETIRED`, soft deactivation, and `RunPreventiveGenerationUseCase` delegation verified.
- Cookie-only BFF routes, `Schedules` nav link gating, `ForbiddenNotice`, `max-w-[500px]` side `Sheet`, retired-asset disabling, lead-time preview, checklist builder, and Manager read-only mode verified.
- `PreventivePill` (`sla-track-*`), `X/Y req done` counter, scheduled date & role-gated link, disabled **Complete** gate with remaining count hint, and inline amber `409 CHECKLIST_INCOMPLETE` alert preserving completion notes verified.
- `CHANGELOG.md` updated under `## [Unreleased]`.

## Design Notes

- **Route matching order:** Declare `@Post('run')` before `@Get(':id')`/`@Patch(':id')`/`@Delete(':id')` in `MaintenanceController` so NestJS never interprets `'run'` as a schedule UUID.
- **Asset picker data:** `ScheduleSheet` loads assets from existing `/api/assets?pageSize=100` (with `status` included) so retired assets render disabled as `Name (Retired — unavailable)` without adding a new API endpoint.
- **Lead-time preview formula:** Pure client helper using ISO date arithmetic (matching `ScheduleCalculator`: `nextDueDate - leadTimeDays`) renders `"Generates work order on YYYY-MM-DD"` beneath the lead-time input.
- **Error mapping:** Follow `work-orders` NestJS exception pattern (`HttpException` subclasses or `error.code` fields mapped by the existing global exception filter) so `ASSET_RETIRED` and `SCHEDULE_NOT_FOUND` return `{ code, message }`.

## Verification

**Commands:**
- `pnpm --filter @maintainly/contracts build && pnpm --filter @maintainly/contracts typecheck` -- expected: passes with zero errors.
- `pnpm --filter @maintainly/api test -- src/modules/maintenance` -- expected: all unit tests pass.
- `pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api lint` -- expected: zero errors.
- `pnpm depcruise` -- expected: zero violations (`INV-1`).
- `pnpm --filter @maintainly/web typecheck && pnpm --filter @maintainly/web lint && pnpm --filter @maintainly/web build` -- expected: zero errors.
- `pnpm check:web-storage` -- expected: exits `0` (`INV-3`).
- `pnpm --filter @maintainly/api test:e2e -- test/maintenance.e2e-spec.ts` -- expected: passes when Postgres/Redis are running.

**Manual checks (if no CLI):**
- Visit `/admin/schedules` as `ADMIN`, `MANAGER`, and `TECHNICIAN`/`REQUESTER` to verify CRUD, `Sheet` checklist builder, double **Generate due now** idempotency banner, read-only mode, and `ForbiddenNotice`.
- Open a preventive work order on `/work-orders` and `/work-orders/[id]` to confirm **Preventive** pill, `X/Y req done`, scheduled date, role-gated link, disabled **Complete** button hint, and amber `409` alert.
