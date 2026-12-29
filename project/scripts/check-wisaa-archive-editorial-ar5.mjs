// Source-only lexical controls. No credentials, no provider, no deployment.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..','cloudflare/published81/wisaa/bank-packs/v8-1447h');
const items=new Map();
for(const course of ['p2-reading','p3-reading','p4-reading','p6-reading','p2-english']){
 const pack=JSON.parse(readFileSync(resolve(root,course+'.json'),'utf8'));
 for(const term of Object.values(pack.semesters))
  for(const m of term.models)for(const q of m.items)items.set(q.id,q);
}
const get=id=>items.get('ws-'+id.replace('/','-final-s'));
const strip=x=>x.normalize('NFC').replace(/[\p{M}ـ]/gu,'');
const joining = word=>{
 const bare=strip(word);
 if(!bare.endsWith('ة')||bare.length<2)return null;
 return !/[اأإآدذرزوؤءى]/u.test(bare.at(-2));
};
function checkJoining(q){
 const expected=q.q.includes('منفصلة')?false:q.q.includes('متصلة')?true:null;
 assert.notEqual(expected,null);
 const candidates=q.o.map((o,i)=>joining(o)===expected?i:-1).filter(i=>i>=0);
 assert.deepEqual(candidates,[q.c],q.id);
}
test('connected and disconnected taa have exactly one compatible answer',()=>{
 for(const id of ['p3-reading/1-a-q1','p3-reading/1-b-q1','p4-reading/1-a-q7'])checkJoining(get(id));
});
test('control: incorrect connection, second valid answer, moved key all fail',()=>{
 const stable=get('p3-reading/1-a-q1');
 assert.throws(()=>checkJoining({...stable,q:'تاء مربوطة متصلة'}));
 assert.throws(()=>checkJoining({...stable,o:stable.o.map((w,i)=>i===0?'زَهْرَةٌ':w)}));
 assert.throws(()=>checkJoining({...stable,c:(stable.c+1)%4}));
});
test('sun letter, tanween and common Arabic typos',()=>{
 for(const q of items.values())assert.doesNotMatch(JSON.stringify(q),/مفرذ|التتاء|شسمية|التنوين يكتب بنون ساكنة|الهاء المربوطة|لأنه تدل|الكلمة المجرور بحرف/u,q.id);
 assert.match(get('p3-reading/1-a-q6').e,/شمسية/);
 assert.match(get('p2-reading/1-a-q8').e,/لا نكتب حرف النون/);
});
test('emphasis follows the intended noun',()=>{
 const x=get('p6-reading/2-a-q5');
 assert.match(strip(x.q),/المدير\s*\.{3,}\s*المدرسة/);
 assert.equal(strip(x.o[x.c]),'نفسه');
});
test('present routine explicitly distinguishes present and past grammatical alternatives',()=>{
 for(const id of ['p2-english/2-a-q4','p2-english/2-b-q2','p2-english/2-b-q4'])
  assert.match(get(id).q,/present simple/i);
});
test('animal cues distinguish abilities that multiple options share',()=>{
 assert.match(get('p2-english/2-a-q3').q,/no wings/i);
 assert.match(get('p2-english/2-b-q3').q,/fins and gills/i);
});
test('preposition explanation matches the actual answer',()=>{
 const q=get('p2-english/2-a-q5');
 assert.ok(q.e.toLowerCase().includes(q.o[q.c].split(' ')[0].toLowerCase()));
});
const source = key => JSON.parse(readFileSync(resolve(root,key+'.json'),'utf8'));
const business = (g,t,v,n) => source('s'+g+'-business').semesters[t].models[v].items[n-1];
const answer=q=>q.o[q.c];
test('economic assumptions are explicit and surplus magnitude is not inferred',()=>{
 const demand=business(3,1,1,2),surplus=business(3,1,1,3);
 assert.match(demand.q,/سلعة عادية/);assert.match(demand.q,/ثبات/);assert.match(answer(demand),/دخل/);
 assert.match(answer(surplus),/فائض/);assert.doesNotMatch(answer(surplus),/كبير/);
 assert.match(business(3,1,0,10).q,/إجمالي.*صادرات/);
});
test('share issue is a financing cash flow and trade credit has stated maturity',()=>{
 const q=business(3,2,1,4);
 assert.match(q.q,/إصدار أسهم/);assert.equal(answer(q),'نشاط تمويلي');
 assert.match(answer(business(3,2,1,8)),/٣٠/);
});
test('law items distinguish deception, duress and patentability',()=>{
 assert.equal(answer(business(2,2,0,7)),'التغرير');
 const duress=business(2,2,1,7);
 assert.doesNotMatch(duress.q,/أبطل/);assert.equal(answer(duress),'الإكراه');
 const patent=business(2,2,1,8);assert.match(patent.q,/خطوة ابتكارية/);assert.equal(answer(patent),'براءة اختراع');
});
test('supplemental model headings preserve original IDs without asserting curricular status',()=>{
 for(const [key,terms] of [['s2-business',['الإدارة','مبادئ القانون']],['s3-business',['مبادئ الاقتصاد','الإدارة المالية']],['s3-chemistry',[null,'الهيدروكربونات']]]){
  terms.forEach((title,i)=>{if(!title)return;
    source(key).semesters[i+1].models.forEach((m,j)=>{assert.equal(m.title,'تدريب إضافي — '+title+' · نموذج '+(j?'ب':'أ'));assert.equal(m.id,'ws-'+key+'-final-s'+(i+1)+'-'+(j?'b':'a'));});
  });
 }
});
