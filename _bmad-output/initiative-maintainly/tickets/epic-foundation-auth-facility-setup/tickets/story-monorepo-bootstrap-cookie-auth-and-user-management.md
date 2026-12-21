---
id: 1
type: story
title: "Monorepo bootstrap, cookie auth, and user management"
parent: "epic-foundation-auth-facility-setup"
covers:
  - E01-REQ-01
  - E01-REQ-02
  - E01-REQ-03
  - E01-REQ-04
  - E01-REQ-05
  - E01-REQ-06
  - E01-REQ-07
  - E01-REQ-08
  - E01-REQ-09
  - E01-REQ-10
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-4
context:
  - _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/mockups/e01-interactive-screens.html
  - schema.prisma
after: []
refined: true
hitl: false
risk: medium
---

# Monorepo bootstrap, cookie auth, and user management

## Description

A fresh clone boots Docker services and CI architecture gates, and all 4 roles sign in via `httpOnly` cookies while Admins manage users, establishing the stack, auth, and adaptive shell that facility setup builds on.

## Requirements

- **E01-REQ-01 (OKR-1) — Local stack bootstrap:** WHEN a developer runs `docker compose up` and `pnpm dev`, the monorepo shall start healthy PostgreSQL, Redis, S3, Mailpit, API, and web services.
- **E01-REQ-02 (OKR-1) — Idempotent demo seed:** WHEN `prisma/seed.ts` runs, the seed script shall upsert 4 demo role accounts, sample locations, asset types, categories, and assets idempotently.
- **E01-REQ-03 (OKR-3) — Architecture CI gate:** WHEN CI runs on a push, GitHub Actions shall enforce lint, typecheck, `dependency-cruiser` domain isolation, tests, and build.
- **E01-REQ-04 — Shared infrastructure ports:** `apps/api` shall wire `Clock`, `FileStorage`, and `EmailSender` ports to system, S3, and SMTP adapters.
- **E01-REQ-05 — Cookie sign-in:** WHEN a user submits valid active credentials on `/login`, the Next.js BFF shall set `httpOnly` cookies (`maintainly_access`, `maintainly_refresh`).
- **E01-REQ-05a — Role landing redirect:** WHEN sign-in succeeds, `apps/web` shall route `REQUESTER`/`TECHNICIAN` to `/work-orders` and `MANAGER`/`ADMIN` to `/dashboard`.
- **E01-REQ-06 — Invalid login handling:** IF a user submits invalid credentials or an inactive account, THEN `/login` shall show an inline error without clearing the email field.
- **E01-REQ-07 — Rotating token refresh:** WHEN an access token expires, the Next.js BFF shall rotate the hashed `RefreshToken` and retry the request.
- **E01-REQ-07a — Expired refresh redirect:** IF refresh fails, THEN the Next.js BFF shall clear auth cookies and redirect the browser to `/login?expired=1`.
- **E01-REQ-08 — Token reuse revocation:** IF a revoked `RefreshToken` is replayed, THEN `identity` shall revoke all active refresh tokens for that user.
- **E01-REQ-09 — Adaptive role shell:** `apps/web` shall render the mobile-first adaptive shell with role-gated navigation and a `403` notice for unauthorized routes.
- **E01-REQ-10 — Admin user management:** WHEN an Admin creates or updates a user in `/admin/users`, `identity` shall persist the role or status change.
- **E01-REQ-10a — Deactivation token revocation:** WHEN an Admin sets `User.active` to `false`, `identity` shall revoke all `RefreshToken` rows for that user atomically.
- **E01-REQ-10b (OKR-2) — Logout revocation:** WHEN a user signs out, the Next.js BFF shall call `/auth/logout` to revoke the `RefreshToken` and clear both cookies.

## Invariants & Boundaries

- Binding invariants: `INV-1 — Domain purity`, `INV-2 — Deterministic time`, `INV-3 — Cookie-only browser auth`, `INV-4 — Secret isolation`.
- Must not change: No demo quick-fill buttons on `/login`; `Category` management UI remains deferred to `E02`.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-01, E01-REQ-02 | Fresh clone; run `docker compose up`, `prisma migrate`, `prisma seed`, `pnpm dev` | All 4 infra healthchecks pass; seed re-run creates zero duplicates (`OKR-1`) | CLI smoke & timed run |
| E01-REQ-03 | Push / local CI run (`pnpm lint`, `typecheck`, `depcruise`, `test`, `build`) | `dependency-cruiser` passes (`0` illegal imports); domain unit tests pass (`OKR-3`) | CI / Jest + depcruise |
| E01-REQ-04 | Invoke `Clock.now()`, `FileStorage`, and `EmailSender` adapters against Docker services | `Clock.now()` returns UTC `Date`; object stored in local S3; test email visible in Mailpit | Testcontainers / integration test |
| E01-REQ-05, E01-REQ-05a, E01-REQ-09 | Sign in on `/login` as `REQUESTER` and as `ADMIN` | `httpOnly` cookies set; `REQUESTER` lands on `/work-orders`, `ADMIN` on `/dashboard`; `REQUESTER` on `/admin/users` sees `403` | Playwright e2e |
| E01-REQ-06 | Submit wrong password or inactive user on `/login` | Inline error shown; email input remains populated | Playwright e2e |
| E01-REQ-07, E01-REQ-07a, E01-REQ-08 | Expired access JWT; replayed revoked refresh token | BFF rotates token once and retries; replay revokes all user tokens (`401`) and redirects to `/login?expired=1` | Supertest + Jest |
| E01-REQ-10, E01-REQ-10a, E01-REQ-10b | Admin creates user and sets `active = false` on `/admin/users`; user signs out | User appears in `/admin/users`; deactivated user's refresh tokens are revoked (`401`); logout returns `204`, clears cookies, and revokes token (`OKR-2`) | Playwright + Supertest |

Verify: Run `docker compose up` and `pnpm dev`, sign in as Admin on `/login`, create and deactivate a user on `/admin/users`, and confirm `pnpm lint`, `pnpm typecheck`, `pnpm depcruise`, and auth tests pass.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/epic-foundation-auth-facility-setup.md, section Requirements
- architecture — _bmad-output/arch-spine-maintainly/arch-spine-maintainly.md, section Invariants and decisions
- architecture — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md, section Story seam contracts
- architecture — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md, section Information architecture
- design — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/EXPERIENCE.md, section Screens
- design — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/mockups/e01-interactive-screens.html
