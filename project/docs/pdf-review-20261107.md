# PDF review - 7 November 2026

This review concerns the canonical draft based on public release 81. No production configuration, login, student record or deployment was changed by this PDF task.

## Changes

- The generated PDF engine now has a shared Arabic typography system: 17px main text, 15.5px tables, 14px metadata and 26/22/19px heading hierarchy. It applies to generated test papers, activities, skill plans, weekly plans, classroom reports and followup plans. Original imported worksheet page artwork remains unchanged.
- Duplicate content brands and repeated government labels in the summary are hidden while school and teacher data remain. The shared header, slim footer, links and page numbers are retained.
- The summary option is labelled "ملخص النتائج". It no longer promises one page when readable font sizing requires pagination.
- The PDF progress message now shows the current rendered page rather than leaving one static preparation message throughout rasterization.
- Three affected effective browser assets now supply the export engine's existing authorization callback for report PDF, remedial-plan/worksheet PDF and operations PDF. This rechecks the teacher session before bytes are delivered and when the prepared-notice download/view actions are clicked. School/director export already supplied such a callback.
- The existing guarded repair isolating optional UUID telemetry after successful PDF delivery is retained.

All 14 recovered baseline modules remain byte-identical. Browser asset changes have exact SHA256 and unique-call guards; the PDF engine build patch additionally identifies its event/CSS/render call through the parsed JavaScript AST. Runtime asset transformations and callback AST structure are checked by regression tests. A changed or already-patched input is rejected.

## Verification

`node scripts/check-public81-pdf-protected.mjs /absolute/evidence-directory` passes eight groups:

1. Real baseline/candidate Worker routing and async authorization callback AST checks for all three affected browser assets; drift and double patching rejected.
2. Shared generated-document style and original baseline integrity.
3. Unauthenticated requests to the real teacher context, assignments, assignment detail and remediation endpoints return 401. An isolated local database and deliberately invalid OAuth configuration are used only to reach the normal authentication boundary; no login flow or account is fabricated.
4. The actual extracted `pdf()` loop with the real bundled PDF library creates a parseable A4 PDF (595.28 by 841.89 points) from a deterministic raster.
5. A session denied before render produces no render or delivery.
6. A session revoked after render produces no delivery.
7. A real render error propagates and is not counted as delivery.
8. Actual prepared-notice download/view handlers recheck access and revoke both blob URLs after denial.

`node scripts/check-public81-pdf-notification.mjs` passes seven groups. The unpatched baseline intentionally reproduces the optional-notification failures.

## Limits

- The deterministic PDF smoke raster does not certify visual pagination, text alignment or every PDF document type.
- The root reviewer exercised a real student skill-plan export through the browser to its prepared notice. The cloud browser could not confirm native download receipt or inspect a blob PDF viewer; neither is recorded as passed.
- A real signed-in teacher flow from created link to analysis to remedial-plan PDF, actual mobile file receipt, printed output and a full visual review of all generated/imported document types remain acceptance work.
- This local result does not establish that the original public-domain PDF complaint has been fixed in production. The public domain was not changed by this task.

## Follow-up review, 7 November 2026

- Browser DOM confirmed the real quick-test questions at 24px and answer text at 20px, with the self-hosted IBM Plex Sans Arabic font alias. Desktop quick-test view had no horizontal overflow. Complete mobile screen acceptance remains open.
- Generated-document selectors now cover question stems, answer letters, worksheets, and footer text. Eight grade/subject document builders and the exact 14-module baseline pass source checks. Imported worksheet artwork requires separate redesign to change its lettering.
- Private review now provides owner-only admin/free/premium/expired account modes backed by the original entitlement gates. Tests cover the free-link ledger, activation request, expiration, stale tabs, ownership, and CSRF.
- Teacher API journey now includes an incorrect response and pending learner, guided support, a separate reassessment, and a 0-to-100 comparison with original scores preserved. These are isolated API checks, not real Google sign-in acceptance.
- Review PDF delivery uses an authenticated, user-submitted HTTP attachment. The browser generates the PDF and submits it only when the user presses Download; the server validates the active account, CSRF token, review mode, file signature and size, then returns the PDF without retaining it. The earlier temporary R2 link design was removed after private publication failed and its tab-change cleanup could invalidate a download in progress.
- PDF logo preprocessing is capped at 832 pixels per side, reducing the pixel-read buffer from 81 MB to at most 2.77 MB. Stage progress is visible and the UI yields before heavy work.
- Browser export attempts did not yield a received PDF. A print attempt showed the report-page preparation timeout. Other attempts produced browser inspection timeouts. This is unresolved acceptance evidence, not a successful end-to-end export. No full visual PDF review or Android receipt is claimed.
- The private review student cookie has changed to a partitioned v2 cookie. Existing review participants may need to rejoin with their saved token or code. Stored attempts and grades are retained. Actual embedded-browser cookie acceptance remains open.
- Google sign-in, genuine subscription activation, full hosted teacher UI acceptance, every PDF page, and the physical Android download still require acceptance. Publication is limited to the owner-private review project.

## Direct attachment repair

- The private download stays in the same browsing context. It does not depend on a foreground popup, a remotely stored file, or a timed URL.
- Embedded review pages offer a standalone-page link before export begins, including when PDF preparation cannot complete.
- The R2 binding is no longer required. The existing isolated review database and owner-only audience are preserved.
- Source inspection found no deterministic resource-path or CSP defect in the earlier report-frame timeout. The latest cloud-browser attempt failed with an `Emulation.setFocusEmulationEnabled` protocol timeout, so native mobile receipt remains unverified.
