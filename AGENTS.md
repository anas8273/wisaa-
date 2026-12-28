# AGENTS.md — Wisaa (`وِساع`) v5.0 Standalone Repository

This repository (`https://github.com/anas8273/wisaa-`, branch `main`) is the standalone, production-ready source of the **Wisaa (`وِساع`) v5.0** Saudi educational platform built on Cloudflare Workers + D1 + Static Assets.

Always respond to the owner (Anas) in clear Arabic unless asked otherwise.

## Start Here
1. Read `WISAA_HANDOFF_V5_AR.md` and `README.md` for current `v5.0` status, architecture, invariants, and launch checklist (`EB-01..EB-07`).
2. Reference product docs live in `project/docs/wisaa/` (`OPERATIONS_AR.md`, `BRAND_GUIDELINES_AR.md`, `DECISIONS_AR.md`, `COMMERCIAL_MODEL_AR.md`, `CONTENT_COVERAGE_AR.md`).
3. Do **not** search for legacy Nafes archive paths (`handoff/`, `project/docs/nafes-audit/`, `project/docs/quality/acceptance.json`, or `upgrade-nafes.top` workflows) — they were intentionally excluded from this clean Wisaa repository.

## Mandatory Build & Verification Commands (`project/`, Node >= 22.13)
```bash
cd project
npm ci
node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
```

Run core verification suites after code changes (all Linux-compatible):
```bash
node scripts/check-wisaa-platform.mjs
node scripts/check-wisaa-question-types.mjs
node scripts/check-wisaa-initiatives-audio.mjs
node scripts/check-wisaa-omr.mjs
node scripts/check-wisaa-complete.mjs
node scripts/check-wisaa-phase4.mjs
node scripts/check-wisaa-rc-ops.mjs
node scripts/check-wisaa-integration.mjs
node scripts/rehearse-wisaa-release-recovery.mjs
node scripts/check-wisaa-browser-fallback.mjs
```
*(Note: `check-wisaa-documents.mjs` additionally invokes Windows Microsoft Word 16 COM. Browser scripts `check-wisaa-browser-e2e.mjs`, `capture-wisaa-visual.mjs`, `capture-initiative-audio-proof.mjs`, and `check-visual-e2e.mjs` use `scripts/lib/wisaa-browser-cdp.mjs` to auto-discover Chrome/Edge/Chromium cross-platform and automatically fall back to a running user browser at `WISAA_CDP_URL` / `http://127.0.0.1:9222` if headless launch fails; set `WISAA_USE_USER_BROWSER=1` to prefer the running user browser first. See `.agents/skills/browser-fallback/SKILL.md` for full local & cloud agent fallback rules.)*

## Non-Negotiable Engineering Invariants
- **Worker bundle budget:** `dist/public-draft/worker.js` compressed with `gzip -9` MUST stay `<= 2.75 MiB` (Cloudflare limit `2.92 MiB`; baseline `2.7196 MiB`).
- **Frozen Nafes modules:** The 14 files in `project/cloudflare/published81/modules/` matching `module-manifest.json` MUST remain byte-identical (`FROZEN_DIFF_LEN = 0`).
- **OMR coordinate lock:** Keep `studentY0 = 72` in `omr-sheet.mjs` (`check-wisaa-omr.mjs` 19/19).
- **Initiatives bundle budget:** Combined gzip for initiatives modules MUST stay `< 48 KiB` (`check-wisaa-initiatives-audio.mjs` 7/7).
- **Security & CSP:** No inline `<script>`, no `eval`, no unsanitized `innerHTML`, no protocol-relative (`//`) or traversal (`..`) SVG fetches, no ReDoS regexes, and `WISAA_TEST_CLOCK` must never be enabled in hosted environments.
- **No hardcoded ministry defaults:** Never reintroduce hardcoded `وزارة التعليم` defaults in print outputs.
- **No secrets in Git:** Never commit API keys, OAuth secrets, or `.env` files with credentials. Use Cloudflare Secrets / environment variables (`GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` with automatic fallback).
- **Cache busting:** Whenever offloaded browser JS/CSS assets under `project/cloudflare/published81/wisaa/` change, bump `ASSET_VER` / `CACHE_NAME` consistently.
