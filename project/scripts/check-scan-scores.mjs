// OCR regressions. Never substitute the expected word or invent points.
import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectLiteralPaper} from '../cloudflare/published81/wisaa/reference-import.mjs';
const ar='\u200e.١\u200f كم عدد أضلاع المربع؟\nأ) ثلاثة\n\u200fب) أربعة\n\u200fج) خمسة\n\u200fد) ستة';
const en='1. How many sides does a square have?\nA) Three\nB) Four\nC) Five\nD) Six';
function parse(text,{grade=true,total=1,reviewed=true}={}){
 return inspectLiteralPaper({text,source:{type:'image',coverage:'whole_image_pages',totalPages:1,selectedPages:{from:1,to:1},pageSpans:[{ocr:true,page:1,start:0,end:text.length,extractedChars:text.length}],coverageReport:{ocrPages:[1],imagePages:[1],requiresReview:true}}},{points:total,questions:1},{reviewed,onePointForUnmarked:grade});
}
for(const paper of [ar,en])test('Explicit unmarked score and review required '+paper.slice(0,10),()=>{
 assert.equal(parse(paper,{grade:false}).items.length,0);
 assert.equal(parse(paper,{reviewed:false}).items.length,0);
 assert.equal(parse(paper,{total:2}).items.length,0);
 const r=parse(paper);
 assert.equal(r.items.length,1);
 assert.equal(r.items[0].points,1);assert.equal(r.items[0].needsKeyReview,true);
 assert.equal(r.items[0].answerKey,'');assert.equal(r.items[0].options.length,4);
});
test('a printed score overrides the optional teacher default, malformed options still block',()=>{
 const printed=en.replace('?','? (3)');
 assert.equal(parse(printed).items.length,0);
 assert.equal(parse(printed,{total:3}).items[0].points,3);
 assert.equal(parse(ar.replace('ج)','ب)')).items.length,0);
 assert.equal(parse(en.replace('D) Six','')).items.length,0);
});

