import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {applyNaturalLanguageEdit} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'../evidence/difficulty-integrity.json'));
const make=(id,stem,difficulty,options,skillId='synthetic-language-skill')=>({id,type:'mcq',stem,difficulty,options,answerKey:options[0],points:2,skillId});
const questions=[
 make('a1','ما مرادف كلمة مسرور؟','medium',['سعيد','حزين','بعيد','طويل']),
 make('a2','أي الكلمات تدل على لون؟','medium',['أحمر','باب','حديقة','صوت']),
 make('a3','ما ضد كلمة قريب؟','medium',['بعيد','مسرع','مضيء','قديم']),
 make('a4','اختر جمع كلمة كتاب.','medium',['كتب','كاتب','مكتبة','كتابة']),
 make('a5','أين توضع النقطة؟','medium',['في نهاية الجملة','فوق الفعل','بعد كل حرف','قبل كل كلمة'])
];
const draft={title:'عينة اختبار للمنطق',language:'ar',questions},original=structuredClone(draft),checks=[];
const deficit=await applyNaturalLanguageEdit(draft,'وازن الاختبار',{candidatePool:[]});
assert.equal(deficit.ok,false);assert.equal(deficit.error,'difficulty_balance_deficit');assert.deepEqual(deficit.draft,original);assert.deepEqual(draft,original);
checks.push({name:'Insufficient bank leaves every original question and difficulty intact',passed:true});
const pool=[make('b-easy','أي الكلمات اسم حيوان؟','easy',['أسد','نافذة','كرسي','هواء']),make('b-hard','اختر الجملة التي تتضمن أسلوب نداء.','hard',['يا خالد انتبه','السماء صافية','هل حضرت اليوم','لا تهمل واجبك'])];
const balanced=await applyNaturalLanguageEdit(draft,'وازن الاختبار',{candidatePool:pool});
assert.equal(balanced.ok,true);assert.equal(balanced.labelsOnly,false);assert.equal(balanced.replacedCount,2);assert.deepEqual(balanced.after,{easy:1,medium:3,hard:1});
for(const item of balanced.draft.questions){const old=original.questions.find(q=>q.id===item.id);if(old)assert.equal(old.difficulty,item.difficulty);else assert.ok(pool.some(q=>q.id===item.id&&q.stem===item.stem&&q.difficulty===item.difficulty));}
assert.equal(balanced.draft.questions.reduce((sum,q)=>sum+q.points,0),10);assert.deepEqual(draft,original);
checks.push({name:'Difficulty balance replaces actual questions, preserves total points and source draft',passed:true});
const one={language:'ar',questions:[make('one','ما ضد كلمة مرتفع؟','easy',['منخفض','واسع','مضيء','سريع'])]};
const wrongLevel=await applyNaturalLanguageEdit(one,'نموذج ب مختلف',{candidatePool:[make('different','اختر الجملة التي تبدأ بفعل.','hard',['نجح الطالب','الحديقة جميلة','السماء صافية','الطريق طويل'])]});
assert.equal(wrongLevel.ok,false);assert.equal(wrongLevel.error,'insufficient_distinct_items');assert.deepEqual(wrongLevel.draft,one);
checks.push({name:'Independent B cannot relabel a difficult candidate as easy',passed:true});
const medium=await applyNaturalLanguageEdit({...one,questions:[{...one.questions[0],difficulty:'hard'}]},'اجعل السؤال الأول متوسط',{candidatePool:[make('medium-alt','أي الكلمات تدل على مكان؟','medium',['مدرسة','أحمر','سريع','يسمع'])]});
assert.equal(medium.ok,true);assert.equal(medium.draft.questions[0].id,'medium-alt');assert.equal(medium.draft.questions[0].difficulty,'medium');
checks.push({name:'Medium request replaces the target question rather than reclassifying the whole paper',passed:true});
const source={...draft,sourceText:'مقطع مصدر اصطناعي للتحقق من عدم استخدام بنك غير مرتبط.'};
const bounded=await applyNaturalLanguageEdit(source,'وازن الاختبار',{candidatePool:pool});
assert.equal(bounded.error,'source_balance_requires_generation');assert.deepEqual(bounded.draft,source);
checks.push({name:'Source-bound paper does not accept unrelated balance replacements',passed:true});
await fs.mkdir(path.dirname(out),{recursive:true});const result={checkedOn:'2026-12-26',passed:true,checks,limits:['Synthetic declared difficulties test integrity; they do not prove empirical difficulty calibration.']};await fs.writeFile(out,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
