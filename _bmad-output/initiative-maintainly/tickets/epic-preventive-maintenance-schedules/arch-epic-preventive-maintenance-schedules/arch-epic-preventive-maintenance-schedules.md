---
title: "Preventive Maintenance Schedules — Epic Technical Design"
template: arch-epic
label: "Epic Technical Design"
version: 1.1.0
category: delivery
status: final
created: "2026-12-28"
updated: "2026-12-28"
sources:
  - "../epic-preventive-maintenance-schedules.md"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../arch-spine-maintainly/arch-spine-maintainly.md"
  - "../../../../../apps/api/prisma/schema.prisma"
  - "../../../../../apps/api/src/modules/work-orders/domain/work-order.aggregate.ts"
  - "../../../../../apps/api/src/modules/work-orders/application/work-order.repository.ts"
  - "../../../../../apps/api/src/modules/work-orders/domain/errors.ts"
  - "../../../../../apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts"
  - "../../../../../apps/web/src/components/shell/app-shell.tsx"
  - "../../../../../packages/contracts/src/enums.ts"
---

# Preventive Maintenance Schedules — Epic Technical Design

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

This document specifies the technical design for [epic-preventive-maintenance-schedules.md](../epic-preventive-maintenance-schedules.md) (`E04`), grounded in [prd-maintainly.md](../../../../prd-maintainly/prd-maintainly.md#e04-preventive-maintenance-schedules) and [arch-spine-maintainly.md](../../../../arch-spine-maintainly/arch-spine-maintainly.md).

- **Owned capability:** `CAP-5` (Preventive Maintenance Schedules).
- **Target OKRs:** Clean-clone demo time (`OKR-1`: `<= 10 min` Good), end-to-end flow and SLA fidelity (`OKR-2`: PM generation passes tests and demo), and domain purity and CI quality (`OKR-3`: `dependency-cruiser` passes with `0` illegal imports and `>= 85%` domain unit coverage).
- **Bound invariants:** Domain purity (`INV-1`), deterministic time (`INV-2`), SLA snapshot isolation (`INV-7`), and idempotent PM generation (`INV-9`).
- **Inherited spine decisions:** Clean Architecture layers (`AD-1`), ports and adapters (`AD-2`), `httpOnly` cookie auth (`AD-3`), single tenant and business-hours calendar (`AD-4`), application DI and shared enum boundary (`AD-6`), Next.js BFF proxy (`AD-7`), and after-commit domain events (`AD-8`).

## Codebase grounding

- **Persistence ([schema.prisma](../../../../../apps/api/prisma/schema.prisma)):** `MaintenanceSchedule` (lines 312–332) exists with `@@index([active, nextDueDate])` and `@@index([assetId])`. `WorkOrder` (lines 182–183, 221) already contains `scheduleId`, `scheduledFor`, and `@@unique([scheduleId, scheduledFor])`. `WorkOrderStatusHistory.actorId` (line 236) is currently non-nullable `@db.Uuid`.
- **WorkOrder aggregate ([work-order.aggregate.ts](../../../../../apps/api/src/modules/work-orders/domain/work-order.aggregate.ts)):**
  - `complete()` (lines 482–512) already blocks completion with `ChecklistIncompleteError` (`CHECKLIST_INCOMPLETE`) when any `item.required && !item.done`.
  - `assertAssetAssignable()` (lines 100–104) already rejects `AssetStatus.RETIRED` with `AssetRetiredError` (`ASSET_RETIRED`).
  - `WorkOrderProps` does not yet carry `scheduleId` or `scheduledFor`.
  - `createRequest()` hardcodes `source: WorkOrderSource.REQUEST` and `requesterId: params.actor.userId`.
- **WorkOrder repository ([work-order.repository.ts](../../../../../apps/api/src/modules/work-orders/application/work-order.repository.ts)):** `StatusHistoryWriteEntry.actorId` is typed as non-nullable `string`. No preventive creation method exists yet.
- **BullMQ worker pattern ([sla-monitor.processor.ts](../../../../../apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts)):** `SlaMonitorProcessor` creates `IORedis` + `Queue` + `Worker`, registers a repeating schedule via `upsertJobScheduler`, and skips initialization when `NODE_ENV === 'test'`.
- **Shared enums ([enums.ts](../../../../../packages/contracts/src/enums.ts)):** `WorkOrderSource.PREVENTIVE` and `IntervalUnit` (`DAY`, `MONTH`) already exist.
- **Missing module:** `apps/api/src/modules/maintenance/` does not exist yet and is not imported in [app.module.ts](../../../../../apps/api/src/app.module.ts).
- **Web shell ([app-shell.tsx](../../../../../apps/web/src/components/shell/app-shell.tsx)):** Existing nav routes are `/dashboard`, `/work-orders`, `/assets`, `/admin/users`, and `/admin/sla`. No schedules route exists yet.

## Story seam contracts

### Shared contracts (`packages/contracts/src/maintenance.ts`)

Exported from `packages/contracts/src/index.ts`. Zod schemas follow `packages/contracts/src/work-orders.ts` conventions:

| Schema / Type | Purpose |
| --- | --- |
| `intervalUnitSchema` | `z.enum(IntervalUnit)` (`DAY` \| `MONTH`) |
| `checklistTemplateItemSchema` | `{ label: string (trimmed, 1–200 chars), required: boolean (default true) }` |
| `createMaintenanceScheduleSchema` | `{ assetId: uuid, title: string (1–200), description?: string \| null, priority: Priority, intervalValue: int (>= 1), intervalUnit: IntervalUnit, leadTimeDays: int (0–365, default 7), nextDueDate: YYYY-MM-DD, checklistTemplate: ChecklistTemplateItem[], active?: boolean (default true) }` |
| `updateMaintenanceScheduleSchema` | Partial update of `title`, `description`, `priority`, `intervalValue`, `intervalUnit`, `leadTimeDays`, `nextDueDate`, `checklistTemplate`, `active` |
| `maintenanceScheduleDtoSchema` | Full schedule read model including joined `assetName`, `assetStatus`, and `locationId` / `locationName` |
| `listMaintenanceSchedulesQuerySchema` | Optional filters: `assetId`, `active` (boolean), `search`, `page`, `pageSize` |
| `runPreventiveGenerationResultSchema` | `{ runAt: ISO string, businessDate: YYYY-MM-DD, evaluated: int, created: int, skippedExisting: int, skippedRetired: int, errors: int }` |

### REST API endpoints (`MaintenanceController`, route prefix `/maintenance/schedules`)

Proxied by Next.js BFF Route Handlers under `apps/web/src/app/api/maintenance/schedules/*` (`AD-7`):

| Method & Path | Roles | Behavior |
| --- | --- | --- |
| `GET /maintenance/schedules` | `ADMIN`, `MANAGER` | Lists schedules with pagination and optional `assetId` / `active` filters |
| `GET /maintenance/schedules/:id` | `ADMIN`, `MANAGER` | Returns single `MaintenanceScheduleDto` (`404 SCHEDULE_NOT_FOUND` if missing) |
| `POST /maintenance/schedules` | `ADMIN` | Creates schedule. Rejects `AssetStatus.RETIRED` with `409 ASSET_RETIRED` |
| `PATCH /maintenance/schedules/:id` | `ADMIN` | Updates schedule fields or toggles `active` |
| `DELETE /maintenance/schedules/:id` | `ADMIN` | Soft-deactivates (`active = false`) instead of hard delete to preserve `WorkOrder.scheduleId` history |
| `POST /maintenance/schedules/run` | `ADMIN` | Runs `RunPreventiveGenerationUseCase` immediately with the current `Clock.now()` and returns `RunPreventiveGenerationResultDto` |

### Cross-module ports and domain seams

- **`WorkOrder.createPreventive(params)`** in [work-order.aggregate.ts](../../../../../apps/api/src/modules/work-orders/domain/work-order.aggregate.ts):
  - Accepts `id`, `title`, `description`, `locationId`, `assetId`, `priority`, `scheduleId`, `scheduledFor` (`Date`), `sla` (`SlaSnapshot`), `checklist` (`ChecklistItemSnapshot[]`), and `now`.
  - Sets `source: WorkOrderSource.PREVENTIVE`, `status: WorkOrderStatus.NEW`, `requesterId: null`, `assigneeId: null`, `version: 0`.
  - Enforces non-empty trimmed `title`.
- **`WorkOrderRepository.createPreventiveIfAbsent(workOrder, historyEntry)`** (exported by `WorkOrdersModule`):
  - Writes `WorkOrder`, `ChecklistItem[]`, and initial `WorkOrderStatusHistory` (`actorId: null`) in a single Prisma transaction.
  - Catches Prisma unique-constraint violation `P2002` on `(scheduleId, scheduledFor)` and returns `{ created: false }` instead of throwing (`INV-9`).
- **After-commit event (`AD-8`):** Only when `created === true`, `RunPreventiveGenerationUseCase` publishes `WORK_ORDER_EVENTS.CREATED` with `actorId: null` (or omitted) via `WorkOrderEventPublisher`.
  - Note: verify downstream listeners in `E05` handle nullable `actorId` cleanly.
- **Schedule domain calculator (`apps/api/src/modules/maintenance/domain/schedule-calculator.ts`):** Pure TypeScript using `luxon` (`INV-1`, `INV-2`):
  - `toBusinessDateString(nowUtc: Date, timeZone: string): string` (`YYYY-MM-DD`).
  - `isScheduleDue(schedule, todayBusinessDate: string): boolean` — returns `true` when `schedule.active && todayBusinessDate >= addDays(schedule.nextDueDate, -schedule.leadTimeDays)`.
  - `computeNextDueDate(currentDueDate: string, intervalValue: number, intervalUnit: IntervalUnit): string` — adds `days` or `months` using Luxon calendar math (preserving month-end clamping, e.g., Jan 31 + 1 month → Feb 28/29).
  - `advancePastOrEqual(currentDueDate, intervalValue, intervalUnit, minExclusiveDate): string` — loops `computeNextDueDate` so missed runs advance `nextDueDate` cleanly without generating a historical storm (at most one due occurrence per run per schedule).
- **Web UI route:** `/admin/schedules` (matching `/admin/sla` and `/admin/users` in [app-shell.tsx](../../../../../apps/web/src/components/shell/app-shell.tsx)).
  - `ADMIN`: full CRUD, active toggle, checklist template editor, and "Generate due now" button calling `POST /api/maintenance/schedules/run`.
  - `MANAGER`: read-only list and schedule detail view.
  - `REQUESTER` / `TECHNICIAN`: hidden from nav; direct route navigation shows the existing `403` `ForbiddenNotice`.

## Data schema and migrations

```mermaid
erDiagram
  Asset ||--o{ MaintenanceSchedule : has_schedule
  Location ||--o{ WorkOrder : at_location
  Asset ||--o{ WorkOrder : subject_of
  MaintenanceSchedule ||--o{ WorkOrder : generates
  WorkOrder ||--o{ ChecklistItem : contains
  WorkOrder ||--o{ WorkOrderStatusHistory : records
```

### Existing tables reused as-is

- `MaintenanceSchedule`: `id`, `assetId`, `title`, `description`, `priority`, `intervalValue`, `intervalUnit`, `leadTimeDays`, `nextDueDate` (`@db.Date`), `checklistTemplate` (`Json`), `active`, `createdAt`, `updatedAt`. Indexes: `@@index([active, nextDueDate])`, `@@index([assetId])`.
- `WorkOrder`: `scheduleId` (`@db.Uuid?`), `scheduledFor` (`@db.Date?`), `source` (`PREVENTIVE`), `requesterId` (`@db.Uuid?`), `@@unique([scheduleId, scheduledFor])`.
- `ChecklistItem`: `workOrderId`, `position`, `label`, `required`, `done`, `doneAt`, `doneById`.

### Required migration

One additive, backward-compatible Prisma migration:

- **`WorkOrderStatusHistory.actorId`:** change from `String @db.Uuid` to `String? @db.Uuid` (matches `AuditEntry.actorId` and `WorkOrder.requesterId`).
- **Rollback safety:** Safe to leave nullable on rollback unless rows with `actorId IS NULL` exist; revert would require backfilling null rows first.
- **No backfill required** for existing rows.

## Component and state flows

### BullMQ PM generation worker (`PmGenerationProcessor`)

Follows the exact `SlaMonitorProcessor` pattern in `apps/api/src/modules/sla/infrastructure/sla-monitor.processor.ts`:

- Queue name: `pm-generation`; scheduler job ID: `pm-generation-tick`.
- Skips Redis/Queue/Worker startup when `NODE_ENV === 'test'`.
- Runs on an **hourly** `upsertJobScheduler` interval (`3_600_000` ms) gated to `>= 01:00` in `BusinessCalendarSetting.timeZone` so edits to `BusinessCalendarSetting.timeZone` take effect automatically without re-registering a cron expression. Because generation is idempotent per `(scheduleId, scheduledFor)`, repeated checks on the same business date create zero duplicate work orders.

### Idempotent generation sequence

```mermaid
sequenceDiagram
  autonumber
  participant Trigger as BullMQ / Admin POST /run
  participant UC as RunPreventiveGenerationUseCase
  participant Repo as MaintenanceScheduleRepository
  participant Sla as SlaClockPort
  participant WoRepo as WorkOrderRepository
  participant Events as WorkOrderEventPublisher

  Trigger->>UC: execute()
  UC->>Repo: findDueActiveSchedules(businessDate)
  loop Each due active schedule
    UC->>UC: Check asset.status !== RETIRED
    alt Asset is RETIRED
      UC->>UC: Increment skippedRetired (do not create WO)
    else Asset is assignable
      UC->>Sla: computeInitialSnapshot(schedule.priority, now)
      UC->>WoRepo: createPreventiveIfAbsent(workOrder, history(actorId: null))
      alt Created (new row)
        WoRepo-->>UC: { created: true, workOrder }
        UC->>Repo: advanceNextDueDate(schedule.id, nextDueDate)
        UC->>Events: publish(WORK_ORDER_EVENTS.CREATED)
      else P2002 duplicate (scheduleId, scheduledFor)
        WoRepo-->>UC: { created: false }
        UC->>Repo: advanceNextDueDate(schedule.id, nextDueDate)
        UC->>UC: Increment skippedExisting
      end
    end
  end
  UC-->>Trigger: RunPreventiveGenerationResultDto
```

### Failure modes

- **Duplicate execution (concurrent worker or manual run):** `@@unique([scheduleId, scheduledFor])` rejects the second insert with `P2002`. The repository returns `{ created: false }`, and the run still advances `nextDueDate` if it has not yet moved past `scheduledFor`.
- **Asset retired after schedule creation:** The generation loop skips the schedule, increments `skippedRetired`, logs a warning via `nestjs-pino`, and does not create a `WorkOrder`.
- **Single-schedule error:** Caught per schedule, logged via `nestjs-pino`, increments `errors`, and does not abort remaining schedules in the batch.
- **Incomplete checklist on PM work order:** Existing `WorkOrder.complete()` throws `ChecklistIncompleteError` (`409 CHECKLIST_INCOMPLETE`) whenever any `required` checklist item has `done === false`.

## Invariants and decisions

Continuing above parent spine `AD-8`:

### AD-9 — Nullable `actorId` on system-generated status history `[ADOPTED]`
- **Binds:** `work-orders`, `maintenance`, `apps/api/prisma/schema.prisma`
- **Prevents:** Synthetic sentinel UUIDs or fake system `User` rows polluting user tables and audit trails.
- **Rule:** `WorkOrderStatusHistory.actorId` shall accept `null` for system-originated transitions such as BullMQ preventive work-order generation.
- **Why:** Matches existing nullable `WorkOrder.requesterId` and `AuditEntry.actorId` conventions with one minimal migration.

### AD-10 — Single idempotent use case for cron and manual PM generation `[ADOPTED]`
- **Binds:** `maintenance`, `work-orders`
- **Prevents:** Drift between scheduled generation and manual demo/admin runs, and duplicate work orders under retries or concurrent execution.
- **Rule:** Both `PmGenerationProcessor` and `POST /maintenance/schedules/run` shall call `RunPreventiveGenerationUseCase`, relying on PostgreSQL `@@unique([scheduleId, scheduledFor])` and `P2002` handling to enforce `INV-9`.
- **Why:** Preserves deterministic idempotency and supports `OKR-1` (`<= 10 min` demo verification) without special-case demo scripts.

### AD-11 — `/admin/schedules` route with Admin write and Manager read-only RBAC `[ADOPTED]`
- **Binds:** `apps/web`, `maintenance`
- **Prevents:** Navigation drift from `/admin/sla` and `/admin/users`, and unauthorized schedule mutation.
- **Rule:** The web app shall expose preventive schedule management at `/admin/schedules`, restricting write operations (`POST`, `PATCH`, `DELETE`, `POST /run`) to `ADMIN` while granting read-only access to `MANAGER`.
- **Why:** Matches the live `app-shell.tsx` admin route pattern and the `E04` ticket requirement for Admin-managed schedules.

## Stack

No new packages are required. Epic 4 reuses verified workspace dependencies already installed in `apps/api/package.json`: `bullmq` (`^6.9.2`), `ioredis` (`^6.2.0`), `luxon` (`^3.7.2`), `@prisma/client` (`^7.10.1`), and `zod` (`^4.6.7`).

## Spine impact and deferred

### Parent `arch-spine` impacts

- **Capability map row update:** In [arch-spine-maintainly.md](../../../../arch-spine-maintainly/arch-spine-maintainly.md#capability-map), the `FR-5` Preventive Maintenance web route should be noted as `(app)/admin/schedules` (replacing `(dashboard)/schedules`) to match live `apps/web` conventions (`AD-11`).
- **Contract index:** Register `packages/contracts/src/maintenance.ts` when Epic 4 stories ship.
- **AD conflicts:** None.

### Deferred to `bmad-build`

- Exact NestJS file layout inside `apps/api/src/modules/maintenance/`.
- Prisma repository query optimization for `findDueActiveSchedules` (note `leadTimeDays` filter can be evaluated in SQL or in-memory against active rows, which is small for single-tenant demo/FM scale).
- Exact shadcn/ui component composition on `/admin/schedules` and inline checklist template row editor UX.
- Seed data additions (2–3 sample active schedules with checklists in `apps/api/prisma/seed.ts`) for `OKR-1`/`OKR-2`.

## Open questions

None. All architectural seams and defaults are settled for story slicing and implementation.
