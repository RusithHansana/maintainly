---
title: 'BullMQ 1-minute SLA alert monitor and idempotent event emission'
type: feature
ticket: '3'
created: '2026-12-28'
status: built
baseline_revision: '799403ac9e3864bf4daf534e0344937c08224dbf'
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
  - apps/api/src/shared/infrastructure/env.ts
  - docker-compose.yaml
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-11, E03-REQ-11a, E03-REQ-11b, E03-REQ-12, E03-REQ-12a, INV-1, INV-2, OKR-2

**Problem:** Open work orders currently have no background SLA alert monitor, `REDIS_URL` is not validated in API environment configuration, and `bullmq`/`ioredis` are not installed, so approaching or breached SLA thresholds never emit `sla.at-risk` or `sla.breached` domain events.

**Approach:** Install `bullmq` and `ioredis` in `apps/api`, validate `REDIS_URL` in `env.ts`, add a `RunSlaMonitorTickUseCase` backed by Prisma and `EventEmitter2` ports that evaluates open work orders via `BusinessCalendar` and `Clock`, atomically claims nullable `*NotifiedAt` flags with conditional `updateMany` so each event emits at most once, and run it from a repeatable 1-minute BullMQ worker disabled when `NODE_ENV === 'test'`.

## Boundaries & Constraints

**Always:**
- `INV-1` (domain purity): Keep `bullmq` and `ioredis` strictly inside `apps/api/src/modules/sla/infrastructure/`; `apps/api/src/modules/sla/domain/` and `application/` import zero NestJS-infrastructure, Prisma, `bullmq`, or `ioredis` packages (`depcruise` reports `0` illegal imports).
- `INV-2` (deterministic time): `RunSlaMonitorTickUseCase` reads current time only via the injected `Clock` port.
- Atomic idempotency (`AD-19`): Claim each `*NotifiedAt` flag with `updateMany({ where: { id, [flag]: null }, data: { [flag]: now } })` and emit `sla.at-risk` / `sla.breached` only when `count === 1`.
- Event payloads match `packages/contracts/src/sla.ts` (`slaAtRiskEventSchema` / `slaBreachedEventSchema`).

**Never:**
- Do not modify `apps/api/prisma/schema.prisma` (all alert columns and indexes already exist).
- Do not implement notification persistence or Mailpit email delivery (owned by `E05`).
- Do not start BullMQ workers or open Redis connections when `NODE_ENV === 'test'`.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E03-REQ-11 / 11a | Excluded statuses | `ON_HOLD`, `COMPLETED`, `VERIFIED`, `CANCELLED` work orders past due dates | Zero resolution alerts emitted; excluded from candidate query and guarded in use case | No error expected |
| E03-REQ-11a | Response alert on `NEW` / `ASSIGNED` | `NEW` or `ASSIGNED` order with `respondedAt: null` past response at-risk threshold, `responseAtRiskNotifiedAt: null` | Claims `responseAtRiskNotifiedAt` and emits `sla.at-risk` (`kind: 'RESPONSE'`) | No error expected |
| E03-REQ-11a | Response alert suppressed once started | `IN_PROGRESS` order (even if `respondedAt: null`) past response due date | Zero response alerts emitted; resolution clock still evaluated | No error expected |
| E03-REQ-11a | Resolution breach alert | `IN_PROGRESS` order with `now >= resolutionDueAt` and `resolutionBreachedNotifiedAt: null` | Claims `resolutionBreachedNotifiedAt` and emits `sla.breached` (`kind: 'RESOLUTION'`) | No error expected |
| E03-REQ-11b | Test environment safety | Boot Nest app with `NODE_ENV=test` | `SlaMonitorProcessor` skips Redis/Queue/Worker creation; zero open handles | No error expected |
| E03-REQ-12 / 12a | Duplicate tick / concurrent claim | Run tick twice, or `claimAlertFlag` returns `false` (`count === 0`) | Event emitted exactly once on first claim (`count === 1`), zero events when `count === 0` | No error expected |

</frozen-after-approval>

## Code Map

- `apps/api/package.json` -- Add `bullmq` and `ioredis` dependencies.
- `apps/api/src/shared/infrastructure/env.ts` -- Add `REDIS_URL: z.url()` to `envSchema`.
- `apps/api/src/shared/infrastructure/s3-file-storage.spec.ts` -- Add `REDIS_URL` to mock `Env` object.
- `apps/api/src/shared/infrastructure/smtp-email-sender.spec.ts` -- Add `REDIS_URL` to mock `Env` object.
- `apps/api/src/modules/sla/application/ports/sla-monitor.repository.ts` -- New abstract port defining `SlaAlertFlag`, `SlaMonitorCandidate`, `findOpenCandidates()`, and `claimAlertFlag(id, flag, claimedAt): Promise<boolean>`.
- `apps/api/src/modules/sla/application/ports/sla-event-publisher.port.ts` -- New abstract port defining `publishAtRisk(payload)` and `publishBreached(payload)`.
- `apps/api/src/modules/sla/application/use-cases/run-sla-monitor-tick.use-case.ts` -- New use case loading calendar setting (`SlaConfigRepository`), scanning open candidates, evaluating status via `BusinessCalendar` + `Clock`, claiming null flags, and emitting events only when claimed.
- `apps/api/src/modules/sla/infrastructure/prisma-sla-monitor.repository.ts` -- New Prisma adapter querying `status notIn [ON_HOLD, COMPLETED, VERIFIED, CANCELLED]` and running conditional `updateMany` returning `result.count === 1`.
- `apps/api/src/modules/sla/infrastructure/event-emitter-sla-publisher.adapter.ts` -- New `EventEmitter2` adapter emitting `sla.at-risk` and `sla.breached`.
- `apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts` -- New BullMQ repeatable 1-minute scheduler & worker (`OnModuleInit` / `OnModuleDestroy`), skipping startup when `NODE_ENV === 'test'`.
- `apps/api/src/modules/sla/sla.module.ts` -- Register `SlaMonitorRepository`, `SlaEventPublisherPort`, `RunSlaMonitorTickUseCase`, and `SlaMonitorProcessor`.
- `apps/api/src/modules/sla/application/use-cases/run-sla-monitor-tick.use-case.spec.ts` -- Unit tests covering every I/O Matrix scenario.
- `apps/api/test/sla-monitor.e2e-spec.ts` -- Integration/e2e test exercising `RunSlaMonitorTickUseCase` against Postgres for atomic duplicate-tick suppression and `ON_HOLD`/`COMPLETED` exclusion, plus clean Nest boot with `NODE_ENV=test`.
- `CHANGELOG.md` -- Add concise bullet under `## [Unreleased]` referencing Story 3.3.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/package.json` -- Install `bullmq` and `ioredis` via `pnpm --filter @maintainly/api add bullmq ioredis` -- Provides Redis-backed repeatable queue and client for `infrastructure/`.
- [x] `apps/api/src/shared/infrastructure/env.ts`, `apps/api/src/shared/infrastructure/s3-file-storage.spec.ts`, `apps/api/src/shared/infrastructure/smtp-email-sender.spec.ts` -- Add `REDIS_URL: z.url()` to `envSchema` and update existing mock `Env` fixtures -- Satisfies `E03-REQ-11b` config validation.
- [x] `apps/api/src/modules/sla/application/ports/sla-monitor.repository.ts`, `apps/api/src/modules/sla/application/ports/sla-event-publisher.port.ts` -- Create abstract repository and event publisher ports -- Keeps `application/` free of Prisma, EventEmitter, BullMQ, and Redis (`INV-1`).
- [x] `apps/api/src/modules/sla/application/use-cases/run-sla-monitor-tick.use-case.ts` -- Implement tick evaluation using `BusinessCalendar`, `Clock`, `SlaConfigRepository`, `SlaMonitorRepository`, and `SlaEventPublisherPort` -- Core alert claim and emission logic (`E03-REQ-11a`, `E03-REQ-12`, `E03-REQ-12a`, `INV-2`).
- [x] `apps/api/src/modules/sla/infrastructure/prisma-sla-monitor.repository.ts`, `apps/api/src/modules/sla/infrastructure/event-emitter-sla-publisher.adapter.ts` -- Implement Prisma conditional `updateMany` claim adapter and `EventEmitter2` publisher -- Atomic flag claiming and event emission (`AD-8`, `AD-19`).
- [x] `apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts`, `apps/api/src/modules/sla/sla.module.ts` -- Implement BullMQ repeatable 1-minute job (`sla-check-tick`) with `NODE_ENV === 'test'` guard and clean teardown; wire providers into `SlaModule` -- Schedules background SLA monitoring (`E03-REQ-11`, `E03-REQ-11b`).
- [x] `apps/api/src/modules/sla/application/use-cases/run-sla-monitor-tick.use-case.spec.ts`, `apps/api/test/sla-monitor.e2e-spec.ts` -- Add unit and integration tests covering excluded statuses, response vs resolution evaluation, duplicate ticks, overlapping claims (`count === 0`), and `NODE_ENV=test` safety -- Verifies `OKR-2`.
- [x] `CHANGELOG.md` -- Record Story 3.3 under `## [Unreleased]` (`Added`).

**Acceptance Criteria:**
- E03-REQ-11: WHEN the API starts outside `NODE_ENV=test`, `SlaMonitorProcessor` shall schedule a repeatable 1-minute BullMQ job (`sla-check-tick`) that invokes `RunSlaMonitorTickUseCase` using `BusinessCalendar` and `Clock`.
- E03-REQ-11a: WHEN a tick runs, `RunSlaMonitorTickUseCase` shall exclude `ON_HOLD`, `COMPLETED`, `VERIFIED`, and `CANCELLED` orders from resolution alerts and evaluate response alerts only on `NEW` and `ASSIGNED` orders with `respondedAt === null`.
- E03-REQ-11b: WHEN `NODE_ENV === 'test'`, `envSchema` shall validate `REDIS_URL` and `SlaMonitorProcessor` shall skip creating Redis connections, queues, and workers so suites exit with no open handle leaks.
- E03-REQ-12: WHEN a response or resolution threshold (`AT_RISK` or `BREACHED`) is crossed and the matching `*NotifiedAt` flag is null, `sla` shall atomically claim the flag via conditional `updateMany` and emit the matching event only when `count === 1`.
- E03-REQ-12a: IF `claimAlertFlag` returns `false` (`count === 0`), THEN `RunSlaMonitorTickUseCase` shall emit zero domain events for that flag.
- INV-1: WHEN `pnpm depcruise` runs, it shall pass with `0` illegal imports confirming `bullmq` and `ioredis` live strictly inside `apps/api/src/modules/sla/infrastructure/`.

## Review Triage Log

Verdict counts: high=0, medium=2, low=2, false=0, maybe-false=0

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `apps/api/src/modules/sla/infrastructure/prisma-sla-monitor.repository.ts:21-49` — `findOpenCandidates` filters only by `status notIn EXCLUDED_STATUSES` without due-date/null-flag predicates | `low` | `defer` | Confirmed: `BusinessCalendar` computes `atRiskAt` in app code so raw SQL due-date bounds cannot filter `AT_RISK` accurately without policy/calendar math; adding an unnotified-flag `OR` predicate/index optimization is minor follow-up for large tables. |
| `apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts:36-67` — no `'error'` listener on `this.queue` or `this.redis` | `medium` | `patch` | Confirmed: only `this.worker.on('error', ...)` is attached; unhandled `'error'` events on `IORedis` or BullMQ `Queue` can crash the API process on Redis disconnects. |
| `apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts:36-44` — `this.redis` and `this.queue` are not cleaned up if `upsertJobScheduler` throws | `medium` | `patch` | Confirmed: if `upsertJobScheduler` fails during startup, both resources remain open and assigned. |
| `apps/api/test/sla-monitor.e2e-spec.ts:74-85` — `E03-REQ-11b` check does not verify `SlaMonitorProcessor` skipped creating `IORedis`/`Queue`/`Worker` | `low` | `patch` | Confirmed: if local Redis is running, `app.init()` passes even if the `NODE_ENV === 'test'` guard were removed; spying on `Queue.prototype.upsertJobScheduler` verifies skip without adding public surface. |

## Design Notes

- **Threshold-to-event mapping:** Per `arch-epic-sla-engine-business-calendar.md`, emit `sla.at-risk` when evaluated clock status is `SlaStatus.AT_RISK` (`now >= atRiskAt && now < dueAt`), and `sla.breached` when evaluated clock status is `SlaStatus.BREACHED` (`now >= dueAt`).
- **Missing calendar setting:** If `SlaConfigRepository.findCalendar()` returns `null` during a tick, log a warning and return `{ claimed: 0, emitted: 0 }` instead of crashing the worker loop (in case the API boots before seeding).
- **BullMQ v5 repeatable job:** Use `queue.upsertJobScheduler('sla-check-tick', { every: 60_000 }, { name: 'sla-check-tick' })` (or exact API of the installed `bullmq` version) and set `maxRetriesPerRequest: null` on the `ioredis` connection.
- **No circular module imports:** Everything stays inside `SlaModule`, which already imports `SharedModule` (providing `PrismaService`, `Clock`, and `ConfigService`).

## Verification

**Commands:**
- `pnpm depcruise` -- expected: `0` illegal imports / `0` errors
- `pnpm --filter @maintainly/api test -- src/modules/sla/ src/shared/infrastructure/` -- expected: all unit tests pass
- `pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api build && pnpm --filter @maintainly/api lint` -- expected: exit 0
- `pnpm --filter @maintainly/api test:e2e -- test/sla-monitor.e2e-spec.ts` -- expected: all pass cleanly with no open handle leaks (when Postgres is running)
