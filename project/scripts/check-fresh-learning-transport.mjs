import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {freshQuestions,validateFreshQuestion} from '../cloudflare/published81/fresh-question-catalog.mjs';
import {catalogContract} from './catalog-contract.mjs';
const root=path.resolve(import.meta.dirname,'..'),origin='https://fresh-learning-transport.test',assets=path.join(root,'dist/client');
const output=path.resolve(process.argv[2]||'docs/fresh-learning-transport-checks-20261108.json');
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:await fs.readFile(path.join(root,'dist/server/index.js'),'utf8'),compatibilityDate:'2026-05-22',d1Databases:{DB:'fresh-learning-transport'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('',{status:404});try{return new Response(await fs.readFile(file));}catch{return new Response('',{status:404});}}}});
try{
 const db=await mf.getD1Database('DB');for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 async function get(route){const res=await mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':'transport-fixture-owner','oai-authenticated-user-email':'owner@example.test'}});assert.equal(res.status,200,route);return route.endsWith('.js')?res.text():res.json();}
 const paths=['/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'];
 const [learning,...banks]=await Promise.all(['/easy-learning.js',...paths].map(get));
 // Evaluate exactly the function delivered by the built worker. The surrounding
 // UI is not mocked into success, and its validation rules are not reimplemented.
 const factory=parse(learning,{ecmaVersion:'latest'}).body.find(n=>n.expression?.callee?.body)?.expression.callee;
 const node=factory.body.body.find(n=>n.type==='FunctionDeclaration'&&n.id?.name==='mergeBanks');assert(node);
 const hydrate=vm.runInNewContext('('+learning.slice(node.start,node.end)+')',{gradeIds:['g3','g6','g9'],subjectNames:{reading:'القراءة',math:'الرياضيات',science:'العلوم'}});
 const merged=hydrate(...banks),ids=new Set(merged.questions.map(q=>q.id));
 assert.equal(merged.questions.length,catalogContract.questions);assert.equal(ids.size,catalogContract.questions);assert.equal(new Set(merged.questions.map(q=>q.grade+'|'+q.subject)).size,8);
 for(const q of freshQuestions){assert(ids.has(q.id),q.id+' lost during learning hydration');assert.equal(q.reassessment,false);validateFreshQuestion(q);const bad={...q,reassessment:true};assert.throws(()=>validateFreshQuestion(bad),/invalid_fresh_transport_lane/);}
 const transported=banks[3].questions.filter(q=>q.id.startsWith('fresh28-'));assert.equal(transported.length,646);assert(transported.every(q=>q.reassessment===false));
 // A deliberate regression reproduces the original outage: a practice record
 // incorrectly marked as legacy retest must still be rejected by the real UI.
 const malformed=structuredClone(banks);malformed[3].questions.find(q=>q.id===freshQuestions[0].id).reassessment=true;
 assert.throws(()=>hydrate(...malformed),/invalid-practice-link/);
 const report={passed:true,questions:merged.questions.length,authoredQuestions:transported.length,gradeSubjectPaths:8,wrongLaneMutationsRejected:647,checks:['The exact served learning mergeBanks executes against all four actual built JSON responses.',`All ${catalogContract.questions} questions including 646 authored fresh28 additions hydrate with unique IDs across 8 paths.`,'Authored items use practice transport; independent exposure is separately validated by the server selector.','Setting the retest-only flag on a practice row reproduces invalid-practice-link and is rejected by the strict new-item validator.'],limits:['Function execution checks bank hydration, not every browser interaction.','Independent-chain selection and scoring are separate regression suites.']};
 await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,questions:merged.questions.length,authored:646,paths:8,output}));
}finally{await mf.dispose();}
