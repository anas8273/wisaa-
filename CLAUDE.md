# Current development reference

Continue in `project/` on the local review branch `review/nafes-reference-20261126`. Read `project/README.md`, `project/docs/nafes-audit/REFERENCE-20261126-AR.md` and `project/docs/quality/acceptance.json` first. The sections below record the original source transfer. Resolve later decisions and evidence through the current release record.

# GitHub continuation — historical import instructions

The owner has chosen one private source repository: anas8273/upgrade-nafes, https://github.com/anas8273/upgrade-nafes. This repository is now the continuation source. Do not ask Anas to find the repository or download the old chat attachments. Read START_HERE_AR.txt and AUDIT_AND_COMPLETE_AR.md, then the historical provenance and project instructions below.

- The byte-preserving source import is commit e3c346da583d4b15667c34b9f91475f0a93f3858. Product code remains Lab v15; the independent Journey delta still needs integration. No production deployment or product merge was performed during the GitHub transfer.
- Start from main, make changes on an appropriate work branch, test affected behavior, commit and push to this same private repository. Routine source edits and branch pushes are authorized by the owner's handoff request. Use existing authenticated GitHub access; never request credentials in chat.
- First reconcile handoff/pending-journey/ with project/. Ten of twelve files merge textually; review-entry.js and check-public81-integration.mjs require conflict resolution. Four files changed in both branches and require semantic review even when the textual merge is clean. Preserve all v15 additions.
- The root .github/workflows/verify-source.yml checks the canonical snapshot build and acceptance-ledger integrity. It does not establish launch acceptance. Keep check:launch honest while hosted identity/services or other mandatory evidence remains open.
- The desired final deployment is the existing upgrade-nafes.top service after the tested release is ready and approved. Verify the actual Cloudflare account, Worker, database, assets and authentication at that time. The repository currently has no production deployment credentials or automated production deployment.
- FILES_SHA256.json and SOURCE_PROVENANCE.json describe the recovered archive and import baseline. Later GitHub documentation/code commits are recorded by Git; do not expect the historical archive manifest to describe later working-tree edits.
- Earlier statements below about no identified GitHub repository are historical export context and are superseded by this section. All original source limitations and staging-isolation rules still apply.

---

# Nafes continuation handoff — 10 November 2026

Read START_HERE_AR.txt, HANDOFF_AR.md, SOURCE_PROVENANCE.json, then project/AGENTS.md and project/docs/quality/NAFES_WORKFLOW_AR.md. Follow the full task in AUDIT_AND_COMPLETE_AR.md. Respond to Anas in Arabic.

## What you have

- project/ is the restored development source from Sites Lab v15, commit 807d01eaa2d54802ae97d062d2e669fd342d5388. It is the main working tree.
- handoff/pending-journey/ preserves independent unmerged learning-journey and draft-state improvements from 9eb3c04313ba24f0a678ff0d9ae67e67345b0be1. Its shared product base is Lab v13 c66590167facb1c281c8463ed567507efe5ce8cf. Compare before implementing; do not replace v15 wholesale.
- handoff/candidate-history/ retains historical candidate code and text reports. v15 already incorporates adapted versions of these fixes; do not rerun their public-v81 patch installers blindly.
- This is an actual source-and-assets handoff, not the earlier 23 KB recovery kit. It is still unfinished development. No original precompiled TypeScript, production database contents, secrets, OAuth credentials, or uncommitted files from inaccessible old sessions are claimed.
- Source repositories are managed by ChatGPT Sites, not an identified GitHub repository. Their temporary credentials are deliberately not exported. This local copy can be developed without authenticating to Sites or GitHub.

## Start autonomously

1. Inspect local tools; project/ requires Node >=22.13.0. Install its locked dependencies with npm ci from project/ when needed.
2. Read the current acceptance ledger; preserve its honest partial/blocked states.
3. Reconcile the 12-file Journey delta with v15. Four paths changed on both branches; details are in handoff/pending-journey/comparison.json. Review significant logic independently if tools permit.
4. Fix and validate the remaining teacher/student journey, UI/UX/mobile, real identity, failure recovery, and PDF delivery issues. Do not ask Anas to enumerate known defects again.
5. Keep one working product in project/. A local Git repository/branch is appropriate for reversible history. Do not connect or push a new remote without identifying the destination and user authorization.

## Correct local commands

Run these inside project/:

    npm ci
    node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
    npm run dev -- --host 127.0.0.1 --port 8787

Use http://127.0.0.1:8787. npm run dev builds automatically, so skip a redundant standalone build when inputs are unchanged and a server start is all that is needed. npm run check:quality validates ledger bookkeeping; npm run check:launch must remain nonzero while mandatory acceptance is open.

IMPORTANT: project/README.md is retained as historical source but its build-output sentence is outdated. npm run build invokes build-review-site.mjs, creates the Sites staging adapter, and removes dist/public-draft at the end. It is NOT the canonical production/local build command. Use the explicit snapshot command above. npm start requires a prior canonical build.

The local runner uses an ephemeral isolated database and does not read .env or production Wrangler credentials. --teacher-qa is an explicitly synthetic local fixture, not proof of real Google login. Do not claim a real-account test from it.

## Deployment after acceptance

The desired eventual destination is the existing upgrade-nafes.top service. Verify current Cloudflare account, domain binding, Worker, assets, database, authentication and release configuration at deployment time. Prior notes mention upgrade-nafes-preview as production, not staging; recheck it. Never deploy the private Sites identity adapter or review81_ database assumptions to the public Worker.

The owner must approve the specific tested release before public deployment. Prepare a concrete diff, verification results, recovery plan and deployment commands first. No production writes, DNS changes, database migrations, external messages or charges during the initial handoff/inspection. Request only the actual account sign-in or missing access needed at that point; never passwords/tokens in chat.

## Evidence limits

The exporter installed dependencies, rebuilt the canonical snapshot and checked the ledger; this is not a fresh full-platform audit or Windows/browser/device acceptance. Historical tests remain labelled historical. Browser screenshots were not exported; two historical image references were removed from the export ledger only, with the original ledger preserved. Product source fingerprint and acceptance statuses are unchanged.

At export, Sites metadata unexpectedly reports Lab's audience as public despite its private title, whereas Journey is custom. No access change was made. Treat the privacy state as a concrete follow-up item; do not promise the Lab URL is private or use it as proof of authenticated acceptance.
