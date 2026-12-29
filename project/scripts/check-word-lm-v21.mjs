import assert from 'node:assert/strict';
import {wordScore,metrics} from './word-lm-v21.mjs';
import {rankVerified} from './local-wisaa-assistant-v19.mjs';
assert.ok(metrics.perplexity<metrics.unigramPerplexity);
assert.ok(metrics.knownWordPerplexity<metrics.knownWordUnigramPerplexity);
const rows=['تحوّل الماء السائل إلى بخار','حركة الهواء من منطقة إلى أخرى','كلمة تدل على حدث في الزمن الماضي','عدد يقبل القسمة على اثنين دون باق'];
const counts=[0,0,0];
for(const type of ['mcq','short_answer'])for(const def of rows){
 const r=rankVerified('ما المفهوم الذي يدل على',def,type);
 assert.equal(r.candidateCount,3);
 assert.ok(Number.isFinite(wordScore(r.stem))&&r.stem.includes('«'+def+'»'));
 if(type==='short_answer')assert.ok(!r.stem.startsWith('اختر'));
 counts[r.selected]++;
}
assert.throws(()=>rankVerified('الإجابة',rows[0],'mcq'));
console.log(JSON.stringify({counts,...metrics}));
