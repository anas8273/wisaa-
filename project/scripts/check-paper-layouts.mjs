// Structural checks of real bank questions in generated papers. Browser A4
// measurements and actual PDF page inspection are intentionally separate.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {PAPER_LAYOUT_STYLE,renderPaperLayout} from '../cloudflare/published81/paper-layouts.mjs';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';
import {patchPublic81Easy} from '../cloudflare/published81/easy-build-patch.mjs';
import {patchTeacherControls} from '../cloudflare/published81/teacher-controls-build-patch.mjs';
import {additionalCatalog} from '../cloudflare/published81/question-variety.mjs';
import {catalogContract} from './catalog-contract.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'docs/paper-layout-checks.json'));
const banks=await Promise.all(['questions','supplemental-questions','practice-extension','reassessment'].map(async n=>JSON.parse(await fs.readFile(path.join(root,'static-snapshot/assets/'+n+'.json'),'utf8'))));
const passages=Object.assign({},...banks.map(b=>b.passages||{}));
const immutable=await fs.readFile(path.join(root,'cloudflare/published81/modules/pdf-assets.js'),'utf8');
const patched=patchTeacherControls(patchPublic81Easy(patchPublic81Pdf(immutable).code).code);
parse(patched.code,{ecmaVersion:'latest',sourceType:'module'});
const asset=(await import('data:text/javascript;base64,'+Buffer.from(patched.code).toString('base64'))).files['/easy-client.js'].body;
// Import and execute the actual runtime growth patch inside Workers, including
// its immutable markers. The previous source-only test missed a 503 here when
// layout fields changed the exact draft marker consumed by patchClient().
const compiled=await build({stdin:{contents:`
import {patchClient} from './cloudflare/published81/modules/growth-entry.js';
import {nafsQuestionBank,nafsActivityBank} from './cloudflare/published81/modules/worker-v46.js';
import {registerAdditionalQuestions,patchVarietyClient} from './cloudflare/published81/question-variety.mjs';
registerAdditionalQuestions(nafsQuestionBank,nafsActivityBank);
export default {fetch(request,env){
 if(new URL(request.url).pathname==='/catalog')return Response.json({questions:nafsQuestionBank});
 return new Response(patchVarietyClient(patchClient(env.CLIENT_SOURCE)));
}};`,resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const runtime=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',bindings:{CLIENT_SOURCE:asset}});
let all,runtimeClient;
try{
 const catalog=await runtime.dispatchFetch('https://paper-layout.test/catalog');assert.equal(catalog.status,200);all=(await catalog.json()).questions;
 const response=await runtime.dispatchFetch('https://paper-layout.test/easy-client.js');assert.equal(response.status,200,'The full client must survive the recovered growth patch instead of returning 503');runtimeClient=await response.text();
}finally{await runtime.dispose();}
assert.equal(all.length,catalogContract.questions);assert.equal(new Set(all.map(q=>q.id)).size,catalogContract.questions);
assert.equal(additionalCatalog.questions.length,catalogContract.additionalQuestions);
assert.equal(additionalCatalog.questions.filter(q=>q.origin==='computed-math-template').length,512);
assert.equal(additionalCatalog.questions.filter(q=>q.origin==='authored-transfer-question').length,646);
assert(additionalCatalog.questions.every(q=>all.some(row=>row.id===q.id)));
parse(runtimeClient,{ecmaVersion:'latest'});
assert(runtimeClient.includes('window.NafsSelection?.remember(qs);remember();updatePreview();'));
assert(runtimeClient.includes('easy-practice-v2.json'));
assert(runtimeClient.includes('easy-supplemental-v2.json'));
assert(runtimeClient.includes('function mountTeacherControls'));
assert(runtimeClient.includes('function mountPaperControls'));
assert(runtimeClient.includes('المصادر الرسمية ونواتج التعلّم'));
assert(runtimeClient.includes("paperLayout:document.querySelector('input[name=\"paper-layout\"]:checked')?.value||'sidebar'"));
const context=vm.createContext({window:{}});
vm.runInContext(await fs.readFile(path.join(root,'static-snapshot/assets/nafs-text.js'),'utf8'),context);
vm.runInContext(await fs.readFile(path.join(root,'static-snapshot/assets/question-visuals.js'),'utf8'),context);
const options={formatText:context.window.NafsText.format,renderVisual:context.window.NafsQuestionVisuals.render,passages};
const checks=[{name:'full-final-client-through-immutable-growth-patch-and-variety-runtime',pass:true,questions:all.length,newComputedQuestions:512}];
{
 const questions=all.filter(q=>q.grade==='g6'&&q.subject==='science'&&!q.passage).slice(0,30);
 const draft={grade:'g6',subject:'science',title:'فحص كثافة الورقة',paperLayout:'sidebar'};
 for(const answer of [false,true]){
  const html=renderPaperLayout({...options,draft,questions,answer});
  assert.equal((html.match(/class="nafs-sheet-page"/g)||[]).length,1,'Thirty contiguous items must reach measured pagination together, not be stranded in six-item source chunks');
 }
 checks.push({name:'thirty-contiguous-items-share-one-measured-pagination-source-for-student-and-key',pass:true});
}
for(const grade of ['g3','g6','g9'])for(const subject of ['math','reading','science']){
  if(grade==='g3'&&subject==='science')continue;
  const seen=new Set(),questions=all.filter(q=>{if(q.grade!==grade||q.subject!==subject||seen.has(q.id))return false;seen.add(q.id);return true;});
  assert(questions.length>=30);
  // Include every bank question for this path, so uncommon stimuli and long
  // passages are structurally exercised rather than only the first sample.
  for(const layout of ['classic','sidebar','mono']){
    const draft={grade,subject,title:'مراجعة <آمنة>',school:'مدرسة "الاختبار"',teacher:'المعلم',paperPurpose:'worksheet',paperLayout:layout};
    const student=renderPaperLayout({...options,draft,questions}),teacher=renderPaperLayout({...options,draft,questions,answer:true});
    const questionNumbers=[...student.matchAll(/class="sheet-question" data-question-id="([^"]+)" data-question-number="(\d+)"/g)];
    assert.deepEqual(questionNumbers.map(m=>m[1]),questions.map(q=>q.id));
    assert.deepEqual(questionNumbers.map(m=>Number(m[2])),questions.map((q,i)=>i+1));
    assert.equal((student.match(/class="sheet-option-letter"/g)||[]).length,questions.length*4);
    assert.equal((teacher.match(/class="exam-answer"/g)||[]).length,questions.length);
    assert(!student.includes('class="sheet-answer-table"'));
    assert(!student.includes('data-correct'));
    assert(!teacher.includes('class="sheet-bubble"'));
    assert(student.includes('مراجعة &lt;آمنة&gt;'));
    assert(!student.includes('<آمنة>'));
    const studentPages=student.split('<section class="nafs-sheet-page"').slice(1);
    let covered=0;
    for(const page of studentPages){
      const nums=page.match(/data-question-numbers="([^"]+)"/)[1].split(',').map(Number);
      const questionIds=[...page.matchAll(/class="sheet-question" data-question-id="([^"]+)"/g)].map(m=>m[1]);
      assert.equal(questionIds.length,nums.length);
      for(const [i,id]of questionIds.entries())assert.equal(id,questions[nums[i]-1].id);
      assert(questionIds.length<=60,'source segments are bounded; measured A4 layout determines physical pages');
      if(layout==='sidebar'){
        const answerIds=[...page.matchAll(/data-answer-for="([^"]+)"/g)].map(m=>m[1]);
        assert.deepEqual(answerIds,questionIds);
        assert.equal((page.match(/class="sheet-bubble"/g)||[]).length,questionIds.length*4);
      }else assert(!page.includes('class="sheet-bubbles"'));
      const passageIds=[...page.matchAll(/class="sheet-passage" data-passage-id="([^"]+)"/g)].map(m=>m[1]);
      for(const number of nums){const q=questions[number-1];if(q.passage)assert(passageIds.includes(q.passage),'Missing local passage for '+q.id);}
      covered+=questionIds.length;
    }
    assert.equal(covered,questions.length);
    const illustrated=questions.filter(q=>q.stimulus?.type==='image');
    for(const q of illustrated){assert(context.window.NafsQuestionVisuals.validate(q.stimulus),'Invalid diagram metadata for '+q.id);assert(student.includes('src="/'+q.stimulus.src+'"'),'Missing illustration in '+q.id);if(q.id.startsWith('gen27-'))assert(additionalCatalog.figures['/'+q.stimulus.src]?.startsWith('<svg'));}
    const tableCount=questions.filter(q=>q.stimulus?.type==='table').length;
    assert.equal((student.match(/class="question-stimulus question-stimulus-table"/g)||[]).length,tableCount);
    checks.push({path:grade+'-'+subject,layout,questions:questions.length,newComputedQuestions:questions.filter(q=>q.id.startsWith('gen27-')).length,diagrams:illustrated.length,dataTables:tableCount,studentPages:studentPages.length,matchingBubbles:layout==='sidebar',pass:true});
  }
}
const q=all.find(q=>q.grade==='g3'&&q.subject==='math'),draft={grade:'g3',subject:'math',title:'فحص'};
for(const layout of ['classic','sidebar','mono'])for(const answer of [false,true]){
 const settings={...options,draft,questions:[q],layout,answer};
 const regular=renderPaperLayout(settings),economy=renderPaperLayout({...settings,lowInk:true});
 assert.equal(economy.replace(' data-paper-low-ink=""',''),regular,'Low ink changes only the page treatment, not the layout, questions or key');
 assert(regular.includes('data-paper-layout="'+layout+'"'));
 assert.equal(economy.includes('class="sheet-bubble"'),!answer&&layout==='sidebar');
 assert.equal(economy.includes('class="sheet-answer-table"'),answer);
}
checks.push({name:'optional-low-ink-keeps-identical-question-answer-and-layout-markup',pass:true});
assert.throws(()=>renderPaperLayout({draft,questions:[q,q]}),/غير مكتمل/);
assert.throws(()=>renderPaperLayout({draft,questions:[{...q,correct:4}]}),/غير مكتمل/);
assert.throws(()=>renderPaperLayout({draft,questions:[{...q,passage:'absent'}]}),/نص القراءة/);
assert.throws(()=>renderPaperLayout({draft,questions:[]}),/جهّز/);
checks.push({name:'reject-duplicates-invalid-key-missing-passage-empty',pass:true});
assert(asset.includes('root.innerHTML=interactivePaper(false)'));
assert(asset.includes('html:paper(answer)'));
assert(asset.includes("window.NafsExport[print?'print':'pdf']"));
assert(asset.includes('window.NafsExport.previewInto({html:paper(false)'));
assert(asset.includes('const exportIdentity=paperPreviewSignature()'));
assert(asset.includes('current:()=>!!draft&&(!answer||teacherSessionKey()===teacherIdentity)&&paperPreviewSignature()===exportIdentity'));
assert(asset.includes("$('#easy-edit').onclick=()=>{if(exporting)return;invalidatePaperPreview(true);step(1);"));
assert(asset.includes(JSON.stringify(PAPER_LAYOUT_STYLE)));
checks.push({name:'same-export-markup-print-pdf-preview-and-original-interactive',pass:true});
const report={recordedAt:new Date().toISOString(),passed:true,totalQuestions:all.length,newComputedQuestions:512,newSvgDiagrams:Object.keys(additionalCatalog.figures).length,checks,limits:['Structural checks do not prove browser page geometry, raster quality, or physical mobile downloads.','All actual page splits must be verified by the exporter measured-pagination checks.','The real growth and variety client patches execute in Workers with the composed PDF, layout, and teacher patches; no hosted account or physical-device action is simulated by that check.']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,checks:checks.length,output}));
