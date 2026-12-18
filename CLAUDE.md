# Wisaa (`وِساع`) v5.0 — Current Agent Entry Point

> **Supersedes all earlier Nafes (`upgrade-nafes`) transfer notes below.**

This repository (`https://github.com/anas8273/wisaa-`, branch `main`) is the standalone **Wisaa (`وِساع`) v5.0** repository.

1. Read `AGENTS.md` and `WISAA_HANDOFF_V5_AR.md` first.
2. Read `project/AGENTS.md` and `project/docs/wisaa/OPERATIONS_AR.md` for build, D1 migration, and verification details.
3. Respond to Anas in clear Arabic.
4. Ignore legacy Nafes archive paths (`handoff/`, `project/docs/nafes-audit/`, `project/docs/quality/acceptance.json`) — they are intentionally excluded from this clean Wisaa repository.

## Quick Commands (`project/`, Node >= 22.13)
```bash
cd project
npm ci
node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
node scripts/check-wisaa-platform.mjs
node scripts/check-wisaa-omr.mjs
node scripts/check-wisaa-integration.mjs
```

## Non-Negotiable Invariants
- `dist/public-draft/worker.js` (`gzip -9`) `<= 2.75 MiB` (baseline `2.7196 MiB`).
- Keep the 14 frozen baseline files in `project/cloudflare/published81/modules/` byte-identical to `module-manifest.json`.
- Keep `studentY0 = 72` in `omr-sheet.mjs` and initiatives gzip `< 48 KiB`.
- Never commit secrets or API keys (`GEMINI_API_KEY*`, OAuth secrets, Cloudflare credentials).
