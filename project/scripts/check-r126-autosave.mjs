import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import * as library from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import * as bundles from '../cloudflare/published81/wisaa/collection-bundle.mjs';
const root=path.resolve(import.meta.dirname,'..');
const owner={teacherId:'edit_owner',scopeId:'t:edit_owner',role:'teacher'},peer={teacherId:'edit_peer',scopeId:'t:edit_peer',role:'teacher'},now=Date.now();
const permission={licenseStatus:'original',sourceName:'مسودة أصلية لفحص الاسترداد',ownerName:'معلم اصطناعي',permissionScope:'copy_and_adapt',declarationAccepted:true};
// Synthetic, local-only SQLite adapter. No Worker, network or real users.
const sqlite=new DatabaseSync(':memory:');
const stmt=(sql,args=[])=>({
  bind(...values){return stmt(sql,values)},
  first:async key=>{const r=sqlite.prepare(sql).get(...args);return (key?r?.[key]:r)??null},
  all:async()=>({success:true,results:sqlite.prepare(sql).all(...args)}),
  run:async function(){return this.write()},
  write(){const m=sqlite.prepare(sql).run(...args);return {success:true,meta:{changes:m.changes,last_row_id:m.lastInsertRowid},results:[]}}
});
const db={prepare:stmt,batch:async list=>{
  sqlite.exec('BEGIN IMMEDIATE');
  try{const out=list.map(s=>s.write());sqlite.exec('COMMIT');return out;}
  catch(e){sqlite.exec('ROLLBACK');throw e;}
}};
const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
for(const sql of schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
for(const file of ['0017_wisaa_library_versions_shares.sql','0020_wisaa_collection_bundles.sql'])for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations',file),'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
const input={draftId:'exam_'+'a'.repeat(32),expectedOwnerId:owner.teacherId,expectedScopeId:owner.scopeId,kind:'form',visibility:'private',title:'اختبار الرياضيات',payload:{questions:[{type:'mcq',stem:'ناتج ٣ + ٣',answerKey:'٦',options:['٦','٩']}]}}
const save=(patch,actor=owner)=>library.createLibraryItem(db,actor,{...input,...patch})
const [one,two]=await Promise.all([save(),save()])
assert.equal(one.id,two.id)
assert.equal(sqlite.prepare("SELECT COUNT(*) c FROM wisaa_library_versions").get().c,1)
assert.equal(sqlite.prepare("SELECT COUNT(*) c FROM wisaa_library_items").get().c,1)
assert.equal((await save()).replayed,true)
await assert.rejects(save({title:'اختبار معدل'}),{code:'library_version_conflict'})
await assert.rejects(save({},peer),{code:'library_scope_changed'})
const other=await save({expectedOwnerId:peer.teacherId,expectedScopeId:peer.scopeId},peer)
assert.notEqual(one.id,other.id)
const patch={...input,title:'النسخة الثانية',expectedVersion:1,changeReason:'تعديل المحتوى'}
const edit=()=>library.updateLibraryItem(db,owner,one.id,patch)
assert.equal((await edit()).version,2)
await assert.rejects(edit(),{code:'library_version_conflict'})
await assert.rejects(save(),{code:'library_version_conflict'})
sqlite.prepare("UPDATE wisaa_library_items SET visibility='school' WHERE id=?").run(one.id)
await assert.rejects(library.updateLibraryItem(db,owner,one.id,{...patch,expectedVersion:2}),{code:'library_draft_not_private'})
console.log(JSON.stringify({all:true,assertions:11,method:'isolated SQLite',scenarios:['race creates once','lost response','conflicting replay','scope switch','independent owner','compare and swap','privacy change']}))
