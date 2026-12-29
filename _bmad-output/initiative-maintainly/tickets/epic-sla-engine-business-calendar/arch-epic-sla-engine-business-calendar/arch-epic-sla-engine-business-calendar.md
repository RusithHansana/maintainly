---
title: "SLA Engine & Business Calendar — Epic Technical Design"
template: arch-epic
label: "Epic Technical Design"
version: 1.1.0
category: delivery
status: final
created: "2026-12-27"
updated: "2026-12-27"
sources:
  - "../../epic-sla-engine-business-calendar.md"
  - "../../../../arch-spine-maintainly/arch-spine-maintainly.md"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../../apps/api/prisma/schema.prisma"
  - "../../../../../apps/api/src/modules/work-orders/application/sla-clock.port.ts"
  - "../../../../../apps/api/src/modules/work-orders/infrastructure/fallback-sla-clock.adapter.ts"
  - "../../../../../apps/api/src/modules/work-orders/application/use-cases/reject-work-order.use-case.ts"
  - "../../../../../apps/api/src/modules/work-orders/application/use-cases/assign-work-order.use-case.ts"
  - "../../../../../apps/api/src/modules/work-orders/application/use-cases/create-work-order.use-case.ts"
  - "../../../../../apps/api/src/modules/work-orders/application/work-order.repository.ts"
  - "../../../../../apps/api/prisma/seed.ts"
  - "../../../../../apps/api/src/shared/infrastructure/env.ts"
  - "../../../../../apps/web/src/components/work-orders/badges.tsx"
  - "../../../../../.dependency-cruiser.cjs"
  - "../../../../../apps/api/package.json"
  - "../../../../../docker-compose.yaml"
---

# SLA Engine & Business Calendar — Epic Technical Design

## Table of Contents

- [Context and inherited spine](#context-and-inherited-spine)
- [Codebase grounding](#codebase-grounding)
- [Story seam contracts](#story-seam-contracts)
- [Data schema and migrations](#data-schema-and-migrations)
- [Component and state flows](#component-and-state-flows)
- [Invariants and decisions](#invariants-and-decisions)
- [Stack](#stack)
- [Spine impact and deferred](#spine-impact-and-deferred)
- [Open questions](#open-questions)

## Context and inherited spine

This document defines the concrete technical design for [epic-sla-engine-business-calendar.md](../epic-sla-engine-business-calendar.md) (`CAP-4`: SLA Policy & Business-Hours Engine) inside `initiative-maintainly`, grounded in [arch-spine-maintainly.md](../../../../arch-spine-maintainly/arch-spine-maintainly.md) and [prd-maintainly.md](../../../../prd-maintainly/prd-maintainly.md).

- **Target OKRs:**
  - **OKR-2 (End-to-end flow & SLA fidelity):** `Passable` = happy-path flows + core SLA unit tests; `Good` = hold/reject/cancel + SLA alerts pass tests & demo; `Excellent` = live SLA compliance metrics with zero workarounds.
  - **OKR-3 (Domain purity & CI quality):** `Passable` = `dependency-cruiser` passes (`0` illegal imports) + domain unit tests pass; `Good` = `>= 85%` domain coverage + Testcontainers integration tests; `Excellent` = `>= 95%` domain coverage + timezone/weekend boundary tests.
- **Inherited invariants:**
  - **INV-1 — Domain purity:** `apps/api` domain layer imports zero NestJS, Prisma, or I/O modules (only `luxon` and zero-dependency `@maintainly/contracts/enums`).
  - **INV-2 — Deterministic time:** Domain layer reads current time only through the `Clock` port.
  - **INV-7 — SLA snapshot isolation:** `work-orders` snapshots `SlaPolicy` targets and calendar settings onto each `WorkOrder` at creation.
- **Binding parent decisions:**
  - **AD-1** (Clean Architecture layers), **AD-2** (Ports and adapters), **AD-3** (`httpOnly` cookie auth), **AD-4** (Single tenant and one business-hours SLA calendar), **AD-6** (Application DI and shared enum boundary), **AD-7** (Next.js BFF proxy), **AD-8** (After-commit domain events).
- **Sibling decisions already allocated:** `AD-9`–`AD-11` (`E01`), `AD-12`–`AD-15` (`E02`, including `AD-12`: `SlaClockPort` seam with 24x7 fallback adapter before `E03`). New local decisions in this epic start at **`AD-16`**.

## Codebase grounding

Inspected live repository state before settling contracts:

- **Persistence ([schema.prisma](../../../../../apps/api/prisma/schema.prisma)):** `SlaPolicy` (`priority` PK, `responseMinutes`, `resolutionMinutes`, `calendar`, `atRiskThresholdPercent`), singleton `BusinessCalendarSetting` (`id = 1`, `workingDays Int[]`, `startMinute`, `endMinute`, `timeZone`), and `WorkOrder` SLA snapshot/clock/alert columns (`slaCalendar`, `responseTargetMinutes`, `resolutionTargetMinutes`, `atRiskThresholdPercent`, `responseDueAt`, `resolutionDueAt`, `respondedAt`, `resolvedAt`, `holdStartedAt`, `pausedWorkingMinutes`, `responseAtRiskNotifiedAt`, `responseBreachedNotifiedAt`, `resolutionAtRiskNotifiedAt`, `resolutionBreachedNotifiedAt`) plus composite indexes `@@index([status, resolutionDueAt])` and `@@index([status, responseDueAt])` are already in place.
- **Seed ([seed.ts](../../../../../apps/api/prisma/seed.ts)):** Seeds users and root locations only; does **not** yet seed `BusinessCalendarSetting` (`id = 1`) or the four `SlaPolicy` rows.
- **WorkOrder SLA seam (`apps/api/src/modules/work-orders/`):**
  - [sla-clock.port.ts](../../../../../apps/api/src/modules/work-orders/application/sla-clock.port.ts) is currently **synchronous** and bound to the 24x7 `FallbackSlaClockAdapter` in `WorkOrdersModule`.
  - [create-work-order.use-case.ts](../../../../../apps/api/src/modules/work-orders/application/use-cases/create-work-order.use-case.ts) calls `slaClock.computeInitialSnapshot(priority, now)` and persists the snapshot.
  - [resume-work-order.use-case.ts](../../../../../apps/api/src/modules/work-orders/application/use-cases/resume-work-order.use-case.ts) persists `holdStartedAt`, `pausedWorkingMinutes`, and `resolutionDueAt`.
  - [reject-work-order.use-case.ts](../../../../../apps/api/src/modules/work-orders/application/use-cases/reject-work-order.use-case.ts) calls `slaClock.onRejected(workOrder.sla, now)` but currently persists **only** `resolvedAt: nextSla.resolvedAt` — it must also persist `resolutionDueAt` and `pausedWorkingMinutes` for the `Completed -> In progress` wait time.
  - [assign-work-order.use-case.ts](../../../../../apps/api/src/modules/work-orders/application/use-cases/assign-work-order.use-case.ts) updates `priority` without modifying the SLA snapshot.
  - [work-order.repository.ts](../../../../../apps/api/src/modules/work-orders/application/work-order.repository.ts) already accepts optional `pausedWorkingMinutes` and `resolutionDueAt` in `UpdateWorkOrderWithHistoryInput.data`.
- **Frontend SLA badges ([badges.tsx](../../../../../apps/web/src/components/work-orders/badges.tsx)):** `computeSlaBadge` currently computes `At Risk` and `Breached` from raw wall-clock `(dueMs - nowMs) / 60_000`, which drifts for `BUSINESS_HOURS` tickets over nights and weekends because the browser does not have `BusinessCalendarSetting`.
- **Architecture guardrails ([.dependency-cruiser.cjs](../../../../../.dependency-cruiser.cjs)):** Permits `luxon` and `@maintainly/contracts/dist/enums` inside `domain/`; forbids `ioredis` and `bullmq` inside `application/` (must stay in `infrastructure/`).
- **Dependencies & runtime ([apps/api/package.json](../../../../../apps/api/package.json), [env.ts](../../../../../apps/api/src/shared/infrastructure/env.ts), [docker-compose.yaml](../../../../../docker-compose.yaml)):** Redis 8 is configured in `docker-compose.yaml` and `.env.example` (`REDIS_URL`), but `REDIS_URL` is not yet validated in `env.ts`, and `luxon`, `@types/luxon`, `bullmq`, and `ioredis` are not yet installed.

## Story seam contracts

Machine-readable contract companion: [contract.yaml](./contract.yaml).

### 1. Pure-domain `BusinessCalendar` (`apps/api/src/modules/sla/domain/business-calendar.ts`)

Imports only `luxon` and `CalendarKind` from `@maintainly/contracts/enums` (`INV-1`). Takes explicit `Date` arguments; never calls `Date.now()` or `new Date()` (`INV-2`).

| Method | Signature | Behavior |
| --- | --- | --- |
| `addWorkingMinutes` | `(start: Date, minutes: number) => Date` | For `ALWAYS_ON`, adds `minutes * 60_000` ms. For `BUSINESS_HOURS`, advances across valid working windows (`workingDays`, `[startMinute, endMinute)`) in `timeZone` via Luxon, handling DST shifts cleanly. |
| `workingMinutesBetween` | `(start: Date, end: Date) => number` | Returns non-negative integer working minutes elapsed between `start` and `end` (`0` if `end <= start`). |
| `evaluateStatus` | `(snapshot, status, now: Date) => SlaEvaluation` | Computes `status` (`ON_TRACK` \| `AT_RISK` \| `BREACHED` \| `ON_HOLD` \| `MET` \| `CANCELLED`), `responseStatus`, `remainingWorkingMinutes`, `responseAtRiskAt`, and `resolutionAtRiskAt`. |

### 2. Async `SlaClockPort` (`apps/api/src/modules/work-orders/application/sla-clock.port.ts`)

Replace the synchronous methods with `Promise<SlaSnapshot>` so `SlaModule`'s adapter (`DatabaseSlaClockAdapter`) can load the active `SlaPolicy` and `BusinessCalendarSetting` from PostgreSQL while keeping `work-orders` free of `sla/infrastructure/` imports (`AD-1`).

| Method | Change |
| --- | --- |
| `computeInitialSnapshot(priority, createdAt)` | Returns `Promise<SlaSnapshot>`. Loads `SlaPolicy` by `priority` and `BusinessCalendarSetting` (`id = 1`); computes `responseDueAt` and `resolutionDueAt` using `BusinessCalendar`. |
| `onStarted(snapshot, startedAt)` | Returns `Promise<SlaSnapshot>`. Sets `respondedAt = snapshot.respondedAt ?? startedAt`. |
| `onHeld(snapshot, heldAt)` | Returns `Promise<SlaSnapshot>`. Sets `holdStartedAt = heldAt` if not already set. |
| `onResumed(snapshot, resumedAt)` | Returns `Promise<SlaSnapshot>`. Computes `pausedDelta = workingMinutesBetween(holdStartedAt, resumedAt)`, adds it to `pausedWorkingMinutes`, shifts `resolutionDueAt` forward by `addWorkingMinutes(resolutionDueAt, pausedDelta)`, clears `holdStartedAt`. |
| `onCompleted(snapshot, completedAt)` | Returns `Promise<SlaSnapshot>`. Sets `resolvedAt = completedAt`. |
| `onRejected(snapshot, rejectedAt)` | Returns `Promise<SlaSnapshot>`. Computes `pausedDelta = workingMinutesBetween(resolvedAt, rejectedAt)`, adds it to `pausedWorkingMinutes`, shifts `resolutionDueAt` forward by `addWorkingMinutes(resolutionDueAt, pausedDelta)`, clears `resolvedAt`. `RejectWorkOrderUseCase` **must** persist `resolvedAt`, `pausedWorkingMinutes`, and `resolutionDueAt`. |

### 3. Shared contracts (`packages/contracts/src/`)

- **New enum (`enums.ts`):** `SlaStatus` = `ON_TRACK` | `AT_RISK` | `BREACHED` | `ON_HOLD` | `MET` | `CANCELLED` (plain TypeScript enum, zero Zod imports per `AD-6`).
- **New module (`sla.ts`):**
  - `slaPolicySchema`: `{ priority, responseMinutes (> 0), resolutionMinutes (>= responseMinutes), calendar, atRiskThresholdPercent (1–99) }`.
  - `updateSlaPolicyRequestSchema`: `{ responseMinutes, resolutionMinutes, calendar, atRiskThresholdPercent }`.
  - `businessCalendarSettingSchema`: `{ workingDays (unique ISO 1..7, min 1), startMinute (0..1439), endMinute (1..1440, > startMinute), timeZone (valid IANA string), updatedAt }`.
  - `updateBusinessCalendarRequestSchema`: omits `updatedAt`.
  - `slaAtRiskEventSchema` & `slaBreachedEventSchema` payloads for `@nestjs/event-emitter`.
- **Extended `slaSnapshotDtoSchema` (`work-orders.ts`):** Add optional-during-transition / server-computed fields:
  - `status: slaStatusSchema`
  - `responseStatus: slaStatusSchema`
  - `remainingWorkingMinutes: z.number().int()`
  - `responseAtRiskAt: z.string()`
  - `resolutionAtRiskAt: z.string()`

### 4. REST API endpoints (`apps/api/src/modules/sla/presentation/sla.controller.ts`)

Protected by `JwtAuthGuard` + `RolesGuard`; proxied through `apps/web` BFF `/api/sla/*` (`AD-3`, `AD-7`).

| Method & Path | Roles | Contract | Notes |
| --- | --- | --- | --- |
| `GET /sla/policies` | `ADMIN`, `MANAGER` | `SlaPolicyDto[]` | Ordered `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` |
| `PUT /sla/policies/:priority` | `ADMIN` | Body: `UpdateSlaPolicyRequest` → `SlaPolicyDto` | Updates policy row; does **not** mutate existing `WorkOrder` snapshots (`INV-7`) |
| `GET /sla/calendar` | `ADMIN`, `MANAGER` | `BusinessCalendarSettingDto` | Returns singleton row `id = 1` |
| `PUT /sla/calendar` | `ADMIN` | Body: `UpdateBusinessCalendarRequest` → `BusinessCalendarSettingDto` | Validates IANA `timeZone` via `IANAZone.isValidZone` (`luxon`) and `endMinute > startMinute` |

### 5. Domain events (`@nestjs/event-emitter`, `AD-8`)

| Event Name | Payload | Trigger |
| --- | --- | --- |
| `sla.at-risk` | `{ workOrderId, number, kind: 'RESPONSE' \| 'RESOLUTION', priority, dueAt, assigneeId, requesterId, occurredAt }` | First time `now >= atRiskAt` and `now < dueAt` with corresponding `*AtRiskNotifiedAt == null` |
| `sla.breached` | `{ workOrderId, number, kind: 'RESPONSE' \| 'RESOLUTION', priority, dueAt, assigneeId, requesterId, occurredAt }` | First time `now >= dueAt` with corresponding `*BreachedNotifiedAt == null` |

## Data schema and migrations

**Zero Prisma schema migrations required.** Every required table, column, and index already exists in [schema.prisma](../../../../../apps/api/prisma/schema.prisma):

- `SlaPolicy` (`priority` PK, `responseMinutes`, `resolutionMinutes`, `calendar`, `atRiskThresholdPercent`)
- `BusinessCalendarSetting` (`id = 1` singleton, `workingDays Int[]`, `startMinute`, `endMinute`, `timeZone`, `updatedAt`)
- `WorkOrder` SLA snapshot, clock, and alert columns + `@@index([status, resolutionDueAt])` and `@@index([status, responseDueAt])`

**Seed update (`apps/api/prisma/seed.ts`):** Add idempotent `upsert` calls for:

| Row | Default values |
| --- | --- |
| `BusinessCalendarSetting` (`id = 1`) | `workingDays: [1, 2, 3, 4, 5]`, `startMinute: 480` (`08:00`), `endMinute: 1020` (`17:00`), `timeZone: 'UTC'` `[Default seed: UTC for deterministic local demo; Admin can change via Settings]` |
| `SlaPolicy` (`CRITICAL`) | `responseMinutes: 60`, `resolutionMinutes: 240`, `calendar: ALWAYS_ON`, `atRiskThresholdPercent: 80` |
| `SlaPolicy` (`HIGH`) | `responseMinutes: 240`, `resolutionMinutes: 1440`, `calendar: BUSINESS_HOURS`, `atRiskThresholdPercent: 80` |
| `SlaPolicy` (`MEDIUM`) | `responseMinutes: 480`, `resolutionMinutes: 2880`, `calendar: BUSINESS_HOURS`, `atRiskThresholdPercent: 80` |
| `SlaPolicy` (`LOW`) | `responseMinutes: 1440`, `resolutionMinutes: 7200`, `calendar: BUSINESS_HOURS`, `atRiskThresholdPercent: 80` |

**Env validation (`apps/api/src/shared/infrastructure/env.ts`):** Add `REDIS_URL: z.url()` (matching `.env.example`).

## Component and state flows

### SLA clock lifecycle

```mermaid
stateDiagram-v2
  [*] --> Running: createRequest (snapshot policy + calendar)
  Running --> Running: start (set respondedAt, stop response clock)
  Running --> Paused: hold (set holdStartedAt)
  Paused --> Running: resume (add pausedWorkingMinutes, shift resolutionDueAt)
  Running --> Stopped: complete (set resolvedAt, stop resolution clock)
  Stopped --> Running: reject (add Completed wait minutes, shift resolutionDueAt, clear resolvedAt)
  Stopped --> Closed: verify (terminal)
  Running --> Closed: cancel (terminal)
  Paused --> Closed: cancel (terminal)
```

### BullMQ SLA monitoring & idempotent alert flow

```mermaid
sequenceDiagram
  participant Scheduler as BullMQ Repeatable Job (1 min)
  participant Worker as SlaMonitorProcessor
  participant Repo as PrismaSlaMonitorRepository
  participant Cal as BusinessCalendar (domain)
  participant Bus as EventEmitter2 (AD-8)

  Scheduler->>Worker: tick (jobId: sla-check-tick)
  Worker->>Repo: load BusinessCalendarSetting + open WorkOrders (status not in VERIFIED, CANCELLED, COMPLETED, ON_HOLD)
  loop Each candidate WorkOrder
    Worker->>Cal: evaluateStatus(snapshot, status, clock.now())
    alt threshold crossed AND *NotifiedAt is null
      Worker->>Repo: updateMany WHERE id = wo.id AND <flag> IS NULL SET <flag> = now
      alt updated count == 1
        Worker->>Bus: emit('sla.at-risk' | 'sla.breached', payload)
      else updated count == 0
        Note over Worker: Already claimed by another tick/worker — skip
      end
    end
  end
```

- **Pause safety:** `ON_HOLD` work orders are excluded from resolution alert scans because their resolution clock is paused.
- **Response clock check:** Only `NEW` and `ASSIGNED` work orders (`respondedAt == null`) are evaluated for response at-risk/breach flags.
- **Failure recovery:** If a tick fails midway or Redis reconnects, the next 1-minute tick re-evaluates open rows; already-claimed flags remain non-null so alerts never duplicate.
- **Queue discipline:** Disable automatic BullMQ worker startup when `NODE_ENV === 'test'` (or gate behind an env flag) so unit and Supertest tests run cleanly without leaking open Redis handles.

## Invariants and decisions

### AD-16 — Strict creation-time SLA snapshot isolation (no triage re-snapshot)
- **Binds:** `sla`, `work-orders`
- **Prevents:** Ambiguity between `INV-7` (snapshot at creation) and `AssignWorkOrderUseCase` priority edits, plus unexpected due-date jumps when Managers reassign work.
- **Rule:** `work-orders` computes and snapshots `SlaPolicy` targets and `slaCalendar` exactly once at `WorkOrder` creation. Triage priority updates and reassignments in `AssignWorkOrderUseCase` shall not alter existing SLA snapshot columns or due dates. `[ADOPTED]`
- **Why:** Matches `INV-7` literally and keeps SLA calculations predictable and auditable across `OKR-2`.

### AD-17 — Server-computed SLA status in `SlaSnapshotDto`
- **Binds:** `sla`, `work-orders`, `apps/web`
- **Prevents:** Drift between backend `BUSINESS_HOURS` math and browser wall-clock countdowns in `badges.tsx` over nights, weekends, and DST transitions.
- **Rule:** `apps/api` shall compute `status`, `responseStatus`, `remainingWorkingMinutes`, `responseAtRiskAt`, and `resolutionAtRiskAt` through the pure-domain `BusinessCalendar` and return them on `SlaSnapshotDto`. `apps/web` shall render badges from these server-computed fields rather than re-implementing business-hours math in JS. `[ADOPTED]`
- **Why:** Preserves a single source of truth (`INV-1`) and satisfies `OKR-2`/`OKR-3` timezone fidelity.

### AD-18 — Async `SlaClockPort` owned by `work-orders`, implemented by `sla`
- **Binds:** `sla`, `work-orders`
- **Prevents:** Circular module imports between `work-orders` and `sla`, and avoids leaking `sla/infrastructure/` into `work-orders` (`AD-1`).
- **Rule:** `SlaClockPort` methods shall return `Promise<SlaSnapshot>`. `SlaModule` provides `DatabaseSlaClockAdapter` (loading `SlaPolicy` and `BusinessCalendarSetting` via repository ports and delegating math to `BusinessCalendar`), replacing `FallbackSlaClockAdapter` in `WorkOrdersModule`. `RejectWorkOrderUseCase` shall persist `resolvedAt`, `pausedWorkingMinutes`, and `resolutionDueAt`. `[ADOPTED]`
- **Why:** Cleanly completes the `AD-12` seam without violating `dependency-cruiser` rules.

### AD-19 — Atomic flag-claim BullMQ SLA monitor (1-minute cadence)
- **Binds:** `sla`, `notifications` (`E05`)
- **Prevents:** Duplicate `sla.at-risk` / `sla.breached` alerts under overlapping ticks, retries, or horizontal scaling.
- **Rule:** A repeatable BullMQ job runs every 1 minute on Redis, evaluates eligible open `WorkOrder` rows via `BusinessCalendar` using the existing `[status, responseDueAt]` and `[status, resolutionDueAt]` indexes, claims each alert flag with a conditional `updateMany({ where: { id, <flag>: null }, data: { <flag>: now } })`, and emits `sla.at-risk` / `sla.breached` via `@nestjs/event-emitter` (`AD-8`) only when `count === 1`. `[ADOPTED]`
- **Why:** Guarantees at-most-once alert emission without distributed locks or extra tables (`OKR-2`).

## Stack

New dependencies to add to `apps/api/package.json` (lock exact versions in `pnpm-lock.yaml` at build time):

| Name | Version | Role |
| --- | --- | --- |
| `luxon` | `latest` | Pure-domain IANA timezone & business-hours math (allowed in `domain/` by `.dependency-cruiser.cjs`) |
| `@types/luxon` | `latest` | TypeScript definitions for Luxon |
| `bullmq` | `latest` | Redis-backed repeatable SLA monitoring queue & worker (`infrastructure/` only) |
| `ioredis` | `latest` | Redis client for BullMQ (`infrastructure/` only) |

## Spine impact and deferred

- **Parent spine (`arch-spine-maintainly.md`) updates:**
  - Register `contract.yaml` for `E03` (`sla` REST endpoints + `sla.at-risk`/`sla.breached` events) in the **Contract index** during finalize or build.
  - No existing spine `AD-1`–`AD-8` is contradicted or amended.
- **Note on `UJ-2` vs `INV-7`:** `UJ-2` mentions Manager setting priority during triage and snapshotting the matching SLA policy; per `AD-16`, Epic 3 follows `INV-7` (snapshot strictly at creation). If triage re-snapshotting is ever desired, it can be introduced via a future ADR amending `INV-7`.
- **Deferred to `bmad-build`:**
  - Exact NestJS module wiring order between `SlaModule` and `WorkOrdersModule` (to avoid circular DI; e.g., `SlaModule` exports `SlaClockPort` token/provider and `WorkOrdersModule` imports `SlaModule`).
  - Admin `/settings/sla` page layout using stock shadcn/ui components and `apps/web/src/app/api/sla/*` BFF proxy routes.
  - Exact Jest/Testcontainers test file layout for weekend, DST, after-hours, hold-pause, and rejection-resume cases (`>= 85%` domain coverage target, `>= 95%` stretch per `OKR-3`).
  - Consumer wiring of `sla.at-risk` and `sla.breached` into `Notification` rows and Mailpit emails (owned by `E05`).

## Open questions

None blocking slicing or build.
