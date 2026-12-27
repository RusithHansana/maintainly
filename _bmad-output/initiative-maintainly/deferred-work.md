
- source_plan: `_bmad-output/initiative-maintainly/tickets/epic-work-order-lifecycle-field-execution/tickets/story-comments-and-s3-photo-attachments-plan.md`
  summary: Validate uploaded photo magic bytes (JPEG/PNG/WebP signatures) in addition to client-supplied `file.mimetype` in `UploadAttachmentUseCase`.
  evidence: Quick review noted `UploadAttachmentUseCase` currently trusts `file.mimetype` alone; adding magic-byte verification hardens attachment downloads against spoofed `Content-Type` payloads.
