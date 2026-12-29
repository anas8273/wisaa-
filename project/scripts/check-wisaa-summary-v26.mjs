import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import * as library from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import * as bundles from '../cloudflare/published81/wisaa/collection-bundle.mjs';
const root=path.resolve(import.meta.dirname,'..');
const owner={teacherId:'edit_owner',scopeId:'t:edit_owner',role:'teacher'},peer={teacherId:'edit_peer',scopeId:'t:edit_peer',role:'teacher'},now=Date.now();
const permission={licenseStatus:'original',sourceName:'مسودة أصلية لفحص الاسترداد',ownerName:'معلم اصطناعي',permissionScope:'copy_and_adapt',declarationAccepted:true};
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("library edit regression")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'library-edit-v12'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
const db=await mf.getD1Database('DB');
const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
for(const sql of schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
for(const file of ['0017_wisaa_library_versions_shares.sql','0020_wisaa_collection_bundles.sql'])for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations',file),'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
import {unifiedSearchHub} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
try{
 const provenance={...permission,edition:'١٤٤٧، ص١٤'};
 const base={kind:'lesson',title:'دورة الماء',grade:'سادس ابتدائي',subject:'العلوم',provenance};
 const text='تبخر الماء ثم تكاثف البخار ثم هطول الأمطار.';
 const summary=await library.createLibraryItem(db,owner,{...base,payload:{resourceType:'summary',summaryText:text}},now);
 const question={type:'mcq',stem:'ما حالة الثلج؟',options:['صلبة','سائلة','غازية'],answerKey:'صلبة',points:1};
 const exam=await library.createLibraryItem(db,owner,{...base,kind:'form',payload:{questions:[question]}},now);
 const more=await library.createLibraryItem(db,owner,{...base,title:'المادة',kind:'form',payload:{questions:[{...question,stem:'ما حالة الصخر؟'}]}},now);
 const children=[summary,exam,more].map(i=>({title:i.title,sourceItemId:i.id,sourceVersion:i.version,payload:i.payload}));
 const group=await library.createLibraryItem(db,owner,{...base,kind:'collection',title:'مراجعة الفصل',payload:{children}},now);
 for (const [q,expected] of [['ملخصات',summary],['ملخصات علوم سادس',summary],['التجميعات',group],['تجميعات علوم سادس',group],['ملخص رياضيات سادس',null]]) {
  const r=unifiedSearchHub(q);assert.ok(r.libraryRequest);assert.equal(r.results.length,0);
  const actual=await library.listLibraryItems(db,owner,{q});assert.deepEqual(actual.map(i=>i.id),expected?[expected.id]:[],q);
  assert.deepEqual(await library.listLibraryItems(db,peer,{q}),[]);
 }
 const doc=await library.exportLibraryDocx(db,owner,summary.id);
 assert.ok(extractDocxXmlEntries(doc.bytes)['word/document.xml'].includes(text));
 const b=await bundles.createCollectionBundle(db,owner,group.id,{expectedVersion:1},now);
 assert.equal(b.resourceCount,3);assert.equal(b.questionCount,2);assert.ok(b.resources[0].summary.includes(text));assert.ok(!JSON.stringify(b).includes('answerKey'));
 const token=b.path.split('/').pop();
 const combined=await bundles.exportPublicCollectionDocx(db,token,{origin:'https://example.org'},now);
 assert.ok(extractDocxXmlEntries(combined.bytes)['word/document.xml'].includes(text));
 const standalone=await bundles.createCollectionBundle(db,owner,summary.id,{expectedVersion:1},now);
 assert.equal(standalone.questionCount,0);
 await db.prepare("UPDATE wisaa_library_items SET review_status='flagged' WHERE id=?").bind(summary.id).run();
 await assert.rejects(()=>bundles.getPublicCollectionBundle(db,token,{},now),e=>e.status===410);
 console.log('PASS summary, collection, Arabic queries, isolation, Word, two exams, revocation');
}finally{await mf.dispose();}
