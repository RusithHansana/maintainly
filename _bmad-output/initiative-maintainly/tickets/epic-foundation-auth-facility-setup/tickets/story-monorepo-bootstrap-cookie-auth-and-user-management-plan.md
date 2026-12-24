---
title: 'Monorepo bootstrap, cookie auth, and user management'
type: feature
ticket: '1'
created: '2026-12-21'
status: done
baseline_revision: 'f40e18b143540277d1880dac409aed3f5d3ca8e5'
route: full
route_source: auto
risk: medium
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context:
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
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

**Traces:** E01-REQ-01, E01-REQ-02, E01-REQ-03, E01-REQ-04, E01-REQ-05, E01-REQ-05a, E01-REQ-06, E01-REQ-07, E01-REQ-07a, E01-REQ-08, E01-REQ-09, E01-REQ-10, E01-REQ-10a, E01-REQ-10b, INV-1, INV-2, INV-3, INV-4, OKR-1, OKR-2, OKR-3

**Problem:** Maintainly is currently greenfield with only planning artifacts and a draft `schema.prisma`. Developers cannot boot local infrastructure, enforce Clean Architecture boundaries in CI, authenticate across the 4 roles via `httpOnly` cookies, or manage user accounts.

**Approach:** Scaffold the Turborepo monorepo (`apps/api`, `apps/web`, `packages/contracts`, `packages/config`), Docker Compose stack with healthchecks, Prisma schema and idempotent seed, `dependency-cruiser` CI gate, shared infrastructure ports (`Clock`, `FileStorage`, `EmailSender`), NestJS `identity` module with rotating SHA-256 `RefreshToken`s, Next.js BFF proxy with transparent refresh, adaptive role-gated shell, `/login`, and `/admin/users`.

## Boundaries & Constraints

**Always:** `INV-1` (Domain purity: `apps/api/src/modules/*/domain/**` imports zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser`), `INV-2` (Deterministic time: domain reads current time only via `Clock`), `INV-3` (Cookie-only browser auth: `apps/web` never stores JWTs in `localStorage` or browser JS), `INV-4` (Secret isolation: never read, commit, or expose `.env` secrets; commit only `.env.example`).

**Never:** No demo quick-fill buttons on `/login`. Do not implement Story `1.2` scope (`locations`/`assets` CRUD APIs, `/assets` split-pane tree, inline `AssetType` UI). Do not build `Category` management UI (deferred to `E02`), work orders (`E02`), SLA (`E03`), PM schedules (`E04`), or notifications/audit (`E05`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E01-REQ-01 | Local stack boot | `docker compose up` + `pnpm dev` | Postgres, Redis, S3 (SeaweedFS), Mailpit report healthy; API (`:3001`) and Web (`:3000`) start | Healthchecks retry until ready |
| E01-REQ-02 | Idempotent seed | Run `prisma/seed.ts` twice | 4 demo role accounts, sample locations, asset types, categories, assets exist with zero duplicates | Upsert by `email`, `code`, `name` |
| E01-REQ-03 | Illegal domain import | `domain/` imports `@prisma/client` or `@nestjs/core` | `dependency-cruiser` fails non-zero in CI | Clear rule violation output |
| E01-REQ-04 | Infrastructure ports | Call `Clock.now()`, `FileStorage.putObject`, `EmailSender.send` | UTC `Date`, stored S3 object, SMTP message in Mailpit | Typed adapter errors on failure |
| E01-REQ-05 | Valid sign-in | Active user submits valid email/password on `/login` | BFF sets `httpOnly`, `SameSite=Lax`, `Path=/` `maintainly_access` & `maintainly_refresh`; returns `{ user }` only | No tokens in JSON body or JS |
| E01-REQ-05a | Role landing | Sign-in succeeds | `REQUESTER`/`TECHNICIAN` -> `/work-orders`; `MANAGER`/`ADMIN` -> `/dashboard` | Fallback to `/login` if unauth |
| E01-REQ-06 | Invalid or inactive login | Wrong password or `active: false` | Inline alert shown; email input remains populated | HTTP `401`; no cookie set |
| E01-REQ-07 | Expired access JWT | Valid `maintainly_refresh`, expired `maintainly_access` | BFF calls `/auth/refresh`, rotates hash, retries original request, sets rotated cookies | Single retry; no infinite loop |
| E01-REQ-07a | Failed refresh | Expired/missing refresh token | BFF clears both cookies and redirects browser to `/login?expired=1` | Shows session-expired notice |
| E01-REQ-08 | Refresh token reuse | Client replays a previously revoked `RefreshToken` | `identity` revokes all active `RefreshToken` rows for that user and returns `401` | Transactionally safe revoke |
| E01-REQ-09 | Unauthorized route | `REQUESTER` navigates to `/admin/users` | Renders inline `403` notice with link back to `/work-orders` | No sensitive data leaked |
| E01-REQ-10 | Admin user CRUD | Admin creates user / updates role in `/admin/users` | User persisted and visible in directory | `409` on duplicate email |
| E01-REQ-10a | Deactivate user | Admin sets `User.active = false` | User updated and all `RefreshToken` rows revoked atomically | Subsequent refresh returns `401` |
| E01-REQ-10b | Logout | User clicks Sign out | BFF calls `/auth/logout`, revokes current `RefreshToken`, clears both cookies | Returns `204` |

</frozen-after-approval>

## Code Map

- `schema.prisma` -- Draft persistence schema v0.1; copy into `apps/api/prisma/schema.prisma` and validate with Prisma.
- `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.dependency-cruiser.cjs`, `.github/workflows/ci.yml`, `docker-compose.yml`, `.env.example` -- New monorepo root, infra stack, and CI architecture gates.
- `packages/config/` -- Shared `tsconfig`, ESLint, and Prettier presets.
- `packages/contracts/src/enums.ts` -- Zero-dependency plain TypeScript enums (`Role`, `LocationType`, `AssetStatus`, etc.) importable by `domain/` per `AD-6`.
- `packages/contracts/src/auth.ts`, `packages/contracts/src/users.ts`, `packages/contracts/src/index.ts` -- Zod schemas and inferred DTO types matching `contract.yaml`.
- `apps/api/prisma/schema.prisma`, `apps/api/prisma/seed.ts` -- Validated Prisma schema and idempotent demo seed.
- `apps/api/src/shared/domain/clock.port.ts`, `file-storage.port.ts`, `email-sender.port.ts` -- Shared infrastructure port interfaces.
- `apps/api/src/shared/infrastructure/` -- `PrismaService`, `SystemClock`, `S3FileStorage`, `SmtpEmailSender`, `nestjs-pino` setup, Zod env validation, global exception filter.
- `apps/api/src/modules/identity/` -- Clean Architecture layers: `domain/` (`User`, `RefreshToken`, pure rules + `*.spec.ts`), `application/` (use cases + repository ports), `infrastructure/` (Prisma repos, `JwtStrategy`, `RolesGuard`), `presentation/` (`AuthController`, `UsersController`).
- `apps/web/src/lib/bff/` -- Server-side API proxy helper with cookie reading, single-flight `/auth/refresh` rotation, retry, and clear-on-failure.
- `apps/web/src/app/api/` -- BFF Route Handlers for `/api/auth/{login,refresh,logout,me}` and `/api/users` / `/api/users/[id]`.
- `apps/web/src/components/shell/` -- Adaptive mobile-first shell (`56px` top bar + `64px` bottom nav `< 768px`, `240px` graphite sidebar `>= 768px`) matching `DESIGN.md` and `EXPERIENCE.md`, plus `403` guard view.
- `apps/web/src/app/(auth)/login/page.tsx` -- Email + password sign-in page (no quick-fill buttons), inline errors, `?expired=1` notice.
- `apps/web/src/app/(app)/admin/users/page.tsx` -- Admin user directory with right-side `Sheet` create/edit form and deactivation confirmation.
- `apps/web/src/app/(app)/work-orders/page.tsx`, `apps/web/src/app/(app)/dashboard/page.tsx` -- Minimal role-landing placeholder views inside the adaptive shell (full implementations belong to `E02`/`E05`).

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `packages/config/` -- Create Turborepo workspace and shared TS/ESLint/Prettier configs -- establishes monorepo build/lint/typecheck pipeline.
- [x] `docker-compose.yml`, `.env.example`, `.dependency-cruiser.cjs`, `.github/workflows/ci.yml` -- Provision Postgres, Redis, SeaweedFS (S3), and Mailpit with healthchecks; enforce Clean Architecture boundary rules and CI gates -- satisfies `E01-REQ-01`, `E01-REQ-03`, `INV-1`, `INV-4`.
- [x] `packages/contracts/` -- Create zero-dependency `enums.ts` and Zod auth/user DTO schemas -- shared contract source of truth per `AD-6` and `contract.yaml`.
- [x] `apps/api/prisma/schema.prisma`, `apps/api/prisma/seed.ts` -- Copy/validate draft schema and write idempotent upsert seed (4 roles, sample locations, asset types, categories, assets) -- satisfies `E01-REQ-02`, `OKR-1`.
- [x] `apps/api/src/shared/` -- Implement `Clock`, `FileStorage`, `EmailSender` ports and `SystemClock`, `S3FileStorage`, `SmtpEmailSender` adapters plus global exception filter, Zod config, and `nestjs-pino` logger -- satisfies `E01-REQ-04`, `INV-2`.
- [x] `apps/api/src/modules/identity/` -- Implement `identity` Clean Architecture layers (`User`, `RefreshToken`, SHA-256 hashing, 15m JWT / 7d refresh rotation, reuse revocation, atomic deactivation revocation, RBAC guards, controllers) -- satisfies `E01-REQ-05`, `E01-REQ-07`, `E01-REQ-08`, `E01-REQ-10`, `E01-REQ-10a`, `E01-REQ-10b`.
- [x] `apps/web/` -- Scaffold Next.js App Router + Tailwind + shadcn/ui theme tokens (`DESIGN.md`), BFF proxy `/api/auth/*` & `/api/users/*`, adaptive role shell with `403` guard, `/login`, `/admin/users`, and landing routes `/work-orders` & `/dashboard` -- satisfies `E01-REQ-05`–`E01-REQ-10b`, `INV-3`.
- [x] Unit & integration tests -- Add Jest unit tests for `identity` domain rules (rotation, reuse detection, deactivation revocation, password/active checks) and shared port adapter tests -- verifies I/O matrix and `OKR-3`.

**Acceptance Criteria:**
- E01-REQ-01: WHEN `docker compose up` and `pnpm dev` run, all 4 infra healthchecks pass and API (`:3001`) + Web (`:3000`) respond.
- E01-REQ-02: WHEN `prisma/seed.ts` runs twice, row counts for seeded users, locations, asset types, categories, and assets remain identical.
- E01-REQ-03: WHEN `pnpm depcruise` runs on valid code it exits `0`; on an illegal `domain/` import it exits non-zero.
- E01-REQ-05, E01-REQ-05a, E01-REQ-09: WHEN a user signs in as `REQUESTER` or `ADMIN`, `httpOnly` cookies are set, landing routes match role, and `REQUESTER` visiting `/admin/users` sees the inline `403` notice.
- E01-REQ-06, E01-REQ-07a: WHEN invalid credentials or inactive user are submitted, an inline error displays with email preserved; when refresh fails, cookies clear and redirect targets `/login?expired=1`.
- E01-REQ-07, E01-REQ-08, E01-REQ-10, E01-REQ-10a, E01-REQ-10b: WHEN access JWT expires BFF rotates once and retries; replaying a revoked token revokes all user tokens (`401`); Admin deactivation revokes all user tokens atomically; logout returns `204` and revokes current token.

## Implementation Notes

- Monorepo bootstrapped with pnpm 12.30.1, Turborepo 2.11.17, NestJS 12, Next.js 16.5.3 (Turbopack + `proxy.ts`), Prisma 7.10.1 (`prisma.config.ts` + `@prisma/adapter-pg`), and shadcn/ui on Tailwind v4.
- Infra (`docker-compose.yaml`): PostgreSQL 18, Redis 8, SeaweedFS 4.53 (single container with `infra/seaweedfs/s3.json` mounted `:ro,Z` for Podman SELinux), and Mailpit.
- Phase 6 (`apps/api/src/shared/`): Implemented `Clock`, `FileStorage`, `EmailSender` ports and `SystemClock`, `S3FileStorage`, `SmtpEmailSender` adapters, `PrismaService`, Zod `envSchema`, `DomainExceptionFilter`, `nestjs-pino` header redaction, `StandardSchemaValidationPipe`, unit tests, and `scripts/ports-smoke.ts`.
- Phase 7 (`apps/api/src/modules/identity/`): Implemented Clean Architecture layers (`domain`, `application`, `infrastructure`, `presentation`, `identity.module.ts`) with Argon2id hashing, 15m JWT / 7d SHA-256 rotating refresh tokens, reuse detection committing revocation outside the UoW, atomic deactivation revocation, self-deactivate/demote guard, and in-memory fakes/unit tests.
- Phase 8 (Architecture gate & CI): Added `.dependency-cruiser.cjs`, `tools/depcruise-selftest.mjs`, `tools/check-web-storage.mjs`, `globalPassThroughEnv: ["DATABASE_URL"]` in `turbo.json`, and `.github/workflows/ci.yml`.
- Phase 9 (`apps/web/`): Integrated `@maintainly/web` into the workspace, applied `DESIGN.md` Graphite & Signal Teal tokens in `globals.css`, built BFF cookie/single-flight rotation library and `/api/auth/*` + `/api/users/*` handlers, `src/proxy.ts`, `AppShell`, `ForbiddenNotice`, `/login`, `/admin/users`, and landing placeholders. Added `export const instant = false;` to server auth gates for Next.js 16 Cache Components.
- Verification: `pnpm depcruise` (0 violations), `pnpm depcruise:selftest` (caught injected `@prisma/client` import), `pnpm check:web-storage` (0 violations), `pnpm test` (7/7 suites, 27/27 tests passed), `pnpm typecheck` (5/5 Turbo tasks passed), `pnpm --filter @maintainly/web build` (14/14 routes passed), and manual browser/API walkthrough confirmed by user.

## Plan Change Log

- **Deviation 1 (Enums as `const` objects):** Used `as const` objects with derived union types in `packages/contracts/src/enums.ts` instead of TS `enum`s for clean compatibility with Prisma 7 string-literal union types.
- **Deviation 2 (Auth guards in `presentation/`):** Placed `JwtStrategy`, `JwtAuthGuard`, `RolesGuard`, `@Roles()`, and `@Public()` in `modules/identity/presentation/` so `presentation/` never imports `infrastructure/`.
- **Deviation 3 (Module composition root):** Placed `identity.module.ts` at `modules/identity/` root as the sole composition root allowed to import from all four layers.
- **Deviation 4 (`Asset.serialNumber @unique`):** Marked `serialNumber` unique in `apps/api/prisma/schema.prisma` so `prisma/seed.ts` can upsert assets idempotently.
- **Deviation 5 (Prisma 7 config & adapter):** Updated `schema.prisma` to `prisma-client` generator (`moduleFormat = "cjs"`, output `../src/generated/prisma`), moved `url` to `prisma.config.ts`, and wired `@prisma/adapter-pg` in `PrismaService`.
- **Deviation 6 (Built-in validation pipe):** Used NestJS 12's `StandardSchemaValidationPipe` with Zod schemas from `@maintainly/contracts` instead of `nestjs-zod` or `class-validator`.
- **Deviation 7 (Phase ordering):** Implemented `.dependency-cruiser.cjs` and `.github/workflows/ci.yml` after `apps/api` existed (Phase 8) so the architecture gate could run against real modules immediately.

## Review Triage Log

## Design Notes

- **Package manager:** `pnpm` is not currently preinstalled on `PATH` in this environment (`node v24.18.0`, `podman` emulating `docker`). Implementation will check `corepack enable` or `npx pnpm` when installing dependencies.
- **S3 adapter:** Configured for SeaweedFS locally (`AD-5`), using `@aws-sdk/client-s3` with `forcePathStyle: true` so it swaps cleanly to Garage or AWS S3 via env vars.
- **Cookie & token naming:** `maintainly_access` (15m JWT) and `maintainly_refresh` (7d opaque random token, stored SHA-256 hashed in `RefreshToken.tokenHash`), both `httpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `NODE_ENV=production`.
- **Single-tenant seed accounts:** `admin@maintainly.local`, `manager@maintainly.local`, `tech@maintainly.local`, `requester@maintainly.local` with password read from env or documented dev default in `.env.example` (never real secrets).

## Verification

**Commands:**
- `pnpm lint` -- expected: exits `0` with no ESLint errors.
- `pnpm typecheck` -- expected: exits `0` across all workspaces.
- `pnpm depcruise` -- expected: exits `0` with `0` illegal domain or cross-module imports.
- `pnpm test` -- expected: Jest domain & adapter unit tests pass.
- `pnpm build` -- expected: `contracts`, `api`, and `web` build cleanly.

**Manual checks (if no CLI):**
- Inspect running app (or Playwright when Docker is available): sign in on `/login`, verify `httpOnly` cookies, role redirect, inline error preserving email, `/admin/users` create + deactivate flow, and `403` notice for non-admin.
