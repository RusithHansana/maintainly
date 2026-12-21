---
title: "Maintainly — System UX Design"
template: ux-system
label: "System UX Design"
version: 1.0.0
category: ux-product
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "../../CMMS-lite PRD (Draft).md"
companions:
  - DESIGN.md
  - EXPERIENCE.md
---

# Maintainly — System UX Design

## Table of Contents
- [Design brief and foundation](#design-brief-and-foundation)
- [Visual identity and tokens](#visual-identity-and-tokens)
- [Information architecture](#information-architecture)
- [Component and state patterns](#component-and-state-patterns)
- [Interaction and accessibility](#interaction-and-accessibility)
- [Key system flows](#key-system-flows)
- [Artifacts and handoffs](#artifacts-and-handoffs)

## Design brief and foundation
- **Source:** [CMMS-lite PRD (Draft).md](../../CMMS-lite%20PRD%20(Draft).md) (v0.6)
- **Companions:** [DESIGN.md](./DESIGN.md) (visual tokens) and [EXPERIENCE.md](./EXPERIENCE.md) (IA, component/state patterns, flows)
- **Form-factor:** Mobile-first web application (`apps/web`, Next.js App Router), scaling up to desktop layouts for Manager/Dispatcher tables and dashboards.
- **UI system:** Component-library delta over **Tailwind CSS + shadcn/ui**, with **TanStack Table** and **Recharts** (per PRD §5.3).
- **Aesthetic posture:** Clean industrial theme.
- **Accessibility posture:** Basic human legibility for demo/portfolio scope (no formal WCAG/ARIA compliance ceremony).
- **Tooling:** Markdown contracts + live HTML/SVG previews (no external Figma/Stitch handoffs).

## Visual identity and tokens
- **Direction:** **Graphite & Signal Teal** — captured in [DESIGN.md](./DESIGN.md).
- **Palette:** Charcoal chrome (`{colors.chrome-bar}` `#18181B`), zinc canvas (`{colors.canvas}` `#F4F4F5`), white cards (`{colors.surface-card}` `#FFFFFF`), Signal Teal primary actions (`{colors.primary}` `#0D9488`). Amber and red are reserved strictly for SLA *At Risk* and *Breached* states.
- **Typography & Shapes:** Inter / system sans with `ui-monospace` (`tabular-nums`) for IDs and SLA countdowns; `8px` card radius, `6px` button/input radius, `44px` mobile touch target minimum.

## Information architecture
- **Shell:** Single mobile-first adaptive shell (bottom tab bar `< 768px` → `240px` left sidebar `>= 768px`) documented in [EXPERIENCE.md#information-architecture](./EXPERIENCE.md#information-architecture).
- **Role-based landing views:** Requester → *My Requests*; Technician → *My Jobs*; Manager/Admin → *Dashboard & Triage Queue*.
- **Overlay limit:** Max 1 active modal/sheet; Work Order details use a dedicated route (`/work-orders/[id]`) so mobile deep-links and back navigation stay predictable.

## Component and state patterns
- **Responsive Work Order List & Detail:** Mobile `work-order-card` stack (`< 768px`) -> desktop **TanStack Table** (`>= 768px`), with dedicated `/work-orders/[id]` detail routes. See [EXPERIENCE.md#component-patterns](./EXPERIENCE.md#component-patterns).
- **Edge & Concurrency States:** Plain-English empty states with role CTAs, shadcn `Skeleton` loaders, inline `409 Conflict` reload banner preserving unsaved drafts, per-photo upload retry, and `403` guard fallback. See [EXPERIENCE.md#state-patterns](./EXPERIENCE.md#state-patterns).

## Interaction and accessibility
- **Transition Friction:** One-tap *Start Work* (no modal); focused `Dialog` with required reason for *Put On Hold*, *Reject*, and *Cancel*; PM checklist completion gate before *Complete*. See [EXPERIENCE.md#interaction-primitives](./EXPERIENCE.md#interaction-primitives).
- **Voice & Accessibility:** Operational, verb-first microcopy ([EXPERIENCE.md#voice-and-microcopy](./EXPERIENCE.md#voice-and-microcopy)) and basic demo legibility with `44px` mobile touch targets ([EXPERIENCE.md#accessibility-floor](./EXPERIENCE.md#accessibility-floor)).

## Key system flows
Four end-to-end role journeys mapped in [EXPERIENCE.md#key-flows](./EXPERIENCE.md#key-flows):
1. Requester reports & tracks an issue (`FR-3`).
2. Manager triages, assigns & verifies (`FR-3`, `FR-4`, `FR-8`).
3. Technician executes field work, holds & checklists (`FR-3`, `FR-4`, `FR-5`).
4. Admin configures locations, assets, SLA policies & PM schedules (`FR-2`, `FR-4`, `FR-5`, `FR-7`).

## Artifacts and handoffs
- **Interactive HTML Mockup:** [mockups/maintainly-preview.html](./mockups/maintainly-preview.html) (Mobile Technician *My Jobs* + Hold dialog & Desktop Manager *Dashboard & Triage*).
- **Theme Exploration:** [.working/theme-options.html](./.working/theme-options.html)
- *Precedence:* [DESIGN.md](./DESIGN.md) and [EXPERIENCE.md](./EXPERIENCE.md) win on any conflict with HTML previews.
