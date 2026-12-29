import assert from 'node:assert/strict';
import {SUBJECTS,GRADES} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {normalizeGenerationSpec,validateSpecBeforeProvider} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
const school=SUBJECTS.filter(s=>s.stages.length);
const check=extra=>validateSpecBeforeProvider(normalizeGenerationSpec({gradeId:'p5',grade:'الخامس الابتدائي',subject:'العلوم',subjectId:'science',count:1,types:['mcq'],totalPoints:2,language:'ar',difficulty:'medium',topic:'المستهلك الأول',maxRegenAttempts:0,mode:'workers_ai',...extra}));
const pairs=(rows,field,code)=>{
 let blocked=0;
 for(const row of rows){
  assert.equal(normalizeGenerationSpec({[field]:row.ar})[field+'Id'],row.id);
  for(const other of rows){
   if(other.id===row.id)continue;
   const result=check({[field+'Id']:row.id,[field]:other.ar});
   assert.equal(result.ok,false);
   assert.ok(result.errors.some(e=>e.code===code));
   blocked++;
  }
 }
 assert.equal(blocked,rows.length*(rows.length-1));
 return blocked;
};
console.log(JSON.stringify({subjects:school.length,grades:GRADES.length,subjectPairsBlocked:pairs(school,'subject','subject_name_conflict'),gradePairsBlocked:pairs(GRADES,'grade','grade_name_conflict')}));
