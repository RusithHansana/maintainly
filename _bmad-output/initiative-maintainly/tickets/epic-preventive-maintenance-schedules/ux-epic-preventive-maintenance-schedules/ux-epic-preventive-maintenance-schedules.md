---
title: "Preventive Maintenance Schedules — Epic UX Design"
template: ux-epic
label: "Epic UX Design"
version: 1.1.0
category: ux-product
status: final
created: "2026-12-28"
updated: "2026-12-28"
sources:
  - "../epic-preventive-maintenance-schedules.md"
  - "../arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../ux-system-maintainly/DESIGN.md"
  - "../../../../ux-system-maintainly/EXPERIENCE.md"
  - "../../../../../apps/web/src/components/shell/app-shell.tsx"
  - "../../../../../apps/web/src/components/work-orders/work-order-detail.tsx"
---

# Preventive Maintenance Schedules — Epic UX Design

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

Grounded in [epic-preventive-maintenance-schedules.md](../epic-preventive-maintenance-schedules.md), [arch-epic-preventive-maintenance-schedules.md](../arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md), and the parent design system ([DESIGN.md](../../../../ux-system-maintainly/DESIGN.md), [EXPERIENCE.md](../../../../ux-system-maintainly/EXPERIENCE.md)).

- **Token inheritance:** `{run}/DESIGN.md` is omitted unless this epic introduces net-new tokens; all surfaces inherit the Graphite & Signal Teal system tokens read-only.
- **Navigation & RBAC (settled in `arch-epic` `AD-11`):** Preventive schedule management lives at `/admin/schedules` (matching `/admin/users` and `/admin/sla` in `app-shell.tsx`). `ADMIN` gets full CRUD, active toggle, and *Generate due now*; `MANAGER` gets read-only access; `REQUESTER` and `TECHNICIAN` see `403 ForbiddenNotice` on direct visit and no nav item.
- **Live checklist gate:** `WorkOrderDetail` already renders checklist items and blocks *Complete* with `409 CHECKLIST_INCOMPLETE` when required items remain unchecked.

## Screens and IA

Full screen inventory and non-UI worker scope live in [EXPERIENCE.md#screens-and-ia](EXPERIENCE.md#screens-and-ia):

- **`/admin/schedules`** — Filterable list of recurring `MaintenanceSchedule` rules (table on desktop, cards on mobile), summary stats, and **Generate due now** trigger (`ADMIN`).
- **Create / Edit Schedule Side `Sheet`** — Slide-over drawer matching [assets-workspace.tsx](../../../../../apps/web/src/components/assets/assets-workspace.tsx) for schedule rules, lead time, and checklist templates.
- **Preventive pill on `/work-orders` and `/work-orders/[id]`** — Subtle **Preventive** pill, `X/Y req done` counter, source schedule link (`ADMIN`/`MANAGER`), and checklist completion gate.

## Flows and journeys

Five role journeys live in [EXPERIENCE.md#key-flows](EXPERIENCE.md#key-flows): Admin creates a recurring schedule, Admin runs manual idempotent generation, Admin handles a retired-asset schedule, Technician executes a preventive work order with checklist gate, and Manager views schedules read-only.

## States and edge cases

Full state matrix (loading, empty, validation, `409 ASSET_RETIRED`, `409 CHECKLIST_INCOMPLETE`, run result banner, `403`, offline/retry) and the `K0–K3` checklist gate storyboard live in [EXPERIENCE.md#state-patterns](EXPERIENCE.md#state-patterns).

## Component and visual deltas

No new color, typography, or spacing tokens are needed — `{run}/DESIGN.md` is omitted. Epic component rules (side `Sheet` editor, **Preventive** pill reusing `{colors.sla-track-*}`, lead-time preview helper, checklist template editor) live in [EXPERIENCE.md#component-patterns](EXPERIENCE.md#component-patterns).

## Microcopy and accessibility

Do/Don't microcopy table and accessibility floor (including `44px` mobile checklist rows and `Sheet` focus/Escape behavior) live in [EXPERIENCE.md#microcopy-and-accessibility](EXPERIENCE.md#microcopy-and-accessibility).

## Mockups and visual references

- [schedules-desktop-and-sheet.html](mockups/schedules-desktop-and-sheet.html) — Interactive `/admin/schedules` mockup with Desktop/Mobile viewport toggle, Admin/Manager/Technician role states, empty/loading/run-result states, and the Create/Edit side `Sheet` (linked from `EXPERIENCE.md#screens-and-ia`).
- [preventive-work-order-checklist.html](mockups/preventive-work-order-checklist.html) — Interactive `/work-orders` card and `/work-orders/[id]` checklist gate mockup with `K0–K2` and `409` states (linked from `EXPERIENCE.md#screens-and-ia`).

## System impact and deferred

- **Parent `ux-system` update:** Add `/admin/schedules` alongside `/admin/users` and `/admin/sla` in the global navigation table (matching `arch-epic` `AD-11`).
- **Deferred:** Drag-and-drop reordering of checklist template items and asset maintenance history timeline (post-Day 10).

## Open questions

None.
