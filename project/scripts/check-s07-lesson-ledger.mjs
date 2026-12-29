// Local, synthetic records only. These checks cannot certify an edition.
import assert from 'node:assert/strict';
import {gradeFiveBook, scienceLessons} from '../cloudflare/published81/wisaa/curriculum-1448.mjs';
import {evaluateCourseSummaryCompleteness as evaluate} from '../cloudflare/published81/wisaa/wisaa-learning.mjs';
import {renderArchive} from '../cloudflare/published81/wisaa/archive-page.mjs';
const records=scienceLessons.map(l=>({
  lessonId:l.lessonId, bookId:gradeFiveBook.id, part:1, edition:'1448', authorId:'sample-author', reviewerId:'sample-reviewer',
  decision:'approved', independentlyVerified:true, revision:1, contentVersion:'sample-version'
}));
const book={...gradeFiveBook,title:'ملخص شامل',units:[0,1,2].map(i=>({
  closed:true, independentReviewerId:'sample-author', lessons:scienceLessons.slice(4*i,4*i+4).map(({lessonId})=>({id:lessonId,reviewed:true,activityCount:1}))
}))};
const rows=[
 ['activities alone',[],0,0],
 ['first unit verified',records.slice(0,4),4,1],
 ['duplicate and self review',[records[0],records[0],{...records[1],reviewerId:'sample-author'}],1,0],
 ['retracted newest first',[{...records[0],decision:'withdrawn',revision:2},...records],11,2],
 ['other edition',records.map(r=>({...r,edition:'1447'})),0,0],
 ['other part',records.map(r=>({...r,part:2})),0,0],
 ['all of part one only',records,12,3]
];
let failed=[];
for (const [caseId,decisions,expected,units] of rows) {
  try{
    const r=evaluate(book,decisions);
    assert.deepEqual([r.reviewedLessons,r.totalLessons,r.coveragePct,r.verifiedUnits,r.closedUnits],[expected,12,Math.floor(expected*100/12),units,units]);
    assert.deepEqual([r.canClaimComprehensive,r.claimBlocked],[false,true]);
    const html=renderArchive('fixture',decisions);
    const projected=JSON.parse(html.match(/data-lesson-review="([^"]+)"/)[1].replaceAll('&quot;','"'));
    assert.equal(projected.reviewedLessons,expected);
    assert.equal(projected.verifiedUnits,units);
    assert.equal(projected.units.flatMap(u=>u.lessons).length,12);
    assert.doesNotMatch(html,/sample-author|sample-reviewer|sample-version/);
  }catch(e) {failed.push({caseId,actual:e.actual??e.message});}
}
console.log(JSON.stringify({checks:rows.length,failed:failed.length,failures:failed,fieldSignoff:false}));
if(failed.length)process.exitCode=1;
