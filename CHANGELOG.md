# Changelog

All notable changes to Maintainly are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once tagged releases begin.

## [Unreleased]

### Added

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

- Added missing `"dev": "nest start --watch"` script to `apps/api/package.json` so root `pnpm dev` starts both API and web apps.
- Preserved form inputs and newly created `AssetType` selection in `AssetSheet` when `asset-types` query refetches after inline `+ Add type` creation.
- Passed `items` to Base UI `<Select>` dropdowns in `asset-sheet.tsx`, `location-sheet.tsx`, and `assets-workspace.tsx` so human-readable labels display instead of raw UUIDs.
- Replaced `useEffect` form-reset logic in `AssetSheet` and `LocationSheet` with keyed inner form components to resolve `react-hooks/set-state-in-effect` lint errors in CI.

## Maintaining this changelog

- Record every user-facing feature, bug fix, breaking change, or notable infrastructure change under `## [Unreleased]` in the matching section (`Added`, `Changed`, `Fixed`, `Removed`, `Security`).
- Keep entries concise and outcome-focused (what changed and why it matters to users or developers), without dumping raw commit hashes or full file lists.
- When cutting a release, rename `## [Unreleased]` to `## [x.y.z] - YYYY-MM-DD` and add a fresh empty `## [Unreleased]` section at the top.
