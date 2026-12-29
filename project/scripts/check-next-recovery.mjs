// A tiny, ephemeral release rehearsal. No network, no live database.
import {build} from 'esbuild';
import {mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function exercise({row,teacher,peer,director,pathFor,link1,link2,request,noPrivate,swap,aid,items,reportPath,docHash,documentText,librarySize,original}) {
 const start=performance.now(),wd=mkdtempSync(join(tmpdir(),'wisaa-isolated-'));
 const summary={engine:'isolated SQLite + local Worker router + staged grading ES module',live:false};
 let restored;
 try{
   const dir=join(import.meta.dirname,'../cloudflare/published81/wisaa');
   const good=readFileSync(join(dir,'grading-engine.mjs'),'utf8');
   const bad=good.replace('const ok = optionEquals(question, response, question.answerKey);','const ok = !optionEquals(question, response, question.answerKey);');
   assert.notEqual(bad,good);
   for (const [name,contents] of [['stable',good],['candidate',bad]]){
     const result=await build({stdin:{contents,loader:'js',resolveDir:dir},format:'esm',bundle:true,platform:'node',write:false});
     writeFileSync(join(wd,name+'.mjs'),result.outputFiles[0].contents);
   }
   const active=join(wd,'active.mjs');
   const stage=name=>copyFileSync(join(wd,name+'.mjs'),active);
   const probe=async()=>{
     const sha=digest(readFileSync(active));
     const engine=await import(pathToFileURL(active).href+'?sha='+sha);
     const scores=['one','two'].map(response=>engine.gradeResponse(items[0],response).earnedPoints);
     return {sha,scores,ok:scores[0]===1&&scores[1]===0};
   };
   stage('stable');summary.prior=await probe();assert.ok(summary.prior.ok);
   stage('candidate');summary.canary=await probe();assert.equal(summary.canary.ok,false);
   const tables=['wisaa_reports','wisaa_report_versions','wisaa_saved_assessments','wisaa_assessment_submissions','wisaa_evidence','wisaa_assessment_media','wisaa_library_items','wisaa_library_shares','wisaa_operations'];
   const fingerprints=db=>Object.fromEntries(tables.map(t=>[t,digest(JSON.stringify(db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()))]));
   const before=fingerprints(original), initialCount=librarySize();
   stage('stable');summary.after=await probe();assert.deepEqual(summary.after,summary.prior);
   assert.deepEqual(fingerprints(original),before);
   const backup=join(wd,'backup.sqlite');original.prepare("VACUUM INTO ?").run(backup);
   const fresh=join(wd,'empty');mkdirSync(fresh);const dbname=join(fresh,'restored.sqlite');
   copyFileSync(backup,dbname);
   assert.equal(digest(readFileSync(dbname)),digest(readFileSync(backup)));
   restored=new DatabaseSync(dbname);
   assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   assert.deepEqual(fingerprints(restored),before);
   swap(restored);
   assert.equal(librarySize(),initialCount);
   await request(peer,pathFor(link1),410,{});
   noPrivate(await request(peer,pathFor(link2),200,{}));
   await request(director,pathFor(link2),403,{});
   const s=await request(teacher,'/assessments/'+aid+'/submissions');
   assert.equal(s.submissions[0].earned,9);
   const doc=await documentText(teacher,reportPath+'/export.docx?version=1');
   assert.equal(doc.hash,docHash);
   const activeRow=restored.prepare('SELECT * FROM wisaa_saved_assessments WHERE id=?').get(aid);
   assert.equal(activeRow.version,2);
   assert.equal(JSON.parse(activeRow.forms_json).forms[0].items[0].answerKey,'two');
   assert.equal(row.version,activeRow.version);
   Object.assign(summary,{restored:true,fingerprints:before,approvedWord:docHash,unchangedTables:tables.length,activeKeyCorrected:true,grade:9,revoked:410,authorized:200,foreign:403,elapsedMs:Math.round(performance.now()-start)});
   console.log('G04/O05',JSON.stringify(summary));
 }finally{
   swap(original);restored?.close();rmSync(wd,{recursive:true,force:true});
 }
}
