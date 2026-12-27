---
title: 'Pure-domain BusinessCalendar, async SlaClockPort wiring, and SLA seed defaults'
type: feature
ticket: '1'
created: '2026-12-27'
status: built
baseline_revision: '1801f4bc9cde5f0d7270a951cba0368929a219e9'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md
  - _bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar/contract.yaml
  - apps/api/prisma/schema.prisma
  - apps/api/prisma/seed.ts
  - packages/contracts/src/enums.ts
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-01, E03-REQ-01a, E03-REQ-01b, E03-REQ-02, E03-REQ-03, E03-REQ-03a, E03-REQ-04, E03-REQ-04a, E03-REQ-05, INV-1, INV-2, INV-7, OKR-1, OKR-2, OKR-3

**Problem:** Work orders currently rely on a synchronous 24x7 `FallbackSlaClockAdapter` that ignores `SlaPolicy` and `BusinessCalendarSetting` rows, `RejectWorkOrderUseCase` drops shifted resolution due dates and paused working minutes, `packages/contracts` lacks shared SLA schemas and `SlaStatus`, and `prisma/seed.ts` does not seed the default calendar or priority policies.

**Approach:** Implement a pure-domain `BusinessCalendar` using `luxon` and explicit `Date` inputs, add shared SLA enums/schemas in `packages/contracts`, convert `SlaClockPort` to async and bind `DatabaseSlaClockAdapter` via `SlaModule` (persisting full clock state on hold/resume/reject without mutating snapshots on triage), and add idempotent SLA seed defaults.

## Boundaries & Constraints

**Always:**
- `INV-1` (domain purity): `apps/api/src/modules/sla/domain/` imports only `luxon` and zero-dependency `@maintainly/contracts/enums`; `depcruise` reports `0` illegal imports.
- `INV-2` (deterministic time): `BusinessCalendar` takes explicit `Date` arguments and never calls `Date.now()` or `new Date()` with no arguments.
- `INV-7` (SLA snapshot isolation): `WorkOrder` snapshots `SlaPolicy` targets and `BusinessCalendarSetting` strictly at creation; triage priority updates/reassignments in `AssignWorkOrderUseCase` leave SLA snapshot columns untouched.
- `RejectWorkOrderUseCase` persists `resolvedAt: null`, `pausedWorkingMinutes`, and shifted `resolutionDueAt` in the same atomic `updateWithHistory` transaction.

**Never:**
- Do not modify `apps/api/prisma/schema.prisma` (zero migrations required).
- Do not alter existing `WorkOrder` state-machine authorization or optimistic concurrency behavior (`E02`).
- Do not implement `/sla/policies` or `/sla/calendar` REST endpoints, `/admin/sla` UI, BFF routes, `SlaPill` badge refactor, or triage helper text (deferred to Story 3.2, ref `3.2`).
- Do not implement the BullMQ 1-minute SLA alert monitor or `sla.at-risk`/`sla.breached` emission job (deferred to Story 3.3, ref `3.3`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E03-REQ-01 | Weekend rollover (`addWorkingMinutes`) | Fri 16:30 + 60m (`Mon–Fri 08:00–17:00`, `BUSINESS_HOURS`) | Returns Mon `08:30` in calendar timezone | No error expected |
| E03-REQ-01 | 24x7 mode (`ALWAYS_ON`) | Any start + `minutes` | Returns `start + minutes * 60_000` ms | No error expected |
| E03-REQ-01a | Non-positive interval (`workingMinutesBetween`) | `end <= start` (equal or reversed) | Returns `0` | Guard returns `0` |
| E03-REQ-01b | DST spring-forward / fall-back | `BUSINESS_HOURS` span crossing DST change in IANA zone | Exact working minutes in local zone; no off-by-60m drift | No error expected |
| E03-REQ-02 | Extended `SlaSnapshotDto` parse | Snapshot with optional server-computed status fields | Parses cleanly with `SlaStatus`, `sla.ts` schemas, and extended snapshot | Zod validation on invalid values |
| E03-REQ-03 | Work order creation snapshot | `POST /work-orders` with `HIGH` policy set to `BUSINESS_HOURS` | Persists `slaCalendar`, targets, threshold, and due dates from active policy & calendar | Throws if policy/calendar missing |
| E03-REQ-03a | Triage priority change | `POST /work-orders/:id/assign` changes `MEDIUM -> HIGH` | `responseDueAt`, `resolutionDueAt`, targets, and `slaCalendar` stay unchanged | No error expected |
| E03-REQ-04 | Start & Hold transitions | Tech starts (`respondedAt`), holds (`holdStartedAt`) | Persists `respondedAt` (once) and `holdStartedAt` via async `SlaClockPort` | No error expected |
| E03-REQ-04a | Resume from hold & Reject from completed | Hold 90 working min then resume; complete then reject 45 working min later | `pausedWorkingMinutes` increments (+90, +45) and `resolutionDueAt` shifts forward in the same transaction (`resolvedAt: null` on reject) | Guard leaves snapshot unchanged if `holdStartedAt`/`resolvedAt` is null |
| E03-REQ-05 | Idempotent seed | Run `prisma/seed.ts` twice | Exactly 1 `BusinessCalendarSetting` (`id = 1`, `UTC`, Mon–Fri `08:00–17:00`) and 4 `SlaPolicy` rows | No duplicate-key error |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/enums.ts` -- Add plain `SlaStatus` enum (`ON_TRACK`, `AT_RISK`, `BREACHED`, `ON_HOLD`, `MET`, `CANCELLED`).
- `packages/contracts/src/sla.ts` -- New file exporting `slaStatusSchema`, `slaPolicySchema`, `updateSlaPolicyRequestSchema`, `businessCalendarSettingSchema`, `updateBusinessCalendarRequestSchema`, `slaAtRiskEventSchema`, `slaBreachedEventSchema`, and inferred DTO/payload types.
- `packages/contracts/src/work-orders.ts` -- Extend `slaSnapshotDtoSchema` with optional transition fields: `status`, `responseStatus`, `remainingWorkingMinutes`, `responseAtRiskAt`, `resolutionAtRiskAt`.
- `packages/contracts/src/index.ts` -- Re-export `./sla`.
- `apps/api/package.json` -- Add `luxon` dependency and `@types/luxon` devDependency.
- `apps/api/src/modules/sla/domain/business-calendar.ts` -- Pure-domain `BusinessCalendar` (`addWorkingMinutes`, `workingMinutesBetween`, `evaluateStatus`) and `BusinessCalendarConfig` / `SlaEvaluation` types.
- `apps/api/src/modules/sla/domain/business-calendar.spec.ts` -- Unit tests covering `ALWAYS_ON`, nights, weekends, DST spring/fall transitions, non-positive intervals, and `evaluateStatus` thresholds (`>= 85%` coverage).
- `apps/api/src/modules/sla/application/ports/sla-config.repository.ts` -- Abstract port for loading `SlaPolicyRecord` by priority and singleton `BusinessCalendarRecord` (`id = 1`).
- `apps/api/src/modules/sla/infrastructure/prisma-sla-config.repository.ts` -- Prisma implementation of `SlaConfigRepository`.
- `apps/api/src/modules/sla/infrastructure/database-sla-clock.adapter.ts` -- Async `SlaClockPort` adapter delegating math to `BusinessCalendar`.
- `apps/api/src/modules/sla/sla.module.ts` -- NestJS module providing `SlaConfigRepository` and `{ provide: SlaClockPort, useClass: DatabaseSlaClockAdapter }`, exporting `SlaClockPort` and `SlaConfigRepository`.
- `apps/api/src/modules/work-orders/application/sla-clock.port.ts` -- Convert all 6 abstract methods to return `Promise<SlaSnapshot>`.
- `apps/api/src/modules/work-orders/infrastructure/fallback-sla-clock.adapter.ts` -- Update methods to `async` returning `Promise<SlaSnapshot>` so the fallback class and its spec stay valid.
- `apps/api/src/modules/work-orders/infrastructure/fallback-sla-clock.adapter.spec.ts` -- Await async `computeInitialSnapshot`.
- `apps/api/src/modules/work-orders/application/use-cases/create-work-order.use-case.ts` -- `await this.slaClock.computeInitialSnapshot(...)`.
- `apps/api/src/modules/work-orders/application/use-cases/start-work-order.use-case.ts` -- `await this.slaClock.onStarted(...)`.
- `apps/api/src/modules/work-orders/application/use-cases/hold-work-order.use-case.ts` -- `await this.slaClock.onHeld(...)`.
- `apps/api/src/modules/work-orders/application/use-cases/resume-work-order.use-case.ts` -- `await this.slaClock.onResumed(...)`.
- `apps/api/src/modules/work-orders/application/use-cases/complete-work-order.use-case.ts` -- `await this.slaClock.onCompleted(...)`.
- `apps/api/src/modules/work-orders/application/use-cases/reject-work-order.use-case.ts` -- `await this.slaClock.onRejected(...)` and persist `resolvedAt`, `pausedWorkingMinutes`, and `resolutionDueAt` in `updateWithHistory`.
- `apps/api/src/modules/work-orders/work-orders.module.ts` -- Import `SlaModule` and remove `FallbackSlaClockAdapter` provider binding (keep `WorkOrdersModule` free of `sla/infrastructure/` imports).
- `apps/api/src/modules/work-orders/application/use-cases/work-orders.use-cases.spec.ts` -- Update `SlaClockPort` fake to async and assert reject persists `resolvedAt`, `pausedWorkingMinutes`, and shifted `resolutionDueAt`.
- `apps/api/src/app.module.ts` -- Import `SlaModule`.
- `apps/api/prisma/seed.ts` -- Upsert singleton `BusinessCalendarSetting` (`id = 1`) and all 4 `SlaPolicy` rows (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`).
- `apps/api/test/work-orders.e2e-spec.ts` -- Add e2e coverage verifying creation snapshot from active `SlaPolicy`/`BusinessCalendarSetting`, triage priority immutability, hold/resume shift, and complete/reject shift.
- `CHANGELOG.md` -- Record observable change under `## [Unreleased]`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/package.json` -- Install `luxon` and `@types/luxon` via `pnpm --filter @maintainly/api add luxon` and `add -D @types/luxon` -- Provides IANA timezone math allowed in `domain/` by `.dependency-cruiser.cjs`.
- [x] `packages/contracts/src/enums.ts`, `packages/contracts/src/sla.ts`, `packages/contracts/src/work-orders.ts`, `packages/contracts/src/index.ts` -- Add `SlaStatus` enum, `sla.ts` Zod schemas/types, optional server-computed fields on `slaSnapshotDtoSchema`, and re-export `./sla` -- Establishes shared SLA contract types (`E03-REQ-02`).
- [x] `apps/api/src/modules/sla/domain/business-calendar.ts` -- Implement pure-domain `BusinessCalendar` with `addWorkingMinutes`, `workingMinutesBetween`, and `evaluateStatus` -- Pure Luxon working-hours engine (`E03-REQ-01`, `INV-1`, `INV-2`).
- [x] `apps/api/src/modules/sla/application/ports/sla-config.repository.ts`, `apps/api/src/modules/sla/infrastructure/prisma-sla-config.repository.ts`, `apps/api/src/modules/sla/infrastructure/database-sla-clock.adapter.ts`, `apps/api/src/modules/sla/sla.module.ts` -- Create `SlaConfigRepository`, `PrismaSlaConfigRepository`, async `DatabaseSlaClockAdapter`, and `SlaModule` exporting `SlaClockPort` -- Connects `work-orders` to DB-backed SLA config without circular module imports (`AD-18`).
- [x] `apps/api/src/modules/work-orders/application/sla-clock.port.ts`, `apps/api/src/modules/work-orders/infrastructure/fallback-sla-clock.adapter.ts`, `apps/api/src/modules/work-orders/work-orders.module.ts`, `apps/api/src/app.module.ts` -- Convert `SlaClockPort` to async `Promise<SlaSnapshot>`, update `FallbackSlaClockAdapter`, import `SlaModule` in `WorkOrdersModule` and `AppModule` -- Wires real SLA clock adapter (`E03-REQ-03`).
- [x] `apps/api/src/modules/work-orders/application/use-cases/*.use-case.ts` -- Await all 6 `SlaClockPort` calls in `create`, `start`, `hold`, `resume`, `complete`, and `reject`; in `RejectWorkOrderUseCase`, persist `resolvedAt`, `pausedWorkingMinutes`, and `resolutionDueAt` atomically -- Fixes rejection due-date shifting (`E03-REQ-04`, `E03-REQ-04a`).
- [x] `apps/api/prisma/seed.ts` -- Upsert singleton `BusinessCalendarSetting` (`id = 1`, `UTC`, `[1,2,3,4,5]`, `480..1020`) and all 4 `SlaPolicy` rows -- Idempotent SLA seed defaults (`E03-REQ-05`, `OKR-1`).
- [x] `apps/api/src/modules/sla/domain/business-calendar.spec.ts`, `apps/api/src/modules/work-orders/infrastructure/fallback-sla-clock.adapter.spec.ts`, `apps/api/src/modules/work-orders/application/use-cases/work-orders.use-cases.spec.ts`, `apps/api/test/work-orders.e2e-spec.ts` -- Unit and e2e tests covering every I/O Matrix row including DST transitions, non-positive intervals, reject atomic persistence, creation snapshot, and triage immutability -- Verifies `>= 85%` domain coverage (`OKR-2`, `OKR-3`).
- [x] `CHANGELOG.md` -- Add concise bullet under `## [Unreleased]` (`Added` / `Changed`) referencing Story 3.1.

**Acceptance Criteria:**
- E03-REQ-01: WHEN `BusinessCalendar` computes `addWorkingMinutes`, `workingMinutesBetween`, or `evaluateStatus`, the `sla` domain layer shall import only `luxon` and `@maintainly/contracts/enums` and read time only from explicit `Date` arguments (`INV-1`, `INV-2`, `OKR-3`).
- E03-REQ-02: WHEN `@maintainly/contracts` is built and typechecked, it shall export `SlaStatus`, `sla.ts` Zod schemas, and the extended `slaSnapshotDtoSchema` with optional server-computed status fields.
- E03-REQ-03: WHEN a work order is created, `DatabaseSlaClockAdapter` shall load the active `SlaPolicy` and `BusinessCalendarSetting` (`id = 1`) and persist the creation-time SLA snapshot, leaving it unchanged on subsequent assign/priority updates (`INV-7`).
- E03-REQ-04: WHEN a work order transitions through start, hold, resume, complete, and reject, `work-orders` shall persist clock updates via async `SlaClockPort`, including `resolvedAt: null`, `pausedWorkingMinutes`, and shifted `resolutionDueAt` atomically on reject.
- E03-REQ-05: WHEN `prisma/seed.ts` runs twice, the database shall contain exactly 1 `BusinessCalendarSetting` (`id = 1`) and 4 `SlaPolicy` rows.

## Implementation Notes

## Plan Change Log

## Review Triage Log

Verdict counts: high=0, medium=1, low=3, false=0, maybe-false=0

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `apps/api/src/modules/sla/domain/business-calendar.ts` — missing `timeZone` / ISO weekday / minute bounds validation in constructor | `medium` | `patch` | Confirmed: invalid `timeZone` or out-of-range `workingDays` (`[0]`/`[8]`) causes infinite loop in `addWorkingMinutes`/`subtractWorkingMinutes` because `workingDaySet.has(NaN)` is always `false`. |
| `packages/contracts/src/sla.ts` — `businessCalendarFields.timeZone` only checks non-empty string, not valid IANA zone | `low` | `defer` | Confirmed against `arch-epic-sla-engine-business-calendar.md` line 108; line 127 assigns `IANAZone.isValidZone` validation to `PUT /sla/calendar` in Story 3.2. |
| `apps/api/src/modules/work-orders/infrastructure/fallback-sla-clock.adapter.ts` — `onRejected` uses `Math.round` and raw `pausedMs` vs `Math.floor` + integer minutes | `low` | `patch` | Confirmed: diverges from `DatabaseSlaClockAdapter.onRejected` / `BusinessCalendar.workingMinutesBetween`; easy direct alignment even though fallback adapter is no longer bound in `WorkOrdersModule`. |
| `apps/api/src/modules/sla/domain/business-calendar.spec.ts` — DST test omits `addWorkingMinutes` / `subtractWorkingMinutes` across fall-back transition | `low` | `patch` | Confirmed: lines 1128–1149 test `workingMinutesBetween` for spring/fall and `addWorkingMinutes` for spring-forward only. |

## Design Notes

- **Avoiding circular NestJS module DI (`AD-18`):** `SlaModule` imports only `SharedModule` (for `PrismaService`). It provides and exports `SlaClockPort` bound to `DatabaseSlaClockAdapter`. `WorkOrdersModule` imports `SlaModule` and does not import `sla/infrastructure/*`. This keeps `.dependency-cruiser.cjs`'s `no-circular` and `no-cross-module-internals` rules green.
- **Optional transition fields on `slaSnapshotDtoSchema`:** `status`, `responseStatus`, `remainingWorkingMinutes`, `responseAtRiskAt`, and `resolutionAtRiskAt` are marked `.optional()` in Story 3.1 so Story 3.2 (`SlaPill` fallback to `Pending` when absent and populating them in API DTOs) lands cleanly without pulling Story 3.2 scope into Story 3.1.
- **`evaluateStatus` threshold timestamps:** Compute `responseAtRiskAt` / `resolutionAtRiskAt` via a pure `subtractWorkingMinutes` helper from `responseDueAt` / `resolutionDueAt` (or target buffer minutes `targetMinutes - Math.floor(targetMinutes * atRiskThresholdPercent / 100)`), ensuring consistent `atRiskAt` timestamps even after holds/rejections shift `resolutionDueAt`.
- **Seed defaults (matching `arch-epic-sla-engine-business-calendar.md`):**
  - `BusinessCalendarSetting` (`id = 1`): `workingDays: [1, 2, 3, 4, 5]`, `startMinute: 480`, `endMinute: 1020`, `timeZone: 'UTC'`
  - `CRITICAL`: `60` / `240` / `ALWAYS_ON` / `80`
  - `HIGH`: `240` / `1440` / `BUSINESS_HOURS` / `80`
  - `MEDIUM`: `480` / `2880` / `BUSINESS_HOURS` / `80`
  - `LOW`: `1440` / `7200` / `BUSINESS_HOURS` / `80`

## Verification

**Commands:**
- `pnpm --filter @maintainly/contracts build && pnpm --filter @maintainly/contracts typecheck` -- expected: exit 0
- `pnpm depcruise` -- expected: 0 illegal imports / 0 errors
- `pnpm --filter @maintainly/api test -- src/modules/sla/domain/business-calendar.spec.ts --coverage --collectCoverageFrom='src/modules/sla/domain/**/*.ts'` -- expected: all pass, `>= 85%` coverage
- `pnpm --filter @maintainly/api test -- src/modules/work-orders/` -- expected: all pass
- `pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api build && pnpm --filter @maintainly/api lint` -- expected: exit 0
- `pnpm db:seed && pnpm db:seed` -- expected: idempotent exit 0 (when DB is running)
- `pnpm --filter @maintainly/api test:e2e -- test/work-orders.e2e-spec.ts` -- expected: all pass (when DB/infra is running)
