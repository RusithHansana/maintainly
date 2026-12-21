---
title: "Maintainly — System Experience Contract"
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "../../CMMS-lite PRD (Draft).md"
---

# Maintainly Experience Contract (`EXPERIENCE.md`)

> **Precedence:** `DESIGN.md` and `EXPERIENCE.md` win on any conflict with HTML previews or wireframes.

## Information architecture

Maintainly uses a **single adaptive shell** across all four roles (Requester, Manager/Dispatcher, Technician, Admin) with role-gated navigation items and landing routes:

| Role | Default landing route | Primary mobile bottom tabs / desktop sidebar items |
| --- | --- | --- |
| **Requester** | `/work-orders` (*My Requests*) | My Requests, New Request (`+`), Notifications |
| **Technician** | `/work-orders` (*My Jobs*) | My Jobs, Notifications |
| **Manager / Dispatcher** | `/dashboard` | Dashboard, Work Orders, Assets & Locations, Schedules, Notifications |
| **Admin** | `/dashboard` | Dashboard, Work Orders, Assets & Locations, Schedules, Admin (Users, SLA Policies, Business Hours, Audit Log) |

### Navigation & Responsive Breakpoints

- **Mobile (`< 768px`, primary):** Sticky top app bar (`56px`, page title + role/user menu + notification bell) + sticky bottom tab bar (`64px`, max 4–5 items). Secondary admin/audit sections live inside a "More" sheet on mobile.
- **Desktop (`>= 768px`):** Persistent `240px` left sidebar (`{colors.chrome-bar}`) + top utility bar (breadcrumbs + quick "+ New Request" button + notification bell).
- **Overlay stacking limit:** Maximum 1 active modal/sheet at a time (e.g., Work Order detail opens as a full route `/work-orders/[id]` or slide-over sheet; transition dialogs like *Put On Hold* or *Reject* open as a single focused Dialog).

## Component patterns

- **Responsive Work Order List:** On mobile (`< 768px`), work orders render as stacked `work-order-card` items showing monospace `WO-ID`, category, SLA pill, title, location breadcrumb, and up to 2 role-relevant action buttons. On desktop (`>= 768px`), the same dataset renders in a **TanStack Table** with status, priority, SLA status, and assignee filters.
- **Work Order Detail (`/work-orders/[id]`):** Dedicated route (never a modal) so mobile back navigation and deep links work cleanly. Displays header + SLA countdowns, location/asset context, role-gated transition bar, preventive checklist (when present), photo attachments, comments, and chronological status history.
- **Location & Asset Picker:** Cascading select (`Site -> Building -> Floor -> Room`) with optional asset lookup filtered to the selected location.

## State patterns

| State | Pattern |
| --- | --- |
| **Empty queues** | Plain-English message + primary role action (e.g., Requester: *"No requests yet."* + *Report an issue*; Technician: *"No open jobs assigned to you."*). |
| **Loading** | Stock shadcn/ui `Skeleton` matching card height on mobile or table row height on desktop. |
| **Optimistic lock (`409 Conflict`)** | Inline warning banner at the top of `/work-orders/[id]`: *"This work order was updated by someone else."* with a **Reload latest** button that preserves any unsaved comment or completion note draft. |
| **Attachment upload** | Inline progress indicator per photo; failed uploads show a **Retry** action without clearing form fields. |
| **Permission (`403`)** | Clean inline notice (*"You don't have access to this view."*) with a link back to the user's default landing route. |

## Interaction primitives

- **One-tap transitions:** *Start Work* (`Assigned -> In progress`) executes immediately with no confirmation dialog and stops the response SLA clock.
- **Mandatory-reason transitions:** *Put On Hold*, *Reject* (`Completed -> In progress`), and *Cancel* open a single focused shadcn/ui `Dialog` with a required reason textarea; submit stays disabled until non-empty.
- **Preventive checklist gate:** On preventive maintenance work orders, *Complete* stays disabled until all checklist items are checked and completion notes are entered.
- **Single-overlay rule:** Never stack a dialog over another dialog or sheet.

## Voice and microcopy

Operational, concise, and free of jargon:
- **Buttons:** Verb-first (`Start Work`, `Put On Hold`, `Verify & Close`, `Triage & Assign`).
- **SLA labels:** Combine state + time (`On Track · 2d`, `At Risk · 42m`, `Breached · -18m`, `On Hold · Paused`).
- **Errors:** State what happened and the next step (`"Hold reason is required."`, `"Could not upload photo. Try again."`).

## Accessibility floor

Basic human legibility for demo/portfolio scope: clear visual contrast between text and card surfaces, `44px` minimum touch targets on mobile action buttons, visible focus rings from stock shadcn/ui, and text labels on all SLA/status badges (never color-only indicators). Formal WCAG/ARIA compliance audits are out of scope for this 2-week build.

## Key flows

1. **Requester reports & tracks an issue (`FR-3`):** Log in -> tap **+ New Request** -> select Location (and optional Asset), enter title/description/photos -> submit (`New`, SLA clocks start) -> track status & comments in *My Requests* -> cancel with reason while `New` if needed, or view until `Verified`.
2. **Manager triages, assigns & verifies (`FR-3`, `FR-4`, `FR-8`):** Open **Dashboard & Triage** -> filter `New` requests -> open `/work-orders/[id]` -> set Priority + active Technician -> **Assign** (`Assigned`) -> monitor SLA badges on Dashboard -> when `Completed`, **Verify & Close** (`Verified`) or **Reject** with reason (reopens to `In progress`, resumes resolution clock).
3. **Technician executes field work (`FR-3`, `FR-4`, `FR-5`):** Open **My Jobs** -> tap **Start Work** (stops response clock) -> if blocked, tap **Put On Hold** + enter reason (pauses resolution clock) -> **Resume** -> complete PM checklist items if present, upload after-photos, add completion notes -> **Complete** (stops resolution clock).
4. **Admin configures assets, SLA & PM schedules (`FR-2`, `FR-4`, `FR-5`, `FR-7`):** Build `Site -> Building -> Floor -> Room` hierarchy -> attach active Assets -> configure Business-Hours calendar & per-priority SLA policies -> define time-based PM schedules with checklist templates.
