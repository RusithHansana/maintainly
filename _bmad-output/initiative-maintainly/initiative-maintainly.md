---
type: initiative
title: "Maintainly — Single-Tenant CMMS-Lite"
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
sources:
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/ux-system-maintainly.md
companions:
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/ux-system-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
risk: medium
---

# Maintainly — Single-Tenant CMMS-Lite

## Description

Facility teams managing buildings and equipment need a single, auditable place to turn occupant issue reports into tracked, SLA-governed work orders and recurring preventive maintenance. Maintainly delivers a single-tenant CMMS-lite in a 10-working-day window using a NestJS Modular Monolith with Clean Architecture layers, a Next.js App Router BFF with `httpOnly` cookie auth, and shared Zod contracts, grounded in [prd-maintainly.md](../prd-maintainly/prd-maintainly.md), [arch-spine-maintainly.md](../arch-spine-maintainly/arch-spine-maintainly.md), and [ux-system-maintainly.md](../ux-system-maintainly/ux-system-maintainly.md).

## Outcome

Facility requesters, managers, technicians, and admins execute an end-to-end, SLA-governed work order and preventive maintenance demo from a fresh clone in under 10 minutes with verified domain isolation and CI quality gates.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Children |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time (`git clone` to working seeded multi-role app) | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | `E01`–`E05` |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | `E01`–`E05` |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | `E01`–`E04` |

## Capabilities

| ID | Capability / Workstream | Owning Children | OKRs Moved |
| --- | --- | --- | --- |
| CAP-1 | Identity & Role Access | E01 | OKR-1, OKR-2, OKR-3 |
| CAP-2 | Facility & Asset Registry | E01 | OKR-1, OKR-2, OKR-3 |
| CAP-3 | Work Order Execution & Collaboration | E02 | OKR-1, OKR-2, OKR-3 |
| CAP-4 | SLA Policy & Business-Hours Engine | E03 | OKR-2, OKR-3 |
| CAP-5 | Preventive Maintenance Generation | E04 | OKR-1, OKR-2, OKR-3 |
| CAP-6 | Operational Visibility, Alerts & Audit | E05 | OKR-1, OKR-2 |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript.
- **INV-4 — Secret isolation:** Coding agents, CI logs, and version control shall never read, commit, or expose `.env` secrets or credentials.
- **INV-5 — Work order immutability:** The `work-orders` module shall never hard-delete a `WorkOrder`, instead transitioning cancelled records to `Cancelled` with a required reason.
- **INV-6 — Optimistic concurrency:** IF a client submits a `WorkOrder` update with a stale `version`, THEN `apps/api` shall reject the request with HTTP `409 Conflict`.
- **INV-7 — SLA snapshot isolation:** The `work-orders` module shall snapshot `SlaPolicy` targets and calendar settings onto each `WorkOrder` at creation.
- **INV-8 — Work order changelog:** The `work-orders` and `audit` modules shall append an immutable history and `AuditEntry` record for every `WorkOrder` state change.
- **INV-9 — Idempotent PM generation:** The `maintenance` module shall generate at most one `WorkOrder` per `MaintenanceSchedule` and scheduled date.

## Done when

- A fresh clone starts via `docker compose up` and `pnpm dev` into a working seeded multi-role demo in `<= 10 min` (`OKR-1`).
- Playwright e2e and Jest suites verify happy-path, hold/reject/cancel, SLA alert, and idempotent PM generation flows across all 4 roles (`OKR-2`).
- GitHub Actions `ci.yml` passes lint, typecheck, `dependency-cruiser` (`0` illegal imports), `>= 85%` domain unit coverage, and Testcontainers integration tests (`OKR-3`, `INV-1`–`INV-9`).

## Boundaries

- Non-goal: External contractors/vendors, spare parts/inventory, costs/invoicing, meter-based PM, multi-tenancy, native mobile apps, and IoT/BMS integrations.
- Non-goal (post-Day 10 stretch): QR code asset links, CSV asset import, WebSocket live updates, technician PWA offline view, and asset maintenance history view.
- Touch point: PostgreSQL (`Prisma`) — persistence behind repository ports; owner: `E01` (extended by `E02`–`E05`).
- Touch point: Redis (`BullMQ`) — background job queues for SLA monitoring and PM generation; owner: `E01` (infra) / `E03` & `E04` (queues).
- Touch point: S3-compatible storage (`FileStorage` port, SeaweedFS / Garage) — photo attachment storage; owner: `E01` (infra) / `E02` (uploads).
- Touch point: SMTP (`EmailSender` port, Mailpit) — outbound email notifications; owner: `E01` (infra) / `E05` (alerts).

## References

- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section Capabilities Matrix & Epic map
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- design — _bmad-output/ux-system-maintainly/ux-system-maintainly.md, section Information architecture
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md

## Notes

- Decision (2026-12-17): Adopted `CAP-1`–`CAP-6`, `OKR-1`–`OKR-3`, `INV-1`–`INV-9`, and the 5-epic map (`E01`–`E05`) verbatim from `_bmad-output/prd-maintainly/prd-maintainly.md`.
- Decision (2026-12-17): Sequenced `E04` (`Preventive Maintenance Schedules`) after `E03` (`SLA Engine & Business Calendar`) so preventive work orders inherit `WorkOrder` SLA snapshotting (`INV-7`) without schema or creation collisions.
- Open question: Decide whether to invoke the 2-week fallback cutting order on `E05` UI items (`Audit UI -> Dashboard charts -> Email -> Schedule UI`) at Day 7 check-in (Owner: user, needed by Day 7).
