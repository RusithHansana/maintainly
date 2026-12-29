<h1 align="center">Maintainly</h1>

<p align="center">
  <strong>A single-tenant CMMS-lite for facility management — turn occupant requests into SLA-governed work orders and automated preventive maintenance.</strong>
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#getting-started">Getting Started</a> •
  <a href="#api-reference">API Reference</a> •
  <a href="#roadmap">Roadmap</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-in%20development-amber" alt="Status: In Development" />
  <img src="https://img.shields.io/badge/node-24+-339933?logo=node.js&logoColor=white" alt="Node 24+" />
  <img src="https://img.shields.io/badge/next.js-16-000000?logo=next.js&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/nestjs-12-E0234E?logo=nestjs&logoColor=white" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/postgresql-18-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 18" />
  <img src="https://img.shields.io/badge/typescript-6-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
</p>

---

## Overview

Maintainly is a single-tenant Computerized Maintenance Management System (CMMS-lite) built for facility management teams. Occupants submit maintenance requests, managers triage and assign them as work orders, technicians execute checklists with notes and photos, and every work order is tracked against business-hours SLAs. Recurring preventive maintenance schedules automatically generate work orders on assets.

Structured as a Turborepo + pnpm monorepo, Maintainly pairs a **Next.js App Router** frontend (acting as a cookie-only BFF) with a **NestJS modular monolith** backend following Clean Architecture layers, shared **Zod** contracts, and automated architecture boundary enforcement.

> **Note:** Maintainly is actively under development. Core Epics 1–4 (identity, asset registry, work order lifecycle, SLA engine, and preventive maintenance) are implemented; dashboards, outbound email notifications, and audit log UI (Epic 5) are on the roadmap.

## Features

- **Role-Based Access Control (RBAC)** — Four roles (`ADMIN`, `MANAGER`, `TECHNICIAN`, `REQUESTER`) enforced across both API guards and UI routes
- **Cookie-Only BFF Auth** — Argon2id password hashing, 15m JWT access tokens, and 7d rotating SHA-256 refresh tokens stored exclusively in `httpOnly` cookies with single-flight refresh rotation and token-reuse revocation
- **4-Level Location Hierarchy** — Strict `SITE → BUILDING → FLOOR → ROOM` tree with unique normalized codes and delete protection when child records exist
- **Facility Asset Registry** — Assets linked to locations, types, and categories with non-destructive `RETIRED` status guards and split-pane `/assets` management UI
- **End-to-End Work Order Lifecycle** — `NEW → ASSIGNED → IN_PROGRESS ⇄ ON_HOLD → COMPLETED → VERIFIED` (plus `CANCELLED` with required reason and `REJECTED` rework loop), optimistic concurrency (`expectedVersion` / `409 VERSION_CONFLICT`), and immutable status history
- **Checklists, Comments & Photo Attachments** — Required checklist completion gate (`409 CHECKLIST_INCOMPLETE`), threaded comments, and S3-proxied photo uploads (MIME, 10 MB, and 10-file caps) with rollback cleanup and inline retry
- **Business-Hours SLA Engine** — Pure-domain Luxon `BusinessCalendar` supporting nights, weekends, and DST transitions; per-priority SLA policies (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`); snapshot isolation at work-order creation; hold/resume/reject due-date shifting; and server-computed SLA badges
- **Automated SLA Monitoring** — BullMQ 1-minute repeatable worker evaluating open work orders and emitting idempotent `sla.at-risk` / `sla.breached` domain events
- **Preventive Maintenance Schedules** — Recurring schedule CRUD (`/admin/schedules`), checklist templates, lead-time preview, manual **Generate due now** trigger, and hourly BullMQ worker with idempotent work-order generation
- **Adaptive Mobile-First UI** — Responsive Next.js App Router interface with TanStack Table on desktop, stacked card views on mobile, and 44px touch targets for field technicians
- **Enforced Architecture Boundaries** — `dependency-cruiser` verifies zero framework/I/O imports in the domain layer, and `check:web-storage` ensures browser JS never stores tokens

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend & BFF** | Next.js 16 (App Router) · React 19 · Tailwind CSS v4 · shadcn / Base UI · TanStack Query & Table · React Hook Form |
| **Backend API** | NestJS 12 · Express · TypeScript · `nestjs-pino` · `@nestjs/event-emitter` |
| **Database & ORM** | PostgreSQL 18 · Prisma 7 (`@prisma/adapter-pg`) |
| **Background Jobs** | Redis 8 · BullMQ · `ioredis` · Luxon |
| **Storage & Email** | SeaweedFS (S3-compatible via `@aws-sdk/client-s3`) · Mailpit (SMTP via Nodemailer) |
| **Shared Contracts** | Zod v4 (`@maintainly/contracts`) |
| **Monorepo & Tooling** | Turborepo · pnpm · ESLint · oxlint · Prettier · Jest · Supertest · `dependency-cruiser` |

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                 Next.js Web App (App Router)                 │
│     (Tailwind v4 · TanStack Query · React Hook Form)         │
│                                                              │
│  /login  /work-orders  /assets  /admin/{users,sla,schedules} │
│                     ┌──────────────────┐                     │
│                     │  BFF Proxy Layer │  (httpOnly cookies) │
│                     │  /api/** routes  │  (single-flight)    │
│                     └────────┬─────────┘                     │
└──────────────────────────────┼───────────────────────────────┘
                               │ REST (Bearer JWT from cookie)
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                NestJS Modular Monolith (API)                 │
│         Clean Architecture: domain / application /           │
│              infrastructure / presentation                   │
│                                                              │
│  ┌──────────┐  ┌───────────┐  ┌────────┐  ┌──────────────┐   │
│  │ identity │  │ locations │  │ assets │  │ work-orders  │   │
│  └──────────┘  └───────────┘  └────────┘  └──────┬───────┘   │
│                                                  │           │
│                ┌─────┐        ┌─────────────┐    │           │
│                │ sla │◄───────│ maintenance │◄───┘           │
│                └─────┘        └─────────────┘                │
└──────────┬─────────────┬──────────────┬──────────────┬───────┘
           │             │              │              │
           ▼             ▼              ▼              ▼
    ┌────────────┐ ┌───────────┐ ┌────────────┐ ┌───────────┐
    │ PostgreSQL │ │   Redis   │ │ SeaweedFS  │ │  Mailpit  │
    │   (18)     │ │ (BullMQ)  │ │   (S3)     │ │  (SMTP)   │
    └────────────┘ └───────────┘ └────────────┘ └───────────┘
```

**Module flow:**
1. **`identity`** — Authentication (Argon2id + JWT/refresh token rotation), RBAC guards, and admin user management
2. **`locations` & `assets`** — 4-level facility hierarchy and asset/type/category registry with delete and retirement invariants
3. **`work-orders`** — Core aggregate enforcing lifecycle transitions, checklist gates, optimistic concurrency, comments, S3-proxied attachments, and `WorkOrderStatusHistory`
4. **`sla`** — `BusinessCalendar`, SLA policy/calendar CRUD, async `SlaClockPort` implementation, and 1-minute BullMQ monitor emitting idempotent `sla.at-risk` / `sla.breached` events
5. **`maintenance`** — Preventive schedule CRUD, pure-domain Luxon schedule calculator, manual run trigger, and hourly BullMQ worker creating preventive work orders idempotently

---

## Getting Started

### Prerequisites

1. [Node.js 24+](https://nodejs.org/)
2. [pnpm 12+](https://pnpm.io/) (or Corepack)
3. [Docker & Docker Compose](https://docs.docker.com/get-docker/) (for PostgreSQL, Redis, SeaweedFS, and Mailpit)

### Installation

1. **Clone the repository**

   ```bash
   git clone <your-repo-url>
   cd maintainly
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env
   cp apps/web/.env.example apps/web/.env
   ```

   Review `.env` and update secrets if running outside local development. See [Configuration](#configuration) for details.

3. **Start local infrastructure**

   ```bash
   docker compose up -d
   ```

   Services started:
   - PostgreSQL 18 on `127.0.0.1:5432`
   - Redis 8 on `127.0.0.1:6379`
   - SeaweedFS (S3) on `127.0.0.1:8333` (bucket initialized automatically by `seaweedfs-init`)
   - Mailpit SMTP on `127.0.0.1:1025` · Web UI on `http://localhost:8025`

4. **Install dependencies, migrate, and seed**

   ```bash
   pnpm install
   pnpm db:migrate
   pnpm db:seed
   ```

5. **Start API and web apps**

   ```bash
   pnpm dev
   ```

   - Web app: `http://localhost:3000`
   - API server: `http://127.0.0.1:3001`

### Seeded Demo Accounts

Running `pnpm db:seed` creates four demo accounts using `SEED_DEFAULT_PASSWORD` from `.env` (default `ChangeMe123!`), along with sample locations, asset types, 3 active assets (`Tower A`), SLA policies, business calendar defaults (`UTC`, Mon–Fri `08:00–17:00`), and 3 preventive maintenance schedules:

| Role | Email |
|---|---|
| `ADMIN` | `admin@maintainly.local` |
| `MANAGER` | `manager@maintainly.local` |
| `TECHNICIAN` | `tech@maintainly.local` |
| `REQUESTER` | `requester@maintainly.local` |

---

## Configuration

### Root Environment (`.env`)

| Variable | Description | Default |
|---|---|---|
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`) | `development` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Local PostgreSQL container credentials | `maintainly` |
| `DATABASE_URL` | PostgreSQL connection string for Prisma | `postgresql://maintainly:maintainly@localhost:5432/maintainly?schema=public` |
| `REDIS_URL` | Redis connection string for BullMQ | `redis://localhost:6379` |
| `S3_ENDPOINT` | S3-compatible object storage endpoint | `http://localhost:8333` |
| `S3_REGION` | S3 signing region | `us-east-1` |
| `S3_BUCKET` | Bucket for work-order photo attachments | `maintainly-attachments` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | S3 credentials | `maintainly-dev-key` / `maintainly-dev-secret` |
| `S3_FORCE_PATH_STYLE` | Use path-style S3 URLs (required for SeaweedFS) | `true` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | SMTP server settings (Mailpit locally) | `localhost` / `1025` / `no-reply@maintainly.local` |
| `JWT_ACCESS_SECRET` | Secret for signing JWT access tokens (min 32 chars) | `change-me-access-secret-min-32-chars` |
| `JWT_ACCESS_TTL` | Access token lifetime | `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh token lifetime in days | `7` |
| `API_PORT` | NestJS HTTP listen port | `3001` |
| `NEXT_PUBLIC_API_URL` / `INTERNAL_API_URL` | API base URLs | `http://localhost:3001` |
| `SEED_DEFAULT_PASSWORD` | Password applied to seeded demo users | `ChangeMe123!` |

### Web App (`apps/web/.env`)

| Variable | Description | Default |
|---|---|---|
| `API_BASE_URL` | Upstream NestJS API URL used by BFF route handlers | `http://127.0.0.1:3001` |

---

## Project Structure

```
maintainly/
├── apps/
│   ├── api/                        # NestJS modular monolith API
│   │   ├── prisma/                 # Prisma schema, migrations, and seed script
│   │   ├── src/
│   │   │   ├── modules/            # Feature modules (Clean Architecture layers)
│   │   │   │   ├── identity/       # Auth, refresh tokens, RBAC, users
│   │   │   │   ├── locations/      # 4-level site/building/floor/room tree
│   │   │   │   ├── assets/         # Assets, asset types, categories
│   │   │   │   ├── work-orders/    # Lifecycle, checklists, comments, attachments
│   │   │   │   ├── sla/            # Business calendar, policies, BullMQ monitor
│   │   │   │   └── maintenance/    # PM schedules, calculator, hourly worker
│   │   │   ├── shared/             # Ports (Clock, FileStorage, EmailSender), env, filter
│   │   │   ├── app.module.ts       # Root NestJS module
│   │   │   └── main.ts             # Application entry point
│   │   └── test/                   # Jest + Supertest e2e suites
│   └── web/                        # Next.js App Router frontend + BFF
│       └── src/
│           ├── app/
│           │   ├── (auth)/login/   # Sign-in page
│           │   ├── (app)/          # Role-gated workspace routes
│           │   │   ├── work-orders/# Queue, creation form, detail view
│           │   │   ├── assets/     # Location tree & asset registry
│           │   │   ├── dashboard/  # Role landing placeholder (Epic 5)
│           │   │   └── admin/      # Users, SLA settings, PM schedules
│           │   └── api/            # Cookie-only BFF proxy route handlers
│           ├── components/         # Feature UI components & shadcn primitives
│           └── lib/                # BFF proxy helpers, cookie/session utilities
├── packages/
│   ├── contracts/                  # Shared Zod schemas, enums, and DTO types
│   └── config/                     # Shared TypeScript, ESLint, Prettier configs
├── infra/
│   └── seaweedfs/                  # Local S3-compatible storage config
├── tools/                          # Architecture & security check scripts
├── docker-compose.yaml             # Local PostgreSQL, Redis, SeaweedFS, Mailpit
└── .github/workflows/ci.yml        # GitHub Actions verification pipeline
```

---

## API Reference

All web app requests flow through Next.js BFF routes under `/api/*`, which attach `Authorization: Bearer <token>` from `httpOnly` cookies and handle transparent refresh rotation.

| Area | Base Path | Key Capabilities |
|---|---|---|
| **Auth** | `/auth` | Login, refresh, logout, current session |
| **Users** | `/users` | List, create, update, deactivate users (`ADMIN`) |
| **Locations** | `/locations` | CRUD, `GET /locations/tree`, delete guard on dependents |
| **Assets** | `/assets` | List/filter, create, update, retire (`RETIRED`) |
| **Asset Metadata** | `/asset-types`, `/categories` | Lookup lists (`GET`) and `ADMIN`-only creation |
| **Work Orders** | `/work-orders` | Create, list/filter, detail, technicians list, `assign`, `cancel`, `start`, `hold`, `resume`, `complete`, `verify`, `reject` |
| **Checklists & Collaboration** | `/work-orders/:id/*` | `PATCH /checklist/:itemId`, `POST /comments`, `POST/GET/DELETE /attachments` |
| **SLA** | `/sla` | `GET`/`PUT /sla/policies` and `/sla/calendar` (`MANAGER` read, `ADMIN` write) |
| **Preventive Maintenance** | `/maintenance/schedules` | Schedule CRUD and `POST /run` manual generation (`MANAGER` read, `ADMIN` write) |

---

## Architecture Highlights & Invariants

Maintainly enforces core architectural invariants through both domain design and automated checks:

- **Domain Purity (`INV-1`)** — `apps/api/src/modules/*/domain/` imports zero NestJS, Prisma, or I/O packages, verified in CI by `dependency-cruiser` (`.dependency-cruiser.cjs`).
- **Deterministic Time (`INV-2`)** — Domain and scheduling logic read time exclusively through the `Clock` port, making SLA and PM boundary tests deterministic.
- **Cookie-Only Browser Auth (`INV-3`)** — JWT tokens never touch `localStorage` or browser JS, verified in CI by `tools/check-web-storage.mjs`.
- **Work Order Immutability & Concurrency (`INV-5`, `INV-6`)** — Work orders are never hard-deleted (cancelled with a required reason) and use optimistic locking (`expectedVersion` → `409 VERSION_CONFLICT`).
- **SLA Snapshot Isolation (`INV-7`)** — SLA targets and calendar settings are snapshotted onto each work order at creation, so subsequent policy changes or priority edits never retroactively alter existing due dates.
- **Idempotent PM Generation (`INV-9`)** — A transactional uniqueness check ensures at most one preventive work order is created per `MaintenanceSchedule` and scheduled date.

---

## Quality & CI

GitHub Actions (`.github/workflows/ci.yml`) runs the full verification suite on pushes to `main` and pull requests:

```bash
pnpm lint               # ESLint (web) + oxlint type-aware (api)
pnpm typecheck          # TypeScript checks across workspace packages
pnpm depcruise          # Enforce Clean Architecture module boundaries
pnpm depcruise:selftest # Verify dependency-cruiser rules catch violations
pnpm check:web-storage  # Ensure no token persistence in browser storage
pnpm test               # Unit tests across workspaces
pnpm build              # Turborepo production build
```

To run the API end-to-end suite locally (requires running Docker services):

```bash
pnpm --filter @maintainly/api test:e2e
```

---

## Roadmap

- [x] **Epic 1** — Monorepo bootstrap, cookie-only auth, RBAC, user management, location hierarchy, and asset registry
- [x] **Epic 2** — Work order lifecycle, triage/assignment, checklists, optimistic concurrency, comments, and S3 photo attachments
- [x] **Epic 3** — Business-hours SLA engine, `/admin/sla` settings UI, server-computed SLA badges, and 1-minute BullMQ SLA monitor
- [x] **Epic 4** — Preventive maintenance schedule CRUD, `/admin/schedules` UI, checklist templates, and hourly BullMQ generation worker
- [ ] **Epic 5** — Operational dashboard metrics/charts, outbound email alerts via Mailpit/SMTP, and immutable audit log UI
- [ ] End-to-end Playwright test suite covering all 4 roles
- [ ] Post-MVP stretch ideas: QR code asset links, CSV asset import, live WebSocket updates, and asset maintenance history view

---

## Contributing

Issues and pull requests are welcome. Before opening a PR, please ensure the CI verification commands above pass locally and record notable changes under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md).

## Acknowledgements

- [NestJS](https://nestjs.com/) — Modular Node.js backend framework
- [Next.js](https://nextjs.org/) — React App Router framework & BFF layer
- [Prisma](https://www.prisma.io/) — Type-safe ORM and migrations
- [BullMQ](https://bullmq.io/) — Redis-backed job queues and schedulers
- [Luxon](https://moment.github.io/luxon/) — Timezone and DST-aware date math
- [TanStack](https://tanstack.com/) — React Query & React Table
- [shadcn/ui](https://ui.shadcn.com/) & [Base UI](https://base-ui.com/) — Accessible UI primitives
- [SeaweedFS](https://github.com/seaweedfs/seaweedfs) & [Mailpit](https://mailpit.axllent.org/) — Local S3 and SMTP infrastructure
