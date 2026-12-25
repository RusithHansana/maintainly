---
title: "Work Order Lifecycle & Field Execution — Epic UX Design"
template: ux-epic
label: "Epic UX Design"
version: 1.1.0
category: ux-product
status: draft
created: "2026-12-25"
updated: "2026-12-25"
sources:
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
  - _bmad-output/prd-maintainly/prd-maintainly.md
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/ux-system-maintainly/EXPERIENCE.md
companions:
  - EXPERIENCE.md
---

# Work Order Lifecycle & Field Execution — Epic UX Design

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

- **Epic ticket:** [epic-work-order-lifecycle-field-execution.md](../epic-work-order-lifecycle-field-execution.md) (`CAP-3`, `OKR-1`–`OKR-3`, `INV-1`, `INV-2`, `INV-3`, `INV-5`, `INV-6`, `INV-8`)
- **Architecture contract:** [contract.yaml](../arch-epic-work-order-lifecycle-field-execution/contract.yaml)
- **PRD:** [prd-maintainly.md](../../../../prd-maintainly/prd-maintainly.md#e02-work-order-lifecycle--field-execution)
- **Inherited system UX:** [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md) (Graphite & Signal Teal, Tailwind CSS + shadcn/ui delta) and [EXPERIENCE.md](../../../../ux-system-maintainly/EXPERIENCE.md).
- **Local `DESIGN.md`:** Omitted — this epic purely inherits parent `DESIGN.md` tokens with no net-new color or typography tokens.

## Screens and IA

Full inventory mirrored in [EXPERIENCE.md#screens-and-ia](EXPERIENCE.md#screens-and-ia):
- **Work Orders Queue (`/work-orders`):** Role-scoped mobile `work-order-card` stack (`< 768px`) and desktop TanStack Table (`>= 768px`).
- **New Request (`/work-orders/new`):** Mobile-friendly dedicated route with cascading `Site -> Building -> Floor -> Room` picker, optional asset selector (retired assets disabled), seeded `Category`, and staged photo uploads (uploaded after `POST /work-orders` returns `201`).
- **Work Order Detail (`/work-orders/[id]`):** Dedicated route with SLA countdowns, role-gated transition bar, interactive checklist, photo gallery/upload/retry, comments, immutable status history, and inline `409 Conflict` banner.
- **Overlays (single-overlay rule):** Transition Reason `Dialog`, Triage & Assign `Dialog`, and Photo Lightbox `Dialog`.

## Flows and journeys

Detailed in [EXPERIENCE.md#key-flows](EXPERIENCE.md#key-flows):
1. Requester creates a request with staged photos on `/work-orders/new` (partial-upload retry preserves the created `WO-ID`).
2. Manager triages, assigns, verifies, rejects (with reason), or cancels (with reason).
3. Technician executes field work: one-tap **Start Work**, **Put On Hold** / **Resume**, checklist + notes gate before **Complete**.
4. Optimistic concurrency conflict (`409 Conflict`) reload banner preserves unsaved comment and completion note drafts.

## States and edge cases

Recorded in [EXPERIENCE.md#state-patterns](EXPERIENCE.md#state-patterns), covering cold load skeletons, role-specific empty queues, validation/API errors, `403` permission notices, partial upload retries, and `409 Conflict` draft preservation with keyframe storyboards.

## Component and visual deltas

Recorded in [EXPERIENCE.md#component-patterns](EXPERIENCE.md#component-patterns). Uses inherited `{colors.primary}`, `{colors.sla-risk-bg}`, `{colors.sla-breach-bg}`, `{colors.sla-track-bg}`, `{colors.hold-bg}`, and `{spacing.touch-min}` (`44px`) with no new system tokens.

## Microcopy and accessibility

Recorded in [EXPERIENCE.md#voice-and-microcopy](EXPERIENCE.md#voice-and-microcopy) and [EXPERIENCE.md#accessibility](EXPERIENCE.md#accessibility). Verb-first buttons, plain-English error copy paired with next steps, and `44px` mobile touch targets.

## Mockups and visual references

- [e02-interactive-screens.html](mockups/e02-interactive-screens.html) — Interactive desktop (`1280px`) and mobile (`390px`) prototype linked from [EXPERIENCE.md#mockups](EXPERIENCE.md#mockups).

## System impact and deferred

- **Parent `ux-system` impact:** None — all tokens, shell navigation, and single-overlay rules hold cleanly.
- **Deferred:** Admin `Category` management UI remains **seed-only** for the 10-day demo (per user decision); SLA clock math/UI (`E03`), PM schedule management (`E04`), and Dashboard/Notifications/Audit UI (`E05`) stay in their owning epics.

## Open questions

- None blocking E02.
