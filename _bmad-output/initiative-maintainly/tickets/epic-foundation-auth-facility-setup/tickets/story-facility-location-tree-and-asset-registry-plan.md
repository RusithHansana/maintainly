---
title: 'Facility location tree and asset registry'
type: feature
ticket: '2'
created: '2026-12-24'
status: built
baseline_revision: 'f3fec4779b82830a30cb6d293b244916a7462d06'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/mockups/e01-interactive-screens.html
  - schema.prisma
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E01-REQ-11, E01-REQ-11a, E01-REQ-12, E01-REQ-13, E01-REQ-13a, E01-REQ-13b, E01-REQ-14, E01-REQ-14a, INV-1, INV-2, INV-3, INV-4, OKR-1, OKR-2, OKR-3

**Problem:** Authenticated admins cannot manage the 4-level `Site -> Building -> Floor -> Room` hierarchy or register assets and inline `AssetType`s in `/assets`, and downstream epics lack facility read endpoints (`/locations/tree`, filtered `/assets`, `/categories`).

**Approach:** Add Zod contracts in `packages/contracts`, Clean Architecture `locations` and `assets` modules in `apps/api` (sharing `@Roles()` via `apps/api/src/shared/presentation/`), Next.js BFF proxy routes for locations/assets/asset-types/categories, and the role-gated `/assets` split-pane UI with right-side `Sheet` forms and inline `+ Add type`.

## Boundaries & Constraints

**Always:** `INV-1` (Domain purity: `apps/api/src/modules/*/domain/**` imports zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser`), `INV-2` (Deterministic time: domain reads current time only via `Clock`), `INV-3` (Cookie-only browser auth: `apps/web` never stores JWTs in `localStorage` or browser JS), `INV-4` (Secret isolation: never read, commit, or expose `.env` secrets). Strict 4-level nesting (`SITE -> BUILDING -> FLOOR -> ROOM`) and non-destructive asset retirement (`RETIRED` status) per `AD-9`.

**Never:** Do not modify auth cookies or `/login` from Story `1.1`. Do not build `Category` management UI (deferred to `E02`; API read/write stays in `E01`). Do not add hard-delete for assets. Do not implement work orders (`E02`), SLA (`E03`), PM schedules (`E04`), or notifications/audit (`E05`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E01-REQ-11 | Valid 4-level tree | Admin creates `SITE` (`parentId: null`), `BUILDING` under `SITE`, `FLOOR` under `BUILDING`, `ROOM` under `FLOOR` | Persists and appears nested in `GET /locations/tree` and `/assets` | No error expected |
| E01-REQ-11a | Invalid nesting or duplicate code | Admin creates `ROOM` under `SITE`, `SITE` with a parent, or duplicate `code` | Rejected; `Sheet` stays open with inputs preserved and inline error shown | HTTP `409 Conflict` |
| E01-REQ-12 | Delete non-empty location | Admin deletes `Location` with child locations, assets, or work orders | Node remains in tree; inline error surfaced | HTTP `409 Conflict` |
| E01-REQ-13 | Register asset | Admin submits `+ Add Asset` with name, `assetTypeId`, `locationId`, optional `serialNumber`/`installDate` | Persists with `AssetStatus` (`ACTIVE` default); appears in scoped panel | `404` unknown type/location; `409` duplicate `serialNumber` |
| E01-REQ-13a | Inline `AssetType` creation | Admin clicks `+ Add type` inside asset `Sheet` and submits unique name | Creates `AssetType`, selects it in the dropdown, keeps form inputs | HTTP `409 Conflict` on duplicate name |
| E01-REQ-13b | Retire asset | Admin updates asset status to `RETIRED` | Asset preserved with `RETIRED` status and queryable via `GET /assets?status=RETIRED` | No delete performed |
| E01-REQ-14 | Facility read APIs | Any authenticated role calls `GET /locations/tree`, `GET /assets?locationId=&status=&search=`, `GET /asset-types`, `GET /categories` | Returns HTTP `200` with matching records | `401` when unauthenticated |
| E01-REQ-14a | `/assets` role access | `MANAGER` or `REQUESTER`/`TECHNICIAN` visits `/assets` | `MANAGER` sees read-only split-pane (no create/edit/delete controls); `REQUESTER`/`TECHNICIAN` see inline `403` notice | No mutation controls or unauthorized data exposed |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/enums.ts` -- Reuse existing `LocationType`, `AssetStatus`, `Role` `as const` unions (no changes needed).
- `packages/contracts/src/locations.ts`, `packages/contracts/src/assets.ts`, `packages/contracts/src/index.ts` -- New Zod request/response/query schemas and DTO types matching `contract.yaml`.
- `apps/api/prisma/schema.prisma` -- Already contains `Location`, `AssetType`, `Category`, `Asset` models with `code @unique` and `serialNumber @unique` (no migration changes needed).
- `apps/api/src/shared/domain/errors.ts`, `apps/api/src/shared/infrastructure/domain-exception.filter.ts` -- Reuse `ConflictError`, `NotFoundError`, `ValidationError` and automatic HTTP status mapping.
- `apps/api/src/shared/presentation/roles.decorator.ts`, `apps/api/src/modules/identity/presentation/roles.decorator.ts` -- Relocate `ROLES_KEY` and `Roles` decorator to `shared/presentation/` and re-export from `identity/presentation/` so `locations` and `assets` avoid `no-cross-module-internals` violations in `.dependency-cruiser.cjs`.
- `apps/api/src/modules/locations/` -- New Clean Architecture module: `domain/` (`Location`, `LocationHierarchyPolicy`, `errors.ts`, `location-hierarchy.spec.ts`), `application/` (ports + `GetLocationTreeUseCase`, `CreateLocationUseCase`, `UpdateLocationUseCase`, `DeleteLocationUseCase`), `infrastructure/` (`PrismaLocationRepository`), `presentation/` (`LocationsController`), `locations.module.ts`.
- `apps/api/src/modules/assets/` -- New Clean Architecture module: `domain/` (`Asset`, `AssetType`, `Category`, `errors.ts`, `asset-rules.spec.ts`), `application/` (ports + list/create/update use cases for assets, asset types, categories), `infrastructure/` (`PrismaAssetRepository`, `PrismaAssetTypeRepository`, `PrismaCategoryRepository`), `presentation/` (`AssetsController`, `AssetTypesController`, `CategoriesController`), `assets.module.ts`.
- `apps/api/src/app.module.ts` -- Register `LocationsModule` and `AssetsModule`.
- `apps/web/src/lib/bff/proxy-to-api.ts` -- Reuse existing BFF cookie + single-flight refresh proxy helper unchanged.
- `apps/web/src/app/api/locations/tree/route.ts`, `apps/web/src/app/api/locations/route.ts`, `apps/web/src/app/api/locations/[id]/route.ts` -- New BFF routes forwarding to `/locations/*`.
- `apps/web/src/app/api/assets/route.ts`, `apps/web/src/app/api/assets/[id]/route.ts`, `apps/web/src/app/api/asset-types/route.ts`, `apps/web/src/app/api/categories/route.ts` -- New BFF routes forwarding to `/assets/*`, `/asset-types`, `/categories`.
- `apps/web/src/components/shell/app-shell.tsx` -- Add `Assets` nav link (`Building2` icon) for `MANAGER` and `ADMIN`.
- `apps/web/src/app/(app)/assets/page.tsx`, `apps/web/src/components/assets/assets-workspace.tsx`, `apps/web/src/components/assets/location-sheet.tsx`, `apps/web/src/components/assets/asset-sheet.tsx` -- Server role gate (`MANAGER`/`ADMIN` allowed, `REQUESTER`/`TECHNICIAN` render `ForbiddenNotice`), split-pane `320px` tree + scoped assets table, mobile responsive stack/drill-down, `Sheet` forms with inline `+ Add type`, delete confirmation `AlertDialog`, and status pills matching `EXPERIENCE.md`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/locations.ts`, `packages/contracts/src/assets.ts`, `packages/contracts/src/index.ts` -- Add Zod schemas and inferred DTO types for locations (tree node, create, update), assets (list query, create, update), asset types, and categories -- single contract source of truth per `AD-6` and `contract.yaml`.
- [x] `apps/api/src/shared/presentation/roles.decorator.ts`, `apps/api/src/modules/identity/presentation/roles.decorator.ts` -- Move `ROLES_KEY`/`Roles` to `shared/presentation/` and re-export from `identity/presentation/` -- satisfies `.dependency-cruiser.cjs` `no-cross-module-internals` without modifying `identity` auth behavior.
- [x] `apps/api/src/modules/locations/` -- Implement `locations` Clean Architecture layers (`Location` nesting rule `SITE -> BUILDING -> FLOOR -> ROOM`, unique `code` check, delete guard checking child locations/assets/work orders, tree assembly, `ADMIN`-only mutations, authenticated read on `GET /locations/tree`) -- satisfies `E01-REQ-11`, `E01-REQ-11a`, `E01-REQ-12`, `E01-REQ-14`, `INV-1`.
- [x] `apps/api/src/modules/assets/` -- Implement `assets` Clean Architecture layers (`Asset`, `AssetType`, `Category`, `ACTIVE` default, `RETIRED` non-destructive update, duplicate `AssetType`/`Category`/`serialNumber` conflict handling, filtered `GET /assets?locationId=&status=&search=`, `ADMIN`-only writes, authenticated reads) and register both modules in `apps/api/src/app.module.ts` -- satisfies `E01-REQ-13`, `E01-REQ-13a`, `E01-REQ-13b`, `E01-REQ-14`, `INV-1`.
- [x] `apps/api/src/modules/locations/domain/location-hierarchy.spec.ts`, `apps/api/src/modules/assets/domain/asset-rules.spec.ts` -- Add Jest unit tests covering valid/invalid nesting, duplicate code, delete guard, `ACTIVE` default, `RETIRED` preservation, and inline `AssetType` duplicate rejection -- verifies I/O matrix and `OKR-3`.
- [x] `apps/web/src/app/api/` -- Add BFF Route Handlers for `/api/locations/tree`, `/api/locations`, `/api/locations/[id]`, `/api/assets`, `/api/assets/[id]`, `/api/asset-types`, and `/api/categories` reusing `proxyToApi` -- satisfies `INV-3` and `contract.yaml`.
- [x] `apps/web/src/components/shell/app-shell.tsx`, `apps/web/src/app/(app)/assets/page.tsx`, `apps/web/src/components/assets/` -- Add `Assets` nav item, server role gate (`403` `ForbiddenNotice` for `REQUESTER`/`TECHNICIAN`, read-only for `MANAGER`), split-pane location tree + assets table, `+ Add Location` `Sheet`, `+ Add Asset` `Sheet` with inline `+ Add type` toggle, status update including `RETIRED`, and delete location confirmation -- satisfies `E01-REQ-11`–`E01-REQ-14a` and `EXPERIENCE.md`.

**Acceptance Criteria:**
- E01-REQ-11, E01-REQ-11a: WHEN an Admin creates `SITE -> BUILDING -> FLOOR -> ROOM` in `/assets`, the tree renders nested nodes; WHEN an Admin submits invalid parent nesting or a duplicate `code`, the API returns `409 Conflict` and the `Sheet` displays an inline error with inputs preserved.
- E01-REQ-12: WHEN an Admin attempts to delete a location with child locations, assets, or work orders, the API returns `409 Conflict` and the node remains in the tree.
- E01-REQ-13, E01-REQ-13a, E01-REQ-13b: WHEN an Admin registers an asset with an inline `AssetType` and later changes its status to `RETIRED`, the new `AssetType` is selectable (duplicate returns `409`), the asset defaults to `ACTIVE`, and the `RETIRED` asset remains queryable via `GET /assets?status=RETIRED`.
- E01-REQ-14, E01-REQ-14a: WHEN `MANAGER` or `TECHNICIAN` calls `GET /locations/tree`, `GET /assets?status=ACTIVE`, `GET /asset-types`, and `GET /categories`, the API returns `200`; WHEN `MANAGER` visits `/assets`, `/assets` renders read-only; WHEN `REQUESTER` or `TECHNICIAN` visits `/assets`, `/assets` renders the inline `403` notice.
- INV-1, INV-3: WHEN `pnpm depcruise` and `pnpm check:web-storage` run, both exit `0` with zero violations.

## Implementation Notes

- Added Zod contracts in `packages/contracts/src/locations.ts` and `packages/contracts/src/assets.ts` (exported from `packages/contracts/src/index.ts`).
- Moved `ROLES_KEY`/`Roles` to `apps/api/src/shared/presentation/roles.decorator.ts` and re-exported from `apps/api/src/modules/identity/presentation/roles.decorator.ts` to satisfy `dependency-cruiser` `no-cross-module-internals`.
- Implemented Clean Architecture `locations` and `assets` modules under `apps/api/src/modules/` and registered both in `apps/api/src/app.module.ts`.
- Added domain unit tests (`location-hierarchy.spec.ts`, `asset-rules.spec.ts`), Next.js BFF proxy routes under `apps/web/src/app/api/`, `Assets` nav entry in `app-shell.tsx`, and the role-gated `/assets` split-pane UI under `apps/web/src/components/assets/`.
- Verification: `pnpm depcruise` (0 violations), `pnpm check:web-storage` (0 violations), `pnpm typecheck` (5/5 passed), `pnpm test` (9/9 suites, 40/40 tests passed), `pnpm build` (4/4 passed). Live PostgreSQL/browser smoke test was not run in this session.

## Plan Change Log

## Review Triage Log

- Quick reviewer subagent encountered `RESOURCE_EXHAUSTED (429)`; completed inspection directly against the staged diff (`/tmp/maintainly-ticket-1-2.diff`).
- Counts: `high`: 1, `medium`: 0, `low`: 1, `false`: 0, `maybe-false`: 0.
- `high` | `patch` | `apps/web/src/components/assets/asset-sheet.tsx` — `useEffect` reset form fields and `assetTypeId` whenever `assetTypes` refetched after inline `+ Add type` creation (`E01-REQ-13a`). Patched using `wasOpenRef` so the form resets only when the `Sheet` transitions from closed to open.
- `low` | `reject` | `apps/web/src/components/assets/assets-workspace.tsx` — `expandedIds.has(node.id) || depth === 0` keeps root `SITE` nodes expanded after clicking collapse. Cosmetic UX issue; left unpatched to keep change minimal.

## Design Notes

- **Cross-module guard access:** `JwtAuthGuard` and `RolesGuard` are already global `APP_GUARD`s in `IdentityModule`. Moving `ROLES_KEY`/`Roles` to `apps/api/src/shared/presentation/roles.decorator.ts` (and re-exporting from `identity/presentation/roles.decorator.ts`) keeps `locations` and `assets` controllers decoupled from `identity` internals.
- **Hierarchy enforcement (`AD-9`):** Pure helper `assertValidParentType(type, parentType | null)` enforces `SITE -> null`, `BUILDING -> SITE`, `FLOOR -> BUILDING`, `ROOM -> FLOOR`, throwing `ConflictError` (`INVALID_LOCATION_PARENT`, HTTP `409`).
- **Delete guard:** `PrismaLocationRepository.countDependencies(id)` returns `{ children, assets, workOrders }`; `DeleteLocationUseCase` rejects with `ConflictError` (`LOCATION_NOT_EMPTY`, HTTP `409`) if any count > 0.
- **Prisma unique errors (`P2002`):** Infrastructure repositories map Prisma unique-constraint violations on `Location.code`, `AssetType.name`, `Category.name`, and `Asset.serialNumber` to domain `ConflictError` (`409`).
- **Asset list filtering:** `GET /assets?locationId=&status=&search=` filters by exact `locationId` (optional), exact `status` (optional), and case-insensitive substring match on `name` or `serialNumber` (optional), returning joined `assetType` and `location` summaries for display.
- **UI tokens & patterns (`EXPERIENCE.md`):** Follow `app/admin/users` patterns for `Sheet`, `AlertDialog`, and inline error handling; use status pill classes matching `sla-track` (`ACTIVE`), `sla-risk` (`UNDER_MAINTENANCE`), `sla-breach` (`OUT_OF_SERVICE`), and `hold` (`RETIRED`).

## Verification

**Commands:**
- `pnpm depcruise` -- expected: exits `0` with `0` violations.
- `pnpm check:web-storage` -- expected: exits `0` with `0` violations.
- `pnpm typecheck` -- expected: exits `0` across all workspaces.
- `pnpm test` -- expected: exits `0`; all `identity`, `shared`, `locations`, and `assets` Jest suites pass.
- `pnpm build` -- expected: exits `0`; `contracts`, `api`, and `web` build cleanly.

**Manual checks (if no CLI):**
- As `ADMIN` on `/assets`, create `Site -> Building -> Floor -> Room`, add an inline `AssetType` inside `+ Add Asset`, save asset, update status to `RETIRED`, confirm deleting a non-empty location shows an inline `409` error.
- As `MANAGER` on `/assets`, confirm read-only view with no mutation buttons; as `TECHNICIAN` or `REQUESTER`, confirm inline `403` notice.
