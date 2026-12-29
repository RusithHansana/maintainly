---
type: epic
title: "Foundation, Auth & Facility Setup"
parent: "initiative-maintainly"
covers:
  - CAP-1
  - CAP-2
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-4
sources:
  - _bmad-output/initiative-maintainly/initiative-maintainly.md
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/ux-system-maintainly.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup.md
  - schema.prisma
companions:
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/mockups/e01-interactive-screens.html
after: []
refined: true
status: done
risk: medium
---

# Foundation, Auth & Facility Setup

## Description

Establishes the Turborepo monorepo, Docker Compose local services (PostgreSQL, Redis, SeaweedFS/Garage, Mailpit), GitHub Actions CI with `dependency-cruiser` architecture guardrails, JWT + `httpOnly` cookie authentication for 4 roles, and the Admin-managed `Site -> Building -> Floor -> Room` location hierarchy and `Asset` registry (`AssetType`, `Category`). Grounded in [initiative-maintainly.md](../../initiative-maintainly.md), [arch-epic-foundation-auth-facility-setup.md](arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md), and [ux-epic-foundation-auth-facility-setup.md](ux-epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup.md).

## Outcome

A fresh clone boots via `docker compose up` and `pnpm dev` with enforced domain purity, `httpOnly` 4-role auth, and an Admin-managed facility location tree and asset registry.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Clean-clone demo time (`git clone` to working seeded multi-role app) | Not built | `<= 15 min` with manual seed | `<= 10 min` with single setup flow | `<= 5 min` with healthchecks and guided demo script | Timed fresh-clone run at Day 10 | S1, S2 |
| OKR-2 | End-to-end flow & SLA fidelity | 0 flows | Happy-path flows for all 4 roles + core SLA unit tests | Happy path + hold/reject/cancel + SLA alerts + PM generation pass tests & demo | Full multi-week seeded scenario with live SLA compliance metrics and zero workarounds | Playwright e2e + Jest suites at Day 10 | S1, S2 |
| OKR-3 | Domain purity & CI quality | Draft schema only | `dependency-cruiser` passes in CI (`0` illegal imports) + domain unit tests pass | `>= 85%` domain unit coverage + Testcontainers integration tests + green CI on every push | `>= 95%` domain coverage + timezone/weekend boundary tests | GitHub Actions `ci.yml` on every push | S1, S2 |

## Invariants

- **INV-1 — Domain purity:** The `apps/api` domain layer shall import zero NestJS, Prisma, or I/O modules, enforced by `dependency-cruiser` in CI.
- **INV-2 — Deterministic time:** The `apps/api` domain layer shall read current time only through the `Clock` port.
- **INV-3 — Cookie-only browser auth:** The `apps/web` client shall never store JWT tokens in `localStorage` or browser JavaScript.
- **INV-4 — Secret isolation:** Coding agents, CI logs, and version control shall never read, commit, or expose `.env` secrets or credentials.

## Requirements

- **E01-REQ-01 (OKR-1) — Local stack bootstrap:** WHEN a developer runs `docker compose up` and `pnpm dev`, the monorepo shall start healthy PostgreSQL, Redis, S3, Mailpit, API, and web services.
- **E01-REQ-02 (OKR-1) — Idempotent demo seed:** WHEN `prisma/seed.ts` runs, the seed script shall upsert 4 demo role accounts, sample locations, asset types, categories, and assets idempotently.
- **E01-REQ-03 (OKR-3) — Architecture CI gate:** WHEN CI runs on a push, GitHub Actions shall enforce lint, typecheck, `dependency-cruiser` domain isolation, tests, and build.
- **E01-REQ-04 — Shared infrastructure ports:** `apps/api` shall wire `Clock`, `FileStorage`, and `EmailSender` ports to system, S3, and SMTP adapters.
- **E01-REQ-05 — Cookie sign-in:** WHEN a user submits valid active credentials on `/login`, the Next.js BFF shall set `httpOnly` access and refresh cookies and redirect by role.
- **E01-REQ-06 — Invalid login handling:** IF a user submits invalid credentials or an inactive account, THEN `/login` shall show an inline error without clearing the email field.
- **E01-REQ-07 — Rotating token refresh:** WHEN an access token expires, the Next.js BFF shall rotate the hashed `RefreshToken`, retry the request, or redirect to `/login?expired=1`.
- **E01-REQ-08 — Token reuse revocation:** IF a revoked `RefreshToken` is replayed, THEN `identity` shall revoke all active refresh tokens for that user.
- **E01-REQ-09 — Adaptive role shell:** `apps/web` shall render the mobile-first adaptive shell with role-gated navigation and a `403` notice for unauthorized routes.
- **E01-REQ-10 — Admin user management:** WHEN an Admin creates or deactivates a user in `/admin/users`, `identity` shall persist the role change and revoke deactivated refresh tokens.
- **E01-REQ-11 — Four-level location hierarchy:** WHEN an Admin creates a location in `/assets`, `locations` shall enforce `SITE -> BUILDING -> FLOOR -> ROOM` nesting.
- **E01-REQ-12 — Location delete guard:** IF an Admin deletes a location with children, assets, or work orders, THEN `locations` shall reject the request with HTTP `409 Conflict`.
- **E01-REQ-13 — Asset and taxonomy registry:** WHEN an Admin registers or updates an asset or inline `AssetType` in `/assets`, `assets` shall persist metadata and `AssetStatus` including `RETIRED`.
- **E01-REQ-14 (OKR-2) — Facility read endpoints:** `assets` and `locations` shall expose location tree, filtered asset list, and category endpoints for authenticated roles.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Monorepo, Docker Compose, CI, Shared Ports, `httpOnly` Auth, Role Shell & Admin Users | E01-REQ-01, E01-REQ-02, E01-REQ-03, E01-REQ-04, E01-REQ-05, E01-REQ-06, E01-REQ-07, E01-REQ-08, E01-REQ-09, E01-REQ-10 | INV-1, INV-2, INV-3, INV-4 | OKR-1, OKR-2, OKR-3 |
| **S2** | Split-Pane Location Tree (`SITE -> ROOM`), Asset Registry, Inline `AssetType` & Read APIs | E01-REQ-11, E01-REQ-12, E01-REQ-13, E01-REQ-14 | INV-1, INV-2, INV-3, INV-4 | OKR-1, OKR-2, OKR-3 |

## Done when

- A fresh clone starts PostgreSQL, Redis, S3-compatible storage, Mailpit, `apps/api`, and `apps/web` via `docker compose up` + `pnpm dev` (`OKR-1`).
- CI (`ci.yml`) fails on an illegal domain import via `dependency-cruiser` (`INV-1`, `OKR-3`).
- All 4 roles authenticate via `httpOnly` cookies with transparent BFF refresh (`INV-3`, `OKR-2`).
- An Admin builds a `Site -> Building -> Floor -> Room` tree and registers active/retired assets (`OKR-2`).

## Boundaries

- Non-goal: Work order lifecycle (`E02`), SLA policies/calendars (`E03`), PM schedules (`E04`), and dashboard/notifications/audit (`E05`).
- Non-goal (stretch): QR code asset links and CSV asset import.
- Non-goal (deferred to `E02`): `Category` management UI (API read/write and seed are included in `E01`; UI deferred per `ux-epic`).
- Touch point: PostgreSQL (`Prisma`), Redis (`BullMQ`), S3 (`FileStorage` port), and SMTP (`EmailSender` port) — provisioned here in Docker Compose and shared adapters for `E02`–`E05`.

## References

- parent — _bmad-output/initiative-maintainly/initiative-maintainly.md, section Capabilities
- prd — _bmad-output/prd-maintainly/prd-maintainly.md, section E01: Foundation, Auth & Facility Setup
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- architecture — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md, section Story seam contracts
- architecture — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md
- design — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup.md, section Screens and IA
- design — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/EXPERIENCE.md#screens
- design — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/mockups/e01-interactive-screens.html

## Notes

- Decision (2026-12-17): Adopted `arch-epic-foundation-auth-facility-setup` and `ux-epic-foundation-auth-facility-setup` (`status: final`) as E01 companions; no `prd-epic` needed because parent PRD, arch-epic, ux-epic, and `schema.prisma` settle all E01 rules.
- Decision (2026-12-17): Sequenced Story 2 (`Facility location tree and asset registry`) after Story 1 (`after = [1]`) because S2 requires S1's monorepo, Docker services, Prisma schema/seed, `httpOnly` auth, and adaptive shell.
