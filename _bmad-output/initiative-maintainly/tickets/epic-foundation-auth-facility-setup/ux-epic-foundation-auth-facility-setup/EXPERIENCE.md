---
title: "Maintainly E01 — Foundation, Auth & Facility Setup Experience Contract"
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "../../epic-foundation-auth-facility-setup.md"
  - "../../../../ux-system-maintainly/DESIGN.md"
  - "../../../../ux-system-maintainly/EXPERIENCE.md"
---

# Maintainly E01 — Experience Contract (`EXPERIENCE.md`)

> **Precedence:** Parent [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md), parent [EXPERIENCE.md](../../../../ux-system-maintainly/EXPERIENCE.md), and this `EXPERIENCE.md` win on any conflict with HTML mockups.

## Screens

| Surface | Route | Reached from | Purpose | Covers |
| --- | --- | --- | --- | --- |
| **Sign In** | `/login` | Unauthenticated redirect or Sign out | Strictly email + password sign-in with `httpOnly` cookie session | `CAP-1`, `INV-3` |
| **Adaptive Shell** | `/*` | Post-login | Role-gated navigation (`56px` top bar + `64px` bottom tabs on `< 768px`; `240px` sidebar on `>= 768px`) | `CAP-1`, `OKR-2` |
| **Assets & Locations** | `/assets` | Sidebar / Mobile bottom tab | Split-pane `Site -> Building -> Floor -> Room` tree + scoped Assets table | `CAP-2`, `OKR-2` |
| **Users & Roles** | `/admin/users` | Sidebar (`Admin` group) / Mobile `More` or `Users` tab | Admin user directory, role assignment, and account activation | `CAP-1`, `OKR-2` |
| **Access Restricted** | `403` inline | Unauthorized route access | Plain-English notice with link back to role default route | `CAP-1` |

## Key flows

1. **Email & Password Sign-In (`CAP-1`, `INV-3`):** User opens `/login` -> enters work email and password -> submits -> BFF `/api/auth/login` sets `httpOnly` access and refresh cookies -> routes `REQUESTER` and `TECHNICIAN` to `/work-orders`, and `MANAGER` and `ADMIN` to `/dashboard`. Invalid credentials or `INACTIVE` accounts show an inline alert without clearing the email field.
2. **Admin Builds Location Tree & Registers Assets (`CAP-2`):** Admin opens `/assets` -> selects a parent node (or clicks **+ Site**) -> clicks **+ Add Location** to open the right-side `Sheet` -> enters level (`SITE`, `BUILDING`, `FLOOR`, `ROOM`), name, and optional code -> saves -> selects the target node -> clicks **+ Add Asset** -> selects an existing `AssetType` or clicks **+ Add type** inline inside the `Sheet` -> enters optional serial number, install date, and status -> saves.
3. **Admin Manages Users & Roles (`CAP-1`):** Admin opens `/admin/users` -> clicks **+ Add User** -> enters full name, work email, role (`REQUESTER`, `TECHNICIAN`, `MANAGER`, `ADMIN`), temporary password, and active status in the `Sheet` -> saves. Setting status to `INACTIVE` blocks sign-in and revokes refresh tokens.

## State patterns

| Surface | Loading | Empty | Validation / Error | Permission (`403`) / Session |
| --- | --- | --- | --- | --- |
| `/login` | Disabled submit button with loading label | Standard email + password form | Inline alert: *"Incorrect email or password."* or *"Account is inactive. Contact an Admin."* | Expired refresh token redirects to `/login?expired=1` with notice |
| `/assets` | `Skeleton` tree rows + table rows | *"No sites yet. Add your first site."* / *"No assets in this location."* | Inline field error (e.g., duplicate location `code`); failed save preserves `Sheet` inputs | `REQUESTER` / `TECHNICIAN` see `403`; `MANAGER` sees read-only view |
| `/admin/users` | `Skeleton` table rows | *"No users found."* | Inline duplicate email or password-length error; failed save preserves `Sheet` inputs | Non-`ADMIN` sees `403` notice with return button |

## Component patterns

- **Split-Pane Location Tree + Assets Panel (`/assets`):** On desktop (`>= 768px`), a `320px` left `Location Tree` card pairs with the scoped `Assets` table; on mobile (`< 768px`), the tree stacks above or drills down into the selected location's asset cards.
- **Slide-Over `Sheet` Forms:** `+ Add Location`, `+ Add Asset` (with inline `+ Add type` toggle), and `+ Add User` open in a right-side `Sheet` (`max-width: 420px`) keeping the tree or table visible behind it (single-overlay rule).
- **Asset Status Pills:** `ACTIVE` (`{colors.sla-track-bg}` / `{colors.sla-track-text}`), `UNDER_MAINTENANCE` (`{colors.sla-risk-bg}` / `{colors.sla-risk-text}`), `OUT_OF_SERVICE` (`{colors.sla-breach-bg}` / `{colors.sla-breach-text}`), and `RETIRED` (`{colors.hold-bg}` / `{colors.hold-text}`, blocking new work orders in `E02`+).

## Voice and microcopy

- **Sign In:** *"Enter your work email and password to continue."* (No demo quick-fill buttons.)
- **Errors:** *"Incorrect email or password. Please try again."*, *"Account is inactive. Contact an Admin."*, *"You don't have access to this view."*
- **Actions:** Verb-first (`Sign in`, `+ Add Location`, `+ Add Asset`, `+ Add type`, `+ Add User`, `Save`, `Cancel`).

## Accessibility

- Inherits parent `EXPERIENCE.md` floor: clear contrast, `44px` minimum touch targets on mobile action buttons and tree rows, visible focus rings from stock shadcn/ui, and text labels on all status pills.

## Mockups

- [e01-interactive-screens.html](mockups/e01-interactive-screens.html) — Interactive desktop (`1280px`) and mobile (`390px`) prototype covering `/login`, `/assets` split-pane + `Sheet` + inline `+ Add type`, `/admin/users`, and `403` guardrail.
