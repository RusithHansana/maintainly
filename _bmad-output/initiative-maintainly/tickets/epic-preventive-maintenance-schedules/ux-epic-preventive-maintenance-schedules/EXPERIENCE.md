---
title: "Preventive Maintenance Schedules — Experience Contract"
status: final
created: "2026-12-28"
updated: "2026-12-28"
sources:
  - "../epic-preventive-maintenance-schedules.md"
  - "../arch-epic-preventive-maintenance-schedules/arch-epic-preventive-maintenance-schedules.md"
  - "../../../../prd-maintainly/prd-maintainly.md"
  - "../../../../ux-system-maintainly/DESIGN.md"
  - "../../../../ux-system-maintainly/EXPERIENCE.md"
---

# Preventive Maintenance Schedules — Experience Contract (`EXPERIENCE.md`)

> **Precedence:** `DESIGN.md` and `EXPERIENCE.md` win on any conflict with HTML previews or wireframes. Inherits tokens read-only from [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md) (`Graphite & Signal Teal`).

## Screens and IA

| Surface | Reached from | Purpose | Covers |
| --- | --- | --- | --- |
| **`/admin/schedules`** (List & toolbar) | Sidebar `Schedules` (`ADMIN`, `MANAGER`) | Filterable list of `MaintenanceSchedule` rules (table on desktop, cards on mobile), summary stats, and Admin **Generate due now** trigger | `CAP-5`, `INV-9`, `AD-11` |
| **Create / Edit Schedule Side Sheet** | `+ New schedule` or row **Edit** / **View** on `/admin/schedules` | Slide-over `Sheet` for asset, title, priority, cadence (`DAY`/`MONTH`), lead time, next due date, checklist template editor, and active toggle | `CAP-5`, `E01` retired-asset rule |
| **Preventive badge on `/work-orders`** | Default queue cards / table rows | Small **Preventive** pill plus `X/Y req done` counter on `source = PREVENTIVE` work orders | `CAP-5`, `OKR-2` |
| **Preventive Checklist Card on `/work-orders/[id]`** | Work order detail route | Displays **Preventive** pill, scheduled date, source schedule label (link to `/admin/schedules` for `ADMIN`/`MANAGER`), checklist progress bar, and **Complete** gate | `CAP-5`, `OKR-2` |
| **Non-UI: Nightly PM generation worker** | BullMQ `PmGenerationProcessor` (`01:00` business-zone check) | Generates at most one `WorkOrder` per `(scheduleId, scheduledFor)` with `SlaSnapshot` and `ChecklistItem[]` | `INV-7`, `INV-9`, `AD-10` |

*Mockup references:* [schedules-desktop-and-sheet.html](mockups/schedules-desktop-and-sheet.html), [preventive-work-order-checklist.html](mockups/preventive-work-order-checklist.html).

## Key flows

1. **Admin creates a recurring PM schedule (`CAP-5`, `AD-11`):**
   1. Admin opens `/admin/schedules` and selects **+ New schedule**.
   2. The Create side `Sheet` opens. Retired assets appear disabled with `(Retired — unavailable)`.
   3. Admin picks an active asset, enters title, priority, interval (`Every N Days/Months`), lead time, and next due date.
   4. Admin adds checklist template items and marks required steps.
   5. Admin selects **Save schedule**. The `Sheet` closes and the new schedule appears as `Active`.
2. **Admin triggers manual idempotent generation (`INV-9`, `AD-10`):**
   1. Admin selects **Generate due now** on `/admin/schedules`.
   2. The button shows a spinner while `POST /api/maintenance/schedules/run` executes.
   3. An inline Signal Teal summary banner reports `Created X · Skipped Y existing · Skipped Z retired · E errors`.
   4. Selecting **Generate due now** a second time for the same date shows `Created 0 · Skipped X existing`.
3. **Admin pauses or handles a retired-asset schedule (`E01` rule):**
   1. If an attached asset becomes `RETIRED` after schedule creation, the row shows a **Retired asset** amber pill.
   2. Admin opens the Edit side `Sheet`, sees the retired-asset warning, and toggles **Schedule active** off (soft deactivation preserves history).
4. **Technician executes a preventive work order (`OKR-2`):**
   1. Technician sees the **Preventive** pill and `1/3 req done` count on `/work-orders`.
   2. Technician opens `/work-orders/[id]`, taps **Start Work**, and checks off each checklist item.
   3. While any required item remains unchecked, **Complete** stays disabled with a plain remaining count.
   4. When all required items are checked and completion notes are entered, **Complete** enables in `{colors.primary}`.
5. **Manager reviews schedules read-only (`AD-11`):**
   1. Manager opens `/admin/schedules`, filters schedules, and opens the **View details** side `Sheet`.
   2. `+ New schedule`, **Generate due now**, and **Save schedule** are hidden; form controls render disabled.

## State patterns

| State | Surface | Behavior |
| --- | --- | --- |
| **Loading** | `/admin/schedules` | Render shadcn/ui `Skeleton` rows matching desktop table or mobile card height. |
| **Empty** | `/admin/schedules` | Show `"No maintenance schedules yet."` with **+ New schedule** for `ADMIN`, or plain Admin guidance for `MANAGER`. |
| **Validation error** | Create / Edit `Sheet` | Show inline field errors under invalid inputs. Keep the `Sheet` open and preserve all entered fields. |
| **Retired asset (`409 ASSET_RETIRED`)** | Create `Sheet` / Row | Disable retired assets in the picker; if API returns `409`, display inline amber alert inside the `Sheet`. Existing schedules with a later-retired asset display a **Retired asset** badge. |
| **Checklist incomplete (`409 CHECKLIST_INCOMPLETE`)** | `/work-orders/[id]` | Keep **Complete** disabled while required items are unchecked. If a stale client hits `409`, display inline amber alert above the checklist and scroll it into view. |
| **Generate run result** | `/admin/schedules` | Display dismissible inline summary banner (`{colors.sla-track-bg}`) showing created, skipped existing, skipped retired, and error counts. |
| **Permission (`403`)** | `/admin/schedules` | Hide `Schedules` from `REQUESTER` and `TECHNICIAN` nav. Direct navigation renders `ForbiddenNotice` with a link back to the user's landing route. |
| **Offline / network error** | All surfaces | Show inline error alert with **Retry** without clearing unsaved form drafts. |

### Keyframe storyboard: Checklist Gate (`/work-orders/[id]`)

- **K0 — Default (incomplete):** `1/3 required done` progress bar; **Complete** disabled; hint states `"2 required checklist items remaining before Complete."`
- **K1 — Toggling:** Checked item strikes through and dims to `{colors.text-secondary}`; progress bar updates immediately on server confirmation (optimistic toggle disabled only for the in-flight item).
- **K2 — Ready:** `3/3 required done`; **Complete** activates in `{colors.primary}` (`{colors.primary-hover}` on hover).
- **K3 — Stale conflict (`409`):** Inline amber alert appears above checklist without wiping completion notes draft.

## Component patterns

- **Side `Sheet` editor:** Uses stock shadcn/ui `Sheet` (`max-w-[500px]` on desktop, full width on mobile). Matches `assets-workspace.tsx` interaction style. Enforces single-overlay rule.
- **Preventive pill:** Compact `{rounded.full}` pill using `{colors.sla-track-bg}`, `{colors.sla-track-text}`, and `{colors.sla-track-border}` with label **`Preventive`**. Never uses amber or red (reserved for SLA urgency).
- **Lead-time helper:** Live helper text beneath `leadTimeDays` computes the next generation date (`YYYY-MM-DD`) from `nextDueDate - leadTimeDays`.
- **Checklist template editor:** Ordered list inside the `Sheet` with step index (`{typography.mono}`), text input (`1–200` chars), **Req** checkbox (default `true`), and remove button (`✕`).

## Microcopy and accessibility

### Copy Do / Don't

| Context | Do | Don't |
| --- | --- | --- |
| Primary action | `+ New schedule` | `Add PM entity` |
| Manual trigger | `Generate due now` | `Invoke BullMQ tick` |
| Empty state | `No maintenance schedules yet.` | `0 records found in table` |
| Retired asset option | `Boiler-03 · East Wing (Retired — unavailable)` | `Boiler-03 [disabled]` |
| Run result | `Created 2 work orders · Skipped 1 existing · 0 errors.` | `Job succeeded (HTTP 200)` |
| Checklist gate | `2 required checklist items remaining before Complete.` | `CHECKLIST_INCOMPLETE` |

### Accessibility floor

- Inherit parent floor: `44px` minimum touch targets on mobile buttons and checklist rows, stock shadcn/ui focus rings, and text labels on every pill (**Active**, **Paused**, **Preventive**, **Retired asset**).
- Side `Sheet` traps focus and closes on `Escape`.

## Open questions

None. All Epic 4 UX decisions are aligned with the user and `arch-epic-preventive-maintenance-schedules.md`.
