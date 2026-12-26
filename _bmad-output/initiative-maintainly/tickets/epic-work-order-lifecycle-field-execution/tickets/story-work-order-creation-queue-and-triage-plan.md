---
title: 'Work order creation, role-scoped queue, and triage/assignment'
type: feature
ticket: '1'
created: '2026-12-26'
status: built
baseline_revision: '0505a5f22bf24474bfe515551970d5c3055ae15f'
route: full
route_source: auto
risk: high
review: 'quick'
review_source: 'pinned'
lenses_ran:
  - quick
review_loop_iteration: 0
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html
  - apps/api/prisma/schema.prisma
  - packages/contracts/src/enums.ts
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-01, E02-REQ-02, E02-REQ-02a, E02-REQ-03, E02-REQ-04, E02-REQ-04a, E02-REQ-05, E02-REQ-05a, E02-REQ-06, E02-REQ-06a, E02-REQ-07, E02-REQ-07a, E02-REQ-12 | INV-1, INV-2, INV-3, INV-5, INV-8 | OKR-1, OKR-2, OKR-3

**Problem:** Maintainly has locations, assets, and auth from Epic 1, but no `work-orders` module, contracts, BFF proxy routes, or UI for creating, viewing, triaging/assigning, or cancelling maintenance requests.

**Approach:** Implement the pure-domain `WorkOrder` aggregate, `SlaClockPort` with a 24x7 fallback adapter, Prisma transactional persistence with atomic status history and after-commit `@nestjs/event-emitter` events, shared Zod contracts, Next.js BFF routes, and the responsive `/work-orders`, `/work-orders/new`, and `/work-orders/[id]` pages.

## Boundaries & Constraints

**Always:**
- `INV-1` (Domain purity): `apps/api/src/modules/work-orders/domain/` imports only pure TS and `@maintainly/contracts/dist/enums`; zero NestJS, Prisma, or I/O imports (`pnpm depcruise` must pass).
- `INV-2` (Deterministic time): Read current time solely through `Clock`.
- `INV-3` (Cookie-only browser auth): Never store JWTs in `localStorage` or client JS (`pnpm check:web-storage` must pass).
- `INV-5` (Work order immutability): Never hard-delete a `WorkOrder`; cancellation sets `CANCELLED` with a required trimmed reason.
- `INV-8` (Work order changelog): Persist `WorkOrderStatusHistory` inside the same Prisma transaction as every create/transition; emit `@nestjs/event-emitter` events only after transaction commit.
- `Priority` values stay `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` (from `packages/contracts/src/enums.ts`).

**Never:**
- Do not modify `apps/api/prisma/schema.prisma` or `packages/contracts/src/enums.ts`.
- Do not implement Story `2.2` transitions (`start`, `hold`, `resume`, `complete`, `verify`, `reject`, checklist toggle, or the `409` reload banner draft-preservation flow) or Story `2.3` features (comments, S3 photo uploads/staging/lightbox/retry).
- Do not build Admin `Category` management UI (seed-only for the demo).
- Do not modify `apps/web/AGENTS.md` or existing `DomainExceptionFilter` / `JwtAuthGuard` / `RolesGuard` wiring.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E02-REQ-01 | 24x7 SLA fallback snapshot | `computeInitialSnapshot(HIGH, t0)` via `Clock` | Returns `ALWAYS_ON`, response `+4h`, resolution `+24h` (`CRITICAL` 1h/4h, `MEDIUM` 8h/48h, `LOW` 24h/120h) | No error expected |
| E02-REQ-02 | Create work order | `REQUESTER`/`MANAGER`/`ADMIN` `POST /work-orders` with valid `locationId`, optional active `assetId`/`categoryId`, title, description | `201 Created`, status `NEW`, `source: REQUEST`, SLA snapshot, `WorkOrderStatusHistory` (`null -> NEW`), emits `work-order.created` after commit | `400` invalid body; `404` unknown location/asset/category |
| E02-REQ-02a | Technician create denial | `TECHNICIAN` calls `POST /work-orders` or opens `/work-orders/new` | API returns `403`; UI shows `ForbiddenNotice` with link to `/work-orders` | `403 Forbidden` |
| E02-REQ-03 | Retired asset guard | `POST /work-orders` with `asset.status === 'RETIRED'` | Rejected before persisting | `409 Conflict` (`ASSET_RETIRED`) |
| E02-REQ-04 | Role-scoped list | `GET /work-orders` as `REQUESTER`, `TECHNICIAN`, or `MANAGER`/`ADMIN` | `REQUESTER` gets only `requesterId = actor`; `TECHNICIAN` gets only `assigneeId = actor`; `MANAGER`/`ADMIN` get all (paginated `{ items, total, page, pageSize }`) | `400` invalid query params |
| E02-REQ-04a | Out-of-scope detail | `REQUESTER` or `TECHNICIAN` calls `GET /work-orders/:id` for another user's order | Denied without leaking details | `403 Forbidden` (`404` if missing) |
| E02-REQ-06 | Triage & assign | `MANAGER`/`ADMIN` `POST /work-orders/:id/assign` on `NEW` order with `priority`, active `TECHNICIAN` `assigneeId`, `expectedVersion` | Status `NEW -> ASSIGNED`, `version + 1`, history row, emits `work-order.assigned` & `work-order.status-changed` after commit | `403` non-manager/admin; `400`/`404` invalid/inactive assignee; `409` stale version (`VERSION_CONFLICT`) or invalid state |
| E02-REQ-06a | Reassignment | `MANAGER`/`ADMIN` reassigns `ASSIGNED`, `IN_PROGRESS`, or `ON_HOLD` order | Updates `assigneeId` (and `priority`), `version + 1`, emits `work-order.assigned` after commit (status unchanged, no status-changed event) | `409` on terminal order or stale version |
| E02-REQ-07 | Cancel order | `REQUESTER` cancels own `NEW` order, or `MANAGER`/`ADMIN` cancels any non-terminal order with trimmed reason | Status `* -> CANCELLED`, row retained, `version + 1`, history row with reason, emits `work-order.status-changed` after commit | `403` wrong actor or `REQUESTER` on non-`NEW` / other's order |
| E02-REQ-07a | Cancel guards | Empty/whitespace reason OR terminal (`VERIFIED`/`CANCELLED`) order | Rejected without mutation | `400` missing/blank reason; `409` already terminal or stale version |
| E02-REQ-12 | Rollback event safety | Prisma transaction fails/rolls back during create/assign/cancel | Zero domain events emitted | Transaction error propagated |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/enums.ts` — Reuse `Role`, `Priority`, `WorkOrderStatus`, `WorkOrderSource`, `CalendarKind`, `AssetStatus`.
- `packages/contracts/src/index.ts` — Export new `work-orders.ts` contracts (run `pnpm --filter @maintainly/contracts build` after editing).
- `apps/api/package.json` — Add `@nestjs/event-emitter`.
- `apps/api/src/app.module.ts` — Register `EventEmitterModule.forRoot()` and `WorkOrdersModule`.
- `apps/api/src/shared/domain/clock.port.ts`, `errors.ts` — Reuse `Clock`, `NotFoundError`, `ConflictError`, `ForbiddenError`, `ValidationError`.
- `apps/api/src/shared/presentation/roles.decorator.ts` — Reuse `@Roles(...)`.
- `apps/api/src/modules/identity/identity.module.ts` — Export `UserRepository` so `work-orders` can validate active `TECHNICIAN` assignees and resolve display names without importing internals.
- `apps/api/src/modules/identity/infrastructure/prisma-unit-of-work.ts` — Reference only (do not move); `work-orders` repository runs `prisma.$transaction` directly and collects events to emit after transaction resolves.
- `apps/api/src/modules/assets/application/ports/category.repository.ts` & `infrastructure/prisma-category.repository.ts` — Add `findById(id: string)` to validate optional `categoryId`.
- `apps/api/src/modules/assets/assets.module.ts` & `locations/locations.module.ts` — Already export `AssetRepository`, `CategoryRepository`, `LocationRepository`.
- `apps/api/src/modules/work-orders/` — New Clean Architecture module (`domain/`, `application/`, `infrastructure/`, `presentation/`, `work-orders.module.ts`).
- `apps/api/.dependency-cruiser.cjs` (at repo root `.dependency-cruiser.cjs`) — Governs layer purity; keep `domain/` free of Nest/Prisma/Zod.
- `apps/web/package.json` — Add `@tanstack/react-table`.
- `apps/web/src/components/ui/` — Add `@base-ui/react`-compatible `dialog.tsx`, `textarea.tsx`, `skeleton.tsx`, `card.tsx` (follow existing `select.tsx` / `sheet.tsx` patterns).
- `apps/web/src/components/shell/forbidden-notice.tsx` — Reuse for `403` views on `/work-orders/new` and `/work-orders/[id]`.
- `apps/web/src/lib/bff/proxy-to-api.ts` — Reuse for `/api/work-orders/*` BFF route handlers.
- `apps/web/src/app/(app)/work-orders/page.tsx` — Replace Epic 1 placeholder with responsive queue.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/work-orders.ts` & `index.ts` -- Add Zod schemas/types for create, list query, paginated response, detail (including history), assign, cancel, and domain event payload shapes -- Single source of truth for API validation and web forms.
- [x] `apps/api/package.json` & `apps/api/src/app.module.ts` -- Install `@nestjs/event-emitter` and register `EventEmitterModule.forRoot()` -- Enables after-commit domain events (`E02-REQ-12`).
- [x] `apps/api/src/modules/identity/identity.module.ts` & `assets/.../category.repository.ts` -- Export `UserRepository` from `IdentityModule`; add `findById` to `CategoryRepository` -- Avoids cross-module `infrastructure/` imports (`.dependency-cruiser.cjs`).
- [x] `apps/api/src/modules/work-orders/domain/` -- Add pure-TS `work-order.aggregate.ts` (status transitions, role checks for create/view/assign/reassign/cancel, trimmed-reason guard, retired-asset guard) and `sla-snapshot.ts` types -- Enforces `INV-1`, `INV-2`, `INV-5`.
- [x] `apps/api/src/modules/work-orders/application/` -- Add `sla-clock.port.ts`, `work-order.repository.ts`, `work-order-event-publisher.port.ts`, `domain-events.ts`, and use cases (`create-work-order`, `list-work-orders`, `get-work-order`, `assign-work-order`, `cancel-work-order`) -- Coordinates ports, RBAC scoping, and after-commit event publishing.
- [x] `apps/api/src/modules/work-orders/infrastructure/` -- Add `fallback-sla-clock.adapter.ts` (24x7 durations), `prisma-work-order.repository.ts` (atomic `updateMany` optimistic lock + `WorkOrderStatusHistory.create` inside `prisma.$transaction`, paginated query with location/asset/user joins), and `event-emitter-publisher.adapter.ts` -- Ensures atomic `INV-8` history and rollback-safe `E02-REQ-12` events.
- [x] `apps/api/src/modules/work-orders/presentation/` & `work-orders.module.ts` -- Add `WorkOrdersController` (`POST /work-orders`, `GET /work-orders`, `GET /work-orders/:id`, `POST /work-orders/:id/assign`, `POST /work-orders/:id/cancel`) with `@Roles` and Zod `StandardSchemaValidationPipe`; wire `WorkOrdersModule` in `AppModule` -- Exposes REST contract.
- [x] `apps/api/src/modules/work-orders/**/*.spec.ts` & `apps/api/test/work-orders.e2e-spec.ts` -- Unit-test pure domain rules, 24x7 `SlaClockPort`, and all use cases (covering every matrix row + rollback event non-emission); add Supertest e2e covering auth/RBAC, `ASSET_RETIRED`, scoping, assign/reassign, cancel guards, and after-commit event spy -- Proves `OKR-2`, `OKR-3`, and high-risk rollback check.
- [x] `apps/web/package.json` & `apps/web/src/components/ui/{dialog,textarea,skeleton,card}.tsx` -- Install `@tanstack/react-table` and add missing shadcn/ui primitives matching `@base-ui/react` v1 -- Required by `E02-REQ-05` and UX contract dialogs.
- [x] `apps/web/src/app/api/work-orders/**` -- Add BFF route handlers: `route.ts` (`GET`, `POST`), `[id]/route.ts` (`GET`), `[id]/assign/route.ts` (`POST`), `[id]/cancel/route.ts` (`POST`) using `proxyToApi` -- Preserves cookie-only auth (`INV-3`).
- [x] `apps/web/src/components/work-orders/` -- Add shared status/priority/SLA badge helpers (using Graphite & Signal Teal tokens), `WorkOrdersQueue` (mobile `< 768px` stacked `work-order-card` + desktop `>= 768px` TanStack Table with search/status/priority filters, skeletons, empty states, error retry), `NewWorkOrderForm` (cascading `Site -> Building -> Floor -> Room` picker, asset dropdown with `RETIRED` disabled, category select, `ASSET_RETIRED` highlight), and `WorkOrderDetail` (header, metadata, SLA badge, immutable history timeline, single-overlay *Triage & Assign* and *Cancel* dialogs) -- Delivers `E02-REQ-05`, `E02-REQ-05a`, `E02-REQ-06`, `E02-REQ-07`.
- [x] `apps/web/src/app/(app)/work-orders/{page,new/page,[id]/page}.tsx` -- Wire Server Components with `export const instant = false;` and `getSessionUser`; gate `/work-orders/new` against `TECHNICIAN` with `ForbiddenNotice` -- Matches existing `(app)` route conventions.

**Acceptance Criteria:**
- E02-REQ-01: WHEN `depcruise` and domain unit tests run, the system shall report `0` illegal imports and compute 24x7 SLA due dates through `Clock` and `SlaClockPort`.
- E02-REQ-02: WHEN a `REQUESTER`, `MANAGER`, or `ADMIN` submits a valid `POST /work-orders`, the system shall return `201` with a `NEW` order, SLA snapshot, initial `WorkOrderStatusHistory` row, and formatted `WO-XXXX` number.
- E02-REQ-02a: WHEN a `TECHNICIAN` submits `POST /work-orders` or navigates to `/work-orders/new`, the system shall return `403` from the API and render a `403` notice with a link back to `/work-orders`.
- E02-REQ-03: WHEN `POST /work-orders` references a `RETIRED` asset, the system shall reject it with HTTP `409` (`ASSET_RETIRED`).
- E02-REQ-04: WHEN `GET /work-orders` is called, the system shall return only own requests for `REQUESTER`, only assigned orders for `TECHNICIAN`, and all orders for `MANAGER`/`ADMIN`.
- E02-REQ-04a: WHEN a `REQUESTER` or `TECHNICIAN` requests `GET /work-orders/:id` outside their scope, the system shall return HTTP `403` and render a `403` notice in the UI.
- E02-REQ-05: WHEN `/work-orders` renders below `768px`, the system shall display stacked `work-order-card` items, and at `>= 768px` shall display a TanStack Table from the same dataset with loading skeletons and role-specific empty states.
- E02-REQ-05a: WHEN a user changes a parent location in `/work-orders/new`, the system shall reset descendant pickers and disable `RETIRED` assets; on `/work-orders/[id]`, the system shall render the immutable status history timeline.
- E02-REQ-06: WHEN a `MANAGER` or `ADMIN` submits *Triage & Assign* with `priority` (`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`) and an active `TECHNICIAN`, the system shall transition `NEW -> ASSIGNED` and increment `version`.
- E02-REQ-06a: WHEN a `MANAGER` or `ADMIN` reassigns an `ASSIGNED`, `IN_PROGRESS`, or `ON_HOLD` order, the system shall update `assigneeId` and increment `version`.
- E02-REQ-07: WHEN a `REQUESTER` cancels their own `NEW` order or a `MANAGER`/`ADMIN` cancels a non-terminal order with a trimmed reason, the system shall transition it to `CANCELLED` without deleting the row.
- E02-REQ-07a: WHEN a cancellation omits a trimmed reason or targets a terminal order, the system shall reject it with `400` or `409`.
- E02-REQ-12: WHEN a create, assign, reassign, or cancel transaction commits, the system shall emit the matching domain event; when the transaction rolls back, zero events shall be emitted.

## Review Triage Log

### Pass 1 (`quick`) — verdicts: 0 high / 2 medium / 0 low / 1 false / 0 maybe-false

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `cancel-work-order.use-case.ts` checks `expectedVersion` before authorization (`409` vs `403`) | medium | patch | Verified at lines 34–42: stale `expectedVersion` throws `409 VersionConflictError` before `workOrder.cancel()` checks `403`, leaking version state (inconsistent with `AssignWorkOrderUseCase` and `E02-REQ-07`/`E02-REQ-04a`). |
| `work-order-detail.tsx` *Reassign* dialog keeps inactive assignee ID enabled | medium | patch | Verified at lines 260–265, 516–528, 541–544: `assignTechnicianId` initializes to `order.assignee?.id ?? ''` while `<select>` lists only active technicians, leaving submit enabled on placeholder for deactivated assignees (`400 INVALID_ASSIGNEE`). |
| `work-orders-queue.tsx` & `work-order-detail.tsx` `useState(() => Date.now())` SSR hydration mismatch | false | rejected | Both components run `useQuery` without `initialData`; initial SSR renders loading skeletons only, and `SlaPill` is not rendered until after client fetch resolves, so no SSR/hydration markup mismatch occurs. |

## Design Notes

- **After-commit event publishing:** Use cases return `{ result, events }` from `WorkOrderRepository` transaction methods, and emit each event via `WorkOrderEventPublisher` strictly **after** `await prisma.$transaction(...)` resolves — guaranteeing rollback safety without needing a shared `AsyncLocalStorage` UoW.
- **Optimistic update inside repository:** `updateWithHistory({ id, expectedVersion, data, historyEntry })` runs `updateMany({ where: { id, version: expectedVersion }, data: { ...data, version: { increment: 1 } } })`. If `count === 0`, inspect existence to throw `NotFoundError` (`404`) vs. `ConflictError('VERSION_CONFLICT')` (`409`).
- **Role-scoped list query:** Enforce `requesterId = actor.userId` for `REQUESTER` and `assigneeId = actor.userId` for `TECHNICIAN` directly inside the use case (overriding any spoofed query param).
- **UI tokens:** Pair every SLA/status pill with explicit text + remaining time (`On Track · 2d`, `At Risk · 42m`, `Breached · -18m`, `On Hold · Paused`) and `44px` minimum mobile touch targets per `DESIGN.md`. Note `EXPERIENCE.md` mentions `NORMAL`/`URGENT` in one table cell, but epic decision and `enums.ts` govern: use `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`.
- **Single-overlay rule:** Manage `/work-orders/[id]` dialogs with a single discriminated state (`'assign' | 'cancel' | null`).

## Verification

**Commands:**
- `pnpm --filter @maintainly/contracts build && pnpm --filter @maintainly/contracts typecheck` -- expected: exit 0, `dist/` exports `work-orders` schemas.
- `pnpm depcruise && pnpm check:web-storage` -- expected: `0` illegal imports and `0` forbidden browser token storage usages.
- `pnpm --filter @maintainly/api lint && pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api test` -- expected: exit 0, all unit tests pass (including domain aggregate, `FallbackSlaClockAdapter`, use cases, and rollback non-emission).
- `pnpm --filter @maintainly/api test:e2e` -- expected: exit 0 when Postgres is running (Supertest covers RBAC, `ASSET_RETIRED`, scoping, assign/reassign, cancel guards, and after-commit events).
- `pnpm --filter @maintainly/web lint && pnpm --filter @maintainly/web typecheck && pnpm --filter @maintainly/web build` -- expected: exit 0.

**Manual checks (if no Playwright/Testcontainers installed):**
- Note: Playwright and Testcontainers are not currently installed in this repo; run the API e2e against local Postgres (or `docker compose up`) and manually verify `/work-orders` (mobile `< 768px` cards vs. desktop table), `/work-orders/new` (cascading picker, disabled retired asset, Technician `403` notice), and `/work-orders/[id]` (Triage & Assign dialog, Cancel dialog with reason, history timeline).
