// Public projection check only: real authored tasks, no browser or learner data.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {projectPortfolioCardActivities,isPortfolioCardResourceId} from '../cloudflare/published81/portfolio-card-activity.mjs';
const materials=JSON.parse(await fs.readFile(new URL('../cloudflare/published81/portfolio-drive-materials.json',import.meta.url))),tasks=JSON.parse(await fs.readFile(new URL('../cloudflare/published81/portfolio-reference-activities.json',import.meta.url)));
const source={...materials,teacherKeys:'PRIVATE-TEACHER-KEY',identity:{email:'PRIVATE-IDENTITY'},skills:materials.skills.map(row=>({...row,...tasks[row.id],teacherKey:'PRIVATE-TEACHER-KEY',metadata:{identity:'PRIVATE-IDENTITY'},expectedAnswer:'PRIVATE-EXPECTED-ANSWER'}))};
const before=JSON.stringify(source),projection=projectPortfolioCardActivities(source),allowed=['id','grade','subject','title','prompt','guided','remedial','extension'];
assert.equal(projection.version,1);assert.equal(projection.activities.length,176);assert.equal(new Set(projection.activities.map(row=>row.id)).size,176);
for(const row of projection.activities){assert.deepEqual(Object.keys(row),allowed);const original=source.skills.find(item=>item.id===row.id);for(const key of allowed)assert.equal(row[key],original[key]);}
assert.equal(JSON.stringify(source),before,'Projection must not mutate the protected input');assert(!/PRIVATE-|expectedAnswer|teacherKey|identity|metadata/.test(JSON.stringify(projection)),'Teacher material or identity crossed the public boundary');
const duplicate=structuredClone(source);duplicate.skills[1]=duplicate.skills[0];assert.throws(()=>projectPortfolioCardActivities(duplicate),/resource_invalid/);
const wrongScope=structuredClone(source);wrongScope.skills[0].grade='g9';assert.throws(()=>projectPortfolioCardActivities(wrongScope),/scope_invalid/);
const noTask=structuredClone(source);delete noTask.skills[0].guided;assert.throws(()=>projectPortfolioCardActivities(noTask),/content_incomplete/);
const noPrompt=structuredClone(source);delete noPrompt.skills[0].prompt;assert.equal(projectPortfolioCardActivities(noPrompt).activities[0].prompt,'');
noPrompt.skills[0].prompt='';assert.equal(projectPortfolioCardActivities(noPrompt).activities[0].prompt,'');
for(const id of ['R3-01','R9-12','M3-13','M6-21','M9-25','S6-33','S9-48'])assert(isPortfolioCardResourceId(id));
for(const id of ['R3-00','R3-13','S3-01','S9-49','M6-22','R3-1',' R3-01','R3-01?answer=1',null,{},'__proto__'])assert.equal(isPortfolioCardResourceId(id),false);
console.log(JSON.stringify({passed:true,evidenceType:'pure-public-projection-and-boundary-check',activities:176,fields:allowed,teacherAnswersExcluded:true,identityExcluded:true,inputUnchanged:true,invalidIdDuplicateScopeAndMissingTaskRejected:true,optionalPrompt:true,browserUsed:false,educationalAcceptance:false}));
