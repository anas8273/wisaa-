// Node 24, isolated local HTTP router (Request/Response) and SQLite.
// Synthetic school login fixture, offline. No network listener or remote data.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
const hooks=registerHooks({
  resolve(s,c,next){return s.endsWith('?raw')?{url:new URL(s,c.parentURL).href,shortCircuit:true}:next(s,c);},
  load(u,c,next){return u.endsWith('?raw')?{format:'module',source:'export default "";',shortCircuit:true}:next(u,c);}
});
const local=n=>import(new URL('../cloudflare/published81/wisaa/'+n, import.meta.url));
const {routeWisaa}=await local('wisaa-api.js');
const {readZip}=await local('zip.mjs');
const reports=await local('wisaa-reports.mjs');
hooks.deregister();
const hex=n=>randomBytes(n).toString('hex');
const hash=x=>createHash('sha256').update(x).digest('hex');
let sql=new DatabaseSync(':memory:');
const root=new URL('../cloudflare/',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const metadata=JSON.parse(read('published81/schema-metadata.json')).result[0].results;
for(const row of metadata)if(row.type==='table' && row.sql && !/^(?:sqlite_|_cf_)/.test(row.name))sql.exec(row.sql);
sql.exec(read('published81/plans-schema.sql'));
for(const f of readdirSync(new URL('migrations/',root)).sort().filter(f=>/^00(1[2-9]|2[0-9])_.*sql$/.test(f)))sql.exec(read('migrations/'+f));
const prepare=(s,params=[])=>({
  bind(...args){return prepare(s,args);},
  async first(k){const row=sql.prepare(s).get(...params);return (k?row?.[k]:row)??null;},
  async all(){return {results:sql.prepare(s).all(...params),success:true};},
  run(){return {meta:sql.prepare(s).run(...params),success:true,results:[]};}
});
const db={prepare,batch(list){sql.exec('BEGIN');try{const v=list.map(x=>x.run());sql.exec('COMMIT');return v;}catch(err){sql.exec('ROLLBACK');throw err;}}};
const origin='https://wisaa.test',scope='testSchool',other='secondSchool';
const at=Date.now(),day=86400000;
const people=new Map();
function identity(name) {
  const id=hex(16),token=hex(32),csrf=hex(32),email=name+'@example.test';
  const actor={scopeId:'school:'+scope,teacherId:id,schoolId:scope,role:'teacher',token,csrf};
  people.set(token,{teacher:{id,email,name},csrf});
  sql.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').run(id,'fixture-'+id,email,name,'',at);
  sql.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').run(hash(token),id,csrf,at+30*day);
  return actor;
}
const teacher=identity('owner'),peer=identity('other'),director={...identity('manager'),role:'director'};
for(const school of [scope,other]){
  sql.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').run(school,school,director.teacherId,at);
  if(school===scope)for (const person of [teacher,peer,director])
    sql.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').run(person.teacherId,school,person.role==='teacher'?'teacher':'principal',1,at,0);
  sql.prepare("INSERT INTO classroom_plans VALUES('school',?,?,?,30,1,NULL)").run(school,at-day,at+30*day);
}
const previous={fetch:async r=>{
  assert.equal(new URL(r.url).pathname,'/api/classroom/me');
  const person=people.get(r.headers.get('cookie')?.split('=')[1]);
  return person?Response.json(person):Response.json({},{status:401});
}};
const statuses={};
async function request(actor,path,expected=200,body,opts={}){
  const headers={'X-Wisaa-Test-Clock':String(opts.now||at),Origin:origin,'Content-Type':'application/json',Accept:opts.html?'text/html':'application/json'};
  if(actor)Object.assign(headers,{'X-CSRF-Token':actor.csrf,Cookie:'__Host-nafs_teacher='+actor.token});
  if(!opts.useQuery) headers['X-Wisaa-School']=opts.school||scope;
  const req=new Request(origin+(path.startsWith('/api/')?'':'/api/wisaa')+path,{method:opts.method||(body===undefined?'GET':'POST'),headers,body:JSON.stringify(body)});
  // The schema permits one current school. Transfer the same signed-in
  // teacher to the second membership, preserving their session cookie.
  if(opts.school===other)sql.prepare('UPDATE nafs_school_members SET school_id=? WHERE teacher_id=?').run(other,actor.teacherId);
  const res=await routeWisaa(req,{DB:db,CLASSROOM_ORIGIN:origin,WISAA_TEST_CLOCK:'1'},{},{previous});
  if(opts.school===other)sql.prepare('UPDATE nafs_school_members SET school_id=? WHERE teacher_id=?').run(scope,actor.teacherId);
  const type=res.headers.get('Content-Type');
  const data=type.includes('json')?await res.json():type.includes('html')?await res.text():Buffer.from(await res.arrayBuffer());
  assert.equal(res.status,expected,'Request '+req.method+' '+path.split('/').slice(0,2).join('/')+' returned '+res.status+' '+(data.error||''));
  assert.match(res.headers.get('cache-control'),/no-store/);
  statuses[res.status]=(statuses[res.status]||0)+1;
  return data;
}
// R04: Every marker must be found in its natural source component.
// The fixture is the imported private Word original. The report stores
// editable text and an evidence URL, never the binary contents of that URL.
import sharp from 'sharp';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const out=process.argv[2];if(out)mkdirSync(out,{recursive:true});
const save=(name,data)=>{if(out)writeFileSync(join(out,name),data)};
const {buildArabicDocx}=await local('docx-export.mjs');
const {buildZipStored}=await local('zip.mjs');
const marks=['MANAR_CHART_31','SALMA_NOTE_74','MAHA_META_48','RANA_IMAGE_27'];
const chart='<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120" viewBox="0 0 400 120"><rect x="25" y="30" width="100" height="70" fill="#36788e"/><rect x="155" y="45" width="100" height="55" fill="#036637"/><text x="15" y="22">'+marks[0]+'</text></svg>';
const makePng=s=>sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="70"><rect width="360" height="70" fill="white"/><text x="5" y="45" fill="black" font-size="30">'+s+'</text></svg>')).png().toBuffer();
const privatePhoto=await makePng(marks[3]);
const rgb=async b=>hash(await sharp(b).removeAlpha().raw().toBuffer());
const pixels=await rgb(privatePhoto);
assert.notEqual(pixels,await rgb(await makePng('')));
assert.equal(privatePhoto.includes(marks[3]),false);
const entries=await readZip(await buildArabicDocx({title:marks[2],pages:[{blocks:[
 {type:'p',text:'تقرير نشاط مدرسي تجريبي'},
 {type:'p',text:'نتائج النشاط:'},{type:'p',text:'ملحق صور خاص'},
 {type:'svg',svg:chart,alt:'الأعمدة'}, {type:'png',bytes:privatePhoto,alt:'صورة الملحق'}
]}]}));
const decode=(s)=>Buffer.from(s).toString('utf8');
const extend=(k,term,x)=>{let txt=decode(entries.get(k));assert.ok(txt.includes(term));entries.set(k,Buffer.from(txt.replace(term,x+term)))};
extend('[Content_Types].xml','</Types>','<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>');
extend('word/_rels/document.xml.rels','</Relationships>','<Relationship Id="rIdComment" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>');
extend('word/document.xml','</w:p>','<w:r><w:commentReference w:id="0"/></w:r>');
entries.set('word/comments.xml',Buffer.from('<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="0" w:author="QA"><w:p><w:r><w:t>'+marks[1]+'</w:t></w:r></w:p></w:comment></w:comments>'));
const original=buildZipStored(Array.from(entries,([name,content])=>({name,content})));
const scan=async data=>{
 const e=await readZip(data);
 assert.ok(e.has('word/document.xml'));
 const contents=Array.from(e.values(),decode).join('\n');
 const photos=await Promise.all([...e].filter(([n])=>/\.(png|jpeg|jpg)$/i.test(n)).map(([,b])=>rgb(b)));
 return {xmlChart:[...e].some(([n,b])=>n.endsWith('.svg')&&decode(b).includes(marks[0])),comment:decode(e.get('word/comments.xml')||'').includes(marks[1]),metadata:decode(e.get('docProps/core.xml')).includes(marks[2]),photo:photos.includes(pixels),rasterCount:photos.length,textLeaks:marks.filter(m=>contents.includes(m)).length,sha256:hash(data),parts:e.size};
};
const positive=await scan(original);
assert.deepEqual([positive.xmlChart,positive.comment,positive.metadata,positive.photo],[true,true,true,true]);
save('private-control.docx',original);
const parsed=await request(teacher,'/reports/parse-upload',200,{docxBase64:Buffer.from(original).toString('base64')});
assert.ok(parsed.extractedLines>=3);
const projected={...parsed,title:marks[2],facts:'ورد في النتائج الخاصة '+marks[0],sections:[...parsed.sections,{heading:'توضيح خاص',body:marks[1]}]};
const {report}=await request(teacher,'/reports',201,projected),rid='/reports/'+report.id;
await request(teacher,rid+'/evidence',201,{proofType:'execution',title:'ملف تنفيذ مرفق',sourceUrl:'https://example.test/'+marks[3]+'.png',occurredOn:'2025-11-01'});
const owner=await request(teacher,rid);
assert.ok(marks.every(m=>JSON.stringify(owner).includes(m)));
const trans=(actor,action)=>request(actor,rid+'/transition',200,{action,expectedVersion:1});
await trans(teacher,'submit');
const noLeak=x=>{const s=typeof x==='string'?x:JSON.stringify(x);assert.ok(!marks.some(m=>s.includes(m)));assert.ok(!s.includes('example.test/'));assert.doesNotMatch(s,/data:image\/(?:png|jpeg|jpg)/i)};
noLeak(await request(director,rid));
noLeak(await trans(director,'approve'));
const {WISAA_LOGO_MONO_PRINT_SVG}=await local('brand-assets.mjs');
const media=e=>[...e].filter(([k])=>k.startsWith('word/media/')).map(([k,v])=>[k,hash(v)]);
const brand=media(await readZip(await buildArabicDocx({brandLogoSvg:WISAA_LOGO_MONO_PRINT_SVG})));
assert.ok(brand.length>0);
const outputs={};
for(const [name,actor,q] of [['summary',teacher,'?audience=summary'],['director',director,'']]){
 const b=await request(actor,rid+'/export.docx'+q),doc=await scan(b);
 assert.equal(doc.textLeaks,0);assert.equal(doc.photo,false);
 const e=await readZip(b);assert.deepEqual(media(e),brand);
 for(const part of e.values()) noLeak(decode(part));
 const html=await request(actor,rid+'/print'+q);noLeak(html);
 assert.match(html,/موجز النتائج/);
 save(name+'.docx',b);save(name+'.html',html);
 outputs[name]={doc,html:hash(html)};
}
for(const path of ['', '/print','/export.docx']){
 await request(peer,rid+path,404);await request(director,rid+path,404,undefined,{school:other});
}
noLeak(await request(director,rid));
const summary={id:'R04',synthetic:true,scope:'Word upload + real local router + SQLite, no external fetch or PDF driver',positive,outputs,statuses,pixels,brand};
console.log(JSON.stringify(summary));
const group=Array.from({length:5},(_,i)=>['اسم '+i,'id'+i,'12 من 20']);
const aggregate=(rows,sourceStatus='current')=>reports.recipientModel({version:1,updatedAt:at,sourceStatus,computedTables:[{caption:'سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)',rows}]},null).tables;
assert.deepEqual(aggregate(group)[0].rows,[['5','60.0٪']]);
const negative=[group.slice(1),[...group,group[0]],[...group,['اسم آخر','id2','20 من 20']],[...group,['اسم','id6','0 من 0']],[...group,['شخص','—','22 من 20']],[...group,['شخص','—','لا قيمة']],[...group,null]];
for(const [idx,rows] of negative.entries())assert.equal(aggregate(rows).length,0,'Suppress unreliable trace #'+idx);
assert.equal(aggregate(group,'stale').length,0);
assert.deepEqual(aggregate([...group,['مستثنى','—','—']])[0].rows,[['5','60.0٪']]);
save('review.json',JSON.stringify({...summary,matchedOriginalControls:4,recipientLeaks:0,invalidCases:negative.length+1,positiveValidGroups:2,pass:true},null,2));
console.log('OK R04');
