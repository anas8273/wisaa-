import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import * as archive from './wisaa-archive-monitor.mjs';
const {blank,ingest,projectArchive}=archive;
const bytes=Buffer.from('%PDF-1.7\nsynthetic fixture - no real pupil data\n%%EOF');
const paperHash=createHash('sha256').update(bytes).digest('hex');
const fixture={id:'54cebbf0eaef',url:'https://almanahj.com/sa/id=20216',title:'اختبار مركزي رياضيات سادس ابتدائي ف٢ ١٤٤٦',subject:'رياضيات',subjects:['رياضيات'],grade:'6',type:'central',term:2,year:'1446',kind:'past',contentHash:paperHash};
const index={resources:[fixture]};
const seed=()=>{let s=blank();ingest(s,index);return s};
test('A05 • prevent hidden grant or file properties in learner output',()=>{
 const r=projectArchive({resources:[{...fixture,downloadUrl:'file',keyUrl:'private',canDownload:true,permissions:{copy:true},cachedBody:'X'}]},seed()).resources[0];
 assert.equal(r.rights,'link-only');for(const key of ['keyUrl','downloadUrl','canDownload','permissions','cachedBody'])assert.equal(key in r,false,key);
});
test('A07 • restrictions win even with conflicting metadata, blank title and replay',()=>{
 for(const title of [null,' ',fixture.title]){
  const s=seed();ingest(s,[{url:fixture.url,title,rights:{link:true},permissions:{reference:false}}]);ingest(s,index);
  assert.equal(projectArchive(index,s).resources.length,0);assert.ok(s.candidates[0].denied.includes('link'));
 }
});
test('A07 • partial restrictions survive same title re-observation and suppress automated use',()=>{
 const s=seed();ingest(s,[{url:fixture.url,permissions:{ai:false}}]);ingest(s,index);
 assert.equal(projectArchive(index,s).resources[0].noAutomation,true);
});
test('A08 • both directions and header conflict blocked on editorial cards and export',()=>{
 const cards=[];
 for(const [subject,title,headerText] of [['علوم','رياضيات'],['رياضيات','علوم'],['علوم','علوم','رياضيات']]){
  const s=blank(),x={resources:[{...fixture,subject,title:'اختبار مركزي '+title+' سادس ابتدائي ١٤٤٦',headerText}]};ingest(s,x);ingest(s,x);
  assert.equal(s.candidates.length,1);assert.equal(s.candidates[0].status,'conflict');
  assert.equal(projectArchive(x,s).resources.length,0);
  const card=archive.reviewCard(s.candidates[0]);assert.ok(card.includes(s.candidates[0].reason));assert.match(card,/معلّق/);assert.match(card,/رياضيات/);assert.match(card,/علوم/);cards.push(card);
 }
 if(process.env.WISAA_CARD)writeFileSync(process.env.WISAA_CARD,archive.reviewPage(cards));
});
import {createServer} from 'node:http';
import {once} from 'node:events';
test('A05/A07 • same HTTP route, cache warmed, revoked grant, re-index and interrupted file read',async()=>{
 const grant={...fixture,copy:true,distribution:true,expires:Date.now()+60000};
 let state=seed(),reads=0,interrupt=false;
 const cache=new Map([[paperHash,bytes]]);
 const resolve=()=>archive.archiveFileResponse({
  id:fixture.id,approved:index,readState:()=>state,readGrant:()=>grant,
  readFile:key=>{reads++;if(interrupt)ingest(state,[{url:fixture.url,revoked:true}]);return cache.get(key)}
 });
 const server=createServer(async(req,res)=>{
  const reply=await resolve();
  res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const url='http://127.0.0.1:'+server.address().port+'/archive/'+fixture.id;
  const check=async status=>{
   const response=await fetch(url);assert.equal(response.status,status);
   assert.match(response.headers.get('cache-control'),/no-store/);
   assert.equal(Buffer.from(await response.arrayBuffer()).equals(bytes),status===200);
  };
  await check(200);assert.equal(reads,1);
  ingest(state,[{url:fixture.url,rights:{distribution:false}}]);await check(404);
  ingest(state,index);await check(404);assert.equal(reads,1);assert.equal(projectArchive(index,state).resources.length,1);
  ingest(state,[{url:fixture.url,permissions:{reference:false}}]);await check(404);
  assert.equal(projectArchive(index,state).resources.length,0);assert.ok(state.changes.length>=2);
  state=seed();grant.copy=false;await check(404);grant.copy=true;grant.expires=0;await check(404);
  grant.expires=Date.now()+60000;
  for(const conflict of [{withdrawn:true},{blocked:true},{rights:'blocked'},{rights:{copy:false}},{permissions:{distribution:false}},{permissions:{reference:false}}]) {
   Object.assign(grant, conflict);await check(404);delete grant[Object.keys(conflict)[0]];
  }
  assert.equal(reads,1);interrupt=true;await check(404);assert.equal(reads,2);
  assert.ok(cache.has(paperHash));assert.equal(projectArchive(index,state).resources.length,0);
 }finally{server.closeAllConnections();server.close()}
});
