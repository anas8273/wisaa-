# Product responsibility — 8 November 2026

The user delegates routine product, UX, full-stack, educational-quality and QA decisions to the implementing agent. Do not wait for the user to enumerate obvious defects or repeatedly request continuation. Follow `docs/quality/NAFES_WORKFLOW_AR.md` and update `docs/quality/acceptance.json` as the single current acceptance ledger. These instructions supplement, not replace, the isolation rules below.

- Begin from the actual current source/deployed version and outstanding acceptance conditions, not a fresh undirected audit. Preserve good established design.
- For each change: identify the user outcome, reproduce the failure, implement the smallest coherent fix, validate the built result, and request a separate reviewer for consequential logic.
- Name evidence accurately: source inspection, isolated test, real browser, hosted real identity, physical device, and subject review are different evidence types. A harness test is not a mobile browser test.
- Treat untested, blocked, partial and failed conditions as open. Do not infer overall readiness from a test count, screenshots, or a subjective numerical rating.
- Run `npm run check:quality` to inspect the ledger. `npm run check:launch` is the public-readiness gate and must fail while required acceptance is missing; passing the software regression command is not launch acceptance.
- Track necessary improvements discovered by professional judgment, with priority and observable acceptance. Do not change technology, add animation, or redesign the entire site merely to call it modern.
- Do not repeat unchanged successful checks without a dependency or an unresolved concern. Keep one current backlog, consolidate overlapping findings, and never quietly drop an unverified condition.
- Continue authorized implementation through tested private updates. Public access and production bindings remain outside this authorization. Ask only for an unavailable account/device action or a decision that materially changes scope, privacy, cost, or publication.

# Previous isolation decision — 7 November 2026

The user now explicitly requests a private review URL that works in the user's own mobile browser. This new independent Sites project is authorized for that review. The public upgrade-nafes.top site and its production database remain untouched.

The canonical product remains public release 81 plus the pending additive fixes copied from the local canonical draft. Keep the fourteen cloudflare/published81/modules files byte-identical to module-manifest.json. No legacy Sites23 product code is an implementation baseline.

The native Sites bridge here is a staging-only identity adapter behind the owner-private Sites gateway. It may use real verified Sites account headers only. Never configure synthetic users or production sessions, secrets, database bindings or Google credentials in this hosted review. All private data uses review81_ tables. The canonical source package keeps original Google authentication; staging does not establish live Google acceptance.

Build using npm run build. The static snapshot is pinned and verified, with namespaced assets to avoid asset-first hosting bypass. Migration 0000 contains schema only for this new isolated database. Native publication and project identity belong to the parent owner agent.
