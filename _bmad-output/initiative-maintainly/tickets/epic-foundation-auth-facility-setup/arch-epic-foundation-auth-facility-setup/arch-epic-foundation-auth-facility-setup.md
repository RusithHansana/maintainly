---
title: "Foundation, Auth & Facility Setup — Epic Technical Design"
template: arch-epic
label: "Epic Technical Design"
version: 1.1.0
category: delivery
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "../epic-foundation-auth-facility-setup.md"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../arch-spine-maintainly/arch-spine-maintainly.md"
  - "../ux-epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup.md"
  - "../../../../../schema.prisma"
---

# Foundation, Auth & Facility Setup — Epic Technical Design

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

- **Epic ticket:** [epic-foundation-auth-facility-setup.md](../epic-foundation-auth-facility-setup.md) — owns Identity & Role Access (`CAP-1`) and Facility & Asset Registry (`CAP-2`).
- **PRD:** [prd-maintainly.md](../../../../prd-maintainly/prd-maintainly.md#e01-foundation-auth--facility-setup) — targets Clean-clone demo time `<= 10 min` (`OKR-1`), 4-role happy-path verification (`OKR-2`), and `0` illegal domain imports with `>= 85%` domain coverage (`OKR-3`).
- **UX Epic Design:** [ux-epic-foundation-auth-facility-setup.md](../ux-epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup.md) — defines `/login`, `/assets` split-pane tree + asset panel, `/admin/users`, and `403` guardrails.
- **Inherited invariants:** Domain purity (`INV-1`), deterministic `Clock` time (`INV-2`), cookie-only browser auth (`INV-3`), and secret isolation (`INV-4`).
- **Parent Architecture Spine ([arch-spine-maintainly.md](../../../../arch-spine-maintainly/arch-spine-maintainly.md)):**
  - Clean Architecture layers (`AD-1`) and Application DI + shared enum boundary (`AD-6`).
  - Ports and adapters (`AD-2`) and swappable S3-compatible `FileStorage` (`AD-5`).
  - `httpOnly` cookie auth (`AD-3`) and Next.js BFF proxy (`AD-7`).
  - Single tenant & business-hours calendar (`AD-4`) and after-commit domain events (`AD-8`, consumed starting in `E02`).

## Codebase grounding

The repository is currently greenfield, containing only the draft persistence schema ([schema.prisma](../../../../../schema.prisma)) and planning artifacts. Epic 1 scaffolds the monorepo and establishes the shared foundation that `E02`–`E05` build on:

- **Workspace layout:**
  - `apps/api/src/shared/` — `Clock` port + `SystemClock` adapter, `FileStorage` port + S3 adapter (`SeaweedFS` / `Garage`), `EmailSender` port + Nodemailer adapter (`Mailpit`), global Zod exception filter, `nestjs-pino` logger, and `@Roles(...)` / JWT guards.
  - `apps/api/src/modules/identity/` — `User` and `RefreshToken` domain/application/infrastructure/presentation layers.
  - `apps/api/src/modules/locations/` — `Location` hierarchy (`SITE -> BUILDING -> FLOOR -> ROOM`) domain/application/infrastructure/presentation layers.
  - `apps/api/src/modules/assets/` — `Asset`, `AssetType`, and `Category` domain/application/infrastructure/presentation layers.
  - `apps/web/src/app/api/` — Next.js BFF Route Handlers proxying `/api/*` to `apps/api` with `httpOnly` cookie management and transparent refresh.
  - `packages/contracts/src/` — `enums.ts` (zero-dependency TypeScript enums for `domain/` per `AD-6`) and Zod DTO schemas.
  - `packages/config/` — shared ESLint, TypeScript, and Prettier presets.
- **Tooling & infra:** `docker-compose.yml` (PostgreSQL, Redis, SeaweedFS/Garage, Mailpit), `.dependency-cruiser.cjs` (enforcing `AD-1` and `AD-6`), and `.github/workflows/ci.yml` (`lint`, `typecheck`, `depcruise`, `test`, `build`).

## Story seam contracts

All cross-epic REST endpoints, auth cookies, and shared ports introduced in Epic 1 are pinned in the companion [contract.yaml](contract.yaml) beside this document:

- **Identity (`identity` module & BFF `/api/auth/*`, `/api/users/*`):**
  - `POST /auth/login` validates email + password, verifies `user.active === true`, and returns `{ accessToken, refreshToken, user }`; Next.js BFF sets `httpOnly`, `SameSite=Lax`, `Path=/` cookies (`maintainly_access`, `maintainly_refresh`) and returns `{ user }` only (`INV-3`).
  - `POST /auth/refresh` rotates the opaque refresh token (SHA-256 hashed in `RefreshToken`), revokes the prior token, and issues a new pair; reuse of a revoked token revokes all active tokens for that user.
  - `POST /auth/logout` revokes the current `RefreshToken` and clears both BFF cookies.
  - `GET /auth/me` returns the authenticated `{ id, email, name, role, active }`.
  - `GET /users`, `POST /users`, `PATCH /users/:id` (`ADMIN` only) manage users; setting `active: false` revokes all `RefreshToken` rows for that user in the same transaction.
- **Locations (`locations` module & BFF `/api/locations/*`):**
  - `GET /locations/tree` returns the nested `Site -> Building -> Floor -> Room` tree for `/assets` and `E02` work-order location pickers.
  - `POST /locations`, `PATCH /locations/:id`, `DELETE /locations/:id` (`ADMIN` only) enforce strict 4-level parent-child nesting (`AD-9`) and reject deletion (`409 Conflict`) when child locations, assets, or work orders reference the node.
- **Assets & Taxonomies (`assets` module & BFF `/api/assets/*`, `/api/asset-types/*`, `/api/categories/*`):**
  - `GET /assets?locationId=&status=&search=` lists assets (`ADMIN`, `MANAGER`, `TECHNICIAN`, `REQUESTER` read; `ADMIN` write) so `E02` work-order forms and `E04` PM schedules can select active assets.
  - `POST /assets`, `PATCH /assets/:id` (`ADMIN` only) manage asset metadata and `AssetStatus` (`ACTIVE`, `UNDER_MAINTENANCE`, `OUT_OF_SERVICE`, `RETIRED`).
  - `GET /asset-types`, `POST /asset-types` (`ADMIN` write) support the inline `+ Add type` flow in `/assets`.
  - `GET /categories`, `POST /categories` (`ADMIN` write) seed and expose `Category` records for `E02`.
- **Shared infrastructure ports (`apps/api/src/shared/`):**
  - `Clock.now(): Date` (`INV-2`), `FileStorage.putObject / getSignedUrl / deleteObject` (`AD-5`), and `EmailSender.send(...)` (`AD-2`) are wired and smoke-tested in Epic 1 so `E02`–`E05` consume them without infra setup.

## Data schema and migrations

Epic 1 initializes Prisma against PostgreSQL using the identity, location, and asset models from [schema.prisma](../../../../../schema.prisma) (`User`, `RefreshToken`, `Location`, `AssetType`, `Category`, `Asset`).

```mermaid
erDiagram
  User ||--o{ RefreshToken : owns
  Location ||--o{ Location : parent_of
  Location ||--o{ Asset : houses
  AssetType ||--o{ Asset : classifies
```

- **Tables & key constraints:**
  - `User`: `id` (`@db.Uuid`), `email` (`@unique`), `passwordHash`, `role` (`Role`), `active` (`Boolean`, default `true`).
  - `RefreshToken`: `id` (`@db.Uuid`), `userId` (`onDelete: Cascade`), `tokenHash` (`@unique`, SHA-256), `expiresAt`, `revokedAt`, `@@index([userId])`.
  - `Location`: `id`, `parentId` (nullable self-relation), `type` (`SITE | BUILDING | FLOOR | ROOM`), `name`, `code` (`@unique`, nullable), `@@index([parentId])`.
  - `AssetType` & `Category`: `id`, `name` (`@unique`).
  - `Asset`: `id`, `name`, `assetTypeId`, `locationId`, `serialNumber?`, `installDate?`, `status` (`AssetStatus`, default `ACTIVE`), `@@index([locationId])`.
- **Migration sequence & rollback safety:**
  - Initial migration `0001_init_foundation` creates all enums and tables in [schema.prisma](../../../../../schema.prisma) (or Epic 1 tables first if split, though seeding the full initial schema in `0001_init` avoids cross-epic migration churn).
  - Seed script (`prisma/seed.ts`) is idempotent (`upsert` by `email`, `code`, and `name`) and populates 4 demo role accounts, a sample `Site -> Building -> Floor -> Room` tree, `AssetType`s, `Category` rows, and sample `Asset`s (`OKR-1`).
  - Rollback is a clean `prisma migrate reset` in local/CI environments.

## Component and state flows

The Next.js BFF acts as the sole browser-facing auth boundary (`AD-3`, `AD-7`), shielding client components from raw JWTs (`INV-3`).

```mermaid
sequenceDiagram
  actor Browser
  participant BFF as Next.js BFF (/api/*)
  participant API as NestJS API (apps/api)
  participant DB as PostgreSQL

  Browser->>BFF: Request with httpOnly cookies
  BFF->>API: Forward request + Bearer accessToken
  alt accessToken valid
    API-->>BFF: 200 OK
    BFF-->>Browser: 200 OK
  else accessToken expired (401)
    API-->>BFF: 401 Unauthorized
    BFF->>API: POST /auth/refresh (refreshToken)
    API->>DB: Verify hash, revoke old, insert new RefreshToken
    alt refresh valid & user active
      API-->>BFF: 200 { accessToken, refreshToken }
      BFF->>API: Retry original request with new Bearer
      API-->>BFF: 200 OK
      BFF-->>Browser: 200 OK + Set-Cookie (rotated pair)
    else refresh expired, revoked, or user inactive
      API-->>BFF: 401 Unauthorized
      BFF-->>Browser: 401 + Clear-Cookie -> redirect /login?expired=1
    end
  end
```

- **Architecture boundary gate (`INV-1`, `OKR-3`):** `.dependency-cruiser.cjs` forbids `modules/*/domain/**` from importing `@nestjs/*`, `@prisma/client`, `infrastructure/`, or `presentation/`, and forbids cross-module imports into another module's `infrastructure/` or `presentation/`.

## Invariants and decisions

### AD-9 — Strict 4-level Location hierarchy and non-destructive retirement
- **Binds:** `locations`, `assets`
- **Prevents:** Arbitrary location cycles, skipped hierarchy levels, and broken work-order history from hard deletes.
- **Rule:** `locations` domain shall enforce `SITE` (`parentId = null`) -> `BUILDING` (`parent = SITE`) -> `FLOOR` (`parent = BUILDING`) -> `ROOM` (`parent = FLOOR`), reject hard deletes (`409 Conflict`) when child locations, assets, or work orders exist, and mark decommissioned assets `RETIRED` instead of deleting them.
- **Why:** Keeps facility tree queries predictable for `E01`–`E05` while preserving historical asset references (`OKR-2`).

### AD-10 — Rotating hashed RefreshToken with deactivation revocation
- **Binds:** `identity`, `apps/web` BFF
- **Prevents:** Replay of stolen refresh tokens and lingering sessions for deactivated users (`INV-3`).
- **Rule:** `identity` shall issue 15-minute access JWTs and 7-day opaque refresh tokens stored as SHA-256 hashes in `RefreshToken`, rotate tokens on every `/auth/refresh` call, revoke all user tokens on token reuse, and revoke all user tokens atomically when an Admin sets `User.active = false`.
- **Why:** Balances single-session security with transparent BFF refresh without requiring Redis session state.

### AD-11 — Idempotent clean-clone seed and Docker healthchecks
- **Binds:** `all` (`docker-compose.yml`, `prisma/seed.ts`)
- **Prevents:** Fresh-clone setup flakiness and duplicate seed records on re-runs (`OKR-1`).
- **Rule:** `docker-compose.yml` shall define `healthcheck` probes for PostgreSQL, Redis, S3 storage, and Mailpit, and `prisma/seed.ts` shall upsert 4 role accounts, sample locations, `AssetType`s, `Category` rows, and assets idempotently.
- **Why:** Meets the `<= 10 min` clean-clone demo target (`OKR-1`) on every fresh checkout.

## Stack

Inherits the pinned stack from [arch-spine-maintainly.md](../../../../arch-spine-maintainly/arch-spine-maintainly.md#stack) (`turbo`, `@nestjs/core`, `prisma`, `next`, `zod`, `nestjs-zod`, `bullmq`, `luxon`, `@tanstack/react-query`, `dependency-cruiser`). Epic 1 pins the remaining auth, logging, and test dependencies to `latest` stable at scaffold time (locked in `pnpm-lock.yaml`):

| Name | Version | Role |
| --- | --- | --- |
| `@nestjs/jwt` / `passport-jwt` | `latest` | Access JWT signing & verification |
| `bcryptjs` | `latest` | Password hashing (`User.passwordHash`) |
| `nestjs-pino` | `latest` | Structured JSON request logging |
| `testcontainers` | `latest` | PostgreSQL integration tests in CI |
| `@playwright/test` | `latest` | End-to-end login & facility smoke tests |

## Spine impact and deferred

- **Parent `arch-spine` updates:** Register [contract.yaml](contract.yaml) in the parent [Contract index](../../../../arch-spine-maintainly/arch-spine-maintainly.md#contract-index) as `Epic 1 REST & BFF Contract` (`identity`, `locations`, `assets`). No parent `AD-1`–`AD-8` conflicts.
- **Deferred to `bmad-build`:** Exact controller DTO field validations, `shadcn/ui` form component wiring, `docker-compose.yml` port/volume tuning, and individual Jest/Testcontainers/Playwright test file breakdowns.

## Open questions

- **Prisma version & generator syntax (`OQ-2`):** Verify `prisma validate` against [schema.prisma](../../../../../schema.prisma) during Day 1 scaffold (Owner: Dev).
- **SeaweedFS vs. Garage (`OQ-3`):** Cap SeaweedFS Docker setup at 30 minutes before switching to Garage via `FileStorage` (`AD-5`, Owner: Dev).
