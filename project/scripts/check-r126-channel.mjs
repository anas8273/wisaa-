// Run with Node 24 from repository root. Synthetic images, in-process router, no provider calls.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
globalThis.fetch=()=>{throw Error('No network')};
registerHooks({load(u,c,n){return u.endsWith('?raw')||u.endsWith('.css')?{format:'module',source:'export default '+JSON.stringify(readFileSync(new URL(u),'utf8')),shortCircuit:true}:n(u,c)}});
const root=new URL('../cloudflare/published81/wisaa/',import.meta.url);
const {routeWisaa}=await import(new URL('wisaa-api.js',root));
const {prepareMs25,buildPrivateGoogleDraft}=await import(new URL('google-draft.mjs',root));
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(k,v){let a=Buffer.concat([Buffer.from(k),v]);return Buffer.concat([u32(v.length),a,u32(crc32(a))])}
function png(k,len) {
 const raw=Buffer.alloc(128*129);for(let y=0;y<128;y++)for(let x=0;x<128;x++)raw[129*y+1+x]=(x+k*y)%256;
 const p=[Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([u32(128),u32(128),Buffer.from([8,0,0,0,0])])),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))];
 if(len)p.splice(-1,0,chunk('tEXt',Buffer.concat([Buffer.from('Note\x00'),Buffer.alloc(len-17-Buffer.concat(p).length,65)])));
 return 'data:image/png;base64,'+Buffer.concat(p).toString('base64');
}
const digest=src=>createHash('sha256').update(Buffer.from(src.split(',')[1],'base64')).digest('hex');
const bytes=82000;
const questions=Array.from({length:10},(_,i)=>({
 id:'test_'+i,version:'1.0',type:'mcq',stem:'أي البدائل يطابق القيمة المطلوبة في البند '+(i+1)+'؟',
 options:['شمال','جنوب','شرق','غرب'],answerKey:['شمال','جنوب','شرق','غرب'][i%4],points:1,
 ...(i<5?{media:{type:'image',src:png(i+1,bytes),alt:'رسم توضيحي '+i}}:{})
}));
const data={formCode:'أ',title:'فحص قنوات النقل',subject:'علوم',grade:'الخامس',includeKey:true,questions};
const ms=await prepareMs25({...data,reviewed:true,teacherTools35:true,totalPoints:10});
const hashes=ms.questions.filter(q=>q.image).map(q=>digest(q.image));
assert.equal(new Set(hashes).size,5);
assert.deepEqual(hashes,questions.filter(q=>q.media).map(q=>digest(q.media.src)));
assert.deepEqual(ms.questions.map(q=>q.key),questions.map((_,i)=>i%4));
assert.equal(ms.liveVerified,false);

async function post(input,format='json'){
 const body=JSON.stringify(input);
 return routeWisaa(new Request('https://offline.invalid/api/wisaa/forms/export-package?format='+format,
  {method:'POST',headers:{'content-type':'application/json'},body}),{},{});
}
async function json(input){
 const res=await post(input);
 assert.equal(res.status,200);
 const body=await res.json();
 return body.data??body;
}
async function reject(input,status,code,format){
 const res=await post(input,format);
 assert.equal(res.status,status);
 assert.equal((await res.json()).error,code);
}
const preview={...data,preview:true,mode:'preview'};
const wireBytes=Buffer.byteLength(JSON.stringify(preview));
assert.ok(wireBytes>512*1024 && wireBytes<1024*1024);
const m=await json(preview);
assert.equal(m.approvalRequired,true);
assert.equal(m.approvalSatisfied,false);
assert.equal(m.docxBase64,undefined);
assert.deepEqual(m.manifest.counts,{totalInput:10,exportableDirect:5,convertedWithReview:5,excludedWithNotice:0,formsQuestionsEmitted:10});
assert.deepEqual(m.convertedWithReview.map(q=>q.questionId),questions.slice(0,5).map(q=>q.id));
await reject({...data,teacherChoice:'full_direct'},422,'teacher_choice_required','zip');
const approved={...data,teacherChoice:'converted_review_acknowledged',approvalHash:m.approvalHash,questionsVersion:m.questionsVersion};
const zip=await post(approved,'zip');
assert.equal(zip.status,200);
assert.equal(Buffer.from(await zip.arrayBuffer()).subarray(0,4).toString('hex'),'504b0304');
const changed=structuredClone(approved);
changed.questions[0].media.src=png(7,bytes);
await reject(changed,409,'stale_forms_approval','zip');

const ordinary=await json({...data,teacherChoice:'full_direct'});
assert.equal(ordinary.approvalRequired,true);
assert.throws(()=>buildPrivateGoogleDraft(ordinary.manifest,data),/دون تحويل أو مرفقات/);
const plain={...data,questions:questions.map(({media,...q})=>q)};
const ready=await json({...plain,teacherChoice:'full_direct'});
const google=buildPrivateGoogleDraft(ready.manifest,plain);
assert.equal(google.count,10);
assert.equal(google.points,10);
assert.equal(google.liveVerified,false);
assert.match(google.script,/FormApp\.create\(data\.title, false\)/);

const invalid=structuredClone(preview);
invalid.questions[0].media.src='data:image/png;base64,'+Buffer.alloc(bytes,1).toString('base64');
await reject(invalid,422,'forms_image_invalid');
await reject({...plain,notes:'x'.repeat(512*1024)},413,'payload_too_large');
await reject({...preview,questions:questions.map((q,i)=>({...q,media:{type:'image',src:png(i+1,bytes)}}))},413,'payload_too_large');
console.log(JSON.stringify({wireBytes,msKeys:ms.questions.length,verifiedImageHashes:hashes,manualCounts:m.manifest.counts,
 requiredReview:true,staleApprovalRejected:true,invalidImageRejected:true,limitsChecked:true,
 googleTextItems:google.count,googleOrdinaryWithImages:'blocked_pending_compatible_transfer',liveVerified:false}));
