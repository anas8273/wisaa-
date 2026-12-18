// Search the existing coach catalog without changing its selected question,
// request lifecycle, assistance provenance, or generated content.
// Serialize one complete lexical scope. Bundlers may rename its private
// functions, but their references stay together and the returned API keys stay
// stable for the existing coach closure's explicitly named bindings.
function coachSearchRuntime() {
function normalizeCoachQuery(value) {
 return String(value ?? '').normalize('NFKC')
  .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي')
  .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .toLowerCase().replace(/\s+/g, ' ').trim();
}

function filterCoachQuestions(items, query) {
 const needle=normalizeCoachQuery(query), words=needle.split(/\s+/).filter(Boolean);
 const seen=new Set();
 const unique=items.filter(item=>item&&typeof item.id==='string'&&!seen.has(item.id)&&seen.add(item.id));
 if(!words.length)return unique;
 const rank=item=>{
  const skill=normalizeCoachQuery(item.skill),question=normalizeCoachQuery(item.question);
  return skill===needle?3:skill.includes(needle)?2:question.includes(needle)?1:0;
 };
 return unique.filter(item=>{
  const text=normalizeCoachQuery([item.skill,item.question,item.group].filter(Boolean).join(' '));
  return words.every(word=>text.includes(word));
 }).sort((left,right)=>rank(right)-rank(left));
}

// Serialized into the existing coach closure by patchCoachSearch. Filtering
// only changes the picker. The current question and output stay untouched until
// the user explicitly selects a result through the original change handler.
function bindCoachSearch(question,fixed) {
 const input=$('#coachSearch'),select=$('#coachQuestion'),status=$('#coachSearchStatus'),clear=$('#coachClearSearch');
 const catalog=filterCoachQuestions(fixed?[question,...rows()]:rows(),'');
 function filter(){
  coachSearchQuery=input.value.slice(0,120);
  const matches=filterCoachQuestions(catalog,coachSearchQuery);
  const currentVisible=matches.some(item=>item.id===question.id);
  select.replaceChildren();
  if(!currentVisible){
   const placeholder=new Option(matches.length?'اختر سؤالًا من نتائج البحث':'لا توجد نتائج — غيّر البحث','',true,true);
   placeholder.disabled=true;select.add(placeholder);
  }
  for(const item of matches)select.add(new Option(item.question.slice(0,125),item.id,false,item.id===question.id));
  select.disabled=matches.length===0;
  clear.hidden=!coachSearchQuery;
  status.textContent=matches.length
   ?ar(matches.length)+' سؤالًا من '+ar(catalog.length)+(currentVisible?'':' — اختر سؤالًا؛ الشرح الحالي لم يتغير.')
   :'لا توجد نتائج. غيّر كلمة البحث أو امسحها؛ الشرح الحالي لم يتغير.';
 }
 input.addEventListener('input',filter);
 clear.onclick=()=>{input.value='';filter();input.focus();};
 filter();
}
 return {normalizeCoachQuery,filterCoachQuestions,bindCoachSearch};
}

const queryHelpers=coachSearchRuntime();
export const normalizeCoachQuery=queryHelpers.normalizeCoachQuery;
export const filterCoachQuestions=queryHelpers.filterCoachQuestions;

function replaceExact(source,before,after,label){
 if(source.split(before).length!==2)throw Error('coach_search_boundary_changed:'+label);
 return source.replace(before,()=>after);
}

export function patchCoachSearch(source){
 const helpers='\n let coachSearchQuery="",coachSearchScope="";\n'
  +'const {normalizeCoachQuery,filterCoachQuestions,bindCoachSearch}=('+coachSearchRuntime.toString()+')();\n';
 let code=replaceExact(source,' function draw(){',helpers+' function draw(){','helpers');
 code=replaceExact(code,'  const c=context(),q=source();if(!q)return;',
  '  const c=context(),q=source();if(!q)return;const searchScope=c.grade+":"+c.subject;if(searchScope!==coachSearchScope){coachSearchScope=searchScope;coachSearchQuery="";}','scope');
 code=replaceExact(code,'<div class="coach-form"><label for="coachQuestion">',
  '<div class="coach-form"><label for="coachSearch">ابحث عن سؤال أو مهارة</label><div class="coach-search-controls"><input id="coachSearch" class="coach-question-search" type="search" maxlength="120" autocomplete="off" value="${esc(coachSearchQuery)}" placeholder="مثال: الأنماط أو القيمة المنزلية" aria-controls="coachQuestion" aria-describedby="coachSearchStatus"><button id="coachClearSearch" class="text-button" type="button" hidden>مسح البحث</button></div><p id="coachSearchStatus" role="status" aria-live="polite"></p><label for="coachQuestion">','input');
 code=replaceExact(code,"  $('#coachQuestion').onchange=e=>{cancel();selected=e.target.value;result=null;draw();};",
  "  bindCoachSearch(q,fixed);\n  $('#coachQuestion').onchange=e=>{if(!e.target.value||!filterCoachQuestions(fixed?[q,...rows()]:rows(),coachSearchQuery).some(item=>item.id===e.target.value))return;cancel();selected=e.target.value;result=null;draw();};",'selection');
 return replaceExact(code,"if(q){if(selected!==q.id)messageDraft='';selected=q.id;",
  "if(q){coachSearchQuery='';if(selected!==q.id)messageDraft='';selected=q.id;",'explicit-source');
}

export const coachSearchCss=`@media screen {
 .coach-search-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-inline-size:0}
 #coachSearch{box-sizing:border-box;flex:1 1 180px;inline-size:100%;min-inline-size:0;min-block-size:48px;padding:12px 14px;border:1px solid #aebfc5;border-radius:12px;background:#fff;color:#173c46;font:inherit;font-size:16px;line-height:1.5}
 #coachClearSearch{min-block-size:44px;padding:8px 12px;font:inherit;font-size:15px;white-space:nowrap}
 #coachClearSearch[hidden]{display:none!important}
 #coachSearchStatus{min-block-size:1.8em;color:#425f68;font-size:14px;line-height:1.8;margin:8px 0 16px}
 #coachSearch:focus-visible,#coachClearSearch:focus-visible{outline:3px solid #176b72;outline-offset:3px}
 #coachQuestion{max-inline-size:100%;min-inline-size:0}
}`;
