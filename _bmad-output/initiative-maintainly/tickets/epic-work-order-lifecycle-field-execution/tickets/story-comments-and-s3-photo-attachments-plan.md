---
title: 'Comments and S3-proxied photo attachments with retry'
type: feature
ticket: '3'
created: '2026-12-26'
status: built
baseline_revision: '4f2867a412864cf18cc69ceec0ce1085b643e31e'
route: full
route_source: auto
risk: medium
review: 'quick'
review_source: 'pinned'
lenses_ran:
  - quick
review_loop_iteration: 0
context:
  - _bmad-output/ux-system-maintainly/DESIGN.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/arch-epic-work-order-lifecycle-field-execution/contract.yaml
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/EXPERIENCE.md
  - _bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/ux-epic-work-order-lifecycle-field-execution/mockups/e02-interactive-screens.html
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-13, E02-REQ-14, E02-REQ-14a, E02-REQ-14b, E02-REQ-14c, E02-REQ-15, E02-REQ-15a | INV-1, INV-2, INV-3, INV-5 | OKR-1, OKR-2

**Problem:** Scoped actors cannot post immutable comments or attach/view/delete S3-proxied photo evidence on work orders because `apps/api` lacks comment/attachment endpoints and `apps/web/src/lib/bff/proxy-to-api.ts` only forwards JSON.

**Approach:** Extend shared Zod contracts, the `WorkOrderRepository`, `WorkOrdersController`, and `work-orders` use cases with immutable comments and S3-proxied attachments (validation, 10 MB / 10-file cap, best-effort rollback, scoped streaming download, authorized delete). Add a dedicated binary/multipart Next.js BFF proxy helper with transparent `401` refresh, staged photo uploads with per-photo retry on `/work-orders/new`, and the comments thread, attachment gallery, single-overlay lightbox, and upload/delete UI on `/work-orders/[id]`.

## Boundaries & Constraints

**Always:**
- `INV-1` (Domain purity): `apps/api/src/modules/work-orders/domain/` imports zero NestJS, Prisma, or I/O modules (`pnpm depcruise` must pass).
- `INV-2` (Deterministic time): Read timestamps exclusively through `Clock`.
- `INV-3` (Cookie-only browser auth): Browser requests route through Next.js BFF helpers with `httpOnly` cookies; never store JWTs in `localStorage` or client JS (`pnpm check:web-storage` must pass).
- `INV-5` (Work order immutability): Never hard-delete a `WorkOrder`; comments are append-only, and attachment deletion removes only the `Attachment` row and S3 object.
- Comments and attachments stay strictly outside `WorkOrder.version` — adding/deleting them never increments `version`.
- `GET /work-orders/:id/attachments/:attachmentId` sends stored `Content-Type` and `Cache-Control: private, max-age=300`.
- Attachment upload validation enforces `image/jpeg`, `image/png`, `image/webp`, `<= 10 MB`, and `< 10` existing attachments per work order.
- Existing JSON `apps/web/src/lib/bff/proxy-to-api.ts` stays unchanged for non-multipart routes.

**Never:**
- Do not alter `apps/api/prisma/schema.prisma` (`Comment` and `Attachment` already exist).
- Do not modify `WorkOrder` state transitions or `version` locking from Stories 2.1 and 2.2.
- Do not use S3 signed URLs or direct browser-to-S3 uploads (`AD-7`, `AD-14`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E02-REQ-13 | Scoped immutable comment | Scoped actor posts `POST /work-orders/:id/comments` with trimmed non-empty `body` | Returns `201 Created` with `CommentDto`; renders in thread; `WorkOrder.version` unchanged | `400` blank body; `403` out-of-scope actor; `404` missing order |
| E02-REQ-14 | Binary BFF proxy with refresh | Expired access cookie + valid refresh cookie on multipart upload or binary download | Transparently refreshes once via `refreshOnce`, rotates cookies on response, forwards multipart/binary intact | `401` with `x-session-expired: 1` when refresh fails |
| E02-REQ-14a | Upload validation & cap | Upload valid JPEG/PNG/WebP; 11 MB file; `application/pdf`; 11th photo | Valid uploads return `201` (`AttachmentDto`, unchanged `version`) | `400` invalid MIME or `> 10 MB`; `409` (`ATTACHMENT_LIMIT_REACHED`) when `count >= 10` |
| E02-REQ-14b | Storage rollback | `putObject` succeeds, then `Attachment` DB insert throws | Calls best-effort `FileStorage.deleteObject(storageKey)` and rethrows DB error; `version` unchanged | Original DB error propagated |
| E02-REQ-14c | Scoped proxy download | Scoped or out-of-scope actor calls `GET /work-orders/:id/attachments/:attachmentId` | Scoped actor receives binary bytes, stored `Content-Type`, and `Cache-Control: private, max-age=300` | `403` out-of-scope; `404` missing order or attachment |
| E02-REQ-15 | Staged create & partial retry | Stage 2 photos on `/work-orders/new`; 1st succeeds, 2nd fails | Order created once; stays on form showing created `WO-ID`, *Open Work Order* link, and per-photo *Retry* without duplicating the order | Failed tile displays inline error + *Retry* |
| E02-REQ-15a | Gallery, lightbox & deletion | Click thumbnail on `/work-orders/[id]`; delete as uploader (non-terminal), `MANAGER`/`ADMIN`, or unauthorized actor | Opens single-overlay lightbox `Dialog`; authorized delete returns `204` and removes row + S3 object best-effort | `403` non-uploader or uploader on terminal order; `404` missing attachment |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/work-orders.ts` -- Add `commentSchema`, `createCommentRequestSchema`, `attachmentSchema`, `ALLOWED_ATTACHMENT_MIME_TYPES`, `MAX_ATTACHMENT_BYTES` (`10 * 1024 * 1024`), `MAX_ATTACHMENTS_PER_WORK_ORDER` (`10`); extend `workOrderDetailSchema` with `comments` and `attachments`.
- `apps/api/src/modules/work-orders/domain/errors.ts` -- Add `AttachmentNotFoundError` (`404 ATTACHMENT_NOT_FOUND`) and `AttachmentLimitReachedError` (`409 ATTACHMENT_LIMIT_REACHED`).
- `apps/api/src/modules/work-orders/domain/work-order.aggregate.ts` -- Add pure helper `assertCanDeleteAttachment(actor, uploadedById)` checking `MANAGER`/`ADMIN` or uploader on non-terminal order.
- `apps/api/src/modules/work-orders/application/work-order.repository.ts` -- Add `AttachmentRecord`, `addComment`, `countAttachments`, `createAttachment`, `findAttachmentById`, `deleteAttachment`.
- `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` -- Include `comments` (ordered `createdAt asc` with `author`) and `attachments` (ordered `createdAt asc` with `uploadedBy`) in `DETAIL_INCLUDE` and `toDetailDto`; implement comment & attachment repository methods.
- `apps/api/src/modules/work-orders/application/use-cases/` -- Add `add-comment.use-case.ts`, `upload-attachment.use-case.ts` (uses global `FileStorage` + `Clock`, validates MIME/size/count, builds `work-orders/{workOrderId}/{attachmentId}-{sanitizedFileName}`, runs best-effort `deleteObject` rollback on DB insert failure), `get-attachment.use-case.ts`, and `delete-attachment.use-case.ts` (deletes DB row then best-effort `deleteObject`).
- `apps/api/src/modules/work-orders/presentation/work-orders.controller.ts` & `work-orders.module.ts` -- Expose `POST :id/comments`, `POST :id/attachments` (`FileInterceptor`), `GET :id/attachments/:attachmentId` (binary stream with `Content-Type` and `Cache-Control: private, max-age=300`), and `DELETE :id/attachments/:attachmentId` (`204`); register the 4 new use cases.
- `apps/api/src/modules/work-orders/application/use-cases/work-orders.use-cases.spec.ts` & `domain/work-order.aggregate.spec.ts` & `apps/api/test/work-orders.e2e-spec.ts` -- Unit-test comments, attachment MIME/size/cap validation, DB failure `deleteObject` rollback, scoped download, and delete auth; extend e2e spec.
- `apps/web/src/lib/bff/proxy-binary-to-api.ts` -- New helper implementing `proxyMultipartToApi` and `proxyBinaryDownloadFromApi` with transparent `401` refresh via `refreshOnce` (leaves `proxy-to-api.ts` untouched).
- `apps/web/src/app/api/work-orders/[id]/comments/route.ts` -- `POST` delegating to `proxyToApi`.
- `apps/web/src/app/api/work-orders/[id]/attachments/route.ts` -- `POST` forwarding `req.formData()` via `proxyMultipartToApi`.
- `apps/web/src/app/api/work-orders/[id]/attachments/[attachmentId]/route.ts` -- `GET` via `proxyBinaryDownloadFromApi`, `DELETE` via `proxyToApi`.
- `apps/web/src/components/work-orders/new-work-order-form.tsx` -- Add staged photo picker (JPEG/PNG/WebP, `<= 10 MB`, `<= 10`), thumbnail previews, sequential post-create uploads, created `WO-ID` preservation, and per-photo *Retry* + *Open Work Order* link on partial failure.
- `apps/web/src/components/work-orders/work-order-detail.tsx` -- Add Comments card (thread + `commentDraft` composer preserved across `409` reloads), Photos card (gallery thumbnails, inline upload + per-photo *Retry*, authorized delete), and `'lightbox'` member of `ActiveDialog` for single-overlay preview.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/work-orders.ts` -- Add comment/attachment schemas, constants, and extend `workOrderDetailSchema` -- Keeps API and web contracts aligned.
- [x] `apps/api/src/modules/work-orders/domain/errors.ts` & `work-order.aggregate.ts` -- Add `AttachmentNotFoundError`, `AttachmentLimitReachedError`, and `assertCanDeleteAttachment` -- Enforces `INV-1`, `INV-5`, `E02-REQ-14a`, `E02-REQ-15a`.
- [x] `apps/api/src/modules/work-orders/application/work-order.repository.ts` & `infrastructure/prisma-work-order.repository.ts` -- Hydrate `comments` and `attachments` on detail DTO and implement comment/attachment persistence methods -- Keeps writes outside `WorkOrder.version`.
- [x] `apps/api/src/modules/work-orders/application/use-cases/{add-comment,upload-attachment,get-attachment,delete-attachment}.use-case.ts` -- Implement the 4 use cases with `Clock`, `FileStorage`, MIME/size/count checks, and best-effort `deleteObject` rollback -- Delivers `E02-REQ-13` through `E02-REQ-15a`.
- [x] `apps/api/src/modules/work-orders/presentation/work-orders.controller.ts` & `work-orders.module.ts` -- Wire the 4 REST routes and register providers -- Completes backend contract.
- [x] `apps/api/src/modules/work-orders/domain/work-order.aggregate.spec.ts`, `application/use-cases/work-orders.use-cases.spec.ts` & `apps/api/test/work-orders.e2e-spec.ts` -- Add unit and e2e tests covering every matrix row -- Verifies `E02-REQ-13`–`E02-REQ-15a`.
- [x] `apps/web/src/lib/bff/proxy-binary-to-api.ts` & `apps/web/src/app/api/work-orders/[id]/{comments,attachments,attachments/[attachmentId]}/route.ts` -- Add binary/multipart BFF helper with `401` refresh and wire the 3 route files -- Preserves cookie-only auth (`INV-3`).
- [x] `apps/web/src/components/work-orders/new-work-order-form.tsx` -- Add staged photo picker, thumbnail previews, sequential upload after creation, and per-photo *Retry* preserving created `WO-ID` -- Delivers `E02-REQ-15`.
- [x] `apps/web/src/components/work-orders/work-order-detail.tsx` -- Add Comments thread/composer (draft preserved on `409`), Photos gallery/upload/retry/delete, and single-overlay `'lightbox'` `Dialog` -- Delivers `E02-REQ-13`, `E02-REQ-15a`.

**Acceptance Criteria:**
- E02-REQ-13: WHEN a scoped actor submits a comment on `/work-orders/[id]`, the system shall append it (`201`), render it in the thread, and leave `WorkOrder.version` unchanged.
- E02-REQ-14: WHEN `apps/web` proxies multipart uploads or binary downloads with an expired access cookie, `proxy-binary-to-api.ts` shall refresh once transparently and forward the request without altering `proxy-to-api.ts`.
- E02-REQ-14a: WHEN an upload exceeds 10 MB, has an unsupported MIME type, or reaches 10 photos, `work-orders` shall reject it with `400` or `409`.
- E02-REQ-14b: WHEN `Attachment` DB insertion fails after `putObject`, `work-orders` shall invoke best-effort `deleteObject`.
- E02-REQ-14c: WHEN a scoped actor requests `GET /work-orders/:id/attachments/:attachmentId`, `work-orders` shall stream the bytes with stored `Content-Type` and `Cache-Control: private, max-age=300`.
- E02-REQ-15: WHEN a staged photo upload fails after order creation on `/work-orders/new`, the UI shall keep the created `WO-ID` (never duplicating the order) and offer per-photo *Retry*.
- E02-REQ-15a: WHEN a user clicks a photo thumbnail on `/work-orders/[id]`, the UI shall open it in a single-overlay lightbox `Dialog` and restrict delete to the uploader (non-terminal) or `MANAGER`/`ADMIN`.

## Review Triage Log

### Pass 1 (`quick`) — verdicts: 0 high / 4 medium / 2 low / 0 false / 0 maybe-false

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `new-work-order-form.tsx` banner shows `Uploading photos (N/N)…` forever after individual retry of last failed photo | medium | patch | Verified: `handleRetryPhoto` calls `uploadSinglePhoto` without redirecting, so when `failedCount` hits `0` the ternary falls into the `Uploading photos` branch permanently. Add an all-uploaded branch (`uploadedCount === stagedPhotos.length`). |
| `new-work-order-form.tsx` per-photo Retry button not disabled while `isSubmitting` is true | medium | patch | Verified: queued failed tiles stay clickable during `uploadPhotosSequentially`, allowing duplicate concurrent uploads of the same photo. Disable per-photo Retry when `isSubmitting`. |
| `upload-attachment.use-case.ts` & `work-order-detail.tsx` 10-attachment cap race | medium | patch | Verified: `work-order-detail.tsx` fires parallel uploads in `handlePhotoFilesSelected`, and `UploadAttachmentUseCase` checks `countAttachments` outside any transaction/lock. Serialize uploads in `work-order-detail.tsx` and guard the 10-file cap atomically inside `createAttachment` with a `WorkOrder` row lock (`FOR UPDATE`, no `version` bump). |
| `delete-attachment.use-case.ts` runs `findAttachmentById` before `workOrder.assertCanView` | medium | patch | Verified: out-of-scope actors receive `404` vs `403` depending on whether the attachment exists (`AD-15` leak). Call `workOrder.assertCanView(input.actor)` immediately after `findById`, matching `GetAttachmentUseCase`. |
| `new-work-order-form.tsx` & `work-order-detail.tsx` mobile touch targets under `44px` | low | patch | Verified: Retry (`h-8`), remove/dismiss (`h-7 w-7`), gallery delete (`h-8 w-8`), and Add photos (`h-9`) are below `DESIGN.md` `44px` minimum. Bump to `h-11` / `h-11 w-11`. |
| `upload-attachment.use-case.ts` validates client `file.mimetype` without magic-byte sniffing | low | defer | Real defense-in-depth gap, though `E02-REQ-14a` and `AD-14` only specify MIME allowlist validation. Logged to `deferred-work.md`. |

## Design Notes

- **Minimal upload file interface:** `multer@2.5.0` is already available via `@nestjs/platform-express`; use a local `UploadedAttachmentFile` interface (`{ originalname: string; mimetype: string; size: number; buffer: Buffer }`) in `work-orders.controller.ts` to avoid adding `@types/multer` network install friction.
- **10 MB rejection as `400` (not `413`):** Configure `FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } })` so files between 10 MB and 20 MB (e.g., 11 MB test) reach `UploadAttachmentUseCase` and return `400 Bad Request` (`ATTACHMENT_TOO_LARGE`) per `contract.yaml`.
- **Download URL convention:** `AttachmentDto.downloadUrl` is `/work-orders/${workOrderId}/attachments/${id}` (matching `contract.yaml`); `apps/web` prefixes `/api` so browser `<img>` tags authenticate via `httpOnly` cookies (`INV-3`).
- **Draft preservation:** `commentDraft` lives in local state on `WorkOrderDetail` and clears only on successful `POST /comments`, never on `409 VERSION_CONFLICT` or *Reload latest*.
- **Single-overlay lightbox:** Extend `ActiveDialog` union in `work-order-detail.tsx` to `'assign' | 'cancel' | 'hold' | 'reject' | 'lightbox' | null`.

## Verification

**Commands:**
- `pnpm --filter @maintainly/contracts build && pnpm --filter @maintainly/contracts typecheck` -- expected: exit 0.
- `pnpm depcruise && pnpm check:web-storage` -- expected: `0` illegal imports and `0` forbidden browser token storage usages.
- `pnpm --filter @maintainly/api lint && pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api test` -- expected: exit 0, all unit tests pass.
- `pnpm --filter @maintainly/web lint && pnpm --filter @maintainly/web typecheck && pnpm --filter @maintainly/web build` -- expected: exit 0.

**Manual checks (if no Playwright/Testcontainers installed):**
- Create a work order with staged photos on `/work-orders/new` (simulate one failing upload, confirm single `WO-ID` and per-photo *Retry* works), open the Photo Lightbox on `/work-orders/[id]`, post a comment verifying `version` stays unchanged, and delete an attachment as uploader and as Manager.
