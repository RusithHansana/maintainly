---
title: 'Field execution lifecycle, checklist gate, and optimistic concurrency'
type: feature
ticket: '2'
created: '2026-12-26'
status: built
baseline_revision: 'c005260c04da12f9fd6b8e3596f82a336e05f543'
route: full
route_source: auto
risk: high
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

**Traces:** E02-REQ-08, E02-REQ-08a, E02-REQ-09, E02-REQ-09a, E02-REQ-09b, E02-REQ-10, E02-REQ-10a, E02-REQ-11, E02-REQ-11a, E02-REQ-12 | INV-1, INV-2, INV-3, INV-6, INV-8 | OKR-1, OKR-2, OKR-3

**Problem:** Technicians and Managers can create, triage, assign, and cancel work orders (Story 2.1), but cannot execute the field lifecycle (`start`, `hold`, `resume`, `complete`), toggle checklist items, verify/reject completed work, or recover safely from `409 Conflict` (`VERSION_CONFLICT`) updates without losing unsaved drafts.

**Approach:** Extend shared Zod contracts, the pure-domain `WorkOrder` aggregate, existing `SlaClockPort` lifecycle hooks, Prisma transactional persistence (adding `checklist` hydration and SLA/hold/completion field writes), REST/BFF endpoints, and the `/work-orders/[id]` and mobile `/work-orders` card UIs with an inline conflict reload banner that preserves unsaved drafts.

## Boundaries & Constraints

**Always:**
- `INV-1` (Domain purity): `apps/api/src/modules/work-orders/domain/` imports only pure TS and `@maintainly/contracts/dist/enums`; zero NestJS, Prisma, or I/O imports (`pnpm depcruise` must pass).
- `INV-2` (Deterministic time): Read current time solely through `Clock` (passed into aggregate/use cases and `SlaClockPort` hooks).
- `INV-3` (Cookie-only browser auth): Browser requests go through Next.js BFF `proxyToApi`; never store JWTs in `localStorage` or client JS (`pnpm check:web-storage` must pass).
- `INV-6` (Optimistic concurrency): Every execution transition validates `expectedVersion` via atomic `updateMany({ where: { id, version: expectedVersion } })`, returning `409` (`VERSION_CONFLICT`) on mismatch without mutating state.
- `INV-8` (Work order changelog): Persist `WorkOrderStatusHistory` inside the same Prisma transaction as every execution transition and emit `work-order.status-changed` strictly after commit.
- `completionNotes` on `POST /work-orders/:id/complete` stays **optional** on both API and UI (epic decision 2026-12-25 overrides `EXPERIENCE.md` line 51); only required `ChecklistItem` rows gate completion.
- Domain authorization and transition checks run before stale-version `409` checks so callers cannot probe version state with unauthorized requests.

**Never:**
- Do not change `create`, `assign`, `cancel`, or queue role-scoping behavior from Story 2.1.
- Do not modify `apps/api/prisma/schema.prisma` or `packages/contracts/src/enums.ts` (all columns already exist: `pausedWorkingMinutes`, `ChecklistItem.required`, `done`, `doneAt`, `doneById`).
- Do not implement Story `2.3` features (comments API/UI, S3 photo uploads, staging, retry, lightbox, or attachment deletion).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E02-REQ-08 | One-tap start work | Assigned `TECHNICIAN` calls `POST /work-orders/:id/start` with `expectedVersion` on `ASSIGNED` order | `ASSIGNED -> IN_PROGRESS`, `respondedAt` set once via `SlaClockPort.onStarted`, `version + 1`, history row, emits `work-order.status-changed` after commit | `403` wrong/unassigned actor; `409` illegal state or `VERSION_CONFLICT` |
| E02-REQ-08a | Hold and resume | Assigned `TECHNICIAN`/`MANAGER`/`ADMIN` calls `hold` (trimmed reason) on `IN_PROGRESS`, then `resume` on `ON_HOLD` | `IN_PROGRESS -> ON_HOLD` (`holdReason`, `holdStartedAt` via `onHeld`); `ON_HOLD -> IN_PROGRESS` (clears `holdReason`, updates `pausedWorkingMinutes` & shifts `resolutionDueAt` via `onResumed`) | `400` missing/blank hold reason; `403` wrong actor; `409` illegal state or `VERSION_CONFLICT` |
| E02-REQ-09 | Checklist item toggle | Assigned `TECHNICIAN`/`MANAGER`/`ADMIN` calls `PATCH /work-orders/:id/checklist/:itemId` with `{ done }` while `IN_PROGRESS` | Persists `done`, `doneAt` (via `Clock`, null when unchecked), `doneById` (null when unchecked); does not bump `WorkOrder.version` | `403` wrong actor; `404` missing order/item; `409` order not `IN_PROGRESS` |
| E02-REQ-09a | Checklist completion gate | Assigned `TECHNICIAN` calls `complete` while any `ChecklistItem` with `required === true` has `done === false` | Rejected without mutation; UI scrolls to Checklist card | `409 Conflict` (`CHECKLIST_INCOMPLETE`) |
| E02-REQ-09b | Optional completion notes | All required checklist items done; `complete` called with omitted/blank or non-empty `completionNotes` | `IN_PROGRESS -> COMPLETED`, stores trimmed `completionNotes` or `null`, sets `resolvedAt` via `onCompleted`, `version + 1`, history + event | `403` non-assigned actor; `409` illegal state or `VERSION_CONFLICT` |
| E02-REQ-10 | Verify & reject | `MANAGER`/`ADMIN` calls `verify` or `reject` (trimmed reason) on `COMPLETED` order | `verify`: `COMPLETED -> VERIFIED` (terminal); `reject`: `COMPLETED -> IN_PROGRESS`, calls `SlaClockPort.onRejected` (clears `resolvedAt`), history with reason + event | `400` blank reject reason; `403` non-manager/admin; `409` illegal state or `VERSION_CONFLICT` |
| E02-REQ-10a | Guard precedence | Unauthorized role or illegal status transition submitted with stale `expectedVersion` | Returns `403` (auth) or `409` (`INVALID_TRANSITION`) without mutating state | `403 Forbidden` / `409 Conflict` |
| E02-REQ-11 | Optimistic concurrency | Two concurrent transitions (`Promise.all`) submit the same `expectedVersion` | Exactly one returns `200` and appends one history row; the other returns `409` (`VERSION_CONFLICT`) with zero extra history rows | `409 Conflict` (`VERSION_CONFLICT`) |
| E02-REQ-11a | Conflict banner & draft safety | `/work-orders/[id]` receives `409 VERSION_CONFLICT` while user has unsaved `completionNotes` draft | Shows inline warning banner with *Reload latest*; clicking reloads latest server state/version while keeping unsaved `completionNotes` (and reserved `commentDraft`) intact | No draft reset on `409` |
| E02-REQ-12 | Rollback event safety | Prisma transaction fails during start/hold/resume/complete/verify/reject | Zero `work-order.status-changed` events emitted | Transaction error propagated |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/work-orders.ts` -- Add Zod schemas/types for `checklistItemSchema`, `toggleChecklistItemRequestSchema`, `startWorkOrderRequestSchema`, `holdWorkOrderRequestSchema`, `resumeWorkOrderRequestSchema`, `completeWorkOrderRequestSchema`, `verifyWorkOrderRequestSchema`, `rejectWorkOrderRequestSchema`; extend `workOrderDetailSchema` with `checklist`.
- `apps/api/src/modules/work-orders/domain/errors.ts` -- Add `ChecklistIncompleteError` (`409 CHECKLIST_INCOMPLETE`) and `ChecklistItemNotFoundError` (`404 CHECKLIST_ITEM_NOT_FOUND`).
- `apps/api/src/modules/work-orders/domain/work-order.aggregate.ts` -- Add `ChecklistItemSnapshot` type, `checklist` prop (default `[]` for create), and pure methods: `start`, `hold`, `resume`, `assertCanToggleChecklistItem`, `complete`, `verify`, `reject`.
- `apps/api/src/modules/work-orders/application/work-order.repository.ts` -- Extend `UpdateWorkOrderWithHistoryInput.data` with optional `holdReason`, `completionNotes`, `respondedAt`, `resolvedAt`, `holdStartedAt`, `pausedWorkingMinutes`, `resolutionDueAt`; add `updateChecklistItem`.
- `apps/api/src/modules/work-orders/application/sla-clock.port.ts` & `infrastructure/fallback-sla-clock.adapter.ts` -- Reuse as-is; all 5 lifecycle hooks (`onStarted`, `onHeld`, `onResumed`, `onCompleted`, `onRejected`) already exist and match Story 2.2 semantics.
- `apps/api/src/modules/work-orders/application/use-cases/` -- Add `start-work-order`, `hold-work-order`, `resume-work-order`, `toggle-checklist-item`, `complete-work-order`, `verify-work-order`, `reject-work-order` following `CancelWorkOrderUseCase` (domain checks before version check, atomic repo update, after-commit event publish).
- `apps/api/src/modules/work-orders/infrastructure/prisma-work-order.repository.ts` -- Include `checklist` (ordered by `position: 'asc'`) in `DETAIL_INCLUDE`, `findById`, and `toDetailDto`; persist optional hold/completion/SLA fields in `updateWithHistory`; implement `updateChecklistItem`.
- `apps/api/src/modules/work-orders/presentation/work-orders.controller.ts` & `work-orders.module.ts` -- Add `POST :id/{start,hold,resume,complete,verify,reject}` and `PATCH :id/checklist/:itemId` routes and register new use cases.
- `apps/api/test/work-orders.e2e-spec.ts` -- Extend with full lifecycle flow, `CHECKLIST_INCOMPLETE`, checklist toggle, `Promise.all` concurrent `expectedVersion` race (`200` + `409 VERSION_CONFLICT` + single history row), and event spy assertions.
- `apps/web/src/app/api/work-orders/[id]/` -- Add BFF routes: `start/route.ts`, `hold/route.ts`, `resume/route.ts`, `complete/route.ts`, `verify/route.ts`, `reject/route.ts`, `checklist/[itemId]/route.ts` delegating to `proxyToApi`.
- `apps/web/src/components/work-orders/work-order-detail.tsx` -- Add single-overlay `'hold' | 'reject'` dialogs alongside `'assign' | 'cancel'`, one-tap *Start Work* & *Resume Work*, checklist card with 44px touch-target native checkboxes (scroll ref for `CHECKLIST_INCOMPLETE`), inline optional `completionNotes` draft + *Complete* button, *Verify & Close*, and inline `409 VERSION_CONFLICT` reload banner preserving unsaved drafts.
- `apps/web/src/components/work-orders/work-orders-queue.tsx` -- Add one-tap *Start Work* action button on mobile `work-order-card` when `role === 'TECHNICIAN' && wo.status === 'ASSIGNED'`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/work-orders.ts` -- Add checklist item DTO, execution transition request schemas (with `expectedVersion`, trimmed required reasons for `hold`/`reject`, optional `completionNotes`), and add `checklist` to `workOrderDetailSchema` -- Keeps API and web contracts synchronized.
- [x] `apps/api/src/modules/work-orders/domain/errors.ts` & `work-order.aggregate.ts` -- Add `ChecklistIncompleteError`, `ChecklistItemNotFoundError`, `ChecklistItemSnapshot`, and pure `start`/`hold`/`resume`/`assertCanToggleChecklistItem`/`complete`/`verify`/`reject` methods -- Enforces `INV-1`, `INV-2`, `INV-6`, `E02-REQ-08`–`E02-REQ-10a`.
- [x] `apps/api/src/modules/work-orders/application/work-order.repository.ts` & `infrastructure/prisma-work-order.repository.ts` -- Hydrate/map `checklist`, extend `updateWithHistory` to persist hold/completion/SLA fields, and add `updateChecklistItem` -- Persists lifecycle state atomically with `WorkOrderStatusHistory` (`INV-8`).
- [x] `apps/api/src/modules/work-orders/application/use-cases/*.use-case.ts` -- Implement `StartWorkOrderUseCase`, `HoldWorkOrderUseCase`, `ResumeWorkOrderUseCase`, `ToggleChecklistItemUseCase`, `CompleteWorkOrderUseCase`, `VerifyWorkOrderUseCase`, `RejectWorkOrderUseCase` using `Clock`, `SlaClockPort`, and after-commit `WorkOrderEventPublisher` -- Delivers `E02-REQ-08`–`E02-REQ-12`.
- [x] `apps/api/src/modules/work-orders/presentation/work-orders.controller.ts` & `work-orders.module.ts` -- Expose the 7 new endpoints with `@Roles` and Zod validation and register the 7 use cases -- Wires REST contract.
- [x] `apps/api/src/modules/work-orders/domain/work-order.aggregate.spec.ts`, `application/use-cases/work-orders.use-cases.spec.ts` & `apps/api/test/work-orders.e2e-spec.ts` -- Unit-test all matrix rows (including guard precedence, `CHECKLIST_INCOMPLETE`, rollback event non-emission) and add e2e full-lifecycle + `Promise.all` concurrent `expectedVersion` race test -- Verifies `OKR-2`, `OKR-3`, and the story's high-risk concurrency check.
- [x] `apps/web/src/app/api/work-orders/[id]/**` -- Add BFF proxy route handlers for `start`, `hold`, `resume`, `complete`, `verify`, `reject` (`POST`), and `checklist/[itemId]` (`PATCH`) using `proxyToApi` -- Preserves cookie-only auth (`INV-3`).
- [x] `apps/web/src/components/work-orders/work-order-detail.tsx` & `work-orders-queue.tsx` -- Add role-gated execution actions, `'hold' | 'reject'` dialogs, interactive Checklist card (44px native checkboxes + scroll-to-checklist on `CHECKLIST_INCOMPLETE`), optional `completionNotes` draft + *Complete* action, inline `VERSION_CONFLICT` reload banner preserving unsaved drafts, and one-tap *Start Work* on mobile cards -- Delivers Story 2.2 UX flows.

**Acceptance Criteria:**
- E02-REQ-08: WHEN an assigned `TECHNICIAN` taps *Start Work* on `/work-orders` mobile card or `/work-orders/[id]` (no confirmation dialog), the system shall transition `ASSIGNED -> IN_PROGRESS`, set initial `respondedAt`, and increment `version`.
- E02-REQ-08a: WHEN an assigned `TECHNICIAN`, `MANAGER`, or `ADMIN` holds with a trimmed reason or resumes, the system shall toggle `IN_PROGRESS <-> ON_HOLD`, record `holdStartedAt` / `pausedWorkingMinutes`, and shift `resolutionDueAt`.
- E02-REQ-09: WHEN an assigned `TECHNICIAN`, `MANAGER`, or `ADMIN` toggles a checklist item while `IN_PROGRESS`, the system shall persist `done`, `doneAt`, and `doneById` without incrementing `WorkOrder.version`.
- E02-REQ-09a: WHEN `POST /work-orders/:id/complete` runs with any required checklist item unchecked, the system shall return `409` (`CHECKLIST_INCOMPLETE`) and scroll to the Checklist card in the UI.
- E02-REQ-09b: WHEN all required checklist items are done, the system shall allow completing with or without `completionNotes`, setting `COMPLETED` and `resolvedAt`.
- E02-REQ-10: WHEN a `MANAGER` or `ADMIN` verifies a `COMPLETED` order, the system shall set terminal `VERIFIED`; rejecting with a required reason shall return it to `IN_PROGRESS` and call `SlaClockPort.onRejected`.
- E02-REQ-10a: WHEN an unauthorized role or illegal transition is submitted (even with a stale `expectedVersion`), the system shall return `403` or `409` (`INVALID_TRANSITION`).
- E02-REQ-11: WHEN concurrent transitions submit the same `expectedVersion` against Postgres, exactly one shall succeed (`200`), one shall fail (`409 VERSION_CONFLICT`), and only one history row shall be appended.
- E02-REQ-11a: WHEN `/work-orders/[id]` receives `VERSION_CONFLICT`, the UI shall show an inline reload banner whose *Reload latest* refreshes server data and `version` while preserving unsaved `completionNotes` (and `commentDraft`) state.
- E02-REQ-12: WHEN any execution transition commits, the system shall insert `WorkOrderStatusHistory` in the same transaction and emit `work-order.status-changed` only after commit.

## Implementation Notes

- Reused existing `SlaClockPort` and `FallbackSlaClockAdapter` lifecycle hooks (`onStarted`, `onHeld`, `onResumed`, `onCompleted`, `onRejected`).
- Extended `PrismaWorkOrderRepository` to hydrate ordered `checklist` rows, persist optional hold/completion/SLA fields via `Prisma.WorkOrderUncheckedUpdateManyInput`, and update checklist items without bumping `WorkOrder.version`.
- Kept `completionNotes` optional on both API and UI per epic decision.
- `pnpm --filter @maintainly/api test:e2e` failed due to a pre-existing Jest/Prisma 7 `.js` extension resolution issue in `apps/api/test/jest-e2e.json` (`Cannot find module './internal/class.js' from '../src/generated/prisma/client.ts'`).

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — verdicts: 1 high / 2 medium / 0 low / 0 false / 0 maybe-false

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `work-order-detail.tsx` `assignMutation` double-reads `res.json()` before `readApiError()` | high | patch | Verified at lines 188–196: `res.json()` consumed the response body before `readApiError(res, ...)` tried to read it again, swallowing `TypeError` and breaking `409 VERSION_CONFLICT` detection on assign. Removed the premature `res.json()` so `readApiError` runs on non-OK responses. |
| `work-orders.e2e-spec.ts` concurrent race comment & `VERSION_CONFLICT`-only assertion | medium | patch | Verified at lines 490–508: both `Promise.all` calls hit `/verify`, and if the winner commits before the loser runs `findById`, guard precedence (`E02-REQ-10a`) returns `INVALID_TRANSITION` instead of `VERSION_CONFLICT`. Updated comment and assertion to accept `['VERSION_CONFLICT', 'INVALID_TRANSITION']`. |
| `work-orders-queue.tsx` `startingId` & `work-order-detail.tsx` `togglingItemId` scalar tracking | medium | patch | Verified scalar `string | null` allowed concurrent clicks to clobber disabled state. Switched both to functional `Set<string>` state (`startingIds` / `togglingItemIds`). |

## Design Notes

- **Use-case guard order:** Match `CancelWorkOrderUseCase` — execute the aggregate's domain auth/transition/reason/checklist checks **before** comparing `expectedVersion`, then pass `expectedVersion` into `updateWithHistory` so DB-level `updateMany` still guards concurrent races (`INV-6`).
- **Checklist toggle atomicity:** `updateChecklistItem` updates `ChecklistItem` directly (without bumping `WorkOrder.version`) after verifying the actor and `IN_PROGRESS` status, keeping field checklist checks free of false `409` races against unrelated version reads.
- **Draft preservation & Story 2.3 boundary:** Keep `completionNotesDraft` in local component state on `/work-orders/[id]` (cleared only on successful `complete`, never on `409` or *Reload latest*), and do not add Story 2.3's comment composer/API yet.
- **Native checkbox primitive:** `apps/web/src/components/ui/checkbox.tsx` does not exist; use styled native `<input type="checkbox">` inside 44px minimum height `<label>` rows to match existing native `<select>` styling with zero new dependencies.
- **Single-overlay rule:** Extend `ActiveDialog` union in `work-order-detail.tsx` to `'assign' | 'cancel' | 'hold' | 'reject' | null`.

## Verification

**Commands:**
- `pnpm --filter @maintainly/contracts build && pnpm --filter @maintainly/contracts typecheck` -- expected: exit 0.
- `pnpm depcruise && pnpm check:web-storage` -- expected: `0` illegal imports and `0` forbidden browser token storage usages.
- `pnpm --filter @maintainly/api lint && pnpm --filter @maintainly/api typecheck && pnpm --filter @maintainly/api test` -- expected: exit 0, all unit tests pass.
- `pnpm --filter @maintainly/api test:e2e` -- expected: exit 0 when Postgres is running (includes lifecycle flow, `CHECKLIST_INCOMPLETE`, and `Promise.all` concurrent `expectedVersion` race).
- `pnpm --filter @maintainly/web lint && pnpm --filter @maintainly/web typecheck && pnpm --filter @maintainly/web build` -- expected: exit 0.

**Manual checks (if no Playwright/Testcontainers installed):**
- Playwright and Testcontainers are not installed in this repo; manually walk a seeded work order through `ASSIGNED -> IN_PROGRESS -> ON_HOLD -> IN_PROGRESS -> COMPLETED -> Reject -> IN_PROGRESS -> COMPLETED -> VERIFIED` in the browser, verify `CHECKLIST_INCOMPLETE` (`409`) scrolls to the Checklist card, and open two tabs at the same version to confirm stale-version `409` shows the reload banner and preserves unsaved `completionNotes` after clicking *Reload latest*.
