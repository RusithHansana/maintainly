# Maintainly: Product Requirements Document (Draft)

Status: Draft v0.6 | Last updated: December 12, 2026 | Timeline: 2 weeks | Owner: Me

## 1. Overview

**Maintainly** is a single-tenant maintenance management system for facility management (FM). Occupants raise maintenance requests, managers triage and assign them as work orders, and technicians complete them. Every work order is tracked against an SLA. Preventive maintenance schedules on assets generate work orders automatically.

### Purpose of the project

- Refresh Next.js and NestJS skills after about two years away.
- Build a portfolio piece that is directly relevant to an upcoming facility management contract.
- Demonstrate industry best practices: clean architecture, monorepo, testing, CI, and a documented API.

### Success criteria

- All "Must have" requirements work end to end in a seeded demo environment.
- Domain logic (work order workflow and SLA) is covered by unit tests and has no framework imports.
- The project runs locally with a single `docker compose up` plus `pnpm dev`.
- CI passes on every push (lint, typecheck, tests, build).
- Delivered within 2 weeks.

## 2. Users and Roles

| Role | Description | Key capabilities |
| --- | --- | --- |
| Requester | Occupant or staff member | Create requests, track own requests, comment |
| Manager / Dispatcher | Runs the maintenance operation | Triage, set priority, assign, monitor SLAs, verify completed work, view dashboard |
| Technician | Does the work | See assigned jobs, update status, add notes and photos, complete work orders |
| Admin | System configuration | Manage users, locations, assets, SLA policies (the Manager role may also hold this to keep scope small) |

## 3. Functional Requirements

### 3.1 Must have (core)

**FR-1 Authentication and roles**

- Login with email and password, JWT access and refresh tokens.
- Role-based access control enforced in the API.
- Admin creates users and assigns roles.

**FR-2 Locations and assets**

- Location hierarchy: site, building, floor, room.
- Assets (name, type, serial number, install date, status) attached to a location.

**FR-3 Work order lifecycle**

- Create request, triage, assign, start, put on hold, complete, verify and close.
- Comments, photo attachments, and a full status history.
- Workflow rules live in the domain layer (see section 7).

**FR-4 SLA engine**

- One SLA policy per priority, with response time and resolution time targets.
- Due dates calculated on creation.
- The SLA clock pauses while a work order is on hold.
- SLA status: on track, at risk, breached.

**FR-5 Preventive maintenance**

- Time-based schedules per asset (every N days or months) with a simple checklist.
- A background job generates work orders ahead of the due date.

### 3.2 Should have

**FR-6 Notifications**: email and in-app notifications for assignment, status changes, SLA at risk, and SLA breach.

**FR-7 Business-hours calendar**: two calendars: a configurable business-hours calendar (default Mon-Fri, 08:00-17:00, with an IANA time zone setting) and a built-in 24x7 calendar. Each SLA policy selects one, so deadlines on business-hours policies skip nights and weekends.

**FR-8 Dashboard**: open work orders by status and priority, overdue list, SLA compliance percentage, technician workload.

**FR-9 Audit log**: who changed what and when on a work order.

### 3.3 Could have (stretch)

- Technician mobile-friendly or PWA view
- QR code per asset that opens a prefilled "report an issue" form
- CSV import for assets
- Real-time updates over WebSockets
- Asset maintenance history view

### 3.4 Out of scope

Spare parts and inventory, costs and invoicing, contractor and vendor management, meter-based maintenance (for example every 500 run hours), multi-tenancy, native mobile app, IoT and BMS integration. These are listed as future work.

## 4. Non-Functional Requirements

- **Architecture:** clean architecture layers; the domain layer has no framework or ORM imports. The rule is enforced automatically in CI.
- **Testing:** unit tests for domain logic, integration tests for use cases and repositories, and a small number of end-to-end tests for key flows.
- **API quality:** request validation, a consistent error format, OpenAPI documentation.
- **Observability:** structured logging with request correlation.
- **Security:** passwords hashed, tokens in httpOnly cookies on the web side, role checks on every endpoint, input validation at the boundary.
- **Developer experience:** Docker Compose for local services, seeded demo data, pre-commit checks, documented setup in the README.
- **Delivery:** GitHub Actions pipeline running lint, typecheck, tests, and build.

## 5. Tech Stack (Locked)

Library versions will be pinned to the latest stable releases when the repo is scaffolded.

### 5.1 Monorepo and tooling

| Concern | Choice |
| --- | --- |
| Package manager and workspaces | pnpm |
| Task runner | Turborepo (local caching only) |
| Language | TypeScript everywhere, shared base tsconfig |
| Code quality | ESLint, Prettier, Husky, lint-staged |
| Local services | Docker Compose |
| CI | GitHub Actions |

### 5.2 Backend (apps/api)

| Concern | Choice |
| --- | --- |
| Framework | NestJS |
| Database | PostgreSQL |
| ORM | Prisma (decided; kept in the infrastructure layer only) |
| Validation | Zod schemas from the shared contracts package, via nestjs-zod |
| Auth | JWT access and refresh tokens, Passport, role guards |
| Background jobs | BullMQ on Redis (SLA checks, preventive maintenance generation) |
| Domain events | @nestjs/event-emitter, in-process |
| Email | Nodemailer; Mailpit as the local SMTP catcher |
| File storage | S3 API behind a FileStorage port; SeaweedFS locally |
| Dates and calendars | Luxon |
| API docs | @nestjs/swagger (OpenAPI) |
| Logging and config | nestjs-pino; @nestjs/config with env validated by Zod |
| Testing | Jest, Testcontainers, Supertest |

### 5.3 Frontend (apps/web)

| Concern | Choice |
| --- | --- |
| Framework | Next.js (App Router) |
| Styling and components | Tailwind CSS and shadcn/ui |
| Data fetching | Server Components for initial loads; TanStack Query for client-side data |
| Forms | React Hook Form with the shared Zod schemas |
| Tables | TanStack Table |
| Charts | Recharts |
| Testing | Vitest and Testing Library; Playwright for one or two critical flows |

### 5.4 Shared packages

- **packages/contracts:** Zod schemas, inferred types, and enums (roles, statuses, priorities) used by both apps.
- **packages/config:** shared ESLint, TypeScript, and Prettier configs.

### 5.5 Deliberately not used

GraphQL, @nestjs/cqrs, and a message broker such as Kafka or RabbitMQ. Plain use-case classes, REST, and in-process events show the same architecture with less ceremony.

## 6. Architecture Decisions

**AD-1 Layers live inside apps/api, organized by module.** Modules (work-orders, assets, locations, sla, maintenance, notifications, auth) each contain `domain/`, `application/`, `infrastructure/`, and `presentation/`. A dependency-cruiser or eslint-plugin-boundaries rule runs in CI so the domain layer cannot import NestJS or Prisma.

**AD-2 Ports and adapters for external concerns.** The application layer defines interfaces such as `FileStorage`, `EmailSender`, and repository interfaces. Infrastructure provides implementations (S3, Nodemailer, Prisma). Tests use in-memory implementations.

**AD-3 Auth between Next.js and NestJS.** NestJS issues JWTs. Next.js stores them in httpOnly cookies and calls the API from server-side code (route handlers or server actions). No tokens in localStorage.

**AD-4 Single tenant and one SLA calendar.** One organization per deployment and one business-hours calendar (plus the built-in 24x7 calendar) for the whole system.

**AD-5 Storage provider is swappable.** SeaweedFS is the local S3-compatible server. If it causes trouble during setup, Garage is the fallback, and production would use real S3 or an equivalent. Only configuration changes, because the code depends on the FileStorage port.

## 7. Domain Model

Agreed in the design discussion; to be refined during implementation. All domain code is free of framework and ORM imports. The current time comes from a Clock port so SLA behavior can be tested deterministically.

### 7.1 Aggregates

| Aggregate | Owns | Key invariants |
| --- | --- | --- |
| WorkOrder | Status history, SLA clocks, checklist | All transition rules in 7.2. Every change appends a history entry. |
| Location | Parent reference and type | Valid hierarchy: building under site, floor under building, room under floor. A location with children or assets cannot be deleted. |
| Asset | Location, status | Retired assets cannot receive new work orders or schedules. |
| MaintenanceSchedule | Interval, lead time, checklist template, next due date | Generation is idempotent: the same due date never produces two work orders. |
| SlaPolicy | Response and resolution minutes, calendar, at-risk threshold | One policy per priority. |
| BusinessCalendar | Working days, hours, time zone | Pure functions: add working minutes to a time, and count working minutes between two times. |
| User | Role, active flag | Only active users can log in or be assigned work. |

Comments, attachments, notifications, and audit entries are deliberately outside the WorkOrder aggregate. They have no invariants tied to the status workflow, and keeping them out keeps WorkOrder small to load and save.

### 7.2 Work order states and transitions

States: New, Assigned, In progress, On hold, Completed, Verified (terminal), Cancelled (terminal).

| Transition | Who can do it | Rules and effects |
| --- | --- | --- |
| New to Assigned | Manager | The assignee must be an active technician. Priority must be set. |
| Assigned to In progress | The assignee | Stops the response clock. |
| In progress to On hold | Assignee or Manager | A hold reason is required. Pauses the resolution clock. |
| On hold to In progress | Assignee or Manager | Resumes the clock. The due time shifts by the working time spent on hold. |
| In progress to Completed | The assignee | Completion notes are required. Preventive work orders need a finished checklist. Stops the resolution clock. |
| Completed to Verified | Manager | Terminal state. |
| Completed to In progress | Manager | Rejection with a reason is required. The resolution clock resumes (see SLA calculation and rejection). |
| Any open state to Cancelled | Requester (own request, only while New) or Manager | Reason required. Terminal state. |

A Manager can also reassign a work order while it is Assigned, In progress, or On hold. The status stays the same and a history entry is added. A technician cannot complete a work order that is not assigned to them, and only a Manager can verify a completed one.

**Cancellation rules:**

- Cancelled is terminal and requires a reason. Work orders are never deleted.
- A Requester can cancel their own request only while it is New. A Manager can cancel any work order that is not Completed.
- Technicians cannot cancel; they put the work order On Hold or hand it back to the Manager.
- Cancelled work orders are excluded from SLA compliance statistics. A request rejected at triage is Cancelled with a reason.

**SLA rules:**

- Two clocks start at creation: response and resolution.
- The response clock stops when work starts (status In Progress), not at assignment.
- The resolution clock stops at Completed, not Verified.
- The resolution clock pauses only while On Hold, and a hold reason is required (for example waiting for parts or access not available).
- Each SLA policy selects the 24x7 or business-hours calendar. Seed data gives Critical 24x7 and Medium and Low business hours.

**SLA calculation and rejection:**

- Due time is calculated as the calendar's add-working-minutes function applied to the creation time, the policy target, and the accumulated paused working minutes. SLA status (on track, at risk, breached) is a pure function of the current time.
- The due time is stored on the work order so the background job can find overdue items with an indexed query. Alerts are idempotent, tracked by atRiskNotifiedAt and breachedNotifiedAt.
- When a Manager rejects a Completed work order, it returns to In progress and the resolution clock resumes from that moment. The time spent in Completed waiting for verification does not count against the SLA. If a contract needs the stricter behavior, this can become a setting on the SLA policy later.

**Domain events:** WorkOrderCreated, WorkOrderAssigned, WorkOrderReassigned, WorkOrderStarted, WorkOrderPutOnHold, WorkOrderResumed, WorkOrderCompleted, WorkOrderVerified, WorkOrderReopened, WorkOrderCancelled, SlaAtRisk, SlaBreached.

## 8. Technical Design

### 8.1 Repository structure

```
maintainly/
├─ apps/
│  ├─ api/                         NestJS
│  │  ├─ prisma/                   schema.prisma, migrations, seed.ts
│  │  ├─ src/
│  │  │  ├─ main.ts, app.module.ts
│  │  │  ├─ shared/                shared kernel
│  │  │  │  ├─ domain/             AggregateRoot, DomainEvent, DomainError, Clock port
│  │  │  │  ├─ application/        Actor, UnitOfWork and EventPublisher ports
│  │  │  │  └─ infrastructure/     PrismaService, SystemClock, config, logging
│  │  │  └─ modules/
│  │  │     ├─ identity/           users and auth
│  │  │     ├─ locations/
│  │  │     ├─ assets/
│  │  │     ├─ sla/                SlaPolicy, BusinessCalendar, SlaClock
│  │  │     ├─ work-orders/
│  │  │     ├─ maintenance/        schedules and generation job
│  │  │     ├─ notifications/
│  │  │     └─ audit/
│  │  └─ test/                     integration and e2e (Testcontainers, Supertest)
│  └─ web/                         Next.js (App Router)
│     └─ src/
│        ├─ app/                   (auth)/login, (dashboard)/work-orders, assets, ...
│        ├─ features/              work-orders, assets, dashboard (components and hooks)
│        ├─ components/ui/         shadcn/ui
│        └─ lib/                   server-side API client, cookie and session helpers
├─ packages/
│  ├─ contracts/                   Zod schemas, DTO types, shared enums
│  └─ config/                      eslint, tsconfig, prettier presets
├─ .github/workflows/ci.yml
├─ docker-compose.yml              Postgres, Redis, Mailpit, SeaweedFS
├─ .dependency-cruiser.cjs         the architecture rules
├─ turbo.json, pnpm-workspace.yaml
```

### 8.2 Module layout

Every API module has the same four layers. Unit tests sit beside domain code as `*.spec.ts` files.

| Layer | Contains |
| --- | --- |
| domain/ | Aggregates, value objects, status rules, domain events, domain errors |
| application/ | Use cases (for example AssignWorkOrder, CompleteWorkOrder) and ports (WorkOrderRepository, FileStorage, EmailSender) |
| infrastructure/ | Prisma repositories and mappers, S3FileStorage, Nodemailer sender, BullMQ processors |
| presentation/ | Controllers, guards, error filters, and the Nest module file |

### 8.3 Dependency rules (enforced in CI)

1. domain imports only other domain code (its own module, shared/domain, or another module's domain) plus Luxon. No NestJS, Prisma, or I/O.
2. application imports domain and its own ports. It never imports Prisma, S3, BullMQ, or Express.
3. infrastructure implements the ports and is the only place Prisma and the AWS SDK appear.
4. presentation calls use cases and never imports infrastructure.
5. A module never imports another module's infrastructure or presentation.

**Proposed, to be confirmed:**

- NestJS DI decorators (`@Injectable()`, `@Inject()`) are allowed in the application layer, and nothing else from NestJS.
- The domain may import plain enums (roles, statuses, priorities) from packages/contracts. That package keeps its enums free of Zod imports so the domain stays pure.

### 8.4 Database schema

The draft schema (schema.prisma v0.1) is the source of truth for tables and indexes. It has not yet been run through `prisma validate`, and the generator and datasource blocks may need small changes for the Prisma version installed at scaffold time. Prisma models are persistence models only; repositories in the infrastructure layer map them to domain entities.

Key decisions:

- **SLA snapshot on each work order.** Target minutes, calendar, and threshold are copied at creation so later policy edits do not change existing work orders.
- **Idempotent preventive generation.** A unique constraint on schedule and scheduled date means the nightly job can never create the same work order twice.
- **SLA job indexes.** Indexes on status plus response due time and status plus resolution due time let the job find at-risk and overdue work orders without scanning the table.
- **Optimistic locking.** A version column on WorkOrder prevents concurrent edits from silently overwriting each other.
- **Data-driven types.** AssetType and Category are tables, not enums.
- **Aggregate boundaries match the domain model.** Status history and checklist items belong to the WorkOrder and are removed with it. Comments and attachments are separate tables.

## 9. Two-Week Plan

The plan covers 10 working days and is organized as vertical slices, so a demoable flow exists early. The riskiest logic (SLA and the work order state machine) sits in the middle, when energy is highest. It assumes full working days; revisit the scope if available hours change.

| Day | Focus | Done when |
| --- | --- | --- |
| 1 | Scaffold: pnpm and Turborepo, shared TS and ESLint config, Docker Compose (Postgres, Redis, Mailpit, SeaweedFS), NestJS and Next.js skeletons, Prisma migration from the draft schema, dependency-cruiser rules, GitHub Actions CI, README | docker compose up and pnpm dev run both apps. CI is green. A deliberate illegal import (domain importing Prisma) fails the architecture check. |
| 2 | Shared kernel and identity: AggregateRoot, domain errors, Clock port, env validation, logging, global error filter. Auth with login, refresh tokens, role guards, and a seeded admin. Web login with httpOnly cookies and a protected layout. | You can log in as each role and are blocked from routes you should not reach. |
| 3 | Locations and assets: hierarchy rules in the domain, use cases, repositories, controllers. Admin UI for the location tree and asset list and form. Seed asset types and categories. | An admin can build a site, building, floor, room tree and attach assets. |
| 4 | SLA domain (pure code, no HTTP): BusinessCalendar, SlaPolicy, SlaClock. Heavy unit tests for weekends, Friday-evening creation, holds, and the rejection rule. SLA policy settings endpoint. | Every rule in section 7 has a passing unit test. |
| 5 | Work order aggregate and lifecycle: full state machine with unit tests, use cases for create, assign, start, hold, complete, verify, reject, cancel, and reassign, status history, and optimistic locking. | The whole lifecycle works through the API, and an invalid transition returns a clean 409. |
| 6 | Work order UI: requester creates and tracks, manager triages and assigns, technician sees my jobs and acts. Comments, a TanStack Table list with filters, and SLA badges. | The full flow runs in the browser across the three roles. |
| 7 | Attachments (FileStorage port, S3 adapter, upload UI), checklists, and domain events feeding the audit log and in-app notifications. | Photos upload and display. Status changes appear in the audit log and as notifications. |
| 8 | Background jobs: BullMQ SLA monitor (at risk and breached, idempotent), email through Nodemailer and Mailpit, maintenance schedules and the nightly generation job, and a minimal schedule UI. | A work order crossing 80% triggers one at-risk alert only. Running generation twice creates no duplicates. |
| 9 | Dashboard (counts by status and priority, overdue list, SLA compliance percentage, technician workload), audit log view, and Testcontainers integration tests for key use cases. | The dashboard matches seeded data, and integration tests pass in CI. |
| 10 | Hardening and buffer: Playwright for the main flow and an SLA breach flow, demo seed data, OpenAPI polish, architecture notes in the README, and a demo script. | A fresh clone reaches a working demo in under 10 minutes. |

**Cutting order if behind (cut from the top first):**

1. Stretch goals (never start them before day 10)
2. Audit log UI (keep the data being written)
3. Dashboard charts (keep the counts)
4. Email notifications (keep in-app)
5. Schedule management UI (keep the generation job and a few seeded schedules)

**Do not cut:** the SLA tests (day 4) and the architecture check (day 1). They are what show industry-standard practice.

**Watch:** days 4 and 5 are the heaviest, so do not borrow time from them. Days 6 and 7 are UI-heavy; keep screens plain and use shadcn components as they come. If SeaweedFS fights back for more than about 30 minutes on day 1, switch to Garage.

## 10. Open Questions

| # | Question | Status |
| --- | --- | --- |
| 1 | Redis or Valkey for BullMQ (both compatible)? | Resolved: Redis (Valkey is a compatible swap later) |
| 2 | Business-hours calendar: working days, hours, and time zone defaults | Resolved: Mon-Fri 08:00-17:00 plus a built-in 24x7 calendar (see FR-7) |
| 3 | Should Cancelled be a work order state, and who can cancel? | Resolved: yes, a terminal state with a mandatory reason (see section 7) |
| 4 | SLA clock rules: does response time stop at assignment or at start of work? | Resolved: response stops when work starts, resolution stops at Completed (see section 7) |
| 5 | Which kind of FM does the target contract involve (technical maintenance, soft services, or workplace)? This may adjust seed data and wording. | Resolved: the FM type does not matter. Asset types and request categories are data, not hardcoded; seed data uses technical maintenance (HVAC, electrical, plumbing). |
| 6 | Project name | Resolved: Maintainly |

## 11. Change Log

| Date | Version | Change |
| --- | --- | --- |
| December 12, 2026 | 0.6 | Build plan: 10-day schedule with done criteria, cutting order, and watch points replaces the two-week outline |
| December 12, 2026 | 0.5 | Technical design added: repository structure, module layout, dependency rules, database schema decisions. Later sections renumbered. |
| December 12, 2026 | 0.4 | Domain model recorded: aggregates, state transitions, SLA calculation, rejection rule (clock resumes) |
| December 11, 2026 | 0.3 | Open questions 1 to 4 resolved; SLA, cancellation, and calendar rules added |
| December 11, 2026 | 0.2 | Project named Maintainly; open questions 5 and 6 resolved |
| December 11, 2026 | 0.1 | Initial draft: scope and tech stack locked (Prisma, SeaweedFS chosen) |
