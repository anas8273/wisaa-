// Mock Apps Script services only. STDIN comes from the trusted local wizard test.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const data=JSON.parse(readFileSync(0,'utf8'));
const {draft,answers,images}=data;
assert.doesNotMatch(draft.script,/UrlFetchApp|DriveApp|GmailApp|MailApp|addEditor|addViewer|addPublishedReader|getPublishedUrl|setPublished\(true|setAcceptingResponses\(true|\beval\(/);
function mock(change = () => {}, advanced=true, interrupt=false) {
  const store = new Map(), logs=[], forms=[];
  let locked=false, reads=0;
  const context = vm.createContext({
    Utilities:{
      base64Decode(s){return Buffer.from(s,'base64');},
      base64Encode(b){return Buffer.from(b).toString('base64');},
      newBlob(bytes,mime,name){assert.equal(mime,'image/png');assert.equal(bytes.subarray(1,4).toString(),'PNG');return {name,getBytes:()=>bytes};},
    },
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
          addImageItem(){
            assert.equal(this.published,false);assert.equal(this.accepting,false);
            const row={index:this.items.length,setImage(img){this.img=img;},getImage(){return this.img;},
              setTitle(v){this.title=v;},getTitle(){return this.title;},
              getIndex(){return this.index;},asImageItem(){return this;}};
            this.items.push(row);return row;
          },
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
        forms.push(form);if(interrupt)throw Error('connection lost');return form;
      },
      openById(id){assert.equal(id,'draft1');reads++;change(forms[0]);return forms[0];},
    }
  },{codeGeneration:{strings:false,wasm:false}});
  const exec = () => vm.runInContext(draft.script+'\nbuildWisaaDraft();',context,{timeout:800});
  return {exec,forms,logs,reads:()=>reads,locked:()=>locked};
}

const ok=mock(), receipt=ok.exec();
assert.equal(receipt.count,10);assert.equal(receipt.images,2);assert.equal(receipt.points,10);
assert.equal(receipt.unpublished,true);assert.equal(receipt.acceptingResponses,false);
assert.equal(ok.forms[0].items.length,12);
assert.deepEqual(ok.forms[0].items.filter(x=>x.options).map(x=>x.options.findIndex(y=>y.correct)),answers);
assert.deepEqual(ok.forms[0].items.filter(x=>x.img).map(x=>x.img.getBytes().toString('base64')),images);
assert.deepEqual(ok.forms[0].items.filter(x=>x.img).map(x=>x.getIndex()),[1,5]);
assert.deepEqual(ok.forms[0].items.filter(x=>x.img).map(x=>x.getTitle()),['صورة السؤال 2','صورة السؤال 5']);
ok.exec();assert.equal(ok.forms.length,1);assert.equal(ok.reads(),2);
const lost=mock(undefined,true,true);
assert.throws(lost.exec,/connection lost/);
assert.throws(lost.exec,/انقطع إنشاء/);assert.equal(lost.forms.length,1);
let faults=0;
for(const change of [
 f=>{f.items.splice(1,1)},f=>{f.items[1].img=f.items[5].img},f=>{f.items[5].title='بدل'},
 f=>{f.items[5].index=6},f=>{f.items.reverse()},f=>{f.items[0].options[0].correct=true},
 f=>{f.items[0].points=0},f=>{f.published=true},f=>{f.accepting=true}
]){
 const bad=mock(change);
 assert.throws(bad.exec);assert.equal(bad.locked(),false);assert.equal(bad.logs.length,0);faults++;
}
console.log(JSON.stringify({provider:'Google Apps Script',mode:'local-mock',questions:receipt.count,points:receipt.points,images:receipt.images,privatelyClosed:true,faultsDetected:faults,duplicateAndAmbiguousCreateGuard:true,liveVerified:false}));
