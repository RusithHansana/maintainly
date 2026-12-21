---
name: "Maintainly"
description: "Clean industrial, mobile-first facility maintenance design system built as a Tailwind CSS + shadcn/ui delta using Graphite & Signal Teal."
status: final
created: "2026-12-17"
updated: "2026-12-17"
colors:
  canvas: "#F4F4F5"
  surface-card: "#FFFFFF"
  surface-muted: "#E4E4E7"
  chrome-bar: "#18181B"
  chrome-foreground: "#FAFAFA"
  text-primary: "#18181B"
  text-secondary: "#52525B"
  text-muted: "#71717A"
  border-default: "#D4D4D8"
  border-subtle: "#E4E4E7"
  primary: "#0D9488"
  primary-hover: "#0F766E"
  primary-foreground: "#FFFFFF"
  sla-track-bg: "#F0FDFA"
  sla-track-text: "#115E59"
  sla-track-border: "#5EEAD4"
  sla-risk-bg: "#FEF3C7"
  sla-risk-text: "#92400E"
  sla-risk-border: "#FCD34D"
  sla-breach-bg: "#FEF2F2"
  sla-breach-text: "#B91C1C"
  sla-breach-border: "#FCA5A5"
  hold-bg: "#F4F4F5"
  hold-text: "#3F3F46"
  hold-border: "#A1A1AA"
typography:
  heading:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontWeight: "700"
    lineHeight: "1.25"
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontWeight: "600"
    fontSize: "16px"
    lineHeight: "1.35"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontWeight: "400"
    fontSize: "14px"
    lineHeight: "1.5"
  meta:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontWeight: "500"
    fontSize: "12px"
    lineHeight: "1.4"
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontWeight: "600"
    fontSize: "12px"
    lineHeight: "1.3"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  touch-min: "44px"
  page-gutter-mobile: "12px"
  page-gutter-desktop: "24px"
components:
  app-bar:
    background: "{colors.chrome-bar}"
    color: "{colors.chrome-foreground}"
    borderBottomColor: "{colors.primary}"
    borderBottomWidth: "2px"
  work-order-card:
    background: "{colors.surface-card}"
    borderColor: "{colors.border-default}"
    borderRadius: "{rounded.lg}"
    padding: "{spacing.3}"
  button-primary:
    background: "{colors.primary}"
    backgroundHover: "{colors.primary-hover}"
    color: "{colors.primary-foreground}"
    borderRadius: "{rounded.md}"
    minHeight: "{spacing.touch-min}"
  button-secondary:
    background: "{colors.surface-muted}"
    color: "{colors.text-primary}"
    borderRadius: "{rounded.md}"
    minHeight: "{spacing.touch-min}"
  sla-badge-ontrack:
    background: "{colors.sla-track-bg}"
    color: "{colors.sla-track-text}"
    borderColor: "{colors.sla-track-border}"
    borderRadius: "{rounded.full}"
  sla-badge-risk:
    background: "{colors.sla-risk-bg}"
    color: "{colors.sla-risk-text}"
    borderColor: "{colors.sla-risk-border}"
    borderRadius: "{rounded.full}"
  sla-badge-breached:
    background: "{colors.sla-breach-bg}"
    color: "{colors.sla-breach-text}"
    borderColor: "{colors.sla-breach-border}"
    borderRadius: "{rounded.full}"
---

# Maintainly Design System (`DESIGN.md`)

This system is a **Tailwind CSS + shadcn/ui delta** using the **Graphite & Signal Teal** clean industrial direction. Stock shadcn/ui primitives (Dialog, Sheet, Select, Table, Badge, Card, Toast) are used directly; only the semantic palette, SLA status tokens, and mobile touch-target minimums are overridden.

## Brand & Style

Clean industrial utility: crisp neutral zinc surfaces, high-contrast charcoal navigation chrome (`{colors.chrome-bar}`), and a restrained Signal Teal (`{colors.primary}`) primary accent. The aesthetic prioritizes fast scanning in bright or dim facility environments—no decorative gradients, glassmorphism, or marketing-style hero padding.

## Colors

- **Chrome & Canvas:** `{colors.chrome-bar}` anchors the top app bar and desktop sidebar with a `2px` `{colors.primary}` accent rule. Content sits on `{colors.canvas}` with `{colors.surface-card}` cards and `{colors.border-default}` `1px` borders.
- **Brand Action:** `{colors.primary}` (hover `{colors.primary-hover}`) is reserved exclusively for primary workflow actions (e.g., *Create Request*, *Start Work*, *Assign*, *Verify & Close*).
- **SLA & Hold Semantics:** Amber (`{colors.sla-risk-bg}` / `{colors.sla-risk-text}`) and red (`{colors.sla-breach-bg}` / `{colors.sla-breach-text}`) are **strictly reserved** for SLA *At Risk* and *Breached* states so urgency is never diluted by decorative badges. *On Track* uses `{colors.sla-track-bg}` / `{colors.sla-track-text}`. *On Hold* uses neutral `{colors.hold-bg}` / `{colors.hold-text}`.

## Typography

- **UI Sans (`{typography.body.fontFamily}`):** Clean geometric sans (Inter / system fallback) across all labels, headings, and tables.
- **Monospace (`{typography.mono.fontFamily}`):** Used for work order IDs (`WO-1042`), asset serial numbers, and SLA countdown timers (`42m`, `-18m`) with `tabular-nums` alignment.

## Layout & Spacing

- **Mobile-first (`< 768px`):** Single-column card stack with `{spacing.page-gutter-mobile}` horizontal padding and `{spacing.3}` vertical gap. Bottom navigation bar height is `64px` with safe-area bottom padding.
- **Desktop (`>= 768px`):** Collapsible `240px` left sidebar (`{colors.chrome-bar}`), `{spacing.page-gutter-desktop}` content padding, and full-width TanStack Table / Recharts dashboard grids (`max-w-7xl`).

## Elevation & Depth

Flat `1px` border separation (`{colors.border-default}`) over heavy drop shadows. Only floating overlays (modals, drawers, dropdowns, toasts) use shadcn/ui's subtle `shadow-md`.

## Shapes

Controlled, utilitarian radii: `{rounded.lg}` (`8px`) for cards and panels, `{rounded.md}` (`6px`) for buttons and inputs, and `{rounded.full}` for status/SLA pills.

## Components

- **`app-bar`:** Charcoal bar (`{colors.chrome-bar}`) with `2px` `{colors.primary}` bottom border, page title, role badge, and notification bell.
- **`work-order-card`:** Mobile card showing monospace ID + category (`{typography.mono}`), SLA pill, title (`{typography.title}`), location breadcrumb (`{typography.meta}`), and up to 2 primary/secondary action buttons.
- **`button-primary` / `button-secondary`:** Minimum `{spacing.touch-min}` (`44px`) height on mobile for gloved/field tapping.
- **`sla-badge-*`:** Pill badge combining status label + remaining/overdue time (`At Risk · 42m`, `Breached · -18m`, `On Track · 2d`).

## Do's and Don'ts

- **Do** pair every SLA color with explicit text and remaining time (never color-only dots).
- **Do** keep TanStack Table rows compact on desktop while rendering the exact same list as `work-order-card` items on mobile.
- **Don't** use red or amber for non-urgent buttons or category tags—reserve them for SLA risk/breach and destructive confirmations.
- **Don't** invent custom form controls when stock shadcn/ui components cover the need.
