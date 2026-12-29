---
title: "Work Order Lifecycle & Field Execution — Epic Technical Design"
template: arch-epic
label: "Epic Technical Design"
version: 1.1.0
category: delivery
status: final
created: "2026-12-25"
updated: "2026-12-25"
sources:
  - "../epic-work-order-lifecycle-field-execution.md"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../arch-spine-maintainly/arch-spine-maintainly.md"
  - "../../../../ux-system-maintainly/DESIGN.md"
  - "../../../../ux-system-maintainly/EXPERIENCE.md"
  - "../../../../../apps/api/prisma/schema.prisma"
---

# Work Order Lifecycle & Field Execution — Epic Technical Design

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

- **Epic ticket:** [epic-work-order-lifecycle-field-execution.md](../epic-work-order-lifecycle-field-execution.md) — owns Work Order Execution & Collaboration (`CAP-3`).
- **PRD:** [prd-maintainly.md](../../../../prd-maintainly/prd-maintainly.md#e02-work-order-lifecycle--field-execution) — targets clean-clone demo time `<= 10 min` (`OKR-1`), end-to-end 4-role flows including hold/reject/cancel/upload/409 (`OKR-2`), and `0` illegal domain imports with `>= 85%` domain coverage (`OKR-3`).
- **UX System Design:** [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md) and [EXPERIENCE.md](../../../../ux-system-maintainly/EXPERIENCE.md) — mobile-first Technician execution, one-tap *Start Work*, focused reason dialogs for *On Hold*, *Reject*, and *Cancel*, dedicated `/work-orders/[id]` route, inline `409 Conflict` reload banner preserving unsaved drafts, and per-photo upload retry.
- **Inherited invariants:**
  - Domain purity (`INV-1`) — `apps/api/src/modules/work-orders/domain/` imports zero NestJS, Prisma, or I/O modules.
  - Deterministic time (`INV-2`) — domain logic reads current time exclusively via `Clock`.
  - Cookie-only browser auth (`INV-3`) — `apps/web` never exposes JWTs to client JS.
  - Work order immutability (`INV-5`) — no hard delete; cancelled records transition to `CANCELLED` with a required reason.
  - Optimistic concurrency (`INV-6`) — stale `version` updates return HTTP `409 Conflict`.
  - Work order changelog (`INV-8`) — every status change appends `WorkOrderStatusHistory` atomically and emits an after-commit event for `AuditEntry`.
- **Parent Architecture Spine ([arch-spine-maintainly.md](../../../../arch-spine-maintainly/arch-spine-maintainly.md)):**
  - Clean Architecture layers (`AD-1`), ports & adapters (`AD-2`), and Application DI + shared enum boundary (`AD-6`).
  - `httpOnly` cookie auth (`AD-3`), Next.js BFF proxy & API-proxied photo uploads (`AD-7`), and swappable S3 `FileStorage` (`AD-5`).
  - Single tenant & one business-hours calendar (`AD-4`) and after-commit domain events (`AD-8`).
- **Sibling Epic 1 decisions in play (`AD-9`–`AD-11`):** Strict 4-level location hierarchy and non-destructive asset retirement (`AD-9` — `RETIRED` assets cannot receive new work orders), rotating hashed `RefreshToken` (`AD-10`), and idempotent seed/healthchecks (`AD-11`). Local decisions in this epic start at `AD-12`.

## Codebase grounding

Inspecting the live repository establishes what already exists from Epic 1 and the exact gaps Epic 2 fills:

- **Prisma schema already contains Epic 2 tables:** [apps/api/prisma/schema.prisma](../../../../../apps/api/prisma/schema.prisma#L163-L288) already defines `WorkOrder`, `WorkOrderStatusHistory`, `ChecklistItem`, `Comment`, and `Attachment` with all required foreign keys and indexes. Critically, `WorkOrder` has **non-nullable** SLA snapshot columns (`slaCalendar`, `responseTargetMinutes`, `resolutionTargetMinutes`, `responseDueAt`, `resolutionDueAt`).
- **Shared enums already exported:** [packages/contracts/src/enums.ts](../../../../../packages/contracts/src/enums.ts) already exports zero-dependency `Role`, `Priority`, `WorkOrderStatus`, `WorkOrderSource`, `CalendarKind`, and `AssetStatus` constants/types (`AD-6`).
- **Shared ports & error handling:**
  - [file-storage.port.ts](../../../../../apps/api/src/shared/domain/file-storage.port.ts) defines `putObject({ key, body, contentType })`, `getObject(key)`, and `deleteObject(key)` — implemented by [s3-file-storage.ts](../../../../../apps/api/src/shared/infrastructure/s3-file-storage.ts) (no signed URLs; matches API-proxied uploads/downloads in `AD-7`).
  - [errors.ts](../../../../../apps/api/src/shared/domain/errors.ts) and [domain-exception.filter.ts](../../../../../apps/api/src/shared/infrastructure/domain-exception.filter.ts) already map `NotFoundError` (`404`), `ConflictError` (`409`), `ForbiddenError` (`403`), and `ValidationError` (`400`) to the JSON error envelope `{ statusCode, error, message, code }`.
- **Gaps Epic 2 adds:**
  - `apps/api/src/modules/work-orders/` does not exist yet (only `identity`, `locations`, `assets` exist).
  - `packages/contracts/src/work-orders.ts` does not exist yet.
  - [proxy-to-api.ts](../../../../../apps/web/src/lib/bff/proxy-to-api.ts) only forwards JSON (`body?: string`, hardcodes `content-type: application/json`), so multipart photo uploads and binary attachment downloads require a binary/multipart BFF proxy helper with transparent token refresh.
  - `@nestjs/event-emitter` is not yet installed in [apps/api/package.json](../../../../../apps/api/package.json).

## Story seam contracts

All cross-story and cross-epic REST routes, query parameters, and response shapes introduced in Epic 2 are pinned in the companion [contract.yaml](contract.yaml) beside this document.

### REST API & BFF routes (`/work-orders/*` and `/api/work-orders/*`)

- **Creation & listing:**
  - `POST /work-orders` (`REQUESTER`, `MANAGER`, `ADMIN`) creates a `WorkOrder` in `NEW` status (`source: REQUEST`), rejects `RETIRED` assets (`409 Conflict`, code `ASSET_RETIRED`), validates `locationId` exists, snapshots initial SLA targets via `SlaClockPort`, appends the initial `WorkOrderStatusHistory` row (`fromStatus: null, toStatus: NEW`), and emits `work-order.created` after commit.
  - `GET /work-orders` lists work orders with filters (`status`, `priority`, `assigneeId`, `requesterId`, `locationId`, `assetId`, `search`, `page`, `pageSize`). Role scoping: `REQUESTER` sees only their own requested orders (`requesterId = actor.id`); `TECHNICIAN` sees only their assigned orders unless filtered by own `assigneeId`; `MANAGER` and `ADMIN` see all.
  - `GET /work-orders/:id` returns the full detail view including `history`, `checklist`, `comments`, `attachments` (metadata + proxy download URL), and current `version`. `REQUESTER` and `TECHNICIAN` receive `403 Forbidden` if accessing an order outside their scope.
- **State transitions (all require `expectedVersion` — stale version returns `409 Conflict`, code `VERSION_CONFLICT`):**
  - `POST /work-orders/:id/assign` (`MANAGER`, `ADMIN`) — sets `priority` and active `TECHNICIAN` `assigneeId`, transitions `NEW → ASSIGNED` (or reassigns while `ASSIGNED`/`IN_PROGRESS`/`ON_HOLD`), and emits `work-order.assigned` (plus `work-order.status-changed` if status changed).
  - `POST /work-orders/:id/start` (assigned `TECHNICIAN`) — transitions `ASSIGNED → IN_PROGRESS`, sets `respondedAt` on first start, and emits `work-order.status-changed`.
  - `POST /work-orders/:id/hold` (assigned `TECHNICIAN`, `MANAGER`, `ADMIN`) — requires non-empty `reason`, transitions `IN_PROGRESS → ON_HOLD`, sets `holdReason` and `holdStartedAt`, and emits `work-order.status-changed`.
  - `POST /work-orders/:id/resume` (assigned `TECHNICIAN`, `MANAGER`, `ADMIN`) — transitions `ON_HOLD → IN_PROGRESS`, clears `holdReason`, records hold exit for `SlaClockPort`, and emits `work-order.status-changed`.
  - `POST /work-orders/:id/complete` (assigned `TECHNICIAN`) — blocks with `409 Conflict` (`CHECKLIST_INCOMPLETE`) if any `required` `ChecklistItem` has `done === false`, transitions `IN_PROGRESS → COMPLETED`, stores optional `completionNotes`, sets `resolvedAt`, and emits `work-order.status-changed`.
  - `POST /work-orders/:id/verify` (`MANAGER`, `ADMIN`) — transitions `COMPLETED → VERIFIED` (terminal) and emits `work-order.status-changed`.
  - `POST /work-orders/:id/reject` (`MANAGER`, `ADMIN`) — requires non-empty `reason`, transitions `COMPLETED → IN_PROGRESS`, notifies `SlaClockPort` to resume resolution clock, and emits `work-order.status-changed`.
  - `POST /work-orders/:id/cancel` (`REQUESTER` only on own `NEW` order; `MANAGER`, `ADMIN` from any non-terminal state) — requires non-empty `reason`, transitions `* → CANCELLED` (terminal, `INV-5`), and emits `work-order.status-changed`.
- **Checklist, comments & attachments (outside `version` bump for comments/attachments; checklist toggles enforce optimistic lock or atomic row update):**
  - `PATCH /work-orders/:id/checklist/:itemId` (assigned `TECHNICIAN`, `MANAGER`, `ADMIN`) toggles `{ done: boolean }` on a `ChecklistItem` while the order is `IN_PROGRESS` (or `ON_HOLD` read-only / blocked). Records `doneAt` (via `Clock`) and `doneById`.
  - `POST /work-orders/:id/comments` (scoped actors who can view the order) appends an immutable `Comment` and returns `201 Created`.
  - `POST /work-orders/:id/attachments` (scoped actors who can view the order) accepts `multipart/form-data` (single field `file`), validates `sizeBytes <= 10 MB`, `contentType ∈ { image/jpeg, image/png, image/webp }`, and attachment count `< 10` per work order, stores bytes via `FileStorage.putObject`, inserts `Attachment` row, and performs best-effort `deleteObject` rollback if the DB insert fails.
  - `GET /work-orders/:id/attachments/:attachmentId` (scoped actors) streams bytes from `FileStorage.getObject` with stored `Content-Type` and `Cache-Control: private, max-age=300`.
  - `DELETE /work-orders/:id/attachments/:attachmentId` (uploader while order is non-terminal, or `MANAGER`/`ADMIN`) deletes the `Attachment` row and object best-effort.

### Cross-epic ports & domain events

- **`SlaClockPort` (`apps/api/src/modules/work-orders/application/sla-clock.port.ts`):**
  - Abstracts SLA snapshot creation and clock updates so `E02` does not depend on `E03`'s `sla` module directly.
  - Methods: `computeInitialSnapshot(priority, createdAt)`, `onStarted(snapshot, startedAt)`, `onHeld(snapshot, heldAt)`, `onResumed(snapshot, resumedAt)`, `onCompleted(snapshot, completedAt)`, `onRejected(snapshot, rejectedAt)`.
  - `E02` binds a temporary `FallbackSlaClockAdapter` (fixed 24x7 durations per priority: `CRITICAL` 1h/4h, `HIGH` 4h/24h, `MEDIUM` 8h/48h, `LOW` 24h/120h). `E03` swaps in the real `BusinessCalendar` + `SlaPolicy` implementation via NestJS DI without altering `WorkOrder` use cases or schema (`AD-12`).
- **After-commit domain events (`@nestjs/event-emitter`, `AD-8`):**
  - `work-order.created`: `{ workOrderId, number, priority, status, actorId, occurredAt }`
  - `work-order.assigned`: `{ workOrderId, number, assigneeId, previousAssigneeId, priority, actorId, occurredAt }`
  - `work-order.status-changed`: `{ workOrderId, number, fromStatus, toStatus, actorId, reason?, assigneeId?, requesterId?, occurredAt }`
  - Consumed in `E03` (SLA alert hooks) and `E05` (`AuditEntry` persistence + `Notification` / Mailpit email).

## Data schema and migrations

**Zero new Prisma migrations are required for Epic 2.** All five persistence models already exist in [schema.prisma](../../../../../apps/api/prisma/schema.prisma#L163-L288) from Epic 1's `0001_init` migration:

```mermaid
erDiagram
  Location ||--o{ WorkOrder : at_location
  Asset ||--o{ WorkOrder : subject_of
  Category ||--o{ WorkOrder : classifies
  User ||--o{ WorkOrder : requests_or_assigns
  WorkOrder ||--o{ WorkOrderStatusHistory : records
  WorkOrder ||--o{ ChecklistItem : contains
  WorkOrder ||--o{ Comment : has
  WorkOrder ||--o{ Attachment : has
```

- **Optimistic locking update pattern (`INV-6`):** Prisma updates execute `updateMany({ where: { id, version: expectedVersion }, data: { ..., version: { increment: 1 } } })` inside `prisma.$transaction(...)`. If `count === 0`, the transaction checks whether the row exists (`404 NotFoundError` vs. `409 ConflictError` with code `VERSION_CONFLICT`). `WorkOrderStatusHistory.create(...)` executes in the same transaction (`INV-8`).
- **Comments and attachments stay outside the `WorkOrder` version lock:** Adding a comment or uploading a photo never increments `WorkOrder.version`, so concurrent field uploads do not trigger false `409 Conflict` errors during status edits.
- **Storage key format:** `work-orders/{workOrderId}/{attachmentId}-{sanitizedFileName}` — guarantees global uniqueness (`storageKey @unique`) and clean S3 prefix grouping.

## Component and state flows

### `WorkOrder` state machine (`AD-13`)

```mermaid
stateDiagram-v2
  [*] --> NEW : Requester/Manager/Admin creates
  NEW --> ASSIGNED : Manager/Admin assigns
  ASSIGNED --> IN_PROGRESS : Assigned Tech starts
  IN_PROGRESS --> ON_HOLD : Tech/Manager/Admin (reason)
  ON_HOLD --> IN_PROGRESS : Tech/Manager/Admin resumes
  IN_PROGRESS --> COMPLETED : Assigned Tech (required checklist done)
  COMPLETED --> VERIFIED : Manager/Admin verifies
  COMPLETED --> IN_PROGRESS : Manager/Admin rejects (reason)
  NEW --> CANCELLED : Requester (own) / Manager / Admin (reason)
  ASSIGNED --> CANCELLED : Manager/Admin (reason)
  IN_PROGRESS --> CANCELLED : Manager/Admin (reason)
  ON_HOLD --> CANCELLED : Manager/Admin (reason)
  COMPLETED --> CANCELLED : Manager/Admin (reason)
  VERIFIED --> [*]
  CANCELLED --> [*]
```

### Optimistic concurrency & photo upload BFF flow

```mermaid
sequenceDiagram
  actor Browser
  participant BFF as Next.js BFF (/api/work-orders/*)
  participant API as NestJS API (work-orders)
  participant DB as PostgreSQL
  participant S3 as FileStorage (SeaweedFS/S3)

  Browser->>BFF: POST /api/work-orders/{id}/hold { expectedVersion: 2, reason }
  BFF->>API: Forward Bearer JWT (transparent refresh on 401)
  API->>DB: TX: updateMany(id, version=2 -> 3) + insert StatusHistory
  alt count == 1
    DB-->>API: Committed
    API-->>API: Emit work-order.status-changed (after commit)
    API-->>BFF: 200 OK (updated WorkOrder v3)
    BFF-->>Browser: 200 OK
  else count == 0 (row exists)
    DB-->>API: Rollback / no row updated
    API-->>BFF: 409 Conflict { code: VERSION_CONFLICT }
    BFF-->>Browser: 409 Conflict -> inline reload banner (keeps unsaved draft)
  end

  Browser->>BFF: POST /api/work-orders/{id}/attachments (multipart/form-data)
  BFF->>API: Stream multipart + Bearer JWT (AD-7, AD-14)
  API->>API: Validate MIME, <= 10 MB, count < 10
  API->>S3: putObject(key, buffer, contentType)
  API->>DB: insert Attachment row
  alt DB insert fails
    API->>S3: deleteObject(key) (best-effort rollback)
    API-->>BFF: 500 Internal Server Error
  else DB insert succeeds
    API-->>BFF: 201 Created (Attachment metadata)
    BFF-->>Browser: 201 Created (per-photo status = uploaded)
  end
```

## Invariants and decisions

### AD-12 — `SlaClockPort` seam with 24x7 fallback adapter before `E03`
- **Binds:** `work-orders`, `sla` (`E03`)
- **Prevents:** Making `WorkOrder` SLA snapshot columns nullable or blocking `E02` delivery on `E03`'s business-hours engine.
- **Rule:** `work-orders/application/` shall define `SlaClockPort` and inject it for initial SLA snapshot calculation and clock transitions. `E02` provides a fixed-duration 24x7 fallback adapter (`CRITICAL` 1h/4h, `HIGH` 4h/24h, `MEDIUM` 8h/48h, `LOW` 24h/120h) that `E03` replaces via DI without changing `WorkOrder` use cases or database schema.
- **Why:** Keeps `schema.prisma` unchanged (`0001_init`), preserves domain purity (`INV-1`), and supports deterministic tests via `Clock` (`INV-2`, `OKR-3`).

### AD-13 — Pure-domain `WorkOrder` aggregate with atomic `version` + history writes
- **Binds:** `work-orders`
- **Prevents:** Illegal state transitions, silent overwrites of concurrent updates (`INV-6`), hard deletes (`INV-5`), and missing audit history (`INV-8`).
- **Rule:** All status transition guards and role checks shall live in pure TypeScript inside `work-orders/domain/` (zero NestJS/Prisma imports, `INV-1`), reading time solely from `Clock` (`INV-2`). Repositories shall execute optimistic-locked `updateMany({ where: { id, version } })` and `WorkOrderStatusHistory.create` in one transaction, emitting `@nestjs/event-emitter` events only after commit (`AD-8`).
- **Why:** Satisfies `>= 85%` domain unit test coverage (`OKR-3`) and prevents race conditions across Manager triage and Technician field updates (`OKR-2`).

### AD-14 — Constrained multipart photo uploads via binary BFF proxy
- **Binds:** `work-orders`, `apps/web` BFF
- **Prevents:** Unbounded storage growth, non-image uploads, S3 CORS issues (`AD-7`), and orphaned S3 objects on database errors.
- **Rule:** Photo uploads shall pass through a dedicated binary/multipart Next.js BFF helper (preserving transparent `401` token refresh), accept only `image/jpeg`, `image/png`, and `image/webp` up to 10 MB per file and 10 attachments per `WorkOrder`, keep `Attachment` writes outside `WorkOrder.version`, and run best-effort `FileStorage.deleteObject` if the database insert fails.
- **Why:** Keeps a single cookie-only auth boundary (`INV-3`) and supports per-photo retry cleanly in the UI (`OKR-2`).

### AD-15 — Role-scoped `WorkOrder` reads outside `MANAGER` / `ADMIN`
- **Binds:** `work-orders`
- **Prevents:** Horizontal data exposure where a `REQUESTER` or `TECHNICIAN` reads or comments on unrelated facility work orders.
- **Rule:** `REQUESTER` shall read, comment on, and cancel (only while `NEW`) exclusively their own `WorkOrder` records (`requesterId = actor.id`). `TECHNICIAN` shall read and execute exclusively orders assigned to them (`assigneeId = actor.id`). `MANAGER` and `ADMIN` have full facility visibility.
- **Why:** Matches the 4-role journeys (`OKR-2`) and enforces least-privilege authorization inside the API use cases rather than only hiding UI controls.

## Stack

Inherits the pinned stack from [arch-spine-maintainly.md](../../../../arch-spine-maintainly/arch-spine-maintainly.md#stack) and Epic 1's lockfile. Epic 2 adds:

| Name | Version | Role |
| --- | --- | --- |
| `@nestjs/event-emitter` | `latest` | After-commit domain event bus (`AD-8`, `AD-13`) |
| `@types/multer` | `latest` | Type definitions for NestJS `FileInterceptor` multipart uploads |

## Spine impact and deferred

- **Parent `arch-spine` updates:** Register [contract.yaml](contract.yaml) in the parent [Contract index](../../../../arch-spine-maintainly/arch-spine-maintainly.md#contract-index) as `Epic 2 REST & BFF Contract` (`work-orders`). No parent `AD-1`–`AD-8` conflicts.
- **Downstream handoffs:**
  - `E03` implements and binds the real `SlaClockPort` adapter (`AD-12`) and subscribes to `work-order.created` / `work-order.status-changed`.
  - `E05` subscribes to `work-order.*` events to write `AuditEntry` (`INV-8`) and `Notification` / Mailpit emails.
- **Deferred to `bmad-build`:** Exact `packages/contracts/src/work-orders.ts` Zod refinements, shadcn/ui component layouts for `/work-orders` and `/work-orders/[id]`, pagination defaults, and individual Jest/Testcontainers/Playwright test file structures.

## Open questions

None blocking slicing or build.
