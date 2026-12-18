// Build-time generator: derives Wisa'a browse "models" (practice sets) from the immutable Nafes
// training bank. Reads frozen modules read-only; writes ONLY cloudflare/published81/wisaa/catalog-data.mjs.
// Reassessment items (reassessment === true) are excluded so independent remeasurement stays unseen.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'cloudflare/published81/wisaa/catalog-data.mjs');
const compiled = await build({
  stdin: {contents: "import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions};", resolveDir: root},
  write: false, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent',
  plugins: [{name: 'catalog-env', setup(b) { b.onResolve({filter: /^cloudflare:workers$/}, () => ({path: 'x', namespace: 'c'})); b.onLoad({filter: /.*/, namespace: 'c'}, () => ({contents: 'export const env={};'})); }}],
});
const {questions} = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));

const assets = path.join(root, 'static-snapshot/assets');
const passages = {};
async function readPassages(dir) {
  for (const e of await fs.readdir(dir, {withFileTypes: true})) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) await readPassages(f);
    else if (e.name.endsWith('.json')) {
      try { const d = JSON.parse(await fs.readFile(f, 'utf8')); Object.assign(passages, d.passages || {}); } catch {}
    }
  }
}
await readPassages(assets);

const GRADE = {g3: {id: 'p3', stage: 'primary', ar: 'الثالث ابتدائي', n: 3}, g6: {id: 'p6', stage: 'primary', ar: 'السادس ابتدائي', n: 6}, g9: {id: 'm3', stage: 'middle', ar: 'الثالث متوسط', n: 9}};
const SUBJECT = {math: 'الرياضيات', reading: 'لغتي — القراءة', science: 'العلوم'};
const SET_SIZE = 10;

function passageOf(id) {
  const p = passages[id];
  if (!p) return null;
  if (typeof p === 'string') return {title: '', text: p};
  const text = p.text || p.body || (Array.isArray(p.paragraphs) ? p.paragraphs.join('\n') : '') || '';
  return text ? {title: String(p.title || ''), text: String(text)} : null;
}

const imgPath = q => '/assets/' + String(q.stimulus?.src || '').replace(/^\/?(assets\/)?/, '');
const imgExists = q => { try { return Boolean(q.stimulus?.src) && require_exists(path.join(root, 'static-snapshot', imgPath(q))); } catch { return false; } };
function require_exists(p) { return fsSync.existsSync(p); }
const usable = questions.filter(q => q.reassessment !== true && GRADE[q.grade] && SUBJECT[q.subject]
  && typeof q.question === 'string' && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.correct)
  && (!q.stimulus || (q.stimulus.type === 'image' && imgExists(q))) && (!q.passage || passageOf(q.passage)));

const items = {};
const usedPassages = {};
const groups = new Map();
for (const q of usable) {
  const key = q.grade + '|' + q.subject + '|' + (q.group || 'مهارات عامة');
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(q);
  items[q.id] = {
    q: q.question, o: q.options, c: q.correct, e: q.explanation || '', s: q.skill || '', h: q.hint || '',
    ...(q.passage ? {p: q.passage} : {}),
    ...(q.stimulus?.type === 'image' ? {img: imgPath(q), alt: q.stimulus.alt || 'شكل السؤال'} : {}),
  };
  if (q.passage) usedPassages[q.passage] = passageOf(q.passage);
}

const stemTemplate = q => String(q.question || '').replace(/[\d٠-٩.,/+\-×÷=()]+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 32);
const ansText = q => String(q.options?.[q.correct] ?? '').trim();

function diversifyUnitModels(list, numModels) {
  if (numModels <= 1) return [list];
  const buckets = Array.from({length: numModels}, () => []);
  const caps = Array.from({length: numModels}, (_, idx) => Math.floor(list.length / numModels) + (idx < list.length % numModels ? 1 : 0));

  // Keep shared-passage items together as atomic blocks so reading comprehension stays coherent.
  const passageGroups = new Map();
  const standalone = [];
  for (const q of list) {
    if (q.passage) {
      if (!passageGroups.has(q.passage)) passageGroups.set(q.passage, []);
      passageGroups.get(q.passage).push(q);
    } else {
      standalone.push(q);
    }
  }

  // Place passage blocks into the lightest bucket that can fit them cleanly.
  const pBlocks = [...passageGroups.values()].sort((a, b) => b.length - a.length || String(a[0].id).localeCompare(String(b[0].id)));
  for (const blk of pBlocks) {
    let best = 0;
    for (let i = 1; i < numModels; i++) {
      if (buckets[i].length < buckets[best].length) best = i;
    }
    buckets[best].push(...blk);
  }

  // Recompute target caps around already-placed passage blocks so model sizes remain balanced.
  const totalItems = list.length;
  const targetCap = i => Math.max(buckets[i].length, caps[i]);
  let overflow = buckets.reduce((s, b, i) => s + Math.max(0, b.length - caps[i]), 0);
  if (overflow > 0) {
    for (let i = numModels - 1; i >= 0 && overflow > 0; i--) {
      if (buckets[i].length < caps[i]) {
        const take = Math.min(overflow, caps[i] - buckets[i].length);
        caps[i] -= take;
        overflow -= take;
      }
    }
  }

  // Stratify standalone items by (skill, stemTemplate, ansText) and deal to the bucket with lowest collision penalty.
  const subGroups = new Map();
  for (const q of standalone) {
    const k = `${q.skill || ''}|${stemTemplate(q)}|${ansText(q)}`;
    if (!subGroups.has(k)) subGroups.set(k, []);
    subGroups.get(k).push(q);
  }
  const orderedSub = [...subGroups.values()]
    .map(arr => arr.sort((a, b) => (a.number || 0) - (b.number || 0) || String(a.id).localeCompare(String(b.id))))
    .sort((a, b) => b.length - a.length || String(a[0].id).localeCompare(String(b[0].id)));

  // Interleave items across subgroups so identical answers & templates spread evenly.
  const interleaved = [];
  let remaining = standalone.length;
  let round = 0;
  while (remaining > 0) {
    for (const arr of orderedSub) {
      if (round < arr.length) {
        interleaved.push(arr[round]);
        remaining--;
      }
    }
    round++;
  }

  const bucketAns = Array.from({length: numModels}, () => new Map());
  const bucketTpl = Array.from({length: numModels}, () => new Map());
  const bucketSkill = Array.from({length: numModels}, () => new Map());
  for (let i = 0; i < numModels; i++) {
    for (const q of buckets[i]) {
      const a = ansText(q), t = stemTemplate(q), sk = q.skill || '';
      bucketAns[i].set(a, (bucketAns[i].get(a) || 0) + 1);
      bucketTpl[i].set(t, (bucketTpl[i].get(t) || 0) + 1);
      bucketSkill[i].set(sk, (bucketSkill[i].get(sk) || 0) + 1);
    }
  }

  for (const q of interleaved) {
    const a = ansText(q), t = stemTemplate(q), sk = q.skill || '';
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < numModels; i++) {
      if (buckets[i].length >= targetCap(i)) continue;
      const ansPen = (bucketAns[i].get(a) || 0) * 100;
      const tplPen = (bucketTpl[i].get(t) || 0) * 18;
      const skPen = (bucketSkill[i].get(sk) || 0) * 3;
      const fillPen = buckets[i].length * 0.5;
      const score = ansPen + tplPen + skPen + fillPen;
      if (score < bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx < 0) {
      bestIdx = buckets.reduce((bi, b, i) => (b.length < buckets[bi].length ? i : bi), 0);
    }
    buckets[bestIdx].push(q);
    bucketAns[bestIdx].set(a, (bucketAns[bestIdx].get(a) || 0) + 1);
    bucketTpl[bestIdx].set(t, (bucketTpl[bestIdx].get(t) || 0) + 1);
    bucketSkill[bestIdx].set(sk, (bucketSkill[bestIdx].get(sk) || 0) + 1);
  }

  // Order items inside each model to prevent consecutive duplicate templates or identical answers (preserving passage adjacency).
  return buckets.map(arr => {
    const withP = arr.filter(q => q.passage);
    const noP = arr.filter(q => !q.passage);
    const out = [];
    const pool = [...noP];
    while (pool.length) {
      const prev = out[out.length - 1];
      let pickIdx = 0;
      if (prev) {
        let bestPen = Infinity;
        const pAns = ansText(prev), pTpl = stemTemplate(prev), pSk = prev.skill || '';
        for (let j = 0; j < pool.length; j++) {
          const cand = pool[j];
          const pen = (ansText(cand) === pAns ? 100 : 0) + (cand.correct === prev.correct ? 45 : 0) + (stemTemplate(cand) === pTpl ? 20 : 0) + ((cand.skill || '') === pSk ? 4 : 0);
          if (pen < bestPen) { bestPen = pen; pickIdx = j; if (pen === 0) break; }
        }
      }
      out.push(pool.splice(pickIdx, 1)[0]);
    }
    // Append grouped passage questions in their natural order.
    withP.sort((a, b) => String(a.passage).localeCompare(String(b.passage)) || (a.number || 0) - (b.number || 0));
    return [...withP, ...out];
  });
}

const models = [];
const units = [];
for (const [key, list] of groups) {
  const [g, s, group] = key.split('|');
  list.sort((a, b) => String(a.skill).localeCompare(String(b.skill), 'ar') || (a.number || 0) - (b.number || 0));
  const unitId = `${GRADE[g].id}-${s}-u${units.filter(u => u.gradeId === GRADE[g].id && u.subject === s).length + 1}`;
  units.push({id: unitId, gradeId: GRADE[g].id, subject: s, title: group});
  // Compute exact same model count as before so all 326 model IDs and unit counts stay 100% stable.
  let numModels = 0;
  for (let i = 0; i < list.length; i += SET_SIZE) {
    const rem = Math.min(SET_SIZE, list.length - i);
    if (rem < 4 && numModels > 0) continue;
    numModels++;
  }
  const distributed = diversifyUnitModels(list, Math.max(1, numModels));
  for (let idx = 0; idx < distributed.length; idx++) {
    const chunk = distributed[idx];
    const part = idx + 1;
    const skills = [...new Set(chunk.map(q => q.skill).filter(Boolean))];
    models.push({
      id: `nf-${GRADE[g].id}-${s}-${units.length}-${part}`,
      title: `${group} — نموذج ${part}`,
      track: 'nafes', source: 'nafes_training_bank',
      stage: GRADE[g].stage, gradeId: GRADE[g].id, gradeAr: GRADE[g].ar,
      subject: s, subjectAr: SUBJECT[s], unitId, unitAr: group, term: part % 2 ? 1 : 2,
      skills, items: chunk.map(q => q.id),
    });
  }
}
for (const m of models) { m.count = m.items.length; m.skills = [...new Set(m.items.map(id => items[id].s).filter(Boolean))]; }

// Break any remaining 3+ identical-answer-index streaks deterministically by swapping safe options (preserving exact correct answer text).
const POSITIONAL_OPT_RE = /(?:جميع|كل|لا\s*شيء)\s*(?:ما|مما)\s*سبق|أ\s*و\s*ب|ب\s*و\s*ج|الاثنان\s*معًا|الإجابتان\s*معًا/i;
const itemRefCount = new Map();
for (const m of models) for (const id of m.items) itemRefCount.set(id, (itemRefCount.get(id) || 0) + 1);
let streakBreaks = 0;
for (const m of models) {
  let runLen = 0, prevC = -1;
  for (let i = 0; i < m.items.length; i++) {
    const id = m.items[i];
    const it = items[id];
    if (!it || !Array.isArray(it.o) || !Number.isInteger(it.c)) continue;
    if (it.c === prevC) runLen++; else { prevC = it.c; runLen = 1; }
    if (runLen >= 3 && itemRefCount.get(id) === 1 && it.o.length >= 2 && !it.o.some(opt => POSITIONAL_OPT_RE.test(String(opt)))) {
      const nextIt = i + 1 < m.items.length ? items[m.items[i + 1]] : null;
      const avoid = new Set([prevC, ...(nextIt && Number.isInteger(nextIt.c) ? [nextIt.c] : [])]);
      let target = -1;
      for (let step = 1; step < it.o.length; step++) {
        const cand = (it.c + step + (i % it.o.length)) % it.o.length;
        if (!avoid.has(cand)) { target = cand; break; }
      }
      if (target < 0) target = (it.c + 1) % it.o.length;
      const origAnswer = it.o[it.c];
      const tmp = it.o[target];
      it.o[target] = origAnswer;
      it.o[it.c] = tmp;
      it.c = target;
      if (it.o[it.c] !== origAnswer) throw new Error('Answer invariant violated on ' + id);
      prevC = it.c;
      runLen = 1;
      streakBreaks++;
    }
  }
}

const header = '// GENERATED by scripts/build-wisaa-catalog-data.mjs from the immutable Nafes training bank. Do not edit.\n// Reassessment items are excluded. Answer keys stay server-side (never sent by public catalog endpoints).\n';
const body = `export const CATALOG_GENERATED_AT = ${JSON.stringify(new Date().toISOString().slice(0, 10))};\n`
  + `export const CATALOG_UNITS = ${JSON.stringify(units)};\n`
  + `export const CATALOG_MODELS = ${JSON.stringify(models)};\n`
  + `export const CATALOG_ITEMS = ${JSON.stringify(items)};\n`
  + `export const CATALOG_PASSAGES = ${JSON.stringify(usedPassages)};\n`;
await fs.writeFile(out, header + body, 'utf8');
console.log(JSON.stringify({bankRows: questions.length, usableItems: usable.length, units: units.length, models: models.length, passages: Object.keys(usedPassages).length, bytes: Buffer.byteLength(header + body)}));
