---
title: 'SLA settings API, /admin/sla UI, and server-computed SLA badges'
type: feature
ticket: '2'
created: '2026-12-27'
status: built
baseline_revision: 'fad77895bae4d39711e97556ae6ec7b4fec87924'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/ux-epic-sla-engine-business-calendar/mockups/sla-epic-mockup.html
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-06, E03-REQ-06a, E03-REQ-06b, E03-REQ-07, E03-REQ-07a, E03-REQ-08, E03-REQ-08a, E03-REQ-09, E03-REQ-10, INV-1, INV-3, INV-7, OKR-2

**Problem:** Admins and Managers have no API or UI to view and update `SlaPolicy` and `BusinessCalendarSetting` rows, `WorkOrder` API responses omit server-computed SLA status fields (forcing `apps/web` to guess urgency with browser wall-clock math), `/work-orders/[id]` only displays two raw due dates, and the Assign/Triage dialog lacks the snapshot-isolation notice.

**Approach:** Add RBAC-protected `/sla/policies` and `/sla/calendar` endpoints in `sla`, enrich `SlaSnapshotDto` server-side via `BusinessCalendar.evaluateStatus` in `PrismaWorkOrderRepository` (plus optional alert-sent timestamps), proxy via `/api/sla/*` BFF routes, move the strict `ADMIN` guard from `/admin/layout.tsx` to `/admin/users/layout.tsx`, build `/admin/sla`, and update `SlaPill`, the **SLA Clocks** card, navigation, and triage helper text.

## Boundaries & Constraints

**Always:**
- `INV-1` (domain purity): `apps/api/src/modules/sla/domain/` imports only `luxon` and zero-dependency `@maintainly/contracts/enums`; `depcruise` reports `0` errors.
- `INV-3` (cookie-only browser auth): `/admin/sla` talks only to `/api/sla/*` BFF routes backed by `httpOnly` cookies via `proxyToApi`.
- `INV-7` (SLA snapshot isolation): Updating `SlaPolicy` or `BusinessCalendarSetting` never mutates existing `WorkOrder` SLA snapshot columns (`AD-16`).
- Preserve the existing `/admin/users` `ADMIN`-only guard by moving it from `apps/web/src/app/(app)/admin/layout.tsx` into `apps/web/src/app/(app)/admin/users/layout.tsx`.
- Keep all mobile buttons, day toggles, and save actions on `/admin/sla` at least `44px` (`h-11` / `min-h-[44px]`) tall and pair every SLA pill color with explicit text.
- Mobile bottom nav stays at most 5 items for `ADMIN` (`Dashboard`, `Work orders`, `Assets`, `Users`, `SLA`).

**Never:**
- Do not modify `apps/api/prisma/schema.prisma`, `apps/web/src/lib/bff/proxy-to-api.ts`, `apps/web/src/lib/bff/api.ts`, or `apps/web/src/app/(app)/admin/users/page.tsx`.
- Do not add holiday calendars or multi-site calendar overrides (`AD-4`).
- Do not add `luxon` to `packages/contracts` or `apps/web`.
- Do not implement the BullMQ 1-minute SLA alert monitor or `sla.at-risk`/`sla.breached` emission job (deferred to Story 3.3, ref `3.3`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E03-REQ-06 | Policy & calendar read RBAC | `GET /sla/policies` & `GET /sla/calendar` as `ADMIN` / `MANAGER` vs `TECHNICIAN` / `REQUESTER` | `200` ordered `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` and singleton calendar for `ADMIN`/`MANAGER` | `403` for `TECHNICIAN`/`REQUESTER` |
| E03-REQ-06 | Policy & calendar write RBAC | `PUT /sla/policies/:priority` & `PUT /sla/calendar` as `ADMIN` vs `MANAGER` | `200` updated row for `ADMIN` | `403` for `MANAGER`/`TECHNICIAN`/`REQUESTER` |
| E03-REQ-06a | Invalid calendar / policy | `timeZone: "Not/Zone"`, `endMinute <= startMinute`, empty `workingDays`, or `resolutionMinutes < responseMinutes` | `400 Bad Request`; persisted row unchanged | `StandardSchemaValidationPipe` / `ValidationError` |
| E03-REQ-06b | Snapshot isolation on update | `ADMIN` updates `HIGH` policy targets or calendar | Existing `HIGH` `WorkOrder` keeps original `responseTargetMinutes`, `resolutionTargetMinutes`, `slaCalendar`, `responseDueAt`, `resolutionDueAt` | No error expected |
| E03-REQ-07 / 07a | `/admin/sla` roles & draft safety | Open `/admin/sla` as `ADMIN`, `MANAGER`, `TECHNICIAN`/`REQUESTER`; submit invalid or failing edit | `ADMIN` edits/saves via `/api/sla/*`; `MANAGER` sees read-only banner, disabled inputs, hidden `Save`; others see `ForbiddenNotice`; errors keep draft edits intact | Inline validation & error banner |
| E03-REQ-08 / 08a | `SlaPill` rendering | `ON_HOLD`, `CANCELLED`, `MET`, `BREACHED`, `AT_RISK`, `ON_TRACK`, `NEW`/`ASSIGNED` response urgency, or missing `sla.status` | Single compact text-paired pill matching server-computed fields; `Pending` neutral fallback if `sla.status` is absent | Never uses browser wall-clock math |
| E03-REQ-09 | Dual SLA Clocks detail card | `/work-orders/[id]` with `pausedWorkingMinutes > 0`, `ON_HOLD`, or `*NotifiedAt` set | Shows **SLA Clocks**, calendar mode chip, `Locked at creation`, Response & Resolution rows, paused duration row, and alert-sent timestamps when present | Conditional rows hidden when empty |
| E03-REQ-10 | Triage priority helper | Open Assign/Triage dialog on `/work-orders/[id]` | Displays *"Changing priority does not reset SLA targets."* beneath priority `<select>` | No error expected |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/work-orders.ts` -- Add optional nullable alert-sent timestamps (`responseAtRiskNotifiedAt`, `responseBreachedNotifiedAt`, `resolutionAtRiskNotifiedAt`, `resolutionBreachedNotifiedAt`) to `slaSnapshotDtoSchema`.
- `apps/api/src/modules/sla/application/ports/sla-config.repository.ts` -- Extend `SlaConfigRepository` with `findAllPolicies()`, `upsertPolicy()`, and `upsertCalendar()`.
- `apps/api/src/modules/sla/infrastructure/prisma-sla-config.repository.ts` -- Implement the new repository methods (`findAllPolicies` ordered `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `upsertPolicy`, `upsertCalendar` on `id = 1`).
- `apps/api/src/modules/sla/application/use-cases/` -- Add focused use cases: `ListSlaPoliciesUseCase`, `UpdateSlaPolicyUseCase`, `GetBusinessCalendarUseCase`, `UpdateBusinessCalendarUseCase` (validates `IANAZone.isValidZone` via Luxon and throws `ValidationError` on invalid zone).
- `apps/api/src/modules/sla/presentation/sla.controller.ts` -- REST controller for `GET /sla/policies`, `PUT /sla/policies/:priority`, `GET /sla/calendar`, `PUT /sla/calendar` with `@Roles()` and `StandardSchemaValidationPipe` schemas.
- `apps/api/src/modules/sla/sla.module.ts` -- Register `SlaController` and the 4 SLA settings use cases.
- `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` -- Inject `SlaConfigRepository` and `Clock`; load calendar once per `list()`/`findDetailById()`/`createWithHistory()`/`updateWithHistory()`; compute `status`, `responseStatus`, `remainingWorkingMinutes`, `responseAtRiskAt`, `resolutionAtRiskAt` via `BusinessCalendar.evaluateStatus` and populate the 4 optional `*NotifiedAt` fields in `toSummaryDto`.
- `apps/api/test/sla.e2e-spec.ts` -- New e2e test suite covering `E03-REQ-06`, `E03-REQ-06a`, `E03-REQ-06b`, and server-computed `sla` fields on work order responses (restoring seeded SLA rows in `afterAll`).
- `apps/web/src/app/api/sla/policies/route.ts` -- `GET` proxy to `/sla/policies` via `proxyToApi`.
- `apps/web/src/app/api/sla/policies/[priority]/route.ts` -- `PUT` proxy to `/sla/policies/${priority}` via `proxyToApi`.
- `apps/web/src/app/api/sla/calendar/route.ts` -- `GET` and `PUT` proxy to `/sla/calendar` via `proxyToApi`.
- `apps/web/src/app/(app)/admin/layout.tsx` -- Remove strict `Role.ADMIN` check (keep `export const instant = false;`).
- `apps/web/src/app/(app)/admin/users/layout.tsx` -- New Server Component layout enforcing `getSessionUser('/admin/users')` and `user.role !== Role.ADMIN -> <ForbiddenNotice />`.
- `apps/web/src/app/(app)/admin/sla/page.tsx` -- Server Component checking `getSessionUser('/admin/sla')`; allows `ADMIN` and `MANAGER`, renders `<ForbiddenNotice />` for others, passes `role` to `<SlaSettingsView />`.
- `apps/web/src/components/sla/sla-settings-view.tsx` -- Client component for Business-Hours Calendar card (`Mon`–`Sun` `44px` toggles, start/end time inputs, IANA timezone select, live monospace summary, `Save Calendar`) and Per-Priority SLA Policies (desktop table + mobile stacked cards, snapshot-isolation notice, `MANAGER` read-only banner with disabled inputs and hidden `Save`, skeleton loading, inline validation and error preservation).
- `apps/web/src/components/shell/app-shell.tsx` -- Add `{ href: '/admin/sla', label: 'SLA', icon: Clock }` to `getNavItems(role)` for `ADMIN` and `MANAGER`.
- `apps/web/src/components/work-orders/badges.tsx` -- Refactor `computeSlaBadge` and `SlaPill` to render strictly from server-computed `sla.status`, `sla.responseStatus`, and `sla.remainingWorkingMinutes` with `Pending` neutral fallback when `sla.status` is absent.
- `apps/web/src/components/work-orders/work-order-detail.tsx` -- Replace the 2-line `SLA Due Dates` block (L1452–1465) with the dual **SLA Clocks** card (`Response` and `Resolution` rows, calendar mode chip, `Locked at creation`, conditional paused minutes row, conditional alert-sent timestamps row), and add *"Changing priority does not reset SLA targets."* under `<select id="assign-priority">` (L1503–1517).
- `apps/web/src/components/work-orders/work-orders-queue.tsx` -- Ensure existing `<SlaPill />` call sites remain compatible.
- `CHANGELOG.md` -- Add concise bullet(s) under `## [Unreleased]` referencing Story 3.2.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/work-orders.ts` -- Add optional nullable `responseAtRiskNotifiedAt`, `responseBreachedNotifiedAt`, `resolutionAtRiskNotifiedAt`, `resolutionBreachedNotifiedAt` to `slaSnapshotDtoSchema` -- Enables **SLA Clocks** alert timestamps without breaking callers (`E03-REQ-09`).
- [x] `apps/api/src/modules/sla/application/ports/sla-config.repository.ts`, `apps/api/src/modules/sla/infrastructure/prisma-sla-config.repository.ts` -- Add `findAllPolicies()`, `upsertPolicy()`, and `upsertCalendar()` -- Provides persistence methods for the settings API (`E03-REQ-06`).
- [x] `apps/api/src/modules/sla/application/use-cases/sla-settings.use-cases.ts`, `apps/api/src/modules/sla/presentation/sla.controller.ts`, `apps/api/src/modules/sla/sla.module.ts` -- Implement `ListSlaPoliciesUseCase`, `UpdateSlaPolicyUseCase`, `GetBusinessCalendarUseCase`, `UpdateBusinessCalendarUseCase` (with `IANAZone.isValidZone` validation throwing `ValidationError`), and `SlaController` (`GET`/`PUT` with `@Roles`) -- Delivers RBAC-protected SLA settings API (`E03-REQ-06`, `E03-REQ-06a`, `E03-REQ-06b`).
- [x] `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` -- Inject `SlaConfigRepository` and `Clock`, load calendar once per query, enrich `sla` DTO with `BusinessCalendar.evaluateStatus(...)` outputs and `*NotifiedAt` fields -- Populates server-computed SLA state on all work order responses (`E03-REQ-08`, `E03-REQ-09`, `AD-17`).
- [x] `apps/web/src/app/api/sla/policies/route.ts`, `apps/web/src/app/api/sla/policies/[priority]/route.ts`, `apps/web/src/app/api/sla/calendar/route.ts` -- Add thin `proxyToApi` BFF route handlers for `GET`/`PUT` -- Preserves cookie-only browser auth (`INV-3`, `E03-REQ-07`).
- [x] `apps/web/src/app/(app)/admin/layout.tsx`, `apps/web/src/app/(app)/admin/users/layout.tsx`, `apps/web/src/components/shell/app-shell.tsx` -- Move strict `Role.ADMIN` check onto `/admin/users/layout.tsx` and add `SLA` (`/admin/sla`) nav item for `ADMIN` and `MANAGER` -- Lets Managers view `/admin/sla` without weakening `/admin/users` (`E03-REQ-07a`).
- [x] `apps/web/src/app/(app)/admin/sla/page.tsx`, `apps/web/src/components/sla/sla-settings-view.tsx` -- Build `/admin/sla` with calendar card, desktop table + mobile stacked policy cards, read-only Manager mode, `ForbiddenNotice` for Requester/Technician, `44px` touch targets, skeletons, inline validation, and draft preservation on error -- Delivers SLA settings UI (`E03-REQ-07`, `E03-REQ-07a`).
- [x] `apps/web/src/components/work-orders/badges.tsx`, `apps/web/src/components/work-orders/work-order-detail.tsx` -- Refactor `SlaPill` to server-computed fields with `Pending` fallback, replace `SLA Due Dates` with dual **SLA Clocks** card, and add triage priority helper text -- Completes work order SLA UI (`E03-REQ-08`, `E03-REQ-08a`, `E03-REQ-09`, `E03-REQ-10`).
- [x] `apps/api/test/sla.e2e-spec.ts` -- Add API e2e tests covering RBAC, invalid calendar/policy `400`, snapshot isolation on policy/calendar edits, and server-computed `sla` fields on work order DTOs -- Verifies `E03-REQ-06`, `06a`, `06b`, and `AD-17` (`OKR-2`).
- [x] `CHANGELOG.md` -- Record Story 3.2 changes under `## [Unreleased]`.

**Acceptance Criteria:**
- E03-REQ-06: WHEN `ADMIN` or `MANAGER` requests `GET /sla/policies` or `GET /sla/calendar`, `sla` shall return `200` with ordered policies and singleton calendar, and WHEN non-`ADMIN` sends `PUT`, `sla` shall return `403`.
- E03-REQ-06a: IF `PUT /sla/calendar` or `PUT /sla/policies/:priority` contains invalid IANA `timeZone`, `endMinute <= startMinute`, empty `workingDays`, or `resolutionMinutes < responseMinutes`, THEN `sla` shall return `400` without mutating persisted rows.
- E03-REQ-06b: WHEN `ADMIN` updates an `SlaPolicy` or `BusinessCalendarSetting`, existing `WorkOrder` rows shall retain their original SLA snapshot columns (`INV-7`).
- E03-REQ-07: WHEN an `ADMIN` edits and saves on `/admin/sla`, all reads/writes shall flow through `/api/sla/*` BFF routes using `httpOnly` cookies (`INV-3`) with `44px` mobile touch targets.
- E03-REQ-07a: WHEN `MANAGER` visits `/admin/sla`, the UI shall display a read-only banner with disabled inputs and hidden `Save` buttons; WHEN `REQUESTER` or `TECHNICIAN` visits `/admin/sla`, it shall render `ForbiddenNotice`; WHEN validation or saving fails, user drafts shall remain intact.
- E03-REQ-08: WHEN `/work-orders` or `/work-orders/[id]` renders a `WorkOrder`, `SlaPill` shall display one compact text-paired badge derived from server-computed `SlaSnapshotDto` fields (`Pending` fallback if `sla.status` is absent).
- E03-REQ-09: WHEN `/work-orders/[id]` renders, the **SLA Clocks** card shall show Response and Resolution clocks, calendar mode chip, `Locked at creation`, paused minutes when `pausedWorkingMinutes > 0` or `ON_HOLD`, and alert-sent timestamps when present.
- E03-REQ-10: WHEN the Assign/Triage dialog opens on `/work-orders/[id]`, *"Changing priority does not reset SLA targets."* shall appear beneath the priority selector.

## Implementation Notes

## Plan Change Log

## Review Triage Log

Verdict counts: high=0, medium=2, low=1, false=0, maybe-false=0

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `apps/web/src/components/sla/sla-settings-view.tsx` — `minuteToTime(1440)` returns `'24:00'`, invalid for native `<input type="time">` | `medium` | `patch` | Confirmed: browsers sanitize `'24:00'` to empty string, triggering `"End time must be after start time."` and disabling Save. Clamped to `1439` (`'23:59'`) in `minuteToTime`. |
| `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` — `loadBusinessCalendar()` runs inside `$transaction` using root `PrismaService` | `medium` | `patch` | Confirmed: held a second DB pool connection while `tx` was open in `createWithHistory` and `updateWithHistory`. Moved `const calendar = await this.loadBusinessCalendar();` before `this.prisma.$transaction(...)`. |
| `apps/web/src/components/sla/sla-settings-view.tsx` — `Calendar` `SelectTrigger` missing `aria-label` (desktop) and `id`/`htmlFor` (mobile) | `low` | `patch` | Confirmed: violated `EXPERIENCE.md` accessibility floor for clear labels on all select inputs. Added `aria-label` on desktop trigger and paired `htmlFor`/`id` on mobile. |

*(Pre-review self-check also removed a duplicate *"Changing priority does not reset SLA targets."* helper line accidentally placed beneath `<select id="assign-tech">` in `work-order-detail.tsx`.)*

## Design Notes

- **Avoiding `luxon` in `packages/contracts` and `apps/web`:** `updateBusinessCalendarRequestSchema` validates non-empty string, day bounds, uniqueness, and `endMinute > startMinute`. Server-side IANA validation (`IANAZone.isValidZone(input.timeZone)`) runs in `UpdateBusinessCalendarUseCase` (throwing `ValidationError` → `400`).
- **No circular module dependency in `PrismaWorkOrderRepository`:** `WorkOrdersModule` already imports `SlaModule`, which exports `SlaConfigRepository`. Importing `BusinessCalendar` from `sla/domain/business-calendar.ts` and `SlaConfigRepository` from `sla/application/ports/sla-config.repository.ts` obeys all `.dependency-cruiser.cjs` rules.
- **Loading calendar once per query:** In `PrismaWorkOrderRepository.list()`, fetch `BusinessCalendarSetting` once before mapping `rows` to avoid N+1 DB reads. If missing (unseeded test DB), leave the 5 computed fields `undefined` so callers gracefully fall back to `Pending` rather than crashing reads.
- **`SlaPill` signature compatibility:** Keep `nowMs?: number` optional on `SlaPill` props (or remove unused usage inside `SlaPill` while leaving props non-breaking for `work-orders-queue.tsx` and `work-order-detail.tsx`).

## Verification

**Commands:**
- `pnpm --filter @maintainly/contracts build && pnpm --filter @maintainly/contracts typecheck` -- expected: exit 0
- `pnpm depcruise` -- expected: 0 errors
- `pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api build && pnpm --filter @maintainly/api lint` -- expected: exit 0
- `pnpm --filter @maintainly/api test -- src/modules/sla/ src/modules/work-orders/` -- expected: all pass
- `pnpm --filter @maintainly/api test:e2e -- test/sla.e2e-spec.ts test/work-orders.e2e-spec.ts` -- expected: all pass (when DB/infra is running)
- `pnpm --filter @maintainly/web typecheck && pnpm --filter @maintainly/web lint && pnpm --filter @maintainly/web build` -- expected: exit 0
- `pnpm check:web-storage` -- expected: exit 0

**Manual checks (if no CLI):**
- Inspect `/admin/sla` as `ADMIN` (edit/save, invalid values keep drafts), `MANAGER` (read-only banner, disabled inputs, hidden `Save`), and `TECHNICIAN`/`REQUESTER` (`ForbiddenNotice`).
- Inspect `SlaPill` on `/work-orders` and **SLA Clocks** card + Assign/Triage helper text on `/work-orders/[id]`.
