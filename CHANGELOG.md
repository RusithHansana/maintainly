# Changelog

All notable changes to Maintainly are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once tagged releases begin.

## [Unreleased]

### Added

- **Preventive maintenance schedules API, `/admin/schedules` UI, and Preventive work-order checklist UX (Epic 4, Story 4.2):**
  - Extended `workOrderSummarySchema` / `workOrderDetailSchema` and `PrismaWorkOrderRepository` with optional `scheduleId`, `scheduledFor`, `checklistRequiredDone`, `checklistRequiredTotal`, and `scheduleTitle` fields without N+1 queries.
  - Added schedule CRUD errors (`ScheduleNotFoundError`, `AssetNotFoundError`, `AssetRetiredError`), extended `MaintenanceScheduleRepository` / `PrismaMaintenanceScheduleRepository`, added CRUD use cases (including `409 ASSET_RETIRED` guard and soft deactivation via `active = false`), and registered `MaintenanceController` (`/maintenance/schedules`, with `POST /run` reusing `RunPreventiveGenerationUseCase`, `ADMIN` writes, `MANAGER` reads).
  - Added Next.js cookie-only BFF proxy routes under `/api/maintenance/schedules/*`, added the `Schedules` nav link for `ADMIN`/`MANAGER`, and built `/admin/schedules` with `ForbiddenNotice` gating, desktop table/mobile cards, filters, summary stats, **Generate due now** trigger with dismissible summary banner, and a `max-w-[500px]` Create/Edit/View side `Sheet` with retired-asset disabling, lead-time preview, checklist builder, and Manager read-only mode.
  - Updated `/work-orders` and `/work-orders/[id]` with the `PreventivePill` (`sla-track-*`), `X/Y req done` counter, scheduled date and role-gated schedule link, checklist progress bar, disabled **Complete** gate with remaining count hint, and inline amber `409 CHECKLIST_INCOMPLETE` alert preserving completion notes.
  - Added unit tests (`manage-schedules.use-cases.spec.ts`) and e2e tests (`apps/api/test/maintenance.e2e-spec.ts`).
- **Hourly BullMQ PM generation worker and demo seed schedules (Epic 4, Story 4.3):**
  - Added `PmGenerationProcessor` in `apps/api/src/modules/maintenance/infrastructure/` (registered in `MaintenanceModule`) mirroring `SlaMonitorProcessor`: hourly `pm-generation-tick` repeatable scheduler on queue `pm-generation`, gated to `>= 01:00` in `BusinessCalendarSetting.timeZone` (UTC fallback with warning), disabled when `NODE_ENV === 'test'`, and cleaning up initialized clients before rethrowing on startup failure (`E04-REQ-06`, `INV-1`, `INV-2`, `INV-9`).
  - Added unit tests (`pm-generation.processor.spec.ts`) and e2e coverage (`apps/api/test/pm-generation.e2e-spec.ts`) verifying the hour gate, UTC fallback, test-mode scheduler skip, startup cleanup, and idempotent PM generation.
  - Extended `apps/api/prisma/seed.ts` to idempotently upsert `AssetType` records (`HVAC`, `Electrical`, `Plumbing`, `General`), 3 active demo `Asset` records attached to `HQ-A`, and 3 active `MaintenanceSchedule` records with deterministic UUIDs and checklist templates.
- **Pure-domain PM schedule calculator, shared contracts, nullable history actor, and idempotent preventive generation (Epic 4, Story 4.1):**
  - Added `packages/contracts/src/maintenance.ts` (re-exported from `index.ts`) with Zod schemas and DTO types for schedules, checklist templates, query filters, and generation run results; made `actorId` nullable on `workOrderStatusHistoryEntrySchema` and `workOrderCreatedEventSchema`.
  - Added Prisma migration `20261228104000_nullable_history_actor_id` making `WorkOrderStatusHistory.actorId` nullable (`AD-9`), regenerated the Prisma client, and mapped `null` history actors to `'System'` in `PrismaWorkOrderRepository`.
  - Added `scheduleId`/`scheduledFor` props and `WorkOrder.createPreventive` on the `WorkOrder` aggregate, plus transactional `WorkOrderRepository.createPreventiveIfAbsent` catching Prisma `P2002` (`INV-9`), and exported `WorkOrderEventPublisher` from `WorkOrdersModule`.
  - Scaffolded `apps/api/src/modules/maintenance/` (registered in `AppModule`) with pure-domain Luxon `schedule-calculator.ts` (`toBusinessDateString`, `isScheduleDue`, `computeNextDueDate`, `advancePastOrEqual`, `INV-1`/`INV-2`), `MaintenanceScheduleRepository` / `PrismaMaintenanceScheduleRepository`, and `RunPreventiveGenerationUseCase` (`AD-10`).
- **BullMQ 1-minute SLA alert monitor and idempotent event emission (Epic 3, Story 3.3):**
  - Added `bullmq` and `ioredis` dependencies to `apps/api` and validated `REDIS_URL` in `envSchema`.
  - Added `SlaMonitorRepository`, `SlaEventPublisherPort`, and `RunSlaMonitorTickUseCase` using `BusinessCalendar` and `Clock` to evaluate open work orders, exclude `ON_HOLD`/`COMPLETED`/`VERIFIED`/`CANCELLED` orders, limit response alerts to `NEW`/`ASSIGNED` orders with `respondedAt === null`, and emit `sla.at-risk` / `sla.breached` only after atomically claiming nullable `*NotifiedAt` flags (`AD-19`, `INV-1`, `INV-2`).
  - Added `PrismaSlaMonitorRepository` (conditional `updateMany`), `EventEmitterSlaPublisherAdapter`, and `SlaMonitorProcessor` (repeatable 1-minute `sla-check-tick` BullMQ scheduler/worker disabled when `NODE_ENV === 'test'`).
  - Added unit tests (`run-sla-monitor-tick.use-case.spec.ts`) and integration/e2e coverage (`apps/api/test/sla-monitor.e2e-spec.ts`).
- **SLA settings API, `/admin/sla` UI, and server-computed SLA badges (Epic 3, Story 3.2):**
  - Extended `slaSnapshotDtoSchema` with optional nullable alert-sent timestamps (`responseAtRiskNotifiedAt`, `responseBreachedNotifiedAt`, `resolutionAtRiskNotifiedAt`, `resolutionBreachedNotifiedAt`).
  - Added `findAllPolicies`, `upsertPolicy`, and `upsertCalendar` on `SlaConfigRepository` / `PrismaSlaConfigRepository`, plus `ListSlaPoliciesUseCase`, `UpdateSlaPolicyUseCase`, `GetBusinessCalendarUseCase`, `UpdateBusinessCalendarUseCase` (Luxon IANA timezone validation), and `SlaController` (`GET`/`PUT /sla/policies` and `/sla/calendar`, `ADMIN`/`MANAGER` reads, `ADMIN`-only writes).
  - Enriched `PrismaWorkOrderRepository` DTO mapping with server-computed SLA status fields via `BusinessCalendar.evaluateStatus` (loading the calendar once per query) and alert-sent timestamps (`AD-17`).
  - Added Next.js BFF proxy routes (`/api/sla/policies`, `/api/sla/policies/[priority]`, `/api/sla/calendar`), moved the strict `ADMIN` guard from `/admin/layout.tsx` to `/admin/users/layout.tsx`, added the `SLA` (`/admin/sla`) nav item for `ADMIN`/`MANAGER`, and built `/admin/sla` with read-only Manager mode, `44px` mobile touch targets, inline validation, and draft preservation on error.
  - Updated `SlaPill` to render strictly from server-computed SLA fields (with `Pending` fallback when absent), upgraded `/work-orders/[id]` with the dual **SLA Clocks** card, and added *"Changing priority does not reset SLA targets."* under the triage priority selector (`AD-16`).
  - Added `apps/api/test/sla.e2e-spec.ts` covering RBAC, invalid calendar/policy `400` responses, snapshot isolation (`INV-7`), and server-computed SLA fields on work order responses.
- **Pure-domain `BusinessCalendar`, async `SlaClockPort` wiring, and SLA seed defaults (Epic 3, Story 3.1):**
  - Added `SlaStatus` enum, `packages/contracts/src/sla.ts` Zod schemas/DTOs (`slaPolicySchema`, `updateSlaPolicyRequestSchema`, `businessCalendarSettingSchema`, `updateBusinessCalendarRequestSchema`, `slaAtRiskEventSchema`, `slaBreachedEventSchema`), and optional server-computed status fields on `slaSnapshotDtoSchema` (`status`, `responseStatus`, `remainingWorkingMinutes`, `responseAtRiskAt`, `resolutionAtRiskAt`).
  - Added `luxon` / `@types/luxon` to `apps/api` and implemented pure-domain `BusinessCalendar` (`addWorkingMinutes`, `subtractWorkingMinutes`, `workingMinutesBetween`, `evaluateStatus`) handling nights, weekends, DST spring-forward/fall-back transitions, and non-positive interval guards (`INV-1`, `INV-2`).
  - Added `SlaModule` with `SlaConfigRepository`, `PrismaSlaConfigRepository`, and async `DatabaseSlaClockAdapter` bound to `SlaClockPort`, replacing `FallbackSlaClockAdapter` in `WorkOrdersModule` without circular imports (`AD-18`).
  - Converted `SlaClockPort` methods to async `Promise<SlaSnapshot>`, updated all 6 work-order lifecycle use cases to `await` clock hooks, and persisted `resolvedAt: null`, `pausedWorkingMinutes`, and shifted `resolutionDueAt` atomically in `RejectWorkOrderUseCase`.
  - Updated `apps/api/prisma/seed.ts` to idempotently upsert singleton `BusinessCalendarSetting` (`id = 1`, `UTC`, Mon–Fri `08:00–17:00`) and all 4 `SlaPolicy` rows (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`).
  - Added unit tests for `BusinessCalendar`, updated async `SlaClockPort` unit tests, and added e2e coverage for DB-backed SLA snapshots, triage priority immutability (`INV-7`), and hold/resume/reject due-date shifting.
- **Comments and S3-proxied photo attachments with retry (Epic 2, Story 2.3):**
  - Extended `packages/contracts/src/work-orders.ts` with `commentSchema`, `createCommentRequestSchema`, `attachmentSchema`, attachment validation constants (`ALLOWED_ATTACHMENT_MIME_TYPES`, `MAX_ATTACHMENT_BYTES`, `MAX_ATTACHMENTS_PER_WORK_ORDER`), and `comments` / `attachments` on `workOrderDetailSchema`.
  - Added `AttachmentNotFoundError`, `AttachmentLimitReachedError`, and `WorkOrder.assertCanDeleteAttachment` (allowing `MANAGER`/`ADMIN`, or the uploader on non-terminal orders).
  - Extended `WorkOrderRepository` / `PrismaWorkOrderRepository` to hydrate ordered `comments` and `attachments` on detail responses and persist them outside `WorkOrder.version`.
  - Added `POST /work-orders/:id/comments`, `POST /work-orders/:id/attachments` (MIME, 10 MB, and 10-file cap validation with best-effort S3 rollback on DB insert failure), `GET /work-orders/:id/attachments/:attachmentId` (scoped streaming proxy with stored `Content-Type` and `Cache-Control: private, max-age=300`), and `DELETE /work-orders/:id/attachments/:attachmentId` (`204` with best-effort S3 cleanup).
  - Added `apps/web/src/lib/bff/proxy-binary-to-api.ts` for multipart uploads and binary downloads with transparent `401` cookie refresh (leaving `proxy-to-api.ts` unchanged) and wired `/api/work-orders/[id]/comments`, `/api/work-orders/[id]/attachments`, and `/api/work-orders/[id]/attachments/[attachmentId]`.
  - Added staged photo picker, sequential post-create uploads, preserved `WO-ID`, *Open Work Order* link, and per-photo *Retry* on `/work-orders/new`, plus Comments thread/composer (draft preserved across `409` reloads), Photos gallery with inline upload/retry and authorized delete, and single-overlay lightbox `Dialog` on `/work-orders/[id]`.
  - Added domain, use-case, and e2e tests covering comments, attachment validation/cap, DB rollback cleanup, scoped binary download, and delete authorization.
- **Field execution lifecycle, checklist gate, and optimistic concurrency (Epic 2, Story 2.2):**
  - Extended `packages/contracts/src/work-orders.ts` with `checklistItemSchema`, `toggleChecklistItemRequestSchema`, transition request schemas (`start`, `hold`, `resume`, `complete` with optional `completionNotes`, `verify`, `reject`), and `checklist` on `workOrderDetailSchema`.
  - Extended the pure-domain `WorkOrder` aggregate with `ChecklistItemSnapshot`, `ChecklistIncompleteError`, `ChecklistItemNotFoundError`, and `start`, `hold`, `resume`, `assertCanToggleChecklistItem`, `complete`, `verify`, and `reject` methods enforcing role and state checks before version checks.
  - Updated `PrismaWorkOrderRepository` to hydrate/map ordered `checklist` items, persist hold/completion/SLA fields atomically with `WorkOrderStatusHistory`, and update checklist items without bumping `WorkOrder.version`.
  - Added 7 REST endpoints (`POST /work-orders/:id/{start,hold,resume,complete,verify,reject}`, `PATCH /work-orders/:id/checklist/:itemId`), matching NestJS use cases using `Clock` and `SlaClockPort` hooks with after-commit `work-order.status-changed` events, and Next.js BFF proxy routes.
  - Added interactive Checklist card (44px native checkbox rows with scroll-to-checklist on `CHECKLIST_INCOMPLETE`), optional `completionNotes` draft + *Complete*, *Start Work* (on `/work-orders/[id]` and mobile `/work-orders` cards), *Put On Hold* / *Reject* dialogs, *Resume Work*, *Verify & Close*, and inline `409 VERSION_CONFLICT` reload banner preserving unsaved drafts.
  - Added unit tests and e2e full-lifecycle + `Promise.all` concurrent `expectedVersion` race test.
- **Work order creation, role-scoped queue, and triage/assignment (Epic 2, Story 2.1):**
  - Zod contracts in `packages/contracts/src/work-orders.ts` for create, list query, paginated response, detail with status history, assign, cancel, assignable technicians, and domain event payload shapes.
  - Pure-domain `WorkOrder` aggregate (`apps/api/src/modules/work-orders/domain/`) enforcing role-based create/view/assign/reassign/cancel rules, retired-asset guard (`ASSET_RETIRED`), trimmed cancellation reason, and terminal-state immutability (`INV-1`, `INV-5`).
  - `SlaClockPort` seam with `FallbackSlaClockAdapter` (24x7 `ALWAYS_ON` durations per `CRITICAL`/`HIGH`/`MEDIUM`/`LOW` priority) wired via NestJS DI (`AD-12`).
  - Transactional `PrismaWorkOrderRepository` with atomic optimistic locking (`updateMany` + `VERSION_CONFLICT`), `WorkOrderStatusHistory` persistence in the same transaction (`INV-8`), and after-commit `@nestjs/event-emitter` domain event publishing (`work-order.created`, `work-order.assigned`, `work-order.status-changed`).
  - REST endpoints (`POST /work-orders`, `GET /work-orders`, `GET /work-orders/technicians`, `GET /work-orders/:id`, `POST /work-orders/:id/assign`, `POST /work-orders/:id/cancel`) and Next.js BFF proxy routes (`/api/work-orders/**`).
  - Unit tests covering domain rules, `FallbackSlaClockAdapter`, all use cases, and rollback event non-emission (`work-order.aggregate.spec.ts`, `fallback-sla-clock.adapter.spec.ts`, `work-orders.use-cases.spec.ts`), plus Supertest e2e test suite (`apps/api/test/work-orders.e2e-spec.ts`).
  - Responsive `/work-orders` queue (mobile stacked cards `< 768px` and desktop TanStack Table `>= 768px` with search/status/priority filters, skeletons, role-specific empty states, and error retry), `/work-orders/new` cascading location & asset form (disabled `RETIRED` assets, `TECHNICIAN` `403` notice), and `/work-orders/[id]` detail page with SLA badge, immutable status history timeline, and single-overlay *Triage & Assign* and *Cancel* dialogs.
- **Facility location tree & asset registry (Epic 1, Story 1.2):**
  - Zod contracts in `packages/contracts` for locations, nested tree nodes, assets (with `locationId`, `status`, and `search` filters), asset types, and categories.
  - Clean Architecture `locations` module in `apps/api`: strict 4-level `SITE -> BUILDING -> FLOOR -> ROOM` nesting, normalized unique location `code` checks, delete guard returning `409 Conflict` when child locations, assets, or work orders exist, and `GET /locations/tree`.
  - Clean Architecture `assets` module in `apps/api`: `Asset` (`ACTIVE` default, non-destructive `RETIRED` status), `AssetType`, and `Category` endpoints (`GET /assets`, `GET /asset-types`, `GET /categories` for authenticated roles; `ADMIN`-only writes with `409` on duplicate serial/name).
  - Domain unit tests for location hierarchy rules and asset lifecycle rules (`location-hierarchy.spec.ts`, `asset-rules.spec.ts`).
  - Shared `@Roles()` decorator relocated to `apps/api/src/shared/presentation/roles.decorator.ts` (re-exported by `identity`) to preserve module boundaries under `dependency-cruiser`.
  - Next.js BFF proxy routes for `/api/locations/tree`, `/api/locations`, `/api/locations/[id]`, `/api/assets`, `/api/assets/[id]`, `/api/asset-types`, and `/api/categories`.
  - Role-gated `/assets` split-pane UI (320px location tree + scoped assets table / mobile cards), right-side `Sheet` forms for locations and assets, inline `+ Add type` creation inside the asset `Sheet`, delete confirmation dialog, status pills (`ACTIVE`, `UNDER_MAINTENANCE`, `OUT_OF_SERVICE`, `RETIRED`), read-only mode for `MANAGER`, and inline `403` notice for `REQUESTER`/`TECHNICIAN`.
  - `Assets` navigation item in the adaptive shell for `MANAGER` and `ADMIN`.
- **Monorepo bootstrap, cookie auth, & user management (Epic 1, Story 1.1):**
  - Turborepo + pnpm monorepo (`apps/api`, `apps/web`, `packages/contracts`, `packages/config`) with shared TypeScript, ESLint, and Prettier configs.
  - Docker Compose local infrastructure (`docker-compose.yaml`) with healthchecks for PostgreSQL 18, Redis 8, SeaweedFS (S3-compatible), and Mailpit, plus `.env.example`.
  - Prisma 7 schema (`apps/api/prisma/schema.prisma`) and idempotent demo seed (`apps/api/prisma/seed.ts`) for 4 roles, sample locations, asset types, categories, and assets.
  - Shared infrastructure ports (`Clock`, `FileStorage`, `EmailSender`) and adapters (`SystemClock`, `S3FileStorage`, `SmtpEmailSender`), Zod env validation, `nestjs-pino` redaction, and `DomainExceptionFilter`.
  - NestJS `identity` module with Argon2id password hashing, 15m JWT access tokens, 7d SHA-256 rotating refresh tokens, token-reuse revocation, atomic deactivation revocation, and RBAC guards.
  - Architecture boundary enforcement via `.dependency-cruiser.cjs`, `tools/depcruise-selftest.mjs`, `tools/check-web-storage.mjs`, and GitHub Actions CI (`.github/workflows/ci.yml`).
  - Next.js App Router web app with Graphite & Signal Teal theme tokens, BFF `httpOnly` cookie proxy with single-flight refresh rotation (`/api/auth/*`, `/api/users/*`), adaptive mobile-first shell, `/login`, `/admin/users`, `403` guard view, and role-landing placeholders (`/work-orders`, `/dashboard`).

### Fixed

- Added relative `.js` extension `moduleNameMapper` to `apps/api/test/jest-e2e.json` so Jest E2E tests resolve Prisma 7 generated client imports (`nodenext` style).
- Added missing `"dev": "nest start --watch"` script to `apps/api/package.json` so root `pnpm dev` starts both API and web apps.
- Preserved form inputs and newly created `AssetType` selection in `AssetSheet` when `asset-types` query refetches after inline `+ Add type` creation.
- Passed `items` to Base UI `<Select>` dropdowns in `asset-sheet.tsx`, `location-sheet.tsx`, and `assets-workspace.tsx` so human-readable labels display instead of raw UUIDs.
- Replaced `useEffect` form-reset logic in `AssetSheet` and `LocationSheet` with keyed inner form components to resolve `react-hooks/set-state-in-effect` lint errors in CI.

## Maintaining this changelog

- Record every user-facing feature, bug fix, breaking change, or notable infrastructure change under `## [Unreleased]` in the matching section (`Added`, `Changed`, `Fixed`, `Removed`, `Security`).
- Keep entries concise and outcome-focused (what changed and why it matters to users or developers), without dumping raw commit hashes or full file lists.
- When cutting a release, rename `## [Unreleased]` to `## [x.y.z] - YYYY-MM-DD` and add a fresh empty `## [Unreleased]` section at the top.
