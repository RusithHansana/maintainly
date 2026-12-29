
- source_plan: `_bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/tickets/story-comments-and-s3-photo-attachments-plan.md`
  summary: Validate uploaded photo magic bytes (JPEG/PNG/WebP signatures) in addition to client-supplied `file.mimetype` in `UploadAttachmentUseCase`.
  evidence: Quick review noted `UploadAttachmentUseCase` currently trusts `file.mimetype` alone; adding magic-byte verification hardens attachment downloads against spoofed `Content-Type` payloads.

- source_plan: `_bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/tickets/story-pure-domain-businesscalendar-async-slaclockport-wiring-and-s-plan.md`
  summary: Validate `timeZone` as an IANA timezone in `packages/contracts/src/sla.ts` (or in `PUT /sla/calendar` controller/use-case) during Story 3.2.
  evidence: `businessCalendarFields.timeZone` currently checks only `z.string().trim().min(1)`, while `arch-epic-sla-engine-business-calendar.md` line 127 assigns `IANAZone.isValidZone` validation to `PUT /sla/calendar` in Story 3.2.

- source_plan: `_bmad-output/initiative-maintainly/tickets/epic-sla-engine-business-calendar/tickets/story-bullmq-1-minute-sla-alert-monitor-and-idempotent-event-emiss-plan.md`
  summary: Optimize `PrismaSlaMonitorRepository.findOpenCandidates` with unnotified-flag / index predicates for large open work-order tables.
  evidence: Currently `findOpenCandidates` filters only `status: { notIn: EXCLUDED_STATUSES }` and evaluates `BusinessCalendar` thresholds in memory; acceptable for single-tenant demo scale, worth tightening if open order volume grows.
