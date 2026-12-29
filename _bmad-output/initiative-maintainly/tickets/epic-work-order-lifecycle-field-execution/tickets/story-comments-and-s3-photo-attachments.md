---
id: 3
type: story
title: "Comments and S3-proxied photo attachments with retry"
parent: "epic-work-order-lifecycle-field-execution"
covers:
  - E02-REQ-13
  - E02-REQ-14
  - E02-REQ-15
okrs:
  - OKR-1
  - OKR-2
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-5
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html
after:
  - 2
refined: true
hitl: false
risk: medium
---

# Comments and S3-proxied photo attachments with retry

## Description

Scoped actors collaborate with immutable comments and S3-proxied JPEG/PNG/WebP photo attachments through a binary Next.js BFF proxy with staged creation uploads, per-photo retry, lightbox preview, and authorized deletion.

## Requirements

- **E02-REQ-13 — Immutable comments:** WHEN a scoped actor submits `POST /work-orders/:id/comments`, `work-orders` shall append an immutable `Comment` without incrementing `WorkOrder.version`.
- **E02-REQ-14 (OKR-2) — Binary BFF proxy with refresh:** `apps/web` shall proxy multipart uploads and binary downloads through a BFF helper with transparent `401` token refresh.
- **E02-REQ-14a — Upload validation & cap:** IF an uploaded file exceeds 10 MB, uses an unsupported MIME type, or hits the 10-photo limit, THEN `work-orders` shall reject it with `400` or `409`.
- **E02-REQ-14b — Storage rollback & version isolation:** WHEN `Attachment` DB insertion fails after `putObject`, `work-orders` shall run best-effort `deleteObject`; successful uploads never increment `WorkOrder.version`.
- **E02-REQ-14c — Scoped proxy download:** `GET /work-orders/:id/attachments/:attachmentId` shall stream bytes from `FileStorage` with stored `Content-Type` and `Cache-Control: private, max-age=300` for scoped actors.
- **E02-REQ-15 — Staged create uploads & partial retry:** WHEN a photo upload fails after creating an order on `/work-orders/new`, the UI shall keep the created `WO-ID` and offer per-photo *Retry*.
- **E02-REQ-15a — Gallery, lightbox & deletion:** `/work-orders/[id]` shall open thumbnails in a single-overlay lightbox `Dialog` and restrict `DELETE` to the uploader (non-terminal) or `MANAGER`/`ADMIN`.

## Invariants & Boundaries

- Binding invariants: `INV-1 — Domain purity`, `INV-2 — Deterministic time`, `INV-3 — Cookie-only browser auth`, `INV-5 — Work order immutability`.
- Must not change: Existing JSON `proxy-to-api.ts` behavior for non-multipart routes; `WorkOrder` state transitions and `version` locking from Stories 1 and 2.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-13 | Post comment on `/work-orders/[id]` as scoped actor; attempt as out-of-scope actor | Scoped comment returns `201`, renders in thread, leaves `WorkOrder.version` unchanged; out-of-scope returns `403` | Supertest + Playwright |
| E02-REQ-14, E02-REQ-14a, E02-REQ-14b | Upload valid JPEG/PNG/WebP, 11 MB file, `application/pdf`, and 11th photo; simulate DB insert failure | Valid uploads return `201` (unchanged `version`); invalid MIME/size return `400`, 11th returns `409`; DB failure triggers `deleteObject` | Jest + Supertest |
| E02-REQ-14c | Fetch attachment URL with valid cookie and with out-of-scope actor | Scoped actor receives binary bytes + stored `Content-Type` + `private` cache header; out-of-scope returns `403` | Supertest |
| E02-REQ-15, E02-REQ-15a | Stage 2 photos on `/work-orders/new` with one failing; retry failed tile; open lightbox; delete attachment | Order created once (no duplicate); retry succeeds; lightbox enforces single-overlay rule; unauthorized delete returns `403` | Playwright |

Verify: Create a work order with staged photos on `/work-orders/new`, retry a failed upload without duplicating the order, open the Photo Lightbox on `/work-orders/[id]`, post a comment without bumping `version`, and delete an attachment.

## References

- parent — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/epic-work-order-lifecycle-field-execution.md, section Requirements
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md (AD-14)
- architecture — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
- design — _bmad-output/ux-system-maintainly/DESIGN.md
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html
