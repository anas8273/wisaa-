import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {strict as assert} from 'node:assert';
const src=readFileSync(process.argv[2]||'cloudflare/published81/wisaa/create-wizard.js','utf8');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j)};
const guestKey='wisaa_create_v2:'+encodeURIComponent('guest:guest1');
const report=[];
const check=(id,fn)=>{try{fn();report.push({id,pass:true})}catch(e){report.push({id,pass:false,error:String(e.message).slice(0,80)})}};
function setup(){
 const map=new Map();
 const sessionStorage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
 const local=new Map();
 const context=vm.createContext({STORE:'owner',signedIn:true,me:{teacherId:'owner',scopeId:'school'},draftOwner:'owner:school',sessionStorage,
   localStorage:{setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)},tempLogo:'',tempImage:'',science34:false,
   S:{v:1,documentId:'exam_'+'a'.repeat(32),title:'التقييم',items:[{stem:'كم يومًا في الأسبوع؟'}],print:{logoDataUrl:'data:image/png;base64,VEVTVA=='},libraryItem:{id:'mine',scopeId:'school',ownerId:'owner',version:1,visibility:'private'}},
   deliveryTitle:()=>context.S.title,subjectLabel:()=>'علوم',gradeLabel:()=>'خامس',includedItems:()=>context.S.items,poolPayload:items=>items,
   TextEncoder,computeContentVersionId:()=>'sample',updateSavePill(){},nQuestions:String,stage:{appendChild(){}},h(tag,opts){if(tag==='button'&&opts.class.includes('--main'))context.accept=opts.onclick;return{}},
   fresh:()=>({}),copyAuthoredQuestion:q=>q,newDocumentId:()=>'exam_'+'b'.repeat(32),restoredPrintSettings:p=>p,readLibraryImportBackup:()=>null,writeLibraryImportBackup(){context.backup=JSON.stringify(context.S)},
   clearDraftHistory(){},rerender(){},paintLibraryImportBackup(){},uiAlert:msg=>{throw Error(msg)}});
 vm.runInContext(cut('function save() {','function resizeLogoFile(')+cut('function privatePayload() {','function queuePrivateSave('),context);
 map.set('wisaa_create_guest_session_v2','guest1');
 function offer(override){
 map.set(guestKey,JSON.stringify({v:1,items:[],print:{},storageOwner:'guest:guest1',...override}));
 vm.runInContext(cut('var guestDraftOffer = null;','if (S.aiChooses && !S.questionPlanIntentError'),context);
 return context.guestDraftOffer;}
 return {context,local,map,offer};
}
for (const [name,seed] of [['promptText','درّبني على الجمع'],['sourceImage','data:image/png;base64,VEVTVA=='],['raw','اختبار'],['sourceReference',{page:3}],['items',[{stem:'سؤال'}]]]){
 check('guest offered '+name,()=>assert.ok(setup().offer({[name]:seed})));
}
for(const [name,seed] of [['empty',{}],['mismatch',{title:'للغير',storageOwner:'guest:another'}],['science',{title:'ما سبق'}]]){
 check('not offered '+name,()=>{const a=setup();a.context.science34=name==='science';assert.equal(a.offer(seed),null)});
}
for (const [name,value] of [['sourceImage','data:image/png;base64,VEVTVA=='],['sourceReference',{page:3}],['promptText','دربني'],['print',{logoDataUrl:'data:image/png;base64,VEVTVA=='}]]){
 check('preserved previous '+name,()=>{const {context:c,offer,map}=setup();c.S={items:[],print:{},[name]:value};offer({title:'مسودة زائر'});const original=map.get(guestKey);
 vm.runInContext(cut('if (guestDraftOffer && signedIn === true) {','if(!science34&&msDevices28&&msModule28'),c); c.accept();
 assert.equal(c.S.title,'مسودة زائر');assert.equal(original,map.get(guestKey));assert.deepEqual(JSON.parse(c.backup)[name],value)});
}
check('empty title prompt persists for same account',()=>{const {context:c,local}=setup();c.S={print:{},items:[],promptText:'نص اختبار'};c.save();assert.equal(JSON.parse(local.get('owner')).promptText,c.S.promptText)});
check('full session retains logo',()=>{const {context:c,map}=setup(); c.save();c.S=JSON.parse(map.get('owner'));assert.ok(c.privatePayload().payload.print.logoDataUrl)});
check('tab close protects logo in library',()=>{const {context:c,local}=setup();c.save();c.S=JSON.parse(local.get('owner'));assert.equal(c.S.print.logoDataUrl,'');assert.throws(()=>c.privatePayload(),/الشعار/);c.save();c.S=JSON.parse(local.get('owner'));assert.throws(()=>c.privatePayload(),/الشعار/)});
check('session quota protects logo in library',()=>{const {context:c,map}=setup();const set=c.sessionStorage.setItem;c.sessionStorage.setItem=(key,value)=>{if(value.includes('image/png'))throw Error('quota');set(key,value)};c.save();c.S=JSON.parse(map.get('owner'));assert.throws(()=>c.privatePayload(),/الشعار/)});
check('reattach proceeds',()=>{const {context:c,local}=setup();c.save();c.S=JSON.parse(local.get('owner'));c.S.print.logoDataUrl='data:image/png;base64,VjI=';c.save();assert.equal(c.privatePayload().payload.print.logoDataUrl,c.S.print.logoDataUrl)});
check('explicitly blank logo proceeds',()=>{const {context:c,local}=setup();c.S.print.logoDataUrl='';c.save();c.S=JSON.parse(local.get('owner'));assert.equal(c.privatePayload().payload.print.logoDataUrl,'')});
check('no durable guest',()=>{const {context:c,local}=setup();c.signedIn=false;c.save();assert.equal(local.size,0)});
for(const decision of ['cancel','other-document','confirm']){
 try{
  const {context:c,local}=setup();
  c.save();c.S=JSON.parse(local.get('owner'));c.S.print.ministryPreset=true;
  c.uiConfirm=async()=>{if(decision==='other-document')c.S={...c.S};return decision!=='cancel'};
  const end=src.indexOf('if (typeof privateEligible==="function" && privateEligible() && S.phase>=2)');
  const start=src.lastIndexOf('if (S.restoreLogoRequired && !S.print?.logoDataUrl && !tempLogo)',end);
  assert.ok(start>=0&&end>start,'missing explicit prompt');
  c.h=(tag,attrs)=>{if(tag==='button')c.click=attrs.onclick;return{}};
  vm.runInContext(src.slice(start,end),c);await c.click();
  if(decision==='confirm'){assert.equal(c.privatePayload().payload.print.logoDataUrl,'');assert.equal(c.S.print.ministryPreset,false);}
  else assert.throws(()=>c.privatePayload(),/الشعار/);
  report.push({id:'logo '+decision,pass:true});
 }catch(e){report.push({id:'logo '+decision,pass:false,error:e.message.slice(0,70)})}
}
const passed=report.filter(r=>r.pass).length;console.log(JSON.stringify({passed,total:report.length,report},null,2));if(passed!==report.length)process.exitCode=1;
