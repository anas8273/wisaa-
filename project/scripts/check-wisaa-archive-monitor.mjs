import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,writeFile,readFile,rm,stat,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {blank,ingest,watchWeb,watchBot,cycle} from './wisaa-archive-monitor.mjs';

const title='نموذج اختبار رياضيات الصف السادس الابتدائي الفصل الدراسي الأول ١٤٤٦';
const url='https://www.mnhaji.com/?p=15373';
const post=(text=title,id=21)=>({title:text,url:'https://t.me/ExamSaudi/'+id});
const item={title,url};
const row=record=>{const s=blank();ingest(s,[record]);return s.candidates[0];};
test('Manual source metadata only, no inferred grant or specific exam type',()=>{
  const a=row(item);
  assert.deepEqual([a.type,a.year,a.term,a.grade,a.subject,a.status],['unknown','1446',1,'6','رياضيات','pending']);
  assert.equal(a.trainable,false);assert.equal(a.rights,'link-review-only');
  assert.equal(JSON.stringify(a).includes(title),false);
});
test('Distinguishes periods, semesters, grades, summaries, and national practice',()=>{
  const inputs=[
    ['اختبار الفترة الثانية علوم سادس ابتدائي ف١ ١٤٤٨','periodic',1,'6'],
    ['ملخص علوم الثالث المتوسط','summary',null,'9'],['اختبار تشخيصي أول ثانوي الفصل الثاني','diagnostic',2,'10'],
    ['اختبار مركزي للصف الثالث الابتدائي الفصل الثالث','central',3,'3'],
    ['اختبار نهائي رياضيات صف سادس ابتدائي ۱٤٤۷','final',null,'6'],['نموذج نافس','nafes',null,null]
  ];
  for(const [name,type,term,grade] of inputs){
    const a=row(post(name));assert.deepEqual([a.type,a.term,a.grade],[type,term,grade]);
  }
});
test('Headline and publication year mismatch and ambiguous metadata stay isolated',()=>{
  const mismatch=row({...item,postYear:'١٤٤٥'});
  assert.equal(mismatch.status,'conflict');assert.equal(mismatch.postYear,'1445');
  for(const phrase of ['١٤٤٧','لغتي','ثالث متوسط','ف٢','ختامي مركزي']){
    assert.equal(row(post(title+' '+phrase)).status,'conflict');
  }
});
test('Replayed title, multiple publishers, edited URLs and year rollback',()=>{
  const state=blank();
  ingest(state,[item]);assert.equal(ingest(state,[item]).repeat,1);
  ingest(state,[post(title.replace('١٤٤٦','1446'))]);assert.equal(state.candidates[1].status,'duplicate');
  const newer={url,title:title.replace('١٤٤٦','١٤٤٨')};
  ingest(state,[newer]);assert.equal(state.candidates[0].status,'conflict');
  assert.equal(state.changes[0].previousYear,'1446');
  ingest(state,[item]);assert.equal(state.candidates[0].version,3);assert.equal(state.candidates.length,2);
});
test('Unapproved URLs and noneducational posts are ignored',()=>{
  for(const u of ['http://www.mnhaji.com/?p=15373','https://t.me.evil.test/ExamSaudi/1','https://localhost/x',
    'https://www.mnhaji.com@untrusted.test/item','https://t.me/ExamSaudi/1?token=pt','https://t.me/+invite',
    'https://almanahj.com/sa/1#test','https://www.mnhaji.com/?p=456&token=secret','https://www.mnhaji.com/a.exe',
    'https://www.mnhaji.com:1234/ab','https://t.me/c/123/222'])assert.equal(row({url:u,title}),undefined);
  assert.equal(row(post('إعلان غير تعليمي')),undefined);
});
test('Leak, private identifier and markup filters redact payload, including previous visible URL',()=>{
  for(const bad of ['تـسْرِيْبات الاختبار','ت س ر ي ب','نموذج مسرّب','اختبار الغد','اختبار ٠٥٦٧٨٩٠١٢٣','اختبار <img>','اختبار https://t.me/example']){
    const s=blank();ingest(s,[item,{title:bad,url}]);const a=s.candidates[0];
    assert.equal(a.status,'rejected');assert.equal(a.url,'');assert.equal(a.title,'مادة محجوبة');
    assert.equal(JSON.stringify(s).includes(bad),false);assert.equal(JSON.stringify(s).includes(url),false);
  }
});
const response=(body,kind='text/html')=>new Response(body,{headers:{'content-type':kind}});
test('Web watch never fetches user links, follows redirects or opens documents',async()=>{
  const calls=[];
  const result=await watchWeb(async(u,opts)=>{
    assert.equal(opts.redirect,'error');calls.push(u);
    if(u.endsWith('robots.txt'))return response('User-agent: *\nDisallow: /admin/','text/plain');
    if(u==='https://www.mnhaji.com/')return response('<a href="/lessons/">اختبار</a><a href="https://example.com/">اختبار</a>');
    return response('<h1>'+title+'</h1><a href="https://example.com/sample.pdf">Download</a>');
  });
  assert.equal(calls.length,5);assert.equal(calls.every(u=>u.startsWith('https://www.mnhaji.com/')),true);
  assert.equal(calls.some(u=>u.endsWith('/lessons/')),false);assert.equal(result.items.length,4);
  assert.equal(result.blocked,0);
});
test('Web robots denial and unresolved permissions fail closed',async()=>{
  for(const body of ['User-agent: *\nDisallow: /','not robots','User-agent: *\nDisallow: /*x','User-agent: *\nCrawl-delay: 20']){
    let calls=0;
    const r=await watchWeb(async()=>{calls++;return response(body,'text/plain');});
    assert.equal(calls,1);assert.equal(r.items.length,0);assert.equal(r.blocked,4);
  }
  await assert.rejects(watchWeb(async()=>response('not text/plain')));
});
test('Bot API accepts opted-in channel posts and edits only, no chat, forward or protected content',async()=>{
  const chat={id:-1001234567,type:'channel',username:'ExamSaudi'};
  const fixture={chat,text:title,message_id:22};
  const config={channel:'ExamSaudi',channelId:String(chat.id),token:'12345:'+('X'.repeat(35)),offset:10};
  const result=await watchBot(config,async(u,opts)=>{
    assert.equal(new URL(u).hostname,'api.telegram.org');assert.ok(u.endsWith('/getUpdates'));assert.equal(opts.redirect,'error');
    assert.deepEqual(JSON.parse(opts.body).allowed_updates,['channel_post','edited_channel_post']);
    return response(JSON.stringify({ok:true,result:[
      {update_id:9,channel_post:fixture},{update_id:10,channel_post:fixture},
      {update_id:11,channel_post:{...fixture,chat:{...chat,id:123}}},
      {update_id:12,edited_channel_post:{...fixture,text:'اختبار تشخيصي'}},
      {update_id:13,channel_post:{...fixture,forward_origin:{}}},
      {update_id:14,channel_post:{...fixture,has_protected_content:true}},
      {update_id:15,channel_post:{...fixture,chat:{...chat,type:'private'}}},
      {update_id:16,channel_post:{...fixture,chat:{...chat,username:'Other'}}}
    ]}),'application/json');
  });
  assert.equal(result.offset,17);assert.equal(result.items.length,2);assert.equal(result.items[1].title,'اختبار تشخيصي');
  const s=blank();ingest(s,result.items);assert.equal(s.candidates.length,1);assert.equal(s.candidates[0].status,'conflict');
  await assert.rejects(watchBot({...config,token:null},async()=>assert.fail('unexpected fetch')));
});
test('Single writer, recovery after a failed source, no automatic external calls, no clobber on corruption',async t=>{
  const d=await mkdtemp(join(tmpdir(),'archive-qa-'));t.after(()=>rm(d,{recursive:true,force:true}));
  const state=join(d,'queue.json'),input=join(d,'in.json');
  await writeFile(input,JSON.stringify([item]));
  const local=()=>cycle({state,input},async()=>assert.fail('unexpected fetch'));
  assert.equal((await local()).input.new,1);
  assert.equal((await local()).input.repeat,1);
  if(process.platform!=='win32')assert.equal((await stat(state)).mode&0o777,0o600);
  const concurrent=await Promise.allSettled([local(),local()]);
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
  const offline=await cycle({state,web:'authorized'},async()=>{throw Error('neverLogThis');});
  assert.equal(offline.web.ok,false);assert.equal(JSON.stringify(offline).includes('neverLogThis'),false);
  assert.equal(JSON.parse(await readFile(state)).candidates.length,1);
  await writeFile(state,'malformed');await assert.rejects(local());assert.equal(await readFile(state,'utf8'),'malformed');
});
test('Bot posts with external references remain single metadata entries, edits withdrawing access redact them',async()=>{
  const chat={id:-1001234567,type:'channel',username:'ExamSaudi'};
  const sample={chat,text:title+'\nhttps://www.mnhaji.com/?p=15373\n@ExamSaudi',message_id:22};
  const config={channel:'ExamSaudi',channelId:String(chat.id),token:'12345:'+('X'.repeat(35)),offset:10};
  let calls=0;
  const result=await watchBot(config,async u=>{
    calls++;assert.equal(new URL(u).hostname,'api.telegram.org');
    return response(JSON.stringify({ok:true,result:[
      {update_id:10,channel_post:sample},{update_id:11,edited_channel_post:{...sample,has_protected_content:true}}
    ]}),'application/json');
  });
  assert.equal(calls,1);assert.equal(result.items.length,2);
  const state=blank();ingest(state,result.items.slice(0,1));
  assert.equal(state.candidates[0].status,'pending');assert.ok(state.candidates[0].url.startsWith('https://t.me/'));
  ingest(state,result.items.slice(1));assert.equal(state.candidates[0].status,'rejected');assert.equal(state.candidates[0].url,'');
});
test('X-Robots or page-level restrictions cannot populate the inbox',async()=>{
  const result=await watchWeb(async u=>{
    if(u.endsWith('robots.txt'))return response('User-agent: *\nAllow: /','text/plain');
    if(u.endsWith('/aimtihan-riadiaat-sadis/'))return new Response('<h1>اختبار</h1>',{headers:{'content-type':'text/html','x-robots-tag':'noarchive'}});
    return response('<meta content="noindex" name="robots"><h1>اختبار</h1><a href="/abc/">اختبار</a>');
  });
  assert.equal(result.blocked,4);assert.equal(result.items.length,0);
});
test('Verified web alias and original post remain one row with the earlier year discrepancy',()=>{
  const s=blank();
  const current='رياضيات سادس ابتدائي اختبار الفصل الأول 1448';
  ingest(s,[{url,title:current,postYear:'1446'}]);
  const alias={url:'https://www.mnhaji.com/اختبار-رياضيات-سادس-الفصل-الاول/',title:current};
  assert.equal(ingest(s,[alias]).repeat,1);
  assert.equal(s.candidates.length,1);assert.equal(s.candidates[0].postYear,'1446');
  assert.equal(s.candidates[0].year,'1448');assert.equal(s.candidates[0].status,'conflict');
});
test('Review-only PDFs retain valid page and version locators, without accepting arbitrary links',()=>{
  const doc='https://almanahj.com/download_grade_sa/6/'+'e'.repeat(32)+'/1766922824.pdf';
  const wp='https://www.madty.net/wp-content/uploads/2025/10/math-six.pdf';
  for(const good of [doc+'?v=1#page=2',wp+'#page=102','https://www.ajabatkum.com/huok/']){
    assert.equal(row({title,url:good}).url,good);
  }
  for(const bad of [doc+'?user=5',doc+'?v=1&token=123',wp+'#page=0',wp+'#page=2&redirect=x',
    wp+'#foo=3','https://www.ajabatkum.com/huok/#page=1','https://www.madty.net/a.exe',
    'https://www.madty.net/wp-content/uploads/2025/10/../other/file.pdf',
    'https://www.ajabatkum.com/%2F%2Fevil.test/'])assert.equal(row({title,url:bad}),undefined);
});
const catalogRow={title:'ورقة الرياضيات',url:'https://almanahj.com/sa/id=12345',type:'central',kind:'past',subject:'رياضيات',grade:'6',term:3,year:'1445'};
test('Declared metadata can propose review but cannot confer rights or change the paper year',()=>{
  const one={...catalogRow,checked:true,note:'ص٢ لسنة ١٤٤٥، بينما يذكر وصف الناشر ١٤٤٦.',rights:'public',trainable:true,status:'approved'};
  const two={...catalogRow,url:'https://almanahj.com/sa/id=12346',grade:'3'};
  const s=blank(),input={resources:[one,two]};
  assert.equal(ingest(s,input).new,2);assert.equal(ingest(s,input).repeat,2);
  const [a,b]=s.candidates;
  assert.deepEqual([a.status,a.year,a.postYear,a.trainable,a.rights],['conflict','1445','1446',false,'link-review-only']);
  assert.deepEqual([b.status,b.grade,b.similarTo],['duplicate','3',a.id]);assert.equal(JSON.stringify(s).includes(one.note),false);
  ingest(s,{resources:[{...one,blocked:true}]});
  assert.equal(s.candidates[0].status,'rejected');assert.equal(s.candidates[1].status,'conflict');
  assert.equal(s.candidates[1].similarTo,undefined);
});
test('Invalid index labels and mixed summary types are excluded, valid missing year stays null',()=>{
  const s=blank();
  const rows=[{grade:'13'},{type:['central']},{kind:['past']},{type:'summary'},{term:0},{year:'2026'},{subject:'<script>'}];
  const input={resources:[...rows.map(r=>({...catalogRow,...r})),{...catalogRow,year:null,note:'يذكر الناشر ١٤٤٦'}]};
  assert.equal(ingest(s,input).ignored,7);
  assert.equal(s.candidates[0].year,null);assert.equal(s.candidates[0].postYear,undefined);
  assert.equal(s.candidates[0].status,'pending');
});
test('CLI inside a linked directory executes rather than silently succeeding without a queue',async t=>{
  const d=await mkdtemp(join(tmpdir(),'archive-cli-'));t.after(()=>rm(d,{recursive:true,force:true}));
  const alias=join(d,'operator'),state=join(d,'queue.json'),input=join(d,'input.json');
  await symlink(fileURLToPath(new URL('./',import.meta.url)),alias,process.platform==='win32'?'junction':'dir');
  await writeFile(input,JSON.stringify({resources:[catalogRow]}));
  const run=()=>JSON.parse(execFileSync(process.execPath,[join(alias,'wisaa-archive-monitor.mjs'),'--input',input,'--state',state],{encoding:'utf8'}));
  assert.equal(run().input.new,1);assert.equal(run().input.repeat,1);
  assert.equal(JSON.parse(await readFile(state)).candidates.length,1);
});
