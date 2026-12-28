---
title: 'Hourly BullMQ PM generation worker and demo seed schedules'
type: feature
ticket: '3'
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
  - _bmad-output/initiative-maintainly/tickets/epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md
  - apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts
  - apps/api/prisma/seed.ts
  - docker-compose.yaml
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-06, E04-REQ-06a, E04-REQ-06b, E04-REQ-06c, INV-1, INV-2, INV-9, OKR-1, OKR-2

**Problem:** Preventive maintenance generation (`RunPreventiveGenerationUseCase`) has no scheduled BullMQ worker to trigger it automatically, and `prisma/seed.ts` seeds no active assets or sample `MaintenanceSchedule` rows for demo/verification runs.

**Approach:** Add `PmGenerationProcessor` in `apps/api/src/modules/maintenance/infrastructure/` mirroring `SlaMonitorProcessor` with an hourly repeatable `pm-generation-tick` scheduler gated to `>= 01:00` in `BusinessCalendarSetting.timeZone`, disabled when `NODE_ENV=test`, and wire it into `MaintenanceModule`. Extend `apps/api/prisma/seed.ts` to idempotently upsert sample asset types, active assets, and 3 active `MaintenanceSchedule` rows with checklist templates.

## Boundaries & Constraints

**Always:**
- `INV-1` (Domain purity): BullMQ and `ioredis` remain strictly confined to `apps/api/src/modules/maintenance/infrastructure/`.
- `INV-2` (Deterministic time): `PmGenerationProcessor` reads current time only through the injected `Clock` port.
- `INV-9` (Idempotent PM generation): Repeated hourly ticks on the same business date delegate to `RunPreventiveGenerationUseCase`, creating at most one `WorkOrder` per `(scheduleId, scheduledFor)` pair.
- Reuse `SlaConfigRepository.findCalendar()` for `timeZone` (falling back to `'UTC'` with a warning if absent) so timezone updates take effect on the next tick without re-registering the scheduler.

**Never:**
- Do not modify `SlaMonitorProcessor`'s queue name, scheduler ID, interval, or behavior (`E03`).
- Do not add `MaintenanceController` HTTP routes or `/admin/schedules` web UI (owned by Story `4.2`).
- Do not create duplicate `AssetType`, `Asset`, or `MaintenanceSchedule` rows on repeated `pnpm db:seed` runs.
- Do not start Redis, `Queue`, or `Worker` when `NODE_ENV === 'test'`.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E04-REQ-06 | Hourly tick at or after `01:00` business time | `Clock.now()` in `BusinessCalendarSetting.timeZone` is `>= 01:00` (e.g. `01:00`, `14:30`); invoked twice | Calls `RunPreventiveGenerationUseCase.execute()` each time; at most 1 `WorkOrder` created per due schedule (`INV-9`) | Errors bubble to BullMQ worker `failed` handler and are logged |
| E04-REQ-06a | Hourly tick before `01:00` business time | `Clock.now()` in `BusinessCalendarSetting.timeZone` is `00:30` (e.g. `00:59`) | Skips generation; zero calls to `RunPreventiveGenerationUseCase.execute()` | No error expected |
| E04-REQ-06b | Test environment boot | `AppModule` initializes with `NODE_ENV=test` | `Queue.prototype.upsertJobScheduler` is never called; `onModuleDestroy()` is safe when clients are `null` | No error expected |
| E04-REQ-06b | Startup failure cleanup | `upsertJobScheduler` throws during `onModuleInit()` | Calls `onModuleDestroy()` to close any initialized `worker`/`queue`/`redis` clients, resets fields to `null`, and rethrows | Original error rethrown |
| E04-REQ-06 | Missing calendar fallback | `SlaConfigRepository.findCalendar()` returns `null` | Logs warning and evaluates hour gate in `'UTC'` | No error expected |
| E04-REQ-06c | Repeated demo seeding | Run `pnpm db:seed` twice against PostgreSQL | Exact same counts of seeded `AssetType`, `Asset`, and `MaintenanceSchedule` rows (3 active schedules with checklists) | Seed exits `0` |

</frozen-after-approval>

## Code Map

- `apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts` -- Reference BullMQ processor pattern (`IORedis`, `Queue`, `Worker`, `error`/`failed` listeners, `NODE_ENV === 'test'` guard, `catch -> onModuleDestroy() -> rethrow`). Do not modify.
- `apps/api/src/modules/sla/application/ports/sla-config.repository.ts` -- Reuse `SlaConfigRepository.findCalendar()` (already exported by `SlaModule`).
- `apps/api/src/modules/maintenance/application/use-cases/run-preventive-generation.use-case.ts` -- Reuse `RunPreventiveGenerationUseCase.execute()` (`AD-10`).
- `apps/api/src/modules/maintenance/infrastructure/pm-generation.processor.ts` -- New BullMQ processor with queue `pm-generation`, job ID `pm-generation-tick`, interval `3_600_000` ms, and `handleTick()` business-timezone hour gate.
- `apps/api/src/modules/maintenance/maintenance.module.ts` -- Register `PmGenerationProcessor` in `providers`.
- `apps/api/src/modules/maintenance/infrastructure/pm-generation.processor.spec.ts` -- Unit tests covering hour gate, UTC fallback, repeated ticks, `NODE_ENV=test` guard, startup failure cleanup, and safe destroy.
- `apps/api/test/pm-generation.e2e-spec.ts` -- API e2e test mirroring `sla-monitor.e2e-spec.ts`: verifies `Queue.prototype.upsertJobScheduler` is not called under `NODE_ENV=test` and repeated PM generation creates at most 1 `WorkOrder` per due schedule.
- `apps/api/prisma/seed.ts` -- Idempotently upsert `AssetType` rows, 3 active `Asset` rows (by `serialNumber`), and 3 active `MaintenanceSchedule` rows with checklist templates (via deterministic UUIDs or `upsert`).
- `CHANGELOG.md` -- Add concise bullet under `## [Unreleased]`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/src/modules/maintenance/infrastructure/pm-generation.processor.ts` -- Implement `PmGenerationProcessor` mirroring `SlaMonitorProcessor`, exporting `PM_GENERATION_QUEUE_NAME = 'pm-generation'`, `PM_GENERATION_JOB_ID = 'pm-generation-tick'`, and `PM_GENERATION_INTERVAL_MS = 3_600_000`, with a `handleTick(): Promise<void>` method that reads `Clock.now()` and `SlaConfigRepository.findCalendar()?.timeZone ?? 'UTC'`, checks `DateTime.fromJSDate(now, { zone: timeZone }).hour >= 1` via `luxon`, and invokes `RunPreventiveGenerationUseCase.execute()` only when `>= 1` -- Satisfies `E04-REQ-06`, `E04-REQ-06a`, `E04-REQ-06b`, `INV-1`, `INV-2`, `AD-10`.
- [x] `apps/api/src/modules/maintenance/maintenance.module.ts` -- Add `PmGenerationProcessor` to `providers` (reusing already-imported `SlaModule` and global `Clock`/`ConfigService`) -- Registers lifecycle hooks on app boot/shutdown.
- [x] `apps/api/src/modules/maintenance/infrastructure/pm-generation.processor.spec.ts` -- Add Jest unit tests for `handleTick()` (`00:30` skip, `01:00` run, non-UTC timezone boundary, missing calendar UTC fallback, repeated tick delegation), `NODE_ENV=test` skip, startup error cleanup, and `onModuleDestroy()` null-safety -- Covers I/O matrix unit cases.
- [x] `apps/api/test/pm-generation.e2e-spec.ts` -- Add e2e test booting `AppModule` with `NODE_ENV=test`, spying on `Queue.prototype.upsertJobScheduler` (expect 0 calls), and executing `RunPreventiveGenerationUseCase.execute()` twice for a due active schedule to assert exactly 1 `WorkOrder` is created -- Covers `E04-REQ-06` and `E04-REQ-06b` end-to-end.
- [x] `apps/api/prisma/seed.ts` -- Replace the placeholder comment with idempotent `upsert` calls for `AssetType` (`HVAC`, `Electrical`, `Plumbing`, `General`), 3 active `Asset` records (keyed by unique `serialNumber`, attached to `HQ-A`), and 3 active `MaintenanceSchedule` records with deterministic UUIDs and realistic `checklistTemplate` JSON arrays -- Satisfies `E04-REQ-06c` and `OKR-1` without requiring schema changes.
- [x] `CHANGELOG.md` -- Add one concise bullet under `## [Unreleased]` (`### Added`) referencing Story 4.3 -- Follows repository `AGENTS.md` rule.

**Acceptance Criteria:**
- E04-REQ-06: `PmGenerationProcessor` shall register `pm-generation-tick` every `3_600_000` ms on queue `pm-generation` and invoke `RunPreventiveGenerationUseCase.execute()` when the business-timezone hour is `>= 01:00`.
- E04-REQ-06a: WHEN `handleTick()` runs before `01:00` in `BusinessCalendarSetting.timeZone`, `RunPreventiveGenerationUseCase.execute()` shall not be called.
- E04-REQ-06b: WHEN `AppModule` boots with `NODE_ENV=test`, `Queue.prototype.upsertJobScheduler` shall not be called, and startup failures outside test mode shall close initialized clients cleanly before rethrowing.
- E04-REQ-06c: WHEN `pnpm db:seed` runs twice, the seeded `MaintenanceSchedule` count shall remain unchanged (3 active demo schedules with checklists).
- INV-1: `pnpm depcruise` shall report zero violations.

## Implementation Notes

## Plan Change Log

## Review Triage Log

Review pass 1 (`quick`): 0 high, 2 medium, 2 low, 0 false, 0 maybe-false.

| Finding | Verdict | Route | Evidence |
|---------|---------|-------|----------|
| `apps/api/test/pm-generation.e2e-spec.ts`: missing `SlaPolicy` fixture for `Priority.MEDIUM` in `beforeAll` | medium | patch | Verified: `DatabaseSlaClockAdapter.computeInitialSnapshot()` throws on unseeded DBs; patched by upserting `Priority.MEDIUM` `SlaPolicy` (`update: {}`) matching `seed.ts` defaults. |
| `apps/api/test/pm-generation.e2e-spec.ts`: `businessCalendarSetting.upsert` with `update: {}` sensitive to existing negative-UTC timezone | medium | patch | Verified: with `leadTimeDays: 0`, `2026-01-05T02:00:00Z` resolves to `2026-01-04` in negative-UTC zones; patched by setting `leadTimeDays: 1` on the test schedule. |
| `apps/api/src/modules/maintenance/infrastructure/pm-generation.processor.ts`: no `DateTime.isValid` check on persisted `timeZone` | low | reject | Unlikely in everyday use because write paths (`sla-settings.use-cases.ts` / `BusinessCalendar`) validate `IANAZone.isValidZone(...)`. |
| `apps/api/prisma/seed.ts`: hardcoded `nextDueDate` values in Jan/Feb 2026 | low | reject | Deterministic dates preserve repeatable demo behavior, and `advancePastOrEqual` prevents historical storms while giving immediate due schedules for demo runs. |

## Design Notes

- **Mirroring `SlaMonitorProcessor`:** Keep `PmGenerationProcessor` independent (no premature base class) to match the existing module boundary and avoid modifying `sla-monitor.processor.ts`.
- **Deterministic UUIDs for seed schedules:** `MaintenanceSchedule` has no unique column other than `id`, so using fixed UUID constants (e.g. `00000000-0000-4000-8000-000000000401`..`403`) with `prisma.maintenanceSchedule.upsert({ where: { id }, update: {}, create: { ... } })` makes `seed.ts` strictly idempotent without schema migrations or extra queries.
- **Timezone gate:** Use `DateTime.fromJSDate(now, { zone: timeZone }).hour < 1` so DST transitions and arbitrary IANA zones (`America/New_York`, `Asia/Colombo`, etc.) are handled accurately.

## Verification

**Commands:**
- `pnpm --filter @maintainly/api test -- pm-generation.processor.spec.ts` -- expected: all unit tests pass.
- `pnpm --filter @maintainly/api test:e2e -- pm-generation.e2e-spec.ts` -- expected: e2e test passes (when Postgres is running).
- `pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api lint` -- expected: zero errors.
- `pnpm depcruise` -- expected: zero violations (`INV-1`).
- `pnpm db:seed && pnpm db:seed` -- expected: exits `0` both times with identical `MaintenanceSchedule` row counts (when Postgres is running).
