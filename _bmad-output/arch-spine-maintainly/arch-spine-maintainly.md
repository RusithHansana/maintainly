---
title: "Maintainly — Architecture Spine"
template: arch-spine
label: "Architecture Spine"
version: 1.0.0
category: delivery
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "../../CMMS-lite PRD (Draft).md"
  - "../ux-system-maintainly/ux-system-maintainly.md"
  - "../../schema.prisma"
---

# Maintainly — Architecture Spine

## Table of Contents

- [Context and inherited invariants](#context-and-inherited-invariants)
- [Design paradigm and boundaries](#design-paradigm-and-boundaries)
- [Invariants and decisions](#invariants-and-decisions)
- [Consistency conventions](#consistency-conventions)
- [Stack](#stack)
- [Structural seed and operations](#structural-seed-and-operations)
- [Contract index](#contract-index)
- [Capability map](#capability-map)
- [Explicitly deferred decisions](#explicitly-deferred-decisions)

## Context and inherited invariants

- **Product Requirements:** [CMMS-lite PRD (Draft).md](../../CMMS-lite%20PRD%20(Draft).md) (v0.6) — single-tenant facility maintenance management system (FM/CMMS) with a 2-week (10-working-day) delivery target.
- **UX System Design:** [ux-system-maintainly.md](../ux-system-maintainly/ux-system-maintainly.md) (v1.0.0) — mobile-first adaptive shell, dedicated `/work-orders/[id]` route, inline `409 Conflict` reload banner, per-photo upload retry, and `403` guard fallback.
- **Draft Persistence Schema:** [schema.prisma](../../schema.prisma) (v0.1) — persistence models and indexes for PostgreSQL.
- **Hard Invariants & Targets:**
  - **Domain purity:** `WorkOrder` workflow and `SLA` engine have zero framework or ORM imports, verified in CI.
  - **Deterministic time:** SLA calculations read current time through a `Clock` port for deterministic unit tests.
  - **Local DX:** Single `docker compose up` + `pnpm dev` starts all services and both apps; fresh clone reaches a working seeded demo in under 10 minutes.
  - **CI gate:** Every push passes lint, typecheck, architecture boundary check, tests, and build.

## Design paradigm and boundaries

Maintainly uses a **Modular Monolith with Clean Architecture (Hexagonal) layers** in `apps/api`, paired with a **Next.js App Router BFF** in `apps/web` and a shared **Contracts** package (`packages/contracts`).

- **Module boundaries (`apps/api/src/modules/*`):** `identity`, `locations`, `assets`, `sla`, `work-orders`, `maintenance`, `notifications`, and `audit`. Each module owns `domain/`, `application/`, `infrastructure/`, and `presentation/`.
- **Core entity ownership:**
  - `WorkOrder` owns `WorkOrderStatusHistory`, `ChecklistItem`, and its SLA clock snapshot. `Comment` and `Attachment` live outside the aggregate to keep `WorkOrder` small.
  - `Location` owns the `SITE -> BUILDING -> FLOOR -> ROOM` hierarchy.
  - `Asset` owns asset metadata and status; `AssetType` and `Category` are data tables.
  - `SlaPolicy` and `BusinessCalendarSetting` own SLA targets and working-hours rules.
  - `MaintenanceSchedule` owns preventive intervals and idempotent generation state.
- **Auth & telemetry backbone:** NestJS issues JWT access/refresh tokens; Next.js stores them in `httpOnly` cookies and proxies client requests. Request correlation and structured logs use `nestjs-pino`.

```mermaid
flowchart LR
  Browser["Browser (apps/web client)"] -->|"httpOnly cookie + /api/*"| NextBFF["Next.js App Router & BFF"]
  NextBFF -->|"Bearer JWT"| Presentation["apps/api: presentation/"]
  Presentation -->|"calls"| Application["apps/api: application/ (Use Cases + Ports)"]
  Application -->|"uses"| Domain["apps/api: domain/ (Pure Entities + Rules)"]
  Infrastructure["apps/api: infrastructure/ (Prisma, S3, BullMQ, Mail)"] -.->|"implements ports"| Application
  Domain -->|"plain enums only"| Contracts["packages/contracts"]
  Application -->|"Zod schemas / DTOs"| Contracts
  NextBFF -->|"Zod schemas / DTOs"| Contracts
```

## Invariants and decisions

### AD-1 — Clean Architecture layers inside `apps/api` modules
- **Binds:** `all` (`apps/api`)
- **Prevents:** Prisma models, NestJS controllers, or Express types leaking into domain rules.
- **Rule:** Each module separates `domain/`, `application/`, `infrastructure/`, and `presentation/`. `dependency-cruiser` runs in CI to fail on forbidden imports (`domain/` cannot import NestJS, Prisma, or `infrastructure/`; modules cannot import another module's `infrastructure/` or `presentation/`). `[ADOPTED]`

### AD-2 — Ports and adapters for external concerns
- **Binds:** `all` (`apps/api`)
- **Prevents:** Unit and use-case tests requiring live S3, SMTP, or system wall-clock time.
- **Rule:** `application/` and `shared/domain/` define interfaces (`FileStorage`, `EmailSender`, `Clock`, repository interfaces). `infrastructure/` provides S3, Nodemailer, Prisma, and `SystemClock` adapters; tests swap in-memory/fake adapters. `[ADOPTED]`

### AD-3 — `httpOnly` cookie auth between Next.js and NestJS
- **Binds:** `all` (`apps/web`, `apps/api`)
- **Prevents:** JWT exposure in `localStorage` or browser JS.
- **Rule:** NestJS issues JWT access and refresh tokens; Next.js stores them in `httpOnly` cookies and attaches Bearer tokens server-side. `[ADOPTED]`

### AD-4 — Single tenant and one business-hours SLA calendar
- **Binds:** `sla`, `work-orders`, `identity`
- **Prevents:** Premature multi-tenant schema/query complexity and per-site calendar overrides.
- **Rule:** One organization per deployment, one configurable business-hours calendar (`BusinessCalendarSetting` singleton), and one built-in 24x7 calendar (`ALWAYS_ON`). `[ADOPTED]`

### AD-5 — Swappable S3-compatible `FileStorage`
- **Binds:** `work-orders`, `infrastructure`
- **Prevents:** Vendor lock-in to local SeaweedFS or cloud S3 SDK details in use cases.
- **Rule:** Use cases depend only on the `FileStorage` port; SeaweedFS runs locally (with Garage as fallback if setup stalls > 30 min) and S3-compatible config swaps for production. `[ADOPTED]`

### AD-6 — Application DI and shared enum boundary
- **Binds:** `all` (`apps/api`, `packages/contracts`)
- **Prevents:** Duplicate enum drift between `domain/` and `packages/contracts`, and verbose manual factory wiring for every NestJS use case.
- **Rule:** `application/` use cases may use `@Injectable()` and `@Inject()` from `@nestjs/common` (and no other NestJS/ORM imports). `domain/` may import plain TypeScript enums from `packages/contracts`, provided that enum entrypoint contains zero Zod or runtime-framework imports.
- **Why:** Keeps `domain/` pure and testable without NestJS/Prisma while avoiding boilerplate factory providers and enum duplication across `api` and `web`.

### AD-7 — Next.js BFF proxy and API-proxied photo uploads
- **Binds:** `apps/web`, `apps/api` (`work-orders`, `identity`)
- **Prevents:** S3 CORS configuration drift, dual Docker/browser S3 hostnames, and client-side token refresh races.
- **Rule:** Client-side TanStack Query requests and `multipart/form-data` photo uploads call Next.js Route Handlers (`/api/*`), which read `httpOnly` cookies, transparently refresh expired access tokens via `/auth/refresh` on `401`, and forward requests/streams to NestJS.
- **Why:** Keeps a single auth/CORS boundary and supports per-photo upload retry cleanly within the 2-week build window.

### AD-8 — After-commit domain events for audit and notifications
- **Binds:** `work-orders`, `audit`, `notifications`
- **Prevents:** Tight transactional coupling between `WorkOrder` state mutations and downstream audit/notification/email side effects.
- **Rule:** `WorkOrder` state changes and `WorkOrderStatusHistory` commit atomically in the `work-orders` transaction; after commit, use cases publish domain events via `@nestjs/event-emitter` for `audit` (`AuditEntry`) and `notifications` (`Notification` + async email). Failed HTTP/validation/conflict requests are logged via `nestjs-pino`, not written to `AuditEntry`.
- **Why:** Matches PRD §5.2 and `schema.prisma` while keeping `WorkOrder` commits fast and modules decoupled.

## Consistency conventions

| Concern | Convention |
| --- | --- |
| Module & file naming | Kebab-case folders (`work-orders/`), PascalCase classes, `*.spec.ts` unit tests beside domain code |
| Identifiers | UUID v4 (`@db.Uuid`) for primary keys; human-readable `WO-0001` display from `WorkOrder.number` autoincrement |
| Dates & time zones | UTC `DateTime` in PostgreSQL and ISO-8601 strings over REST; business-hours math via Luxon using `BusinessCalendarSetting.timeZone` |
| Validation & DTOs | Zod schemas in `packages/contracts` enforced via `nestjs-zod` on `apps/api` and React Hook Form on `apps/web` |
| Concurrency | Optimistic locking via `WorkOrder.version`; stale updates return HTTP `409 Conflict` |
| Error envelope | Consistent JSON error shape from NestJS global exception filter (`statusCode`, `code`, `message`, `details?`, `requestId`) |
| Logging & config | `nestjs-pino` with request correlation ID; `@nestjs/config` validated at boot with Zod |
| Auth & RBAC | Passport JWT guard + `@Roles(...)` guard on every controller; `httpOnly` cookies in `apps/web` |

## Stack

Resolved to `latest` stable releases at scaffold time (exact versions locked in `pnpm-lock.yaml`):

| Name | Version | Role |
| --- | --- | --- |
| `turbo` | `latest` | Monorepo task runner (local cache) |
| `@nestjs/core` | `latest` | Backend framework (`apps/api`) |
| `prisma` / `@prisma/client` | `latest` | PostgreSQL ORM (`infrastructure/` only) |
| `next` | `latest` | Frontend App Router & BFF (`apps/web`) |
| `zod` | `latest` | Shared contract validation |
| `nestjs-zod` | `latest` | NestJS request/DTO Zod pipes & OpenAPI |
| `bullmq` | `latest` | Redis-backed SLA & PM background jobs |
| `luxon` | `latest` | IANA time zone & business-hours math |
| `@tanstack/react-query` | `latest` | Client-side data fetching & cache |
| `dependency-cruiser` | `latest` | CI enforcement of Clean Architecture rules |

## Structural seed and operations

- **Local & Demo Environment:** `docker-compose.yml` runs PostgreSQL, Redis, Mailpit (SMTP catcher), and SeaweedFS (S3-compatible storage; Garage fallback). `pnpm dev` runs `apps/api` (`:3001`) and `apps/web` (`:3000`).
- **Operational & Cost Envelope:** Single-tenant deployment with zero metered external AI/API dependencies; attachment uploads capped at 10 MB per file; BullMQ runs idempotent SLA checks (at-risk/breached flags) and nightly PM work-order generation (`@@unique([scheduleId, scheduledFor])`).
- **Verification Gates (CI):** GitHub Actions runs `pnpm lint`, `pnpm typecheck`, `dependency-cruiser` boundary check, Jest unit + Testcontainers/Supertest integration tests, Vitest + Playwright smoke tests, and `pnpm build`.

```
maintainly/
├─ apps/
│  ├─ api/                 NestJS modular monolith (domain/application/infrastructure/presentation)
│  └─ web/                 Next.js App Router + BFF (/api/*) + shadcn/ui
├─ packages/
│  ├─ contracts/           Plain enums + Zod schemas + DTO types
│  └─ config/              Shared ESLint, tsconfig, Prettier
├─ docker-compose.yml      Postgres, Redis, Mailpit, SeaweedFS
├─ .dependency-cruiser.cjs Clean Architecture boundary rules
└─ .github/workflows/ci.yml
```

```mermaid
erDiagram
  User ||--o{ WorkOrder : requests_or_assigned
  Location ||--o{ Location : parent_of
  Location ||--o{ Asset : houses
  Location ||--o{ WorkOrder : at_location
  Asset ||--o{ WorkOrder : subject_of
  Asset ||--o{ MaintenanceSchedule : has_schedule
  MaintenanceSchedule ||--o{ WorkOrder : generates
  WorkOrder ||--o{ WorkOrderStatusHistory : records
  WorkOrder ||--o{ ChecklistItem : contains
  WorkOrder ||--o{ Comment : has
  WorkOrder ||--o{ Attachment : has
  SlaPolicy }o--|| WorkOrder : snapshots_to
```

## Contract index

| Contract | Status | Owning module / package | Canonical path |
| --- | --- | --- | --- |
| Shared enums & Zod DTOs | Seeded at Day 1 | `packages/contracts` | `packages/contracts/src/` |
| Persistence schema & indexes | Draft v0.1 | `apps/api` (`infrastructure`) | [schema.prisma](../../schema.prisma) |
| OpenAPI specification | Generated at runtime | `apps/api` (`@nestjs/swagger`) | `/api/docs` (generated) |

## Capability map

| Capability | API module(s) | Web route(s) | Governing ADs |
| --- | --- | --- | --- |
| `FR-1` Auth & RBAC | `identity` | `(auth)/login`, BFF `/api/auth/*` | `AD-1`, `AD-3`, `AD-6`, `AD-7` |
| `FR-2` Locations & Assets | `locations`, `assets` | `(dashboard)/locations`, `(dashboard)/assets` | `AD-1`, `AD-2`, `AD-6` |
| `FR-3` Work Order Lifecycle | `work-orders` | `(dashboard)/work-orders`, `/work-orders/[id]` | `AD-1`, `AD-2`, `AD-5`, `AD-6`, `AD-7`, `AD-8` |
| `FR-4` & `FR-7` SLA & Calendar | `sla`, `work-orders` | `(dashboard)/settings/sla` | `AD-1`, `AD-2`, `AD-4`, `AD-6` |
| `FR-5` Preventive Maintenance | `maintenance`, `work-orders` | `(dashboard)/schedules` | `AD-1`, `AD-2`, `AD-6` |
| `FR-6` & `FR-9` Notifications & Audit | `notifications`, `audit` | `(dashboard)/notifications`, `/audit` | `AD-1`, `AD-2`, `AD-8` |
| `FR-8` Dashboard | `work-orders`, `sla` | `(dashboard)/` | `AD-1`, `AD-3`, `AD-7` |

## Explicitly deferred decisions

- **Concrete API endpoint payloads & error codes:** Deferred to Day 1–5 implementation (`packages/contracts` + `@nestjs/swagger`), since all modules live in one repo.
- **Prisma generator/datasource syntax tweaks:** Deferred to Day 1 scaffold when running `prisma validate` against [schema.prisma](../../schema.prisma).
- **SeaweedFS vs. Garage switch:** Deferred to Day 1 Docker Compose setup (switch to Garage if SeaweedFS stalls > 30 min, per `AD-5`).
- **Stretch capabilities (PRD §3.3):** QR codes, CSV asset import, WebSockets, and technician PWA view are deferred until after Day 10 core delivery.
