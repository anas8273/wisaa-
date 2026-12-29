import assert from 'node:assert/strict';
import {assessmentReference,scienceReviewProgress,scienceLessons,gradeFiveBook} from '../cloudflare/published81/wisaa/curriculum-1448.mjs';
const row={bookId:gradeFiveBook.id,edition:'1448',lessonId:scienceLessons[0].lessonId,part:1,authorId:'author',reviewerId:'peer',contentVersion:'v1',revision:1,decision:'approved',independentlyVerified:true};
const reviewed=changes=>scienceReviewProgress([{...row,...changes}]).reviewed;
const cases=[
  ['independent',reviewed({}),1],
  ['zero-width reviewer',reviewed({reviewerId:'\u200b'}),0],
  ['hidden author alias',reviewed({reviewerId:'auth\u200bor'}),0],
  ['invisible version',reviewed({contentVersion:'\u2066\u2069'}),0],
  ['full-width alias',reviewed({reviewerId:'ａｕｔｈｏｒ'}),0],
  ['distinct versions conflict',scienceReviewProgress([row,{...row,contentVersion:'v2'}]).reviewed,0],
  ['Nafes Persian digits',assessmentReference({gradeId:'p3',examType:'nafes',subjectId:'math',query:'نافس ۲۰۲۶'})?.included,true],
  ['Nafes ambiguous cycles',assessmentReference({gradeId:'p3',examType:'nafes',subjectId:'math',query:'نافس 2026 أو ۲۰۲۷'})?.kind,'unverified_cycle']
];
const failed=cases.filter(([,actual,expected])=>actual!==expected);
console.log(JSON.stringify({cases:cases.length,failed}));
assert.equal(failed.length,0);
