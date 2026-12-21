---
id: 2
type: story
title: "Facility location tree and asset registry"
parent: "epic-foundation-auth-facility-setup"
covers:
  - E01-REQ-11
  - E01-REQ-12
  - E01-REQ-13
  - E01-REQ-14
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
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/mockups/e01-interactive-screens.html
  - schema.prisma
after:
  - 1
refined: true
hitl: false
risk: low
---

# Facility location tree and asset registry

## Description

Within the authenticated adaptive shell, an Admin builds the 4-level `Site -> Building -> Floor -> Room` hierarchy and registers assets with inline `AssetType`s in the `/assets` split-pane UI while read APIs serve downstream epics.

## Requirements

- **E01-REQ-11 — Four-level location hierarchy:** WHEN an Admin creates a location in `/assets`, `locations` shall enforce `SITE -> BUILDING -> FLOOR -> ROOM` nesting.
- **E01-REQ-11a — Duplicate location code rejection:** IF an Admin submits a duplicate location `code` or invalid parent level, THEN `locations` shall reject the request with HTTP `409 Conflict`.
- **E01-REQ-12 — Location delete guard:** IF an Admin deletes a location with children, assets, or work orders, THEN `locations` shall reject the request with HTTP `409 Conflict`.
- **E01-REQ-13 — Asset registration:** WHEN an Admin submits `+ Add Asset` in `/assets`, `assets` shall persist the asset metadata and `AssetStatus` (`ACTIVE` default).
- **E01-REQ-13a — Inline AssetType creation:** WHEN an Admin uses `+ Add type` inside the asset `Sheet`, `assets` shall persist a unique `AssetType` or return `409 Conflict`.
- **E01-REQ-13b — Asset retirement:** WHEN an Admin updates an asset status to `RETIRED`, `assets` shall preserve the record with `RETIRED` status rather than deleting it.
- **E01-REQ-14 (OKR-2) — Facility read endpoints:** `locations` and `assets` shall expose `GET /locations/tree`, filtered `GET /assets`, and `GET /categories` to authenticated roles.
- **E01-REQ-14a — Split-pane & role access:** `/assets` shall render a read-only split-pane tree and asset panel for `MANAGER` and `403` for `REQUESTER`/`TECHNICIAN`.

## Invariants & Boundaries

- Binding invariants: `INV-1 — Domain purity`, `INV-2 — Deterministic time`, `INV-3 — Cookie-only browser auth`, `INV-4 — Secret isolation`.
- Must not change: `auth` cookies and `/login` shell from Story 1; `Category` management UI stays deferred to `E02`.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-11, E01-REQ-11a | Create `SITE -> BUILDING -> FLOOR -> ROOM` on `/assets`; attempt `ROOM` directly under `SITE` or duplicate `code` | Valid tree saves and renders; invalid nesting or duplicate `code` returns `409` with inline error preserving `Sheet` inputs | Jest + Testcontainers + Playwright |
| E01-REQ-12 | Delete a `BUILDING` that has a `FLOOR` or an `Asset` | Returns HTTP `409 Conflict`; node remains in tree | Supertest / Testcontainers |
| E01-REQ-13, E01-REQ-13a, E01-REQ-13b | Admin opens `+ Add Asset`, creates inline `AssetType`, saves asset, then updates status to `RETIRED` | New `AssetType` selectable (duplicate returns `409`); asset appears in scoped panel; `RETIRED` asset remains queryable (`OKR-2`) | Playwright + Supertest |
| E01-REQ-14, E01-REQ-14a | `MANAGER` and `TECHNICIAN` call `GET /locations/tree`, `GET /assets?status=ACTIVE`, `GET /categories`; visit `/assets` | APIs return `200`; `MANAGER` sees read-only `/assets`, `TECHNICIAN` sees `403` notice | Supertest + Playwright |

Verify: On `/assets` as Admin, create `Site -> Building -> Floor -> Room` nodes, add an `AssetType` inline and register/retire an `Asset`, confirm non-empty node delete returns `409`, and run domain, Testcontainers, and Playwright tests.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/epic-foundation-auth-facility-setup.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup.md, section Story seam contracts
- architecture — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/arch-epic-foundation-auth-facility-setup/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/ux-system-maintainly/EXPERIENCE.md, section Component patterns
- design — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/EXPERIENCE.md, section Key flows
- design — _bmad-output/initiative-maintainly/tickets/epic-foundation-auth-facility-setup/ux-epic-foundation-auth-facility-setup/mockups/e01-interactive-screens.html
