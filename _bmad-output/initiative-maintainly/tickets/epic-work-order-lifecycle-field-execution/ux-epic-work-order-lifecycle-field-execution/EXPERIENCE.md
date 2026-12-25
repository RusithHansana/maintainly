---
title: "Work Order Lifecycle & Field Execution — Experience Contract"
status: draft
created: "2026-12-25"
updated: "2026-12-25"
sources:
  - "../epic-work-order-lifecycle-field-execution.md"
  - "../arch-epic-work-order-lifecycle-field-execution/contract.yaml"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../ux-system-maintainly/DESIGN.md"
  - "../../../../ux-system-maintainly/EXPERIENCE.md"
---

# Work Order Lifecycle & Field Execution — Experience Contract (`EXPERIENCE.md`)

> **Precedence:** Inherited `DESIGN.md` and this `EXPERIENCE.md` win on any conflict with HTML previews or wireframes.

## Screens and IA

| Surface | Route / Type | Reached from | Purpose | Covers |
| --- | --- | --- | --- | --- |
| **Work Orders Queue** | `/work-orders` (dedicated route) | Default landing for `REQUESTER` (*My Requests*) & `TECHNICIAN` (*My Jobs*); sidebar for `MANAGER` / `ADMIN` | Role-scoped list rendered as stacked `work-order-card` items on mobile (`< 768px`) and TanStack Table on desktop (`>= 768px`), with search and status/priority/SLA/assignee filters | `CAP-3`, `OKR-2` |
| **New Request** | `/work-orders/new` (dedicated mobile-friendly route) | `+ New Request` top-bar / sidebar / mobile bottom tab (`+`) | Create a work order with cascading `Site -> Building -> Floor -> Room` picker, optional active asset lookup, seeded `Category`, title/description, and staged photo attachments uploaded immediately after creation | `CAP-3`, `OKR-2` |
| **Work Order Detail** | `/work-orders/[id]` (dedicated route, never a modal) | Clicking any card or table row, or post-create redirect | Header with SLA countdowns, role-gated transition bar, interactive checklist, photo gallery + upload/retry, comments thread, immutable status history, and inline `409 Conflict` banner | `CAP-3`, `INV-5`, `INV-6`, `INV-8` |
| **Transition Reason Dialog** | Single focused `Dialog` over `/work-orders/[id]` | *Put On Hold*, *Reject*, *Cancel* | Collect required non-empty reason text before submitting the transition | `CAP-3`, `INV-5` |
| **Triage & Assign Dialog** | Single focused `Dialog` over `/work-orders/[id]` | *Triage & Assign* / *Reassign* (`MANAGER`, `ADMIN`) | Set priority (`LOW` / `NORMAL` / `HIGH` / `URGENT`) and assign an active `TECHNICIAN` | `CAP-3` |
| **Photo Lightbox** | Single focused `Dialog` over `/work-orders/[id]` | Clicking an uploaded photo thumbnail | Full-size preview of S3-proxied attachment bytes (`GET /work-orders/{id}/attachments/{attachmentId}`) | `CAP-3` |

**Non-UI scope:** After-commit domain events consumed by `E03` and `E05`, `dependency-cruiser` purity checks (`INV-1`), `Clock` port usage (`INV-2`), and SeaweedFS/Garage `FileStorage` adapter configuration are backend/infrastructure deliverables covered in `arch-epic-work-order-lifecycle-field-execution`.

## Key Flows

1. **Requester creates a request with photos (`CAP-3`, `UJ-1`):**
   1. Maya (*Requester*) taps **+ New Request** (`+` in mobile bottom bar or top utility bar) to open `/work-orders/new`.
   2. Selects `Site -> Building -> Floor -> Room`; optionally picks an active asset (retired assets are visible as disabled and blocked).
   3. Picks a seeded `Category`, enters Title + Description, and attaches 1–10 photos (JPEG/PNG/WebP, max 10 MB each).
   4. Taps **Create Request**. `POST /work-orders` creates the ticket in `NEW`, then each staged photo uploads to `POST /work-orders/{id}/attachments`.
   5. **Climax:** On full upload success, the app redirects to `/work-orders/[id]` with the created `WO-ID` and SLA badges.
   6. **Recovery branch:** If any photo fails to upload, the work order stays created (never rolled back or duplicated) and an inline error message offers per-photo **Retry** or a link to open `/work-orders/[id]`.

2. **Manager triages, assigns, verifies, or rejects (`CAP-3`, `UJ-2`):**
   1. Jordan (*Manager*) opens `/work-orders`, filters by `NEW`, and selects a work order to open `/work-orders/[id]`.
   2. Opens **Triage & Assign** `Dialog`, sets Priority and an active Technician, and confirms (`NEW -> ASSIGNED`).
   3. When the work order reaches `COMPLETED`, Jordan either clicks **Verify & Close** (`COMPLETED -> VERIFIED`, terminal) or clicks **Reject**, enters a required reason in the `Dialog`, and submits (`COMPLETED -> IN_PROGRESS`).
   4. At any non-terminal state, Jordan can **Cancel** with a required reason (never hard-deleted, `INV-5`).

3. **Technician executes field work on mobile (`CAP-3`, `UJ-3`):**
   1. Sam (*Technician*) opens *My Jobs* (`/work-orders`) on mobile (`< 768px`).
   2. Taps **Start Work** directly on the `work-order-card` (or inside `/work-orders/[id]`) — one tap, no confirmation dialog (`ASSIGNED -> IN_PROGRESS`, stops response SLA clock).
   3. If blocked, taps **Put On Hold**, enters a required reason (`IN_PROGRESS -> ON_HOLD`, pauses resolution clock), and later taps **Resume Work** (`ON_HOLD -> IN_PROGRESS`).
   4. Checks off all required checklist items (`PATCH /work-orders/{id}/checklist/{itemId}`), uploads after-photos, enters completion notes, and taps **Complete** (disabled until all required checklist items are checked and completion notes are non-empty).

4. **Optimistic concurrency conflict recovery (`INV-6`):**
   1. Two actors open the same `/work-orders/[id]` at `version: 4`.
   2. The second actor submits a transition while drafting a comment or completion note and receives HTTP `409 Conflict` (`VERSION_CONFLICT`).
   3. The top inline warning banner appears: *"This work order was updated by someone else."* with **Reload latest**.
   4. Clicking **Reload latest** refreshes server fields and bumps `version` while preserving unsaved comment and completion note drafts in local state.

## State Patterns

| Surface | Cold Load / Loading | Empty State | Validation / API Error | Permission (`403`) | Stale / Offline / Retry |
| --- | --- | --- | --- | --- | --- |
| `/work-orders` | `Skeleton` matching `work-order-card` height (mobile) or table row height (desktop) | Requester: *"No requests yet."* + **Report an issue**; Technician: *"No open jobs assigned to you."* | Inline retry banner with **Try again** preserving active filters | `403` inline notice with link back to default landing route | TanStack Query refetch on focus; preserves scroll/filter state |
| `/work-orders/new` | Disabled submit button + *"Creating & uploading…"* label | Blank form with cascading picker placeholders | Inline field errors (missing title, unsupported MIME, > 10 MB); `ASSET_RETIRED` (`409`) highlights asset picker | `TECHNICIAN` sees `403` notice (*"You don't have access to create requests."*) + **Back to My Jobs** | Partial upload failure keeps created `WO-ID` and shows per-photo **Retry** without clearing form |
| `/work-orders/[id]` | `Skeleton` header + card blocks matching detail grid | *"No comments yet."* / *"No photos attached."* / *"No checklist items."* | Inline toast + field error; `CHECKLIST_INCOMPLETE` (`409`) scrolls to Checklist card | Outside actor scope shows `403` notice + link to role landing route | Inline `409 Conflict` banner with **Reload latest** preserving comment & completion note drafts; failed photos show **Retry** |
| Transition `Dialog` | Confirm button disabled while pending | Empty reason textarea with placeholder | Submit button stays disabled until trimmed reason is non-empty | Closes on `403` with toast | Single-overlay rule enforced; never clears typed reason on failed POST |

### Keyframe Storyboards

- **Create Request with Photos (`/work-orders/new`):** `K0 Default` (cascading location picker + staged thumbnails) -> `K1 Submitting` (`POST /work-orders` disabled button -> per-photo progress bars) -> `K2a Success` (redirect to `/work-orders/[id]`) OR `K2b Partial Upload Error` (created `WO-ID` preserved, failed tile shows red `Retry` button).
- **Optimistic Lock Recovery (`/work-orders/[id]`):** `K0 Editing` (Technician drafting completion note, `v4`) -> `K1 Conflict` (`409` returns, amber banner appears at top, local textarea draft intact) -> `K2 Reloaded` (server status/version updated to `v5`, draft note still intact for review/resubmit).

## Component Patterns

- **Responsive Work Order List:** Single dataset rendered as stacked `work-order-card` items on `< 768px` (monospace `WO-ID` + category, SLA pill, title, location breadcrumb, status pill, up to 2 role action buttons) and compact TanStack Table on `>= 768px`.
- **Cascading Location & Asset Picker:** `Site -> Building -> Floor -> Room` selects reset child selections when a parent changes. Optional `Asset` select filters strictly to the selected location and renders `RETIRED` assets as `disabled`.
- **Role-Gated Action Bar:** Renders only legal transitions for the current actor role and `WorkOrder` status. *Start Work* executes in one tap; *Put On Hold*, *Reject*, and *Cancel* open one focused `Dialog` with a required reason; *Complete* stays disabled until all required checklist items are done and completion notes are entered.
- **Photo Attachment Grid & Staging:** Supports JPEG, PNG, and WebP up to 10 MB per file and 10 files per work order. Shows thumbnail preview (or failed error tile with **Retry**) and enforces single-overlay lightbox preview.
- **Single-Overlay Rule:** At most one `Dialog` (Transition Reason, Triage & Assign, or Photo Lightbox) is open at a time.

## Voice and Microcopy

- **Buttons:** Verb-first (`Create Request`, `Start Work`, `Put On Hold`, `Resume Work`, `Complete`, `Triage & Assign`, `Verify & Close`, `Reject`, `Cancel Request`, `Reload latest`).
- **SLA labels:** Inherited format combining state + time (`On Track · 2d`, `At Risk · 42m`, `Breached · -18m`, `On Hold · Paused`).
- **Empty & error copy:**
  - *Do:* *"This work order was updated by someone else. Reload to get the latest version. Your unsaved comment and completion note drafts will be kept."*
  - *Do:* *"Hold reason is required."* / *"Retired assets cannot receive new work orders."*
  - *Don't:* Raw error codes (`VERSION_CONFLICT`, `ASSET_RETIRED`) without plain-English explanation, or clearing drafts on error.

## Accessibility

Inherits parent `EXPERIENCE.md` floor: clear visual contrast, `44px` minimum touch targets on mobile action buttons/inputs/checkbox rows, visible stock shadcn/ui focus rings, and text labels on every SLA and status pill (never color-only dots). Formal WCAG/ARIA audit remains out of scope for the 10-day demo.

## Mockups

- [e02-interactive-screens.html](mockups/e02-interactive-screens.html) — Interactive desktop (`1280px`) and mobile (`390px`) prototype covering `/work-orders` (Manager/Technician/Requester), `/work-orders/new` (cascading picker + staged photos + partial upload retry), `/work-orders/[id]` (live transitions, checklist gate, reason dialogs, `409 Conflict` banner preserving drafts, photo lightbox, comments, status history), and Empty/Loading/`403` states.
