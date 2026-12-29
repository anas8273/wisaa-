import assert from 'node:assert/strict';
import {parseGoogleFormsCsv, rosterDiff} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';

const roster = [{name:'ريم',email:'r@example.invalid'},{name:'هند',email:'h@example.invalid'}];
const read = (rows, opts={}, people=roster) =>
  parseGoogleFormsCsv('ID,Name,Email,Score\n'+rows.join('\n'), people, {gradingConfirmed:true,...opts});
const a='1,ريم,r@example.invalid,', b='2,هند,h@example.invalid,';
const clean=read([a+'٠/١٠',b+'٨٫٥/١٠']);
assert.equal(clean.canPersist,true);
assert.equal(clean.analysis.counts.graded,2);
assert.equal(clean.groups.excellence[0].name,'هند');
assert.equal(clean.groups.support[0].percent,0);
const isolated = [
  read([a+'8/10',b+'8/20']), read([b+'8/20',a+'8/10']),
  read([a+'7/0']), read([a+'8/10'],{maxScore:20}),
  read([a+'8/10','1,هند,h@example.invalid,8/10']),
  read([a+'8/10','2,ريم,r@example.invalid,1/10']),
  read(['1,ريم,h@example.invalid,8/10']),
  read(['1,,,8/10']), read([a.slice(1)+'8/10']),
  read([a+'8/10'],{previousResponseIds:['1']}),
  read([a+'8/10'],{previousLatestTimestamp:'2026-12-26T01:00:00Z'}),
  read([a+'2.5/26'],{gradingConfirmed:false,requireGradingConfirmation:true}),
  parseGoogleFormsCsv('ID,Name,Score,Grading status\n1,ريم,2.5/26,pending',roster,{gradingConfirmed:true})
];
for (const x of isolated) {
  assert.ok(x.needsReview.length);
  assert.equal(x.canPersist,false);
  assert.equal(x.analysis.counts.graded,0);
}
const same = read([a+'8/10','2,ريم,h@example.invalid,5/10'],{},roster.map(x=>({...x,name:'ريم'})));
assert.equal(new Set(same.matched.map(r=>r.studentId)).size,2);
assert.throws(()=>read([a+'8/10'],{},roster.map(x=>({...x,email:roster[0].email}))));
assert.throws(()=>read([a+'"7/10']));
assert.throws(()=>parseGoogleFormsCsv('Name,Score,Score\nريم,2,8',roster));
const diff=rosterDiff([{name:'ريم',className:'1'},{name:'ريم',className:'2'}],[{name:'ريم',className:'3'}]);
assert.equal(diff.updated.length,0);
assert.equal(diff.needsReview.length,1);
assert.equal(diff.absentFromFile.length,2);
const tagged = roster.map((x,i)=>({...x,studentId:'ext:'+(i+1),className:i?'ب':'أ'}));
const verify = (body,opts={}) => parseGoogleFormsCsv(
  'ID,اسم الطالب الكامل,Email,Score,Student ID,الصف والشعبة,Timestamp\n'+body,tagged,{gradingConfirmed:true,...opts});
const validRow=a+'8/10,١,أ,2026-12-07';
assert.equal(verify(validRow).canPersist,true);
assert.equal(verify(validRow).mapping.classCol,5);
assert.equal(verify(validRow).mapping.nameCol,1);
for (const entry of [a+'8/10,2,أ,2026-12-07',a+'8/10,9,أ,2026-12-07',a+'8/10,1,ب,2026-12-07',
    '1,ريم,,8/10,2,أ,2026-12-07','1,ريم,,8/10,,ب,2026-12-07',a+'8/10']) {
  const x=verify(entry);
  assert.equal(x.canPersist,false);
  assert.equal(x.analysis.counts.graded,0);
}
const stale = verify(validRow+'\n'+b+'9/10,2,ب,2026-12-09',{previousLatestTimestamp:'2026-12-08'});
assert.equal(stale.canPersist,false);
assert.deepEqual(stale.matched.map(x=>x.studentId),['ext:2']);
assert.equal(stale.needsReview[0].reason,'older_timestamp_file');
console.log('PASS V26 • forms reconciliation, identity, roster, grading approval');

import {applyRubricGrade} from '../cloudflare/published81/wisaa/grading-engine.mjs';
const item={name:'الفهم',max:4,earned:'٤'};
for(const name of [undefined,' ','\u200b',' الفهم ','الفهم']) {
  assert.equal(applyRubricGrade({totalPossible:8},[item,{...item,name}],'teacher').ok,false);
}
assert.equal(applyRubricGrade({totalPossible:8},[item,{...item,name:'التطبيق'}],'teacher').ok,true);
