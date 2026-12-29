import assert from 'node:assert/strict';
import {itemMatchesQuery} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {unifiedSearchHub} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
const title='دورة الماء',subject='العلوم',grade='سادس ابتدائي';
const shared={title,subject,grade}, provenance={edition:'١٤٤٧، ص١٤'};
const summary={...shared,kind:'lesson',payload:{resourceType:'summary',summaryText:'تبخر الماء. إحالة إلى رياضيات خامس وطبعة ١٤٤٨.',provenance}};
const group={...shared,kind:'collection',payload:{children:[],provenance}};
const exam={...shared,kind:'form',payload:{questions:[],provenance}};
const lesson={...shared,kind:'lesson',payload:{provenance}};
const unknown={...shared,kind:'lesson',payload:{resourceType:'summary',summaryText:'دليل طبعة ١٤٤٨'}};
const items=[summary,group,exam,lesson,unknown];
const cases=[
 ['ملخصات وتجميعات',[0,1,4]],['التجميعات والملخصات علوم سادس',[0,1,4]],['تجميع وملخص علوم سادس',[0,1,4]],
 ['التجميعات',[1]],['حقيبة علوم سادس',[1]],['ملخصات العلوم للصف السادس الابتدائي',[0,4]],
 ['ملخصات علوم سادس طبعة ١٤٤٧',[0]],['ملخص علوم سادس إصدار 1447هـ',[0]],['ملخصات علوم سادس ١٤٤٨',[]],
 ['ملخص علوم سادس طبعة ١٤٤٨',[]],['ملخص علوم خامس',[]],['ملخص رياضيات سادس',[]],
 ['ملخص 1447 1448',[]],['ملخصات وتجميعات طبعة ١٤٤٧',[0,1]],['collections and summaries',[0,1,4]],
 ['ملخصات علوم سادس تبخر',[0]],['ملخصات الماء ١٤٤٧',[0]],['ملخصات وتجميعات ۱۴۴۸',[]],
];
for(const [q,expected] of cases){
 const r=unifiedSearchHub(q);assert.ok(r.libraryRequest,q);assert.equal(r.results.length,0);
 assert.deepEqual(items.flatMap((item,i)=>itemMatchesQuery(item,q)?[i]:[]),expected,q);
}
console.log(JSON.stringify({libraryQueries:cases.length,recordsPerQuery:items.length}));
