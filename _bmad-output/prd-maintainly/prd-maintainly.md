---
title: "Maintainly — Initiative PRD"
template: prd
label: "Initiative PRD"
version: 1.5.0
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "../../CMMS-lite PRD (Draft).md"
  - "../ux-system-maintainly/ux-system-maintainly.md"
  - "../arch-spine-maintainly/arch-spine-maintainly.md"
---

# Maintainly — Initiative PRD

## Table of Contents
- [Problem and users](#problem-and-users)
- [OKRs](#okrs)
- [Scope and non-goals](#scope-and-non-goals)
- [Invariants](#invariants)
- [Shared nouns and seams](#shared-nouns-and-seams)
- [Journeys](#journeys)
- [Capabilities Matrix](#capabilities-matrix)
- [Epic map](#epic-map)
- [Deferred decisions and risks](#deferred-decisions-and-risks)

## Problem and users
Read by the product owner, architect, UX designer, and coding agents; grounded in [CMMS-lite PRD (Draft).md](../../CMMS-lite%20PRD%20(Draft).md), [ux-system-maintainly.md](../ux-system-maintainly/ux-system-maintainly.md), and [arch-spine-maintainly.md](../arch-spine-maintainly/arch-spine-maintainly.md).

Facility teams managing buildings and equipment need a single, auditable place to turn occupant issue reports into tracked, SLA-governed work orders and recurring preventive maintenance. Spreadsheets and ad-hoc messages lose accountability, miss response targets, and leave managers blind to overdue work or technician load. Maintainly solves this as a single-tenant CMMS-lite built in 2 weeks (10 working days) to demonstrate industry-standard Next.js and NestJS engineering to an FM contract evaluator and refresh full-stack architecture skills.

| User / Role | Primary job in Maintainly |
| --- | --- |
| **Requester** | Submit maintenance requests against a location or asset, track progress, and comment |
| **Manager / Dispatcher** | Triage incoming requests, set priority, assign technicians, monitor SLAs, and verify or reject completed work |
| **Technician** | Execute assigned work orders in the field, log holds/notes/photos, complete PM checklists, and close work |
| **Admin** | Configure users, location hierarchy, assets, SLA policies, business-hours calendar, and PM schedules |

**Non-users:** External contractors/vendors, finance/billing teams, and multi-tenant SaaS operators are out of scope for this product.

## OKRs

**Objective 1 — Prove end-to-end FM operational capability in a realistic seeded demo.**

| ID | Measure | Today | Passable | Good | Excellent | How measured & when | Epics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **OKR-1 — Clean-clone demo time** | Minutes from `git clone` to working seeded multi-role app (`docker compose up` + `pnpm dev`) | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | `E01`–`E05` |
| **OKR-2 — End-to-end flow & SLA fidelity** | Verified role journeys and SLA/PM rules | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | `E01`–`E05` |

**Objective 2 — Demonstrate industry-standard clean architecture and engineering discipline.**

| ID | Measure | Today | Passable | Good | Excellent | How measured & when | Epics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **OKR-3 — Domain purity & CI quality** | Framework-free domain isolation and automated test/lint/build gates | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | `E01`–`E04` |

**Counter-metrics:**
- **Schedule discipline** (keeps `OKR-1`, `OKR-2` honest): Core 5-epic demo ships within the 10-working-day window; stretch items never start before Day 10.
- **Mobile & concurrency UX floor** (keeps `OKR-3` honest): `44px` mobile touch targets and `409 Conflict` / `403` handling hold in `apps/web` rather than trading UI reliability for backend test coverage.

## Scope and non-goals

**In now (2-week / 10-working-day delivery):**
- **Auth & facility setup (`E01`):** JWT + `httpOnly` cookie auth for 4 roles, `Site -> Building -> Floor -> Room` hierarchy, and asset registry with data-driven `AssetType` and `Category`.
- **Work order lifecycle (`E02`):** Request creation, triage/assignment, mobile-first technician execution, holds, completion, verification/rejection, cancellation, comments, S3-proxied photo attachments, and status history.
- **SLA engine & calendars (`E03`):** Per-priority SLA policies, configurable business-hours calendar + 24x7 calendar, hold-pause and rejection-resume clocks, and idempotent at-risk/breached alerts.
- **Preventive maintenance (`E04`):** Time-based asset schedules with checklist templates and idempotent nightly work-order generation.
- **Dashboard, notifications & audit (`E05`):** Manager dashboard (status/priority counts, overdue list, SLA compliance %, technician workload), in-app/email notifications, and work-order audit log. *(Note: if the 10-day schedule slips, the draft's cutting order trims Audit UI -> Dashboard charts -> Email -> Schedule UI while keeping backend data/jobs intact.)*

**Later (stretch — only after Day 10 core is verified):**
- QR code per asset opening a prefilled request form — *revisit when core demo is signed off.*
- CSV asset import — *revisit when onboarding larger seeded or client asset lists.*
- Real-time WebSocket updates — *revisit when polling/TanStack Query refetch is insufficient.*
- Technician PWA offline view & asset maintenance history view — *revisit post-demo.*

**Never (explicitly out of scope for Maintainly):**
- Spare parts & inventory management, costs & invoicing, contractor/vendor management, meter-based PM (e.g., run-hours), multi-tenancy, native mobile apps, and IoT/BMS integrations.

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI (per [AD-1](../arch-spine-maintainly/arch-spine-maintainly.md#ad-1--clean-architecture-layers-inside-appsapi-modules)).
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port (per [AD-2](../arch-spine-maintainly/arch-spine-maintainly.md#ad-2--ports-and-adapters-for-external-concerns)).
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript (per [AD-3](../arch-spine-maintainly/arch-spine-maintainly.md#ad-3--httponly-cookie-auth-between-nextjs-and-nestjs)).
- **INV-4 — Secret isolation:** Coding agents, CI logs, and version control shall never read, commit, or expose `.env` secrets or credentials.
- **INV-5 — Work order immutability:** The `work-orders` module shall never hard-delete a `WorkOrder`, instead transitioning cancelled records to `Cancelled` with a required reason.
- **INV-6 — Optimistic concurrency:** IF a client submits a `WorkOrder` update with a stale `version`, THEN `apps/api` shall reject the request with HTTP `409 Conflict`.
- **INV-7 — SLA snapshot isolation:** The `work-orders` module shall snapshot `SlaPolicy` targets and calendar settings onto each `WorkOrder` at creation.
- **INV-8 — Work order changelog:** The `work-orders` and `audit` modules shall append an immutable history and `AuditEntry` record for every `WorkOrder` state change.
- **INV-9 — Idempotent PM generation:** The `maintenance` module shall generate at most one `WorkOrder` per `MaintenanceSchedule` and scheduled date.

## Shared nouns and seams

| Noun | Definition | Major states | System of record |
| --- | --- | --- | --- |
| **User** | Authenticated actor with one role (`Requester`, `Manager`, `Technician`, `Admin`) | `Active`, `Inactive` | `apps/api` (`identity`) |
| **Location** | Hierarchical facility node (`Site -> Building -> Floor -> Room`) | `Active` (cannot delete with children/assets) | `apps/api` (`locations`) |
| **Asset** | Tracked physical equipment attached to a `Location` | `Active`, `Retired` | `apps/api` (`assets`) |
| **WorkOrder** | Core maintenance ticket (`WO-0001`) with SLA snapshot, checklist, and optimistic lock `version` | `New`, `Assigned`, `In progress`, `On hold`, `Completed`, `Verified`, `Cancelled` | `apps/api` (`work-orders`) |
| **SlaPolicy** | Per-priority response/resolution targets and calendar selection | `Active` (one per priority) | `apps/api` (`sla`) |
| **BusinessCalendar** | Working days, hours, and IANA timezone (plus built-in `ALWAYS_ON` 24x7) | Singleton config | `apps/api` (`sla`) |
| **MaintenanceSchedule** | Time-based PM rule per asset with checklist template and next due date | `Active`, `Paused` | `apps/api` (`maintenance`) |
| **Notification** | In-app or email alert for assignment, status change, or SLA threshold | `Unread`, `Read` | `apps/api` (`notifications`) |
| **AuditEntry** | Immutable record of who changed what on a `WorkOrder` and when | Append-only | `apps/api` (`audit`) |

```mermaid
erDiagram
  User ||--o{ WorkOrder : "requests or assigned"
  Location ||--o{ Location : "parent of"
  Location ||--o{ Asset : "houses"
  Location ||--o{ WorkOrder : "at location"
  Asset ||--o{ WorkOrder : "subject of"
  Asset ||--o{ MaintenanceSchedule : "has schedule"
  MaintenanceSchedule ||--o{ WorkOrder : "generates"
  SlaPolicy }o--|| WorkOrder : "snapshots to"
  WorkOrder ||--o{ AuditEntry : "logged in"
```

**External seams:**
- **Browser <-> Next.js BFF (`apps/web`):** `httpOnly` cookie session + `/api/*` proxy routes; BFF refreshes expired JWTs and forwards REST + `multipart/form-data` uploads to `apps/api`.
- **`apps/api` <-> PostgreSQL (`Prisma`):** Persistence behind repository ports in `infrastructure/`.
- **`apps/api` <-> Redis (`BullMQ`):** Background queues for SLA monitoring and nightly PM generation.
- **`apps/api` <-> S3-compatible storage (`FileStorage` port):** SeaweedFS locally (Garage fallback), S3 in production.
- **`apps/api` <-> SMTP (`EmailSender` port):** Mailpit locally, SMTP provider in production.

```mermaid
flowchart LR
  Browser["Browser (Mobile / Desktop)"] -->|"httpOnly cookie + /api/*"| NextBFF["apps/web (Next.js BFF)"]
  NextBFF -->|"Bearer JWT + REST / multipart"| Api["apps/api (NestJS Modular Monolith)"]
  Api -->|"Prisma ports"| Postgres[("PostgreSQL")]
  Api -->|"BullMQ"| Redis[("Redis")]
  Api -->|"FileStorage port"| S3[("SeaweedFS / S3")]
  Api -->|"EmailSender port"| Smtp["Mailpit / SMTP"]
```

## Journeys

- **UJ-1 — Requester reports and tracks an issue:**
  1. Requester logs in and lands on *My Requests* (`E01`).
  2. Requester submits a new request with location, optional asset, description, and photos (`E02`), starting the SLA clocks (`E03`).
  3. Requester tracks status updates and comments until `Verified`, or cancels with a reason while `New` (`E02`).
- **UJ-2 — Manager triages, assigns, and verifies work:**
  1. Manager opens the *Dashboard & Triage* view to inspect open counts, SLA badges, and `New` requests (`E05`).
  2. Manager sets priority and assigns an active Technician (`E02`), snapshotting the matching SLA policy (`E03`).
  3. When Technician marks work `Completed`, Manager either verifies and closes (`Verified`) or rejects with a reason (`In progress`, resuming the resolution clock) (`E02`, `E03`).
- **UJ-3 — Technician executes field work and PM checklists:**
  1. Technician opens *My Jobs* on mobile and taps *Start Work*, stopping the response SLA clock (`E02`, `E03`).
  2. If blocked, Technician puts the job *On Hold* with a required reason (pausing the resolution clock) and resumes when unblocked (`E02`, `E03`).
  3. Technician completes any PM checklist items (`E04`), uploads after-photos, enters completion notes, and marks *Complete* (stopping the resolution clock) (`E02`, `E03`).
- **UJ-4 — Admin configures facility, SLAs, and preventive schedules:**
  1. Admin builds the `Site -> Building -> Floor -> Room` tree and registers active assets (`E01`).
  2. Admin configures the business-hours calendar and per-priority SLA policies (`E03`).
  3. Admin defines time-based PM schedules with checklist templates; nightly jobs generate work orders idempotently ahead of due dates (`E04`).

```mermaid
flowchart LR
  Req["Requester: Submit New (E02)"] -->|"SLA clocks start (E03)"| Mgr["Manager: Triage & Assign (E02)"]
  Mgr --> Tech["Technician: Start Work (E02)"]
  Tech -->|"Blocked"| Hold["On Hold: Pause SLA (E03)"]
  Hold --> Tech
  Tech -->|"Checklist + Notes"| Comp["Completed: Stop Resolution SLA (E02, E03)"]
  Comp -->|"Verify"| Ver["Verified (Terminal)"]
  Comp -->|"Reject + Reason"| Tech
```

## Capabilities Matrix

| ID | Capability | Owning Epics | OKRs Moved |
| --- | --- | --- | --- |
| **CAP-1** | Identity & Role Access | `E01` | `OKR-1`, `OKR-2`, `OKR-3` |
| **CAP-2** | Facility & Asset Registry | `E01` | `OKR-1`, `OKR-2`, `OKR-3` |
| **CAP-3** | Work Order Execution & Collaboration | `E02` | `OKR-1`, `OKR-2`, `OKR-3` |
| **CAP-4** | SLA Policy & Business-Hours Engine | `E03` | `OKR-2`, `OKR-3` |
| **CAP-5** | Preventive Maintenance Generation | `E04` | `OKR-1`, `OKR-2`, `OKR-3` |
| **CAP-6** | Operational Visibility, Alerts & Audit | `E05` | `OKR-1`, `OKR-2` |

## Epic map

**Recommended first epic:** `E01: Foundation, Auth & Facility Setup` — it establishes the monorepo, CI architecture guardrails (`dependency-cruiser`), `httpOnly` auth, and `Location`/`Asset` records that every other epic builds on.

### E01: Foundation, Auth & Facility Setup
- **Owns:** `CAP-1`, `CAP-2` (`OKR-1`, `OKR-2`, `OKR-3`)
- **Delivers:** Monorepo scaffold, Docker Compose local services, CI pipeline, JWT + `httpOnly` cookie auth for 4 roles, `Site -> Building -> Floor -> Room` hierarchy, and `Asset` registry for all users and Admins.
- **Done when:** A fresh clone starts via `docker compose up` + `pnpm dev`, CI fails on an illegal domain import, and an Admin logs in to build a location tree and attach assets.
- **Needs from others:** None.
- **Saved for this epic:** `apps/web` BFF `/api/auth/*` transparent refresh; `AssetType` and `Category` as data tables; retired assets blocked from new work orders or schedules; cascading `Site -> Building -> Floor -> Room` picker.

### E02: Work Order Lifecycle & Field Execution
- **Owns:** `CAP-3` (`OKR-1`, `OKR-2`, `OKR-3`)
- **Delivers:** End-to-end `WorkOrder` state machine (`New` through `Verified`/`Cancelled`), mobile-first Technician execution, Manager triage/verify/reject, comments, S3-proxied photo attachments, and status history.
- **Done when:** Requester, Manager, and Technician complete a full request-to-verified flow in the browser with photo uploads, comments, and `409 Conflict` protection.
- **Needs from others:** `E01` (users, roles, locations, assets); integrates SLA hooks from `E03`.
- **Saved for this epic:** One-tap *Start Work* (no modal); focused Dialog with required reason for *Put On Hold*, *Reject*, and *Cancel*; inline `409 Conflict` reload banner preserving unsaved drafts; per-photo upload retry (10 MB cap); SeaweedFS local S3 with Garage fallback (`AD-5`).

### E03: SLA Engine & Business Calendar
- **Owns:** `CAP-4` (`OKR-2`, `OKR-3`)
- **Delivers:** Pure-domain `BusinessCalendar` (configurable Mon–Fri business hours + IANA timezone + `ALWAYS_ON` 24x7), per-priority `SlaPolicy` configuration, response/resolution clock math, and idempotent BullMQ at-risk/breached alerts.
- **Done when:** Unit tests verify weekend/evening/hold/rejection SLA rules and crossing the at-risk threshold triggers exactly one alert.
- **Needs from others:** `E01` (auth/admin settings shell) and `E02` (`WorkOrder` creation/hold/start/complete/reject transitions).
- **Saved for this epic:** Response clock stops at `In progress`; resolution clock stops at `Completed` and pauses only while `On hold`; Manager rejection resumes resolution clock without counting `Completed` wait time; `atRiskNotifiedAt` and `breachedNotifiedAt` idempotency; `SLA` badge labels (`On Track`, `At Risk`, `Breached`, `On Hold`).

### E04: Preventive Maintenance Schedules
- **Owns:** `CAP-5` (`OKR-1`, `OKR-2`, `OKR-3`)
- **Delivers:** Time-based `MaintenanceSchedule` management per asset with checklist templates and an idempotent nightly BullMQ job generating preventive `WorkOrder` records.
- **Done when:** Running the generation job twice for the same due date creates one `WorkOrder` with its checklist, and Technicians cannot mark it `Completed` until all checklist items are checked.
- **Needs from others:** `E01` (assets) and `E02` (`WorkOrder` creation + checklist completion UI).
- **Saved for this epic:** `@@unique([scheduleId, scheduledFor])` idempotency constraint; PM checklist completion gate before *Complete*.

### E05: Operations Dashboard, Notifications & Audit
- **Owns:** `CAP-6` (`OKR-1`, `OKR-2`)
- **Delivers:** Manager dashboard (open counts by status/priority, overdue list, SLA compliance %, technician workload), in-app & Mailpit email notifications, and an immutable `WorkOrder` audit log view.
- **Done when:** Dashboard counts match seeded data, status/SLA events generate in-app and Mailpit emails, and the audit view lists who changed what and when.
- **Needs from others:** `E02` (after-commit domain events) and `E03` (SLA status/alerts).
- **Saved for this epic:** Recharts for dashboard charts; TanStack Table with status/priority/SLA/assignee filters; 2-week fallback cutting order (Audit UI -> Dashboard charts -> Email -> Schedule UI while preserving backend data).

## Deferred decisions and risks

| ID | Decision / Open Question | Owner / Settling Epic | Needed by |
| --- | --- | --- | --- |
| **OQ-1 — Concrete API payloads & error codes** | Finalize exact REST route paths, DTOs, and error codes in `packages/contracts` + `@nestjs/swagger` | `E01`, `E02` (Tech Lead / Dev) | Day 1–5 |
| **OQ-2 — Prisma schema validation tweaks** | Adjust generator/datasource syntax in [schema.prisma](../../schema.prisma) for installed Prisma version | `E01` (Dev) | Day 1 |
| **OQ-3 — Local S3 provider switch** | Switch local S3 from SeaweedFS to Garage if setup stalls > 30 min (per [AD-5](../arch-spine-maintainly/arch-spine-maintainly.md#ad-5--swappable-s3-compatible-filestorage)) | `E01` / `E02` (Dev) | Day 1 |
| **OQ-4 — Fallback scope cut trigger** | Decide whether to invoke the 2-week cutting order on `E05` UI items if Days 4–5 run long | Owner (Day 7 check-in) | Day 7 |

**Initiative-wide risks:**
- **Schedule compression on Days 4–5 (`E02`, `E03`):** SLA math and the `WorkOrder` state machine carry the highest logic density. *Mitigation:* Keep Days 6–7 UI plain using stock shadcn/ui components and enforce the `E05` cutting order rather than borrowing time from `E03` unit tests.
- **Local infrastructure friction (`E01`, `E02`):** Docker Compose services (especially SeaweedFS) can stall Day 1 momentum. *Mitigation:* Cap SeaweedFS troubleshooting at 30 minutes before switching to Garage via the `FileStorage` port.
