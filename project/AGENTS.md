# Project Agent Instructions — Wisaa (`وِساع`) v5.0

Read `../AGENTS.md` and `../WISAA_HANDOFF_V5_AR.md` first. This `project/` directory contains the active Wisaa v5.0 Cloudflare Worker codebase, D1 migrations (`cloudflare/migrations/0001..0014`), verified static snapshot (`static-snapshot/`), and build/QA scripts (`scripts/`).

## Rules for Changes inside `project/`
1. **Preserve the 14 frozen baseline modules:** Keep all 14 files in `cloudflare/published81/modules/` byte-identical to `cloudflare/published81/module-manifest.json`. Place Wisaa product changes under `cloudflare/published81/wisaa/` or the approved patch modules.
2. **Build before testing:** Run `node scripts/build-public81-draft.mjs --static-snapshot static-snapshot` to produce `dist/public-draft/worker.js` and verify `gzip -9` stays `<= 2.75 MiB` (baseline `2.7196 MiB`).
3. **Never touch `upgrade-nafes.top`:** Production deployment targets Wisaa's own dedicated Cloudflare Worker and D1 database (initially staging/preview on `*.workers.dev`, then the official Wisaa domain).
4. **Preserve strict invariants:**
   - `studentY0 = 72` in `omr-sheet.mjs`
   - Initiatives gzip `< 48 KiB` (`check-wisaa-initiatives-audio.mjs`)
   - Strict CSP (no inline scripts, no `eval`, no unsafe `innerHTML`)
   - No `WISAA_TEST_CLOCK` in hosted environments
   - Never commit secrets or API keys (`GEMINI_API_KEY*`, `GOOGLE_CLIENT_SECRET`, etc.)
5. **Validate every change honestly:** Run the affected `scripts/check-wisaa-*.mjs` suites and distinguish clearly between local Miniflare/unit evidence, real browser evidence, and hosted Cloudflare evidence.
6. **Legacy archive note:** Old Nafes audit files (`docs/quality/acceptance.json`, `docs/nafes-audit/`) are intentionally excluded from this standalone Wisaa repository; do not rely on `npm run check:quality` or `npm run check:launch` here.
