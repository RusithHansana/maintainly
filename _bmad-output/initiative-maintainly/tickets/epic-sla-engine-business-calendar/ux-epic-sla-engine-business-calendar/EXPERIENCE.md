---
title: "SLA Engine & Business Calendar — Epic Experience Contract"
status: final
created: "2026-12-27"
updated: "2026-12-27"
sources:
  - "../epic-sla-engine-business-calendar.md"
  - "../arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md"
  - "../../../../ux-system-maintainly/DESIGN.md"
  - "../../../../ux-system-maintainly/EXPERIENCE.md"
---

# SLA Engine & Business Calendar — Experience Contract (`EXPERIENCE.md`)

> **Precedence:** Parent [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md), [EXPERIENCE.md](../../../../ux-system-maintainly/EXPERIENCE.md), and [arch-epic-sla-engine-business-calendar.md](../arch-epic-sla-engine-business-calendar/arch-epic-sla-engine-business-calendar.md) win on any conflict with HTML mockups.

## Information architecture

This epic adds one route (`/admin/sla`) and updates two existing surfaces (`/work-orders` and `/work-orders/[id]`). It inherits all visual tokens (`{colors.*}`, `{typography.*}`, `{spacing.*}`, `{rounded.*}`) from parent [DESIGN.md](../../../../ux-system-maintainly/DESIGN.md).

| Surface | Route | Role access | Primary job |
| --- | --- | --- | --- |
| **SLA Policies & Business Hours** | `/admin/sla` | `ADMIN`: read + edit; `MANAGER`: read-only; `REQUESTER` / `TECHNICIAN`: `403 ForbiddenNotice` | Configure singleton `BusinessCalendarSetting` and per-priority `SlaPolicy` targets (`CAP-4`, `INV-7`) |
| **Work Order Queue & Cards** | `/work-orders` | All roles (existing scope) | Display one compact server-computed `SlaPill` per row/card (`AD-17`) |
| **Work Order Detail — SLA Card** | `/work-orders/[id]` | All roles (existing scope) | Display both response and resolution clocks, calendar mode, paused minutes, and locked-at-creation context (`AD-16`, `AD-17`) |

### Navigation delta (`apps/web/src/components/shell/app-shell.tsx`)

- Add **SLA Policies** (`/admin/sla`, clock icon) to desktop sidebar and mobile bottom nav for `ADMIN` and `MANAGER`.
- Move the strict `Role.ADMIN` check out of [admin/layout.tsx](../../../../../apps/web/src/app/(app)/admin/layout.tsx) onto `/admin/users` so `MANAGER` users can view `/admin/sla` in read-only mode (`GET /sla/policies` and `GET /sla/calendar` permit `ADMIN` and `MANAGER`).
- **Mobile bottom bar cap:** With `SLA Policies` added, `ADMIN` has 5 items (`Dashboard`, `Work orders`, `Assets`, `Users`, `SLA`); keep labels concise (`SLA`). When `E04`/`E05` add `Schedules` and `Notifications`, overflow secondary admin items into a `"More"` sheet.

### Non-UI epic requirements

- Pure-domain `BusinessCalendar` math (`INV-1`, `INV-2`), async `SlaClockPort` (`AD-18`), and 1-minute BullMQ flag-claim alert monitor (`AD-19`) run in `apps/api`.
- Alert inbox and Mailpit email delivery belong to `E05` (`epic-operations-dashboard-notifications-audit`).

Interactive reference: [sla-epic-mockup.html](./mockups/sla-epic-mockup.html).

## Component patterns

### 1. Business-Hours Calendar card (`/admin/sla`)

- Single card above the policy table using `{colors.surface-card}`, `1px` `{colors.border-default}`, `{rounded.lg}`.
- **Working days:** 7 compact toggle buttons (`Mon` through `Sun`), minimum `{spacing.touch-min}` (`44px`) height on mobile. At least 1 day must stay selected.
- **Hours:** Native time inputs (`Start time` and `End time`, mapped to `startMinute` `0–1439` and `endMinute` `1–1440`).
- **Time zone:** Searchable select or standard IANA timezone dropdown (e.g., `UTC`, `America/New_York`, `Europe/London`, `Asia/Colombo`, `Asia/Singapore`) validated server-side via Luxon.
- **Live schedule summary:** One crisp monospace line inside the card header (e.g., `Mon–Fri · 08:00–17:00 UTC · 9h/day`).
- **Action:** Primary button `Save Calendar` (enabled only when dirty and valid; hidden or disabled in `MANAGER` read-only mode).

### 2. Per-Priority SLA Policies table (`/admin/sla`)

- Desktop (`>= 768px`): Compact table ordered `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` with columns: `Priority`, `Response target (min)`, `Resolution target (min)`, `Calendar`, `At-risk threshold (%)`, `Save`.
- Mobile (`< 768px`): Stacked card per priority with the same fields and a full-width `44px` `Save` button.
- `Calendar` uses stock shadcn/ui `Select` with two options: `Business Hours` (`BUSINESS_HOURS`) and `24×7 Always On` (`ALWAYS_ON`).
- Inline snapshot-isolation notice directly above the table: *"Changes apply only to new work orders. Existing work orders keep the SLA targets they were created with."* (`INV-7`).

### 3. Compact `SlaPill` (`apps/web/src/components/work-orders/badges.tsx`)

- **Single badge rule:** Keep **one** compact pill badge on `/work-orders` table rows, mobile cards, and the `/work-orders/[id]` header.
- **Source of truth:** Read `sla.status`, `sla.responseStatus`, and `sla.remainingWorkingMinutes` from the API (`AD-17`). Do not compute business-hours urgency from browser wall-clock time.
- **Priority order for the single badge:**
  1. If `workOrder.status === 'ON_HOLD'` -> `On Hold · Paused` (`{colors.hold-bg}`).
  2. If `workOrder.status === 'CANCELLED'` -> `Cancelled` (`{colors.hold-bg}`).
  3. If `workOrder.status` is `COMPLETED` or `VERIFIED` -> `Met` (`{colors.sla-track-bg}`) when `sla.status === 'MET'`, or `Breached` (`{colors.sla-breach-bg}`) when resolved after `resolutionDueAt`.
  4. If `workOrder.status` is `NEW` or `ASSIGNED` and `responseStatus` is `BREACHED` or `AT_RISK` while `status` is less urgent -> show `Response · Breached` or `Response · At Risk`.
  5. Otherwise show resolution `status` paired with `remainingWorkingMinutes` (e.g., `On Track · 3h 20m`, `At Risk · 42m`, `Breached · -18m`).

### 4. SLA Snapshot & Clocks card (`/work-orders/[id]`)

- Replaces the 2-line `SLA Due Dates` block inside the right-hand metadata card.
- **Header row:** Title `SLA Clocks` + calendar mode chip (`Business Hours` or `24×7`) + subtle `Locked at creation` label.
- **Two clock rows (stacked cleanly):**
  - **Response:** Status pill (`On Track` / `At Risk` / `Breached` / `Met`), target (`{typography.mono}` e.g. `1h`), due timestamp, and `Responded <time>` when `respondedAt` is set.
  - **Resolution:** Status pill (`On Track` / `At Risk` / `Breached` / `On Hold` / `Met` / `Cancelled`), target (e.g. `4h`), due timestamp, remaining working time, and `Resolved <time>` when `resolvedAt` is set.
- **Paused time row (conditional):** Show only when `pausedWorkingMinutes > 0` or `status === 'ON_HOLD'`: e.g., `Paused time excluded: 1h 15m`.
- **Alert status row (conditional):** Show subtle muted metadata when `responseAtRiskNotifiedAt`, `responseBreachedNotifiedAt`, `resolutionAtRiskNotifiedAt`, or `resolutionBreachedNotifiedAt` is set (e.g., `At-risk alert sent · 14:02`).

### 5. Triage priority helper (`/work-orders/[id]`)

- In the Assign / Triage priority field, render one muted helper line underneath the select: *"Changing priority does not reset SLA targets."* (`AD-16`).

## State patterns

| Surface / State | Behavior |
| --- | --- |
| **`/admin/sla` — Cold load** | Render stock shadcn/ui `Skeleton` matching the calendar card and 4 priority rows. |
| **`/admin/sla` — Manager read-only** | Render subtle info banner (*"Read-only view. Only Admins can edit SLA policies and business hours."*). Disable all inputs and hide `Save` buttons. |
| **`/admin/sla` — `403` (`Requester` / `Technician`)** | Render existing [ForbiddenNotice](../../../../../apps/web/src/components/shell/forbidden-notice.tsx) with link back to `/work-orders`. |
| **`/admin/sla` — Validation error** | Keep user edits in place. Highlight invalid field and show inline message (`"Resolution target must be at least the response target."`, `"End time must be after start time."`, `"Select at least one working day."`, `"Enter a valid IANA timezone."`). Disable `Save` until valid. |
| **`/admin/sla` — Save failure / offline** | Show inline error toast or card banner (`"Could not save changes. Check your connection and try again."`). Keep unsaved edits in place for one-click retry. |
| **`/admin/sla` — Empty / missing seed row** | If `GET /sla/calendar` or `GET /sla/policies` returns empty/404, show plain-English error (*"SLA configuration is not initialized yet. Contact an Admin or run the database seed."*) with a `Retry` button. |
| **`/work-orders` — Stale / legacy snapshot** | If server-computed `status` is absent during rollout transition, fall back to neutral `Pending` pill rather than guessing business hours client-side. |
| **`/work-orders/[id]` — `ON_HOLD`** | Show `On Hold · Paused` on header badge and Resolution row; preserve Response row state (`Met` if already started, otherwise active). |
| **`/work-orders/[id]` — Rejected & resumed** | When Manager rejects a `Completed` order, Resolution clock returns to active state and `Paused time excluded` includes the `Completed` wait time. |

### Keyframe storyboard — `/admin/sla` Save Policy

- **K0 Default:** Clean row showing saved values (`HIGH · 240m / 1440m · Business Hours · 80%`). `Save` button is muted/disabled.
- **K1 Dirty & Valid:** Admin changes `Resolution` to `1200`. Row displays subtle teal left indicator; `Save` activates (`{colors.primary}`).
- **K2 Saving:** `Save` shows spinner + `Saving...` and inputs lock briefly.
- **K3 Saved / Error:**
  - *Success:* Inline check + toast `"High priority SLA saved. Applies to new work orders."`; dirty state clears.
  - *Error:* Inline red message below row; inputs stay editable with the user's draft intact.

### Keyframe storyboard — `/work-orders/[id]` Hold & Resume

- **K0 Active:** Header `On Track · 2h 10m`; Response `Met`; Resolution `On Track · 2h 10m`.
- **K1 Put On Hold:** Manager/Tech confirms Hold dialog -> header flips to `On Hold · Paused`; Resolution flips to `On Hold · Paused`; paused row appears.
- **K2 Resume:** Tech clicks `Resume` -> server shifts `resolutionDueAt` by working minutes paused -> Resolution returns to `On Track` with updated due time and `Paused time excluded: <delta>`.

## Voice and microcopy

Operational, concise, and concrete:

| Context | Do | Don't |
| --- | --- | --- |
| Snapshot notice | *"Changes apply only to new work orders. Existing work orders keep the SLA targets they were created with."* | *"INV-7 snapshot isolation enforced on WorkOrder creation."* |
| Triage helper | *"Changing priority does not reset SLA targets."* | *"Priority updates do not re-snapshot SlaPolicy."* |
| Read-only Manager | *"Read-only view. Only Admins can edit SLA policies and business hours."* | *"Insufficient permissions (403 PUT)."* |
| Completed within target | `Met` | `SLA Closed` |
| Completed after target | `Breached · Late` (detail) / `Breached` (compact pill) | `SLA Closed` |
| Validation (`resolution < response`) | *"Resolution target must be at least the response target."* | *"Invalid input."* |
| Validation (`end <= start`) | *"End time must be after start time."* | *"Range error."* |
| Save success | *"High priority SLA saved. Applies to new work orders."* | *"PUT /sla/policies/HIGH 200 OK."* |

### Accessibility floor

Matches parent [EXPERIENCE.md#accessibility-floor](../../../../ux-system-maintainly/EXPERIENCE.md#accessibility-floor):
- Pair every SLA color with explicit text and remaining working time (never color-only dots).
- Use `tabular-nums` monospace (`{typography.mono}`) for durations, due timestamps, and target minutes so values scan cleanly without jumping.
- Keep all mobile buttons, day toggles, and save actions at least `{spacing.touch-min}` (`44px`) tall.
- Preserve visible shadcn/ui focus rings and clear labels on all time/number/select inputs.

## Key flows

1. **Admin configures business hours & SLA policies (`CAP-4`, `INV-7`, `OKR-2`):**
   - Admin opens `/admin/sla` from sidebar or mobile bottom nav.
   - Toggles working days (`Mon–Fri`), sets `08:00–17:00`, selects IANA timezone (e.g., `America/New_York`), and clicks **Save Calendar**.
   - Updates `HIGH` priority to `120m` response / `960m` resolution / `Business Hours` / `80%` threshold and clicks **Save**.
   - *Climax:* Confirmation toast reads *"High priority SLA saved. Applies to new work orders."*
   - *Recovery:* If Admin enters `resolution < response`, inline validation blocks save and highlights the field while keeping edits intact.

2. **Manager audits SLA rules read-only & triages a ticket (`CAP-4`, `AD-16`, `AD-17`, `OKR-2`):**
   - Manager opens `/admin/sla` -> sees the read-only banner with active business hours and all 4 policy targets (inputs disabled).
   - Opens `/work-orders` -> scans the single compact `SlaPill` column (`At Risk · 42m`, `Breached · -18m`, `On Track · 3h 20m`).
   - Opens `/work-orders/[id]` -> inspects **SLA Clocks** card showing both Response and Resolution status, calendar chip (`Business Hours`), and `Locked at creation`.
   - Changes ticket priority from `Medium` to `High` during assignment -> sees *"Changing priority does not reset SLA targets."* -> assigns technician without surprising due-date jumps.

3. **Technician tracks SLA across hold, resume & rejection (`CAP-4`, `AD-17`, `OKR-2`):**
   - Technician opens **My Jobs** (`/work-orders`) -> sees single compact pill `On Track · 2h 10m` matching the server's business-hours math (no overnight drift).
   - Opens ticket -> taps **Start Work** -> Response row flips to `Met` with `Responded at` timestamp.
   - Taps **Put On Hold** with required reason -> header pill and Resolution row flip to `On Hold · Paused`.
   - Later taps **Resume** -> server shifts `resolutionDueAt` forward by paused working minutes; **SLA Clocks** card shows `Paused time excluded: 1h 15m`.
   - Completes work -> badge becomes `Met` (or `Breached` if overdue). If Manager later rejects with reason, Resolution resumes excluding the `Completed` wait time.
