---
title: "Foundation, Auth & Facility Setup — Epic UX Design"
template: ux-epic
label: "Epic UX Design"
version: 1.1.0
category: ux-product
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/epic-foundation-auth-facility-setup.md
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - schema.prisma
---

# Foundation, Auth & Facility Setup — Epic UX Design

## Table of Contents

- [Context and inherited system](#context-and-inherited-system)
- [Screens and IA](#screens-and-ia)
- [Flows and journeys](#flows-and-journeys)
- [States and edge cases](#states-and-edge-cases)
- [Component and visual deltas](#component-and-visual-deltas)
- [Microcopy and accessibility](#microcopy-and-accessibility)
- [Mockups and visual references](#mockups-and-visual-references)
- [System impact and deferred](#system-impact-and-deferred)
- [Open questions](#open-questions)

## Context and inherited system

- **Epic ticket:** [epic-foundation-auth-facility-setup.md](../../epic-foundation-auth-facility-setup.md) (`CAP-1` Identity & Role Access, `CAP-2` Facility & Asset Registry; `OKR-1`–`OKR-3`; `INV-1`–`INV-4`)
- **PRD:** [prd-maintainly.md](../../../../prd-maintainly/prd-maintainly.md#e01-foundation-auth--facility-setup)
- **Inherited system UX:** [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md) (Graphite & Signal Teal, Tailwind CSS + shadcn/ui delta) and [EXPERIENCE.md](../../../../ux-system-maintainly/EXPERIENCE.md) (single adaptive shell, `56px` mobile top bar + `64px` bottom tabs, `240px` desktop sidebar).
- **Local `DESIGN.md`:** Omitted — this epic purely inherits parent `DESIGN.md` tokens with no net-new color or typography tokens.
- **Non-UI scope:** Turborepo monorepo scaffold, Docker Compose local services (PostgreSQL, Redis, SeaweedFS/Garage, Mailpit), GitHub Actions CI (`dependency-cruiser`), and `httpOnly` JWT/refresh BFF mechanics (`INV-1`–`INV-4`) are backend/infrastructure deliverables with no direct UI beyond auth/error handling.

## Screens and IA

- **Sign In (`/login`):** Strictly email + password form (no demo quick-fill buttons); `httpOnly` cookie session with transparent BFF refresh.
- **Adaptive App Shell:** Role-gated navigation (`Requester` / `Technician` -> `/work-orders`; `Manager` / `Admin` -> `/dashboard`), `56px` top bar + `64px` bottom tabs (`< 768px`), `240px` left sidebar (`>= 768px`).
- **Assets & Locations (`/assets`, Admin + Manager view, Admin edit):** Split-pane `Site -> Building -> Floor -> Room` location tree + scoped Assets panel on desktop (`>= 768px`), drill-down navigation on mobile (`< 768px`).
- **Users & Roles (`/admin/users`, Admin only):** User directory, create/invite, role assignment (`REQUESTER`, `MANAGER`, `TECHNICIAN`, `ADMIN`), and active/inactive toggle.

## Flows and journeys

1. **Email & Password Sign-In (`CAP-1`):** User visits `/login` -> enters work email and password -> submits -> BFF sets `httpOnly` access + refresh cookies -> redirects to role landing route (`/work-orders` for `REQUESTER`/`TECHNICIAN`; `/dashboard` for `MANAGER`/`ADMIN`). Invalid credentials or `INACTIVE` accounts show an inline error banner without clearing the email field.
2. **Admin Builds Location Tree & Registers Assets (`CAP-2`):** Admin opens `/assets` -> selects or adds a `Site -> Building -> Floor -> Room` node in the left tree pane via slide-over `Sheet` -> clicks **+ Add Asset** in the right pane -> selects an existing `AssetType` or clicks **+ Add type** inline -> enters optional serial number / install date and status -> saves.
3. **Admin Manages Users & Roles (`CAP-1`):** Admin opens `/admin/users` -> clicks **+ Add User** -> enters name, email, role (`REQUESTER`, `TECHNICIAN`, `MANAGER`, `ADMIN`), temporary password, and active status in slide-over `Sheet` -> saves. Deactivating a user blocks future sign-in and invalidates refresh tokens.

## States and edge cases

| Surface | Cold Load / Loading | Empty State | Validation / API Error | Permission (`403`) / Session |
| --- | --- | --- | --- | --- |
| `/login` | Disabled submit button + spinner | Standard email + password form | Inline alert: *"Incorrect email or password."* or *"Account is inactive. Contact an Admin."* | Expired refresh token redirects to `/login?expired=1` with notice |
| `/assets` (Tree + Panel) | `Skeleton` tree rows + table rows | *"No sites yet. Add your first site."* / *"No assets in this location."* | Inline field error (e.g., duplicate location `code`); `409`/network failure preserves Sheet inputs | `REQUESTER`/`TECHNICIAN` see `403` notice; `MANAGER` sees read-only view |
| `/admin/users` | `Skeleton` table rows | *"No users found."* | Duplicate email inline error; password length validation | Non-Admin sees `403` notice with link to default landing route |

## Component and visual deltas

- **Split-Pane Tree + Asset Panel (`/assets`):** Desktop (`>= 768px`) renders a `320px` left `Location Tree` card alongside the scoped `Assets` table; mobile (`< 768px`) stacks or drills down from selected node to its asset cards.
- **Slide-Over `Sheet` Forms:** `+ Add Location`, `+ Add Asset` (with inline `+ Add type` toggle), and `+ Add User` open in a right-side `Sheet` (`max-width: 420px`) keeping context visible behind it and respecting the single-overlay rule.
- **Asset Status Pills:** `ACTIVE` uses `{colors.sla-track-bg}`/`{colors.sla-track-text}`, `UNDER_MAINTENANCE` uses `{colors.sla-risk-bg}`/`{colors.sla-risk-text}`, `OUT_OF_SERVICE` uses `{colors.sla-breach-bg}`/`{colors.sla-breach-text}`, and `RETIRED` uses `{colors.hold-bg}`/`{colors.hold-text}` (blocking new work orders in `E02`+).

## Microcopy and accessibility

Recorded in [EXPERIENCE.md#voice-and-microcopy](EXPERIENCE.md#voice-and-microcopy) and [EXPERIENCE.md#accessibility](EXPERIENCE.md#accessibility):
- **Do:** Keep sign-in strictly email + password (*"Enter your work email and password to continue."*), use verb-first labels (`Sign in`, `+ Add Location`, `+ Add Asset`, `+ Add type`, `+ Add User`), and pair all status pills with explicit text labels.
- **Don't:** Add demo quick-fill buttons on `/login`, clear form inputs on validation failure, or stack modals over the slide-over `Sheet`.
- **Touch & contrast:** Inherits `44px` minimum mobile touch targets and clear contrast from parent [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md).

## Mockups and visual references

- [e01-interactive-screens.html](mockups/e01-interactive-screens.html) — Promoted interactive desktop (`1280px`) and mobile (`390px`) prototype linked from [EXPERIENCE.md#mockups](EXPERIENCE.md#mockups). Covers `/login`, `/assets` split-pane + `Sheet` + inline `+ Add type`, `/admin/users`, and `403` guardrail.

## System impact and deferred

- **Parent `ux-system` impact:** None — all tokens, shell navigation, and single-overlay rules come cleanly from parent `DESIGN.md` and `EXPERIENCE.md`.
- **Deferred:** `Category` management UI for work order categories (used starting in `E02`), plus stretch items from the epic ticket (QR code asset links and CSV asset import).

## Open questions

- None blocking E01. (`Category` management UI and seeded initial-admin credentials documentation are non-blocking and handled in `E02` / `README.md`.)
