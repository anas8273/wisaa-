import {DatabaseSync} from 'node:sqlite'
const sql=new DatabaseSync(':memory:')
sql.exec(`
create table wisaa_reports(id primary key,scope_id,owner_id,family,title,document_identity,template_origin,official_source_ref,content_status,approval_status,version,approved_version,payload_json,created_at,updated_at,impact_flagged default 0);
create table wisaa_report_events(id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at);
create table wisaa_evidence(id,report_id,scope_id,proof_type,title,description,occurred_on,source_url,uploaded_by,created_at);
create table wisaa_report_versions(report_id,version,scope_id,snapshot_json,approved_by,approved_at);
`)
const db={prepare(s){const stmt=sql.prepare(s);return {bind(...b){return {first:()=>stmt.get(...b),run:()=>({meta:stmt.run(...b)}),all:()=>({results:stmt.all(...b)})}}}},batch(stmts){sql.exec('begin');try{const result=stmts.map(st=>st.run());sql.exec('commit');return result}catch(e){sql.exec('rollback');throw e}}}
const actor={teacherId:'synthetic-teacher',scopeId:'s1',schoolId:'s1',role:'teacher'},director={...actor,teacherId:'synthetic-manager',role:'director'}
import * as r from '../cloudflare/published81/wisaa/wisaa-reports.mjs'
import assert from 'node:assert/strict'
const out=[], now=Date.UTC(2026,11,27,21,10),base={title:'تقرير معالجة ضعف الكسور',facts:'وصف سجل اصطناعي للتجربة فقط'}
async function check(name,fn,expected){
 let actual
 try{actual=await fn()}catch(e){actual=e.code||e.message}
 out.push({name,expected,actual,pass:JSON.stringify(actual)===JSON.stringify(expected)})
}
const write=patch=>r.createReport(db,actor,{...base,...patch},now,{allowComputed:true}).then(()=>true)
const sections=Array.from({length:31},(_,i)=>({heading:'قسم '+i,body:'تمرين'}))
const report=await r.createReport(db,actor,base,now)
await check('R01 incomplete',async()=>{let v=await r.createReport(db,actor,{title:base.title,sections:[]},now);return [v.contentStatus,v.sections.length>1,v.facts]},['incomplete',true,''])
await check('R07 sections',()=>write({sections}),'report_sections_limit')
await check('R07 8001',()=>write({sections:[{body:'ض'.repeat(8001)}]}),'report_field_limit')
await check('R07 columns',()=>write({computedTables:[{headers:Array(11).fill('س'),rows:[Array(11).fill(2)]}]}),'report_columns_limit')
await check('R07 rows',()=>write({computedTables:[{headers:['س'],rows:Array(5001).fill([1])}]}),'report_rows_limit')
await check('R07 201 lines',()=>r.parseUploadedReportStructure({rawText:'ع\n'.repeat(201)}).then(x=>x.extractedLines),'report_import_limit')
await check('R07 UTF8',()=>r.fitReportPayloadJson({body:'ر'.repeat(105000)}).length,'report_payload_too_large')
await check('R07 full size',()=>write({sections:sections.slice(0,30)}),true)
const add=async p=>(await r.addEvidence(db,actor,report.id,{title:'محضر مجلس',proofType:'execution',occurredOn:'2026-02-28',...p},now)).occurredOn
await check('R08 invalid',()=>add({occurredOn:'2026-02-31'}),'invalid_evidence_date')
await check('R08 future',()=>add({occurredOn:'2030-01-01'}),'invalid_evidence_date')
await check('R08 unsupported impact',()=>add({proofType:'impact',title:'أثر متوقع'}),'impact_measurement_required')
const url528='https://example.org/evidence/'+'x'.repeat(528-'https://example.org/evidence/'.length)
await check('R09 528 exact',async()=>{const ev=await r.addEvidence(db,actor,report.id,{title:'رابط 528 حرفًا',proofType:'execution',occurredOn:'2026-02-28',sourceUrl:url528},now);return [ev.sourceUrl.length,ev.sourceUrl===url528]},[528,true])
await check('R09 over 2048 limit',()=>add({sourceUrl:'https://example.org/'+'x'.repeat(2029)}),'evidence_url_limit')
await check('R09 dead 404 link',()=>r.addEvidence(db,actor,report.id,{title:'رابط ميت',proofType:'execution',occurredOn:'2026-02-28',sourceUrl:'https://example.org/deleted-file'},now,{verifyExternal:true,fetchImpl:async()=>new Response(null,{status:404})}),'dead_evidence_url')
await check('R09 dead 410 link',()=>r.addEvidence(db,actor,report.id,{title:'رابط محذوف',proofType:'execution',occurredOn:'2026-02-28',sourceUrl:'https://example.org/gone-file'},now,{verifyExternal:true,fetchImpl:async()=>new Response(null,{status:410})}),'dead_evidence_url')
await check('R09 cross-host redirect',()=>r.addEvidence(db,actor,report.id,{title:'رابط محول',proofType:'execution',occurredOn:'2026-02-28',sourceUrl:'https://example.org/redir'},now,{verifyExternal:true,fetchImpl:async()=>new Response(null,{status:302,headers:{location:'https://evil.example.net/x'}})}),'redirect_evidence_url_blocked')
await check('R09 credentials',()=>add({sourceUrl:'https://a:b@example.org/'}),'invalid_evidence_url')
await check('R08 leap year',()=>add({occurredOn:'2024-02-29',sourceUrl:'https://example.org/test'}),'2024-02-29')
await check('R10 Riyadh',()=>[now-660000,now].map(updatedAt=>r.exportModel({...report,updatedAt},null,[]).issuedAt),['2026-12-27','2026-12-28'])
await check('R10 editor issuedAt',async()=>{const rBefore=await r.createReport(db,actor,base,now-660000);const rAfter=await r.createReport(db,actor,base,now);return [rBefore.issuedAt,rAfter.issuedAt]},['2026-12-27','2026-12-28'])
await check('R01 provenance',async()=>{const v=await r.createReport(db,actor,{title:base.title,sections:[]},now);return [v.fieldProvenance?.sections,v.missingFields.length>0]},['title_outline',true])
await check('R06 chart QR landscape auth',async()=>{const rows=Array.from({length:5},(_,i)=>['ط'+i,'id'+i,(12+i)+' من 20']);const sr=await r.createReport(db,actor,{...base,templateOrigin:'school',templateAuthorizationRef:'AUTH-SCH-2026',computedTables:[{caption:'سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)',headers:['الطالب','المعرف','الدرجة'],rows}]},now,{allowComputed:true});const ev=await r.addEvidence(db,actor,sr.id,{title:'شاهد أفقي',proofType:'execution',occurredOn:'2026-02-28',sourceUrl:'https://example.org/land',orientation:'landscape'},now);const m=r.exportModel(sr,null,[ev],now);return [m.templateAuthorizationRef,m.sections.some(s=>typeof s.svg==='string'&&s.svg.includes('<svg')),m.sections.some(s=>s.orientation==='landscape'&&s.qrUrl==='https://example.org/land')]},['AUTH-SCH-2026',true,true])
await check('R08 self approval',async()=>{await r.transitionReport(db,actor,report.id,{action:'submit'},now);return(await r.transitionReport(db,{...actor,role:'director'},report.id,{action:'approve',expectedVersion:1},now)).approvalStatus},'self_approval_blocked')
await check('R10 snapshot',async()=>{await r.transitionReport(db,director,report.id,{action:'approve',expectedVersion:1},now);const s=await r.getSnapshot(db,actor,report.id,1);const m=r.exportModel(s.report,s.snapshot,[]);return [s.snapshot.approvedAt,m.issuedAt,m.tables.at(-1).rows.at(-1)[2]]},[now,'2026-12-28','2024-02-29'])
await check('R04 recipient',()=>!JSON.stringify(r.recipientModel({...report,title:'PII',facts:'PII',sections:[{body:'PII'}],computedTables:[{headers:['PII'],rows:[['PII']]}]},null)).includes('PII'),true)
console.log(JSON.stringify({method:'isolated SQLite, report service',cases:out},null,2))
assert.equal(out.filter(x=>!x.pass).length,0)
