// Synthetic fixtures only. No Apps Script credentials, calls, or user records.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {buildFormsInterchangePackage} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import {buildPrivateGoogleDraft} from '../cloudflare/published81/wisaa/google-draft.mjs';

const tricky = "قارن ٧ < ٩ & ٨ > ٥. \"` \\ \u2028 \u2029 </script> " + '$' + '{throw new Error()} " ); crash(); //';
const request = {
  title: 'ورقة المعلم «أ» 📝', grade: 'السادس', subject: 'الرياضيات', formCode:'أ', includeKey:true,
  questions:[
    {id:'س-١', type:'mcq', stem:tricky, options:[{id:'opt-ب',text:'لا'}, {id:'opt-أ',text:'نعم'}],
      points:4, answerKey:'opt-أ', explanation:'سر لا يلزم للنموذج', teacherNote:'تعليق خاص'},
    {id:'س-٢', type:'true_false', stem:'٤ < ٣', options:['خطأ','صواب'], answerKey:false, points:3},
    {id:'س-٣', type:'true_false', stem:'٧ + ١ = ٨', answerKey:'صواب', points:2},
    {id:'س-٤', type:'mcq', stem:'ثمانية مضروبة في اثنين', options:['٨','١٤','١٦'], answerKey:'١٦', points:1},
  ]
};
const pack = (questions=request.questions, settings=request) =>
  JSON.parse(JSON.stringify(buildFormsInterchangePackage(questions, settings).manifest));
const draft = buildPrivateGoogleDraft(pack(), request);
assert.equal(draft.count,4);
assert.equal(draft.points,10);
assert.equal(draft.liveVerified,false);
assert.equal(draft.entrypoint,'buildWisaaDraft');
assert.doesNotMatch(draft.script,/<\/script>|سر لا يلزم|تعليق خاص|UrlFetchApp|DriveApp|GmailApp|MailApp|addEditor|addViewer|addPublishedReader|getPublishedUrl|setPublished\(true|setAcceptingResponses\(true|\beval\(/);
assert.match(draft.script,/FormApp\.create\(data\.title, false\)/);
assert.equal(draft.script,buildPrivateGoogleDraft(pack()).script);

let denied=0;
function deny(f) { assert.throws(f, e => e.name === 'Error' && /[ء-ي]/u.test(e.message)); denied++; }
const patch = changes => ({...request.questions[0], ...changes});
for (const changes of [
  {points:1.002}, {points:0.5}, {points:2147483648}, {type:'short_answer'}, {type:'essay'},
  {type:'matching'}, {type:'numeric'}, {type:'reading_comprehension'}, {answerKey:''},
  {answerKey:['opt-أ']}, {answerKey:'غير معروف'}, {options:['نعم','نعم'],answerKey:'نعم'},
  {options:['صواب','صو\u200fاب'],answerKey:'صواب'}, {options:[{id:'a',text:'b'},{id:'b',text:'c'}],answerKey:'b'},
  {options:['أ',''],answerKey:'أ'}, {type:'true_false',options:['واحد','اثنان'],answerKey:true},
  {options:[{id:'a',text:'أ'},{id:'a',text:'ب'}],answerKey:'a'},
  {type:'true_false', options:['صح','خطأ','ربما'],answerKey:'صح'}, {stem:'\\sqrt{4}'},
  {stem:'\u202eعكس مخفي'}, {stem:'س'.repeat(801)}, {rubric:[{points:1}]},
  {img:'data:image/png;base64,AA=='},
]) deny(()=>buildPrivateGoogleDraft(pack([patch(changes)])));
deny(()=>buildPrivateGoogleDraft(pack([request.questions[0],request.questions[0]])));
deny(()=>buildPrivateGoogleDraft(pack(undefined,{...request,includeKey:false})));
for (const change of [
  m=>{m.partialExport=true;},m=>{m.questionMap.reverse();},m=>{m.questionMap.pop();},
  m=>{m.counts.excludedWithNotice=1;},m=>{m.pointsImpact.totalPoints=11;},
  m=>{m.pointsImpact.autoReweighted=true;},m=>{m.supplementaryMappingTable[1].points=5;},
  m=>{m.exportableDirect[0].stem='سؤال آخر';},m=>{m.questionMap[0].answerKeyText='لا';},
  m=>{m.questionMap[0].options.reverse();},m=>{m.questionMap[0].reviewRequired=true;},
  m=>{m.questionMap[0].answerKey='opt-ب';m.questionMap[0].answerKeyText='لا';},
]) { const m=pack();change(m);deny(()=>buildPrivateGoogleDraft(m)); }
for (const changes of [{passage:'فقرة مصاحبة'}, {media:{src:'صورة'}}, {points:0}, {answerKey:'لا'}]) {
  const copy=structuredClone(request);Object.assign(copy.questions[0],changes);
  deny(()=>buildPrivateGoogleDraft(pack(),copy));
}
function mock(change = () => {}, advanced=true) {
  const store = new Map(), logs=[], forms=[];
  let locked=false, reads=0;
  const context = vm.createContext({
    console:{log:message=>logs.push(message)},
    LockService:{getUserLock:()=>({tryLock:()=>!locked && (locked=true),releaseLock(){locked=false;}})},
    PropertiesService:{getUserProperties:()=>({getProperty:key=>store.get(key),setProperty:(k,v)=>store.set(k,v)})},
    FormApp:{
      create(title,published) {
        assert.equal(published,false);
        const form = {
          title, published, accepting:false, shuffle:true, quiz:false, items:[],
          getId(){return 'draft1';}, supportsAdvancedResponderPermissions:()=>advanced,
          setPublished(v){assert.equal(v,false);this.published=v;},isPublished(){return this.published;},
          setAcceptingResponses(v){assert.equal(v,false);this.accepting=v;},isAcceptingResponses(){return this.accepting;},
          setIsQuiz(v){this.quiz=v;},isQuiz(){return this.quiz;},
          setShuffleQuestions(v){this.shuffle=v;},getShuffleQuestions(){return this.shuffle;},
          getTitle(){return this.title;},setDescription(v){this.desc=v;},getDescription(){return this.desc;},
          getItems(){return this.items;},
          addMultipleChoiceItem(){
            assert.equal(this.published,false); assert.equal(this.accepting,false);
            const row={
              index:this.items.length,
              setTitle(v){this.title=v;},getTitle(){return this.title;},
              createChoice(value,correct){
                return {value,correct,getValue(){return this.value;},isCorrectAnswer(){return this.correct;}};
              },
              setChoices(v){this.options=Array.from(v);},getChoices(){return this.options;},
              setPoints(v){this.points=v;},getPoints(){return this.points;},
              setRequired(v){this.required=v;},isRequired(){return this.required;},
              getIndex(){return this.index;},asMultipleChoiceItem(){return this;}, hasOtherOption(){return false;},
            };
            this.items.push(row);return row;
          },
        };
        forms.push(form);return form;
      },
      openById(id){assert.equal(id,'draft1');reads++;change(forms[0]);return forms[0];},
    }
  },{codeGeneration:{strings:false,wasm:false}});
  const exec = () => vm.runInContext(draft.script+'\nbuildWisaaDraft();',context,{timeout:800});
  return {exec,forms,logs,reads:()=>reads,locked:()=>locked};
}
const app=mock();
const receipt=app.exec();
assert.equal(app.reads(),1);
assert.equal(receipt.unpublished,true);assert.equal(receipt.acceptingResponses,false);
assert.equal(receipt.points,10);assert.equal(receipt.count,4);
assert.deepEqual(Array.from(receipt.checks,e=>[e.order,e.points,e.keyVerified]),[[1,4,true],[2,3,true],[3,2,true],[4,1,true]]);
assert.equal(app.forms[0].items[0].title,tricky);
assert.deepEqual(app.forms[0].items.map(x=>x.options.findIndex(o=>o.correct)),[1,0,0,2]);
assert.doesNotMatch(app.logs.join(' '),/س-١|opt-|صواب|نعم|قارن|خطأ/);
app.exec();assert.equal(app.forms.length,1);assert.equal(app.reads(),2);assert.equal(app.locked(),false);
const unsupported=mock(undefined,false);
assert.throws(unsupported.exec);assert.equal(unsupported.forms[0].items.length,0);
let faults=0;
for (const change of [
  f=>{f.published=true;},f=>{f.accepting=true;},f=>{f.quiz=false;},f=>{f.shuffle=true;},
  f=>{f.items.reverse();},f=>{f.items.pop();},f=>{f.items[0].title='تغيّر النص';},
  f=>{f.items[0].options.reverse();},f=>{f.items[1].points=7;},f=>{f.items[0].options[1].correct=false;},
  f=>{f.items[0].options[0].correct=true;},f=>{f.items[0].required=false;},
  f=>{f.items[1].options[0].value='تغيّر';},f=>{f.items[0].hasOtherOption=()=>true;},
]) {
  const bad=mock(change);
  assert.throws(bad.exec);assert.equal(bad.locked(),false);assert.equal(bad.logs.length,0);faults++;
}
console.log(JSON.stringify({test:'private-google-draft',mode:'local_mock',denied,faults,unpublished:true,
  duplicateGuard:true,questions:receipt.count,points:receipt.points,liveVerified:false}));
