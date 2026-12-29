import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as archive from './wisaa-archive-monitor.mjs';
const {blank,ingest,projectArchive}=archive;
const bytes=Buffer.from('%PDF-1.7\nsynthetic fixture - no real pupil data\n%%EOF');
const paperHash=createHash('sha256').update(bytes).digest('hex');
const fixture={id:'54cebbf0eaef',url:'https://almanahj.com/sa/id=20216',title:'اختبار مركزي رياضيات سادس ابتدائي ف٢ ١٤٤٦',subject:'رياضيات',subjects:['رياضيات'],grade:'6',type:'central',term:2,year:'1446',kind:'past',contentHash:paperHash};
const index={resources:[fixture]};
const seed=()=>{let s=blank();ingest(s,index);return s};
const lookup=(s,r=fixture)=>projectArchive({resources:[r]},s).resources[0];
const download=(s,overrides={},r=fixture)=>archive.archiveFileResponse({
 id:r.id,approved:{resources:[r]},readState:()=>s,
 readGrant:()=>({...r,copy:true,distribution:true,expires:Date.now()+60000,...overrides}),readFile:()=>bytes
});
for(const [i,restriction] of [{permissions:{distribution:'false'}},{rights:{status:' ReVoKeD '}},{permissions:{status:'expired'}},{rights:{copy:0}},{rights:{distribution:'unknown'}},{permissions:{copy:null}},{rights:{status:'pending_review'}}].entries()){
 test('A05 • conflicting or uncertain grant '+i,async()=>{
  const state=seed(); assert.equal((await download(state)).status,200);
  assert.equal((await download(state,restriction)).status,404);
 });
}
test('A07 • late index cannot resurrect a withdrawal after cold start',async()=>{
 const state=blank(); ingest(state,[{url:fixture.url,revoked:true}]);
 const restored=JSON.parse(JSON.stringify(state));ingest(restored,index);ingest(restored,index);
 assert.equal(lookup(restored),undefined);
 assert.equal((await download(restored)).status,404);
});
test('A05 • distribution stop before first indexing, link and automation independent',async()=>{
 const state=blank();ingest(state,[{url:fixture.url,permissions:{distribution:false,ai:false}}]);
 const restored=JSON.parse(JSON.stringify(state));ingest(restored,index);
 assert.equal(lookup(restored)?.rights,'link-only');
 assert.equal(lookup(restored)?.noAutomation,true);
 assert.equal((await download(restored)).status,404);
});
test('A07 • publisher revokes the PDF, old page anchor remains unreadable, unrelated source unaffected',async()=>{
 const url='https://media.etec.gov.sa/sample.pdf', r={...fixture,url:url+'#page=3'};
 const state=blank();ingest(state,{resources:[r]});
 assert.equal((await download(state,{},r)).status,200);
 ingest(state,[{url,permissions:{reference:false}}]);
 assert.equal(lookup(state,r),undefined);assert.equal((await download(state,{},r)).status,404);
 const other={...r,id:'unrelated',title:'اختبار مركزي رياضيات سادس ابتدائي ١٤٤٦',url:'https://media.etec.gov.sa/different.pdf',contentHash:undefined};
 ingest(state,{resources:[other]});assert.equal(lookup(state,other)?.url,other.url);
});
test('A05 • uncertain automation status and explicit false referral stop selectively',()=>{
 const s=seed();ingest(s,[{url:fixture.url,permissions:{retrieve:' UNKNOWN '}}]);
 assert.equal(lookup(s)?.noAutomation,true);ingest(s,[{url:fixture.url,rights:{reference:'False'}}]);
 assert.equal(lookup(s),undefined);
});

test('A07 • repeat decisions do not duplicate history or store the raw URL',()=>{
 const state=blank(),drop={url:fixture.url,rights:{copy:false}};
 ingest(state,[drop,drop]);ingest(state,[drop]);ingest(state,[{url:fixture.url,permissions:{link:false}}]);
 assert.equal(state.restrictionHistory?.length,2);assert.equal(state.restrictionHistory[1].version,2);
 assert.equal(JSON.stringify(state).includes(fixture.url),false);
});
