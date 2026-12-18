# Official Nafes references — 7 November 2026

The additive source directory `/learning-sources` links to the publisher. It neither republishes PDF question content nor implies ETEC endorsement of platform-authored exercises. `/learning-sources.json` records provenance and verification scope.

## Sources checked

- Publisher portal: https://eservices.etec.gov.sa/ar/programs/nafs — page read; last update displayed 20 September 2026.
- Current outcomes document: https://media.etec.gov.sa/media/sszdnh2h/نواتج-التعلم-2026.pdf — retrieved and read. Grade 3 covers reading/math and cumulative grades 1–3; grade 6 reading/math/science, grades 4–6; grade 9 reading/math/science, grades 7–9.
- Six model URLs were followed from the portal, not guessed. The page calls them preparation models (نماذج تهيئة), not previously administered examination papers.

| Model | Official URL | Verification |
| --- | --- | --- |
| Grade 3 A | https://media.etec.gov.sa/media/xrsnq2oo/preparation-form-a-3rdgrade-ar.pdf | PDF text retrieved, 10 pages |
| Grade 3 B | https://media.etec.gov.sa/media/e0mdmekl/preparation-form-b-3rdgrade-ar.pdf | PDF text retrieved, 10 pages |
| Grade 6 A | https://media.etec.gov.sa/media/j2pgnt0a/preparation-form-a-6thgrade-ar.pdf | Follow-up 8 November: PDF text retrieved, 12 pages; three subject sections and answer-key section read; no automatic import |
| Grade 6 B | https://media.etec.gov.sa/media/y5tljfa2/preparation-form-b-6thgrade-ar.pdf | PDF text retrieved, 12 pages |
| Grade 9 A | https://media.etec.gov.sa/media/zhpbzrhn/preparation-form-a-9thgrade-ar.pdf | PDF text retrieved, 12 pages |
| Grade 9 B | https://media.etec.gov.sa/media/yn3l35gc/preparation-form-b-9thgrade-ar.pdf | PDF text retrieved, 12 pages |

## What this verifies

This establishes official source provenance, subject/grade scope, and preparation-model availability on the publisher portal as of the date above. The generated bank must remain labelled as platform-authored practice. Source alignment alone does not certify an item's answer, educational quality, or complete curriculum coverage.

Arabic PDF extraction contains reversed runs and malformed spacing. Do not automatically import question stems, numeric values, answer keys, or indicator text without checking the actual page. The earlier Grade 6 A retrieval gap was resolved on 8 November; this confirms source content availability, not correctness of automatic question extraction. Reading one mathematical source page per retrieval resolved the initially truncated results for pages 29–31.

The following printed-page references were checked for the new mathematical template work; they establish target-skill alignment, not validation of every generated item:

| Grade | Skill | Outcome ID | Printed page |
| --- | --- | --- | --- |
| 6 | Decimal representation | `3-1-1-4-6` | 22 |
| 6 | Integer operations | `1-2-1-4-6` | 22 |
| 6 | Ratio / percentage | `4-2-1-4-6` | 23 |
| 6 | Fraction operations | `5-2-1-4-6` | 23 |
| 6 | Decimal operations | `6-2-1-4-6` | 23 |
| 6 | Area / volume | `2-3-3-4-6` / `3-3-3-4-6` | 25 |
| 6 | Mean / median / mode / range | `1-2-4-4-6` | 26 |
| 9 | Integer operations | `2-2-1-4-9` | 27 |
| 9 | Ratio / percentage | `3-2-1-4-9` | 28 |
| 9 | Linear equations | `3-2-2-4-9` | 29 |
| 9 | Pythagorean theorem | `3-1-3-4-9` | 29 |
| 9 | Slope | `1-2-3-4-9` | 30 |
| 9 | Range | `1-2-4-4-9` | 31 |
| 9 | Probability | `1-3-4-4-9` | 31 |

Grade 3 mathematical indicators are on printed pages 18–20. A generic supplementary-angle exercise is a prerequisite, not automatically evidence of covering the complete grade 9 polygon/parallel-line indicator `1-1-3-4-9`.

Before a comprehensive coverage claim, audit each bank item against a versioned outcome/indicator and cognitive level, independently verify its answer and distractors, check diagrams against the same numerical data as the solver, and report which indicators remain uncovered. Changing option order does not create a new question. Reassessment should exclude recently studied item families.

## Integration

Import `officialResourceAssets` from `cloudflare/published81/official-resources.js` and spread it into the existing GET/HEAD asset map. The module has no network fetch, database mutation, authentication logic, or third-party code. Existing private-review authorization must wrap these routes exactly as it wraps the other review pages.

The page uses a local stylesheet/script, progressively enhanced grade filtering, descriptive external links, and the original platform name/colors. No external font or image request is required. A real browser check of mobile width, keyboard focus, source links, and filtering remains part of parent integration QA.
