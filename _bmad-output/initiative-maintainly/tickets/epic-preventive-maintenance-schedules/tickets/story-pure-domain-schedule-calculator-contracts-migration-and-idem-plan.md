---
title: 'Pure-domain schedule calculator, contracts, migration, and idempotent PM generator'
type: feature
ticket: '1'
created: '2026-12-28'
status: built
baseline_revision: '18be4702a714e5a7d3a56af29ac346cc9055a258'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran:
  - quick
review_loop_iteration: 0
context:
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - apps/api/prisma/schema.prisma
  - apps/api/src/modules/work-orders/domain/work-order.aggregate.ts
  - apps/api/src/modules/work-orders/application/work-order.repository.ts
  - packages/contracts/src/enums.ts
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-01, E04-REQ-01a, E04-REQ-02, E04-REQ-03, E04-REQ-03a, E04-REQ-04, E04-REQ-05, E04-REQ-05a, E04-REQ-05b, INV-1, INV-2, INV-7, INV-9, OKR-2, OKR-3

**Problem:** The `maintenance` module does not exist yet, so recurring preventive maintenance schedules have no shared contracts, pure-domain recurrence math, nullable system-actor status history, or idempotent preventive work-order generation seam.

**Approach:** Add `packages/contracts/src/maintenance.ts`, make `WorkOrderStatusHistory.actorId` nullable via Prisma migration (with matching contract/repo updates), add `WorkOrder.createPreventive` and transactional `createPreventiveIfAbsent` catching `P2002`, and scaffold `apps/api/src/modules/maintenance/` with the pure-domain Luxon schedule calculator and `RunPreventiveGenerationUseCase`.

## Boundaries & Constraints

**Always:**
- `INV-1` (Domain purity): `apps/api/src/modules/maintenance/domain/` imports only `luxon`, `@maintainly/contracts/enums`, and `Clock` — zero NestJS, Prisma, or I/O.
- `INV-2` (Deterministic time): Current time is read only via the `Clock` port.
- `INV-7` (SLA snapshot isolation): Every preventive `WorkOrder` snapshots SLA targets via `SlaClockPort.computeInitialSnapshot` at creation.
- `INV-9` (Idempotent PM generation): At most one `WorkOrder` is created per `(scheduleId, scheduledFor)` pair; `P2002` returns `{ created: false }` and still advances `nextDueDate`.
- Per-schedule fault isolation: `RETIRED` assets increment `skippedRetired` and per-schedule errors increment `errors` without aborting remaining schedules.
- After-commit event emission (`AD-8`): Publish `WORK_ORDER_EVENTS.CREATED` with `actorId: null` only when `createPreventiveIfAbsent` returns `{ created: true }`.

**Never:**
- Do not change existing `WorkOrder.createRequest` behavior, authorization guards, or optimistic concurrency behavior (`E02`).
- Do not touch `apps/api/prisma/seed.ts` or add BullMQ worker `PmGenerationProcessor` (owned by Story `4.3`).
- Do not add `MaintenanceController` HTTP routes or `/admin/schedules` web UI (owned by Story `4.2`).
- Do not create synthetic system `User` rows or sentinel UUIDs for `actorId` (`AD-9`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E04-REQ-01 | Business date conversion | UTC instant + IANA `timeZone` | Returns `YYYY-MM-DD` local date in that timezone | Invalid timezone throws via Luxon |
| E04-REQ-01 | Lead time due check | `active: true`, `nextDueDate: 2026-01-10`, `leadTimeDays: 7`, `today: 2026-01-03` | `isScheduleDue` returns `true`; on `2026-01-02` returns `false`; `active: false` returns `false` | No error expected |
| E04-REQ-01a | Month-end clamping | `computeNextDueDate('2026-01-31', 1, MONTH)` | Returns `'2026-02-28'` (and `'2024-02-29'` in leap year) | No error expected |
| E04-REQ-01a | Missed-run catch-up | `advancePastOrEqual('2026-01-01', 1, MONTH, '2026-04-15')` | Returns `'2026-05-01'` with zero historical storm | No error expected |
| E04-REQ-02 | Shared contracts parsing | Valid/invalid create, update, query, checklist, and run-result payloads | Valid payloads parse cleanly; invalid inputs (e.g. `intervalValue < 1`, bad date) fail Zod validation | ZodError on invalid input |
| E04-REQ-03 | Preventive aggregate factory | `WorkOrder.createPreventive` with valid title, `scheduleId`, `scheduledFor`, `sla`, `checklist` | `source: PREVENTIVE`, `status: NEW`, `requesterId: null`, `assigneeId: null`, `version: 0`, checklist populated | Blank title throws `WorkOrderValidationError` |
| E04-REQ-03a | Duplicate `(scheduleId, scheduledFor)` | Two calls to `createPreventiveIfAbsent` for same pair | First returns `{ created: true, workOrder }`; second catches `P2002` and returns `{ created: false }` | Non-`P2002` errors rethrow |
| E04-REQ-04 | Nullable history `actorId` | Insert `WorkOrderStatusHistory` with `actorId: null` | Persists `NULL`; `findDetailById` maps `actorName` to `'System'` without querying `null` in `user.findMany` | Existing rows unchanged |
| E04-REQ-05 / 05a / 05b | Mixed generation batch | 1 active due, 1 duplicate (`P2002`), 1 `RETIRED` asset, 1 failing schedule | Creates 1 WO (with checklist + SLA snapshot), emits `CREATED` once with `actorId: null`, advances `nextDueDate` for created and duplicate, counts `skippedRetired: 1`, `skippedExisting: 1`, `errors: 1` | Error logged and batch continues |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/enums.ts` -- Reuse `IntervalUnit`, `Priority`, `WorkOrderSource`, `WorkOrderStatus`, `AssetStatus`.
- `packages/contracts/src/work-orders.ts` -- Update `workOrderStatusHistoryEntrySchema.actorId` and `workOrderCreatedEventSchema.actorId` from `z.uuid()` to `z.uuid().nullable()`.
- `packages/contracts/src/maintenance.ts` -- New Zod schemas & DTO types for schedules, checklist templates, query filters, and generation run results.
- `packages/contracts/src/index.ts` -- Re-export `./maintenance`.
- `apps/api/prisma/schema.prisma` -- Change `WorkOrderStatusHistory.actorId` to `String? @db.Uuid` (line 236); reuse existing `MaintenanceSchedule`, `WorkOrder`, `ChecklistItem`.
- `apps/api/src/modules/work-orders/domain/work-order.aggregate.ts` -- Add optional `scheduleId` / `scheduledFor` to `WorkOrderProps` and `WorkOrder`; add `static createPreventive(...)` (do not alter `createRequest`).
- `apps/api/src/modules/work-orders/application/work-order.repository.ts` -- Widen `StatusHistoryWriteEntry.actorId` to `string | null`; add abstract `createPreventiveIfAbsent`.
- `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` -- Map `scheduleId`/`scheduledFor`, handle `null` `actorId` in `toDetailDto` (`'System'`) and `loadActorNames`, implement `createPreventiveIfAbsent` catching Prisma `P2002` (`error.code === 'P2002'`).
- `apps/api/src/modules/work-orders/work-orders.module.ts` -- Export `WorkOrderEventPublisher` alongside `WorkOrderRepository`.
- `apps/api/src/modules/maintenance/domain/schedule-calculator.ts` -- New pure-domain Luxon recurrence helpers.
- `apps/api/src/modules/maintenance/application/ports/maintenance-schedule.repository.ts` -- Abstract port for loading due active schedules (with asset status & location) and advancing `nextDueDate`.
- `apps/api/src/modules/maintenance/application/use-cases/run-preventive-generation.use-case.ts` -- New idempotent generation use case using `Clock`, `SlaClockPort`, `SlaConfigRepository`, `WorkOrderRepository`, `WorkOrderEventPublisher`, and `nestjs-pino` `Logger`.
- `apps/api/src/modules/maintenance/infrastructure/prisma-maintenance-schedule.repository.ts` -- Prisma adapter for `MaintenanceScheduleRepository`.
- `apps/api/src/modules/maintenance/maintenance.module.ts` -- NestJS module importing `WorkOrdersModule` and `SlaModule`, exporting `RunPreventiveGenerationUseCase` and `MaintenanceScheduleRepository`.
- `apps/api/src/app.module.ts` -- Register `MaintenanceModule`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/maintenance.ts` + `packages/contracts/src/index.ts` + `packages/contracts/src/work-orders.ts` -- Add PM Zod schemas/DTOs and make history/event `actorId` nullable -- Shared contract boundary for Stories 4.1–4.3.
- [x] `apps/api/prisma/schema.prisma` + migration -- Make `WorkOrderStatusHistory.actorId` nullable UUID (`AD-9`), generate Prisma client -- Allows system-originated status history without fake user rows.
- [x] `apps/api/src/modules/work-orders/domain/work-order.aggregate.ts` -- Add `scheduleId`/`scheduledFor` props and `WorkOrder.createPreventive` -- Pure preventive factory enforcing `NEW`, `PREVENTIVE`, `requesterId: null`, `version: 0`.
- [x] `apps/api/src/modules/work-orders/application/work-order.repository.ts` + `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` + `apps/api/src/modules/work-orders/work-orders.module.ts` -- Widen `actorId` typing, handle `null` actor name as `'System'`, implement transactional `createPreventiveIfAbsent` catching `P2002`, and export `WorkOrderEventPublisher` -- Enforces `INV-9` at the persistence seam.
- [x] `apps/api/src/modules/maintenance/domain/schedule-calculator.ts` -- Implement `toBusinessDateString`, `isScheduleDue`, `computeNextDueDate`, `advancePastOrEqual` using only `luxon` and `IntervalUnit` -- Enforces `INV-1`, `INV-2`.
- [x] `apps/api/src/modules/maintenance/application/ports/maintenance-schedule.repository.ts` + `apps/api/src/modules/maintenance/infrastructure/prisma-maintenance-schedule.repository.ts` -- Define port and Prisma adapter for `findDueActiveSchedules` and `advanceNextDueDate` -- Keeps application layer free of Prisma.
- [x] `apps/api/src/modules/maintenance/application/use-cases/run-preventive-generation.use-case.ts` + `apps/api/src/modules/maintenance/maintenance.module.ts` + `apps/api/src/app.module.ts` -- Implement `RunPreventiveGenerationUseCase` and wire `MaintenanceModule` into `AppModule` -- Single idempotent seam shared by Stories 4.2 and 4.3 (`AD-10`).
- [x] Unit tests: `apps/api/src/modules/maintenance/domain/schedule-calculator.spec.ts`, `apps/api/src/modules/maintenance/application/use-cases/run-preventive-generation.use-case.spec.ts`, and additions to `apps/api/src/modules/work-orders/domain/work-order.aggregate.spec.ts` -- Cover all I/O matrix rows including month-end clamping, leap year, lead time, catch-up, retired skip, error isolation, `P2002` handling, and `nextDueDate` advance on duplicate (`>= 85%` domain coverage).

**Acceptance Criteria:**
- E04-REQ-01: `apps/api/src/modules/maintenance/domain/schedule-calculator.ts` shall pass `pnpm depcruise` with zero illegal imports (`INV-1`).
- E04-REQ-02: `pnpm --filter @maintainly/contracts build` and `typecheck` shall succeed with `maintenance.ts` schemas exported from `index.ts`.
- E04-REQ-04: `prisma migrate deploy` shall apply cleanly on PostgreSQL, allowing `NULL` in `WorkOrderStatusHistory.actorId` without altering existing rows.
- E04-REQ-05: WHEN `RunPreventiveGenerationUseCase.execute()` runs with mixed due schedules, it shall return accurate `{ runAt, businessDate, evaluated, created, skippedExisting, skippedRetired, errors }` counts, emit `WORK_ORDER_EVENTS.CREATED` only for created rows, and advance `nextDueDate` past `businessDate` (or past `scheduledFor`) even on `P2002`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

Review pass 1 (`quick`): 0 high, 4 medium, 0 low, 0 false, 0 maybe-false.

| Finding | Verdict | Route | Evidence |
|---------|---------|-------|----------|
| `prisma-work-order.repository.ts`: `createPreventiveIfAbsent` catches any `P2002` without checking `meta.target` | medium | patch | Verified: lines 584–592 catch all `P2002` errors; checking `error.meta?.target` when present ensures non-schedule unique violations (`id`, `number`) rethrow instead of falsely advancing `nextDueDate`. |
| `run-preventive-generation.use-case.ts`: `WORK_ORDER_EVENTS.CREATED` published after `advanceNextDueDate` | medium | patch | Verified: if `advanceNextDueDate` throws after `createPreventiveIfAbsent` commits `{ created: true }`, the event is permanently dropped on retry (`P2002`). Publish `CREATED` immediately after commit before advancing `nextDueDate`. |
| `prisma-maintenance-schedule.repository.ts`: `parseChecklistTemplate` throws outside per-schedule `try/catch` | medium | patch | Verified: `checklistTemplateItemSchema.parse` runs inside `findDueActiveSchedules` before the loop, so one malformed JSON row would abort the whole batch. Guard `parseChecklistTemplate` with `safeParse` and skip/log malformed items (or fail per schedule inside the loop). |
| `prisma-work-order.repository.ts`: missing unit test for `createPreventiveIfAbsent` (`P2002` / non-`P2002`) and `actorId: null` (`'System'`) | medium | patch | Verified: `run-preventive-generation.use-case.spec.ts` mocks `createPreventiveIfAbsent`; add `prisma-work-order.repository.spec.ts` covering `P2002`, non-`P2002` rethrow, and `actorId: null` mapping. |

## Design Notes

- **Date-only representation:** `scheduledFor` is stored in PostgreSQL as `@db.Date`. Pass `DateTime.fromISO(dateStr, { zone: 'utc' }).startOf('day').toJSDate()` when creating the `WorkOrder` so UTC midnight avoids timezone off-by-one shifts.
- **Next due date advancement:** On both `{ created: true }` and `{ created: false }` (`P2002`), advance using `advancePastOrEqual(schedule.nextDueDate, schedule.intervalValue, schedule.intervalUnit, businessDate)` so missed occurrences never trigger a historical storm or leave a schedule stuck re-running forever.
- **Default calendar fallback:** If `SlaConfigRepository.findCalendar()` returns `null`, fall back to `'UTC'` for `toBusinessDateString` (and log a warning).
- **`P2002` detection:** Check `error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'` inside `createPreventiveIfAbsent` (catching only unique violations on the preventive insert; rethrow other errors).

## Verification

**Commands:**
- `pnpm --filter @maintainly/contracts build && pnpm --filter @maintainly/contracts typecheck` -- expected: passes with zero errors.
- `pnpm --filter @maintainly/api db:generate` -- expected: regenerates Prisma client with nullable `WorkOrderStatusHistory.actorId`.
- `pnpm --filter @maintainly/api db:deploy` -- expected: migration applies cleanly (when DB is running).
- `pnpm --filter @maintainly/api test -- --coverage --collectCoverageFrom='src/modules/maintenance/domain/**/*.ts'` -- expected: all tests pass with `>= 85%` coverage.
- `pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api lint` -- expected: zero errors.
- `pnpm depcruise` -- expected: zero violations (`INV-1`).
