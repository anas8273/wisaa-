// Independent regression for the current source. No browser, hosting, secrets
// or real accounts: the DB adapter supplies only the three rows being checked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {inspectLibraryShare, copySharedLibraryItem, getLibraryItem, listLibraryItemsPage, copyLibraryItem, exportLibraryDocx, compareUpstreamUpdate} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {loadLibModel,scanCommunity,handleCatalogApi} from '../cloudflare/published81/wisaa/catalog-api.mjs';
import {WisaaError} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

const now=Date.UTC(2026,11,25,17,0,0), token='A'.repeat(43);
const grant=()=>({licenseStatus:'original',sourceName:'مصدر اصطناعي للمراجعة',ownerName:'معلم اصطناعي',permissionScope:'copy_and_adapt',declarationAccepted:true});
const payload=()=>({provenance:grant(),items:[{title:'مورد تابع',provenance:grant(),questions:[{id:'q1',type:'mcq',stem:'سؤال اصطناعي للمراجعة',options:['أ','ب'],answerKey:'أ',points:1}]}]});
const snapshot=()=>({title:'تجميعة اصطناعية',kind:'collection',payload:payload()});
function adapter(current,old,{revokedAt=null,expiresAt=now+600000}={}) {
  let writes=0;
  return {get writes(){return writes},prepare(sql){return {bind(){return {async first(){
    if(sql.includes('wisaa_library_shares'))return {item_id:'sample',item_version:1,expires_at:expiresAt,revoked_at:revokedAt};
    if(sql.includes('wisaa_library_versions'))return {snapshot_json:JSON.stringify(old)};
    if(sql.includes('wisaa_library_items'))return {id:'sample',review_status:'draft',payload_json:JSON.stringify(current)};
    throw new Error('Unexpected read: '+sql);
  },async run(){writes++;throw new Error('No writes expected in blocked-copy case');}}}}}};
}
const results=[];
async function check(id,label,fn){await fn();results.push({id,label,status:'pass'});}
await check('SHARE-PERM-01','Valid current and pinned permissions preserve the pinned content version',async()=>{
  const old=snapshot(),current=payload();current.items[0].questions[0].stem='نص إصدار أحدث';
  const actual=await inspectLibraryShare(adapter(current,old),token,now);
  assert.equal(actual.itemVersion,1);assert.equal(actual.questionCount,1);assert.equal(actual.requiresTeacherLogin,true);
  assert.equal('questions' in actual,false);assert.equal('answerKey' in actual,false);
});
const cases=[
  ['SHARE-PERM-02','Withdrawal of a current child blocks a pinned share',p=>{p.items[0].provenance.revoked=true}],
  ['SHARE-PERM-03','Current child expiration blocks a pinned share',p=>{p.items[0].provenance.expiresAt=now}],
  ['SHARE-PERM-04','Current root expiration blocks a pinned share',p=>{p.provenance.expiresAt=now-1}],
  ['SHARE-PERM-05','Changing a current child permission to unknown blocks a pinned share',p=>{p.items[0].provenance.licenseStatus='unknown'}],
  ['SHARE-PERM-06','Removing a current root declaration blocks a pinned share',p=>{p.provenance.declarationAccepted=false}],
  ['SHARE-PERM-07','Current root withdrawal blocks a pinned share',p=>{p.provenance.revoked=true}],
];
for(const [id,label,change] of cases)await check(id,label,async()=>{
  const current=payload();change(current);const db=adapter(current,snapshot());
  const inactive=e=>e.status===410 && e.code==='share_permission_inactive';
  await assert.rejects(inspectLibraryShare(db,token,now),inactive);
  await assert.rejects(copySharedLibraryItem(db,{scopeId:'scope_other',teacherId:'teacher_other',role:'teacher'},token,now),inactive);
  assert.equal(db.writes,0);
});
await check('SHARE-PERM-08','An inactive pinned source stays blocked even if the current source is valid',async()=>{
  const old=snapshot();old.payload.items[0].provenance.expiresAt=now-1;
  await assert.rejects(inspectLibraryShare(adapter(payload(),old),token,now),e=>e.code==='share_permission_inactive');
});
await check('SHARE-PERM-09','Share token expiration and explicit revocation remain blocked',async()=>{
  for(const opt of [{expiresAt:now},{revokedAt:now-1}])await assert.rejects(inspectLibraryShare(adapter(payload(),snapshot(),opt),token,now),e=>e.status===410&&e.code==='share_inactive');
});
const publicId='lib_'+ 'a'.repeat(32);
const owner={teacherId:'owner',scopeId:'scope_owner',role:'teacher'};
const outsider={teacherId:'other',scopeId:'scope_other',role:'teacher'};
const reviewer={teacherId:'reviewer',scopeId:'scope_review',role:'teacher',admin:true};
function publicPayload(){return {...payload(),examType:'final',review:{reviewerId:'reviewer',reviewedAt:now,version:1,contentReviewed:true,answerKeysChecked:true}};}
function communityRow(p){return {id:publicId,scope_id:owner.scopeId,owner_id:owner.teacherId,kind:'collection',title:'مورد اصطناعي مصرح',subject:'الرياضيات',grade:'p5',visibility:'community',review_status:'published',version:1,created_at:now,updated_at:now,payload_json:JSON.stringify(p)};}
function publicAdapter(row,{hydratedRow=null}={}){
  let writes=0;
  const copy={id:'lib_private_copy',scope_id:outsider.scopeId,owner_id:outsider.teacherId,visibility:'private',version:1,source_item_id:row.id,source_version:1,payload_json:'{}'};
  return {get writes(){return writes},prepare(sql){return {bind(){return {async first(){return sql.includes('AND scope_id=?')?copy:row;},async all(){return {results:[sql.includes('SELECT i.*')&&hydratedRow?hydratedRow:row]};},async run(){writes++;throw new Error('Blocked paths must not write');}}}}}};
}
const helpersFor=db=>({requireDb:()=>db,WisaaError,jsonRes:(body,status,headers)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}})});
await check('PUBLIC-PERM-01','A currently permitted reviewed resource is readable and searchable without exposing raw payload in scan metadata',async()=>{
  const row=communityRow(publicPayload()),db=publicAdapter(row),helpers=helpersFor(db);
  assert.equal((await getLibraryItem(db,outsider,publicId)).payload.items.length,1);
  assert.equal((await listLibraryItemsPage(db,outsider)).items.length,1);
  assert.ok(await loadLibModel({},helpers,publicId));
  const scan=await scanCommunity({},helpers);assert.equal(scan.rows.length,1);assert.equal('payload_json' in scan.rows[0],false);
  const response=await handleCatalogApi(new Request('https://fixture.test/api/wisaa/catalog/community'),{},null,helpers);
  assert.equal((await response.json()).items.length,1);
});
const invalidPublicCases=[
  ['PUBLIC-PERM-02','An expired root is blocked in all public library and catalog read/copy routes',p=>{p.provenance.expiresAt=1}],
  ['PUBLIC-PERM-03','A withdrawn root is blocked in all public routes',p=>{p.provenance.revoked=true}],
  ['PUBLIC-PERM-04','A withdrawn child is blocked in all public routes',p=>{p.items[0].provenance.revoked=true}],
  ['PUBLIC-PERM-05','An expired child is blocked in all public routes',p=>{p.items[0].provenance.expiresAt=1}],
  ['PUBLIC-PERM-06','Unknown child permission is blocked in all public routes',p=>{p.items[0].provenance.licenseStatus='unknown'}],
  ['PUBLIC-PERM-07','A review for an older resource version cannot grant public access',p=>{p.review.version=0}],
];
for(const [id,label,change]of invalidPublicCases)await check(id,label,async()=>{
  const p=publicPayload();change(p);const row=communityRow(p),db=publicAdapter(row),helpers=helpersFor(db);
  await assert.rejects(getLibraryItem(db,outsider,publicId),e=>e.code==='library_item_not_found');
  await assert.rejects(copyLibraryItem(db,outsider,publicId),e=>e.code==='library_item_not_found');
  await assert.rejects(exportLibraryDocx(db,outsider,publicId),e=>e.code==='library_item_not_found');
  assert.equal((await listLibraryItemsPage(db,outsider)).items.length,0);
  assert.equal((await compareUpstreamUpdate(db,outsider,'lib_private_copy')).sourceAccessible,false);
  assert.equal(await loadLibModel({},helpers,publicId),null);
  assert.equal((await scanCommunity({},helpers)).rows.length,0);
  const response=await handleCatalogApi(new Request('https://fixture.test/api/wisaa/catalog/community'),{},null,helpers);
  assert.equal((await response.json()).items.length,0);
  assert.equal(db.writes,0);
  // Keep the content repair/review path available without republishing it.
  assert.equal((await getLibraryItem(db,owner,publicId)).id,publicId);
  assert.equal((await getLibraryItem(db,reviewer,publicId)).id,publicId);
  assert.equal((await listLibraryItemsPage(db,owner)).items.length,1);
  assert.equal((await listLibraryItemsPage(db,reviewer)).items.length,1);
});
await check('PUBLIC-PERM-08','Moderator review access cannot distribute a new copy of a withdrawn resource',async()=>{
  const p=publicPayload();p.items[0].provenance.revoked=true;const db=publicAdapter(communityRow(p));
  await assert.rejects(copyLibraryItem(db,reviewer,publicId),e=>e.code==='source_permission_inactive');
  await assert.rejects(copyLibraryItem(db,owner,publicId),e=>e.code==='source_permission_inactive');
  assert.equal(db.writes,0);
});
await check('PUBLIC-PERM-09','A withdrawal between metadata scan and content hydration removes the public card',async()=>{
  const original=communityRow(publicPayload()),withdrawn=structuredClone(original),p=publicPayload();p.items[0].provenance.revoked=true;withdrawn.payload_json=JSON.stringify(p);
  const db=publicAdapter(original,{hydratedRow:withdrawn});
  const response=await handleCatalogApi(new Request('https://fixture.test/api/wisaa/catalog/community'),{},null,helpersFor(db));
  assert.equal((await response.json()).items.length,0);
});
const sourcePath=fileURLToPath(new URL('../cloudflare/published81/wisaa/wisaa-library.mjs',import.meta.url));
const catalogPath=fileURLToPath(new URL('../cloudflare/published81/wisaa/catalog-api.mjs',import.meta.url));
const receipt={date:'2026-12-25',suite:'wisaa-independent-share-permission-v10',scope:'Real source functions and public catalog HTTP handler with deterministic row adapters; no browser, D1 persistence, hosting, accounts or network',sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex'),catalogSourceSha256:crypto.createHash('sha256').update(fs.readFileSync(catalogPath)).digest('hex'),passed:results.length,total:results.length,checks:results};
const output = new URL('../../evidence/implementation-v10/library-permissions/',import.meta.url);
fs.mkdirSync(output, {recursive:true});
fs.writeFileSync(new URL('receipt.json',output),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({passed:receipt.passed,total:receipt.total,sourceSha256:receipt.sourceSha256},null,2));
