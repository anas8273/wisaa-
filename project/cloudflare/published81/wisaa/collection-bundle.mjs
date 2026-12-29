// Version-pinned multi-resource student bundles. Public capabilities are distinct
// from teacher-copy links; answer keys are available only to the issuing owner.
import {WisaaError,newId} from './wisaa-http.mjs';
import {parseQuestionNumber} from './question-plan.mjs';
import {getLibraryItem,collectLibraryQuestions,publicationPermission,summaryForStudent} from './wisaa-library.mjs';
import {buildCollectionBundleDocx,normalizeSaudiPrintOpts} from './docx-export.mjs';
const ENCODER=new TextEncoder();
const TOKEN_RE=/^[A-Za-z0-9_-]{43}$/;
const ITEM_RE=/^[A-Za-z0-9_]{1,120}$/;
const RESOURCE_RE=/^r(?:[1-9]|1[0-9]|20)$/;
const MAX_RESOURCES=20,MAX_QUESTIONS=200;
const clip=(v,n=200)=>String(v??'').trim().slice(0,n);
const parse=v=>{try{return JSON.parse(v);}catch{return null;}};
const copy=v=>JSON.parse(JSON.stringify(v));
function requireOwner(row,actor){if(!actor?.teacherId||!actor?.scopeId)throw new WisaaError(401,'login_required','سجّل الدخول بحساب المعلم.');if(!row||row.scope_id!==actor.scopeId||row.owner_id!==actor.teacherId)throw new WisaaError(404,'bundle_not_found','الحزمة غير موجودة في مكتبتك.');}
async function hash(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',ENCODER.encode(value)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
function token(){const b=new Uint8Array(32);crypto.getRandomValues(b);return btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function safeImage(raw){const s=String(raw||'');if(s.startsWith('/')&&s.includes('..'))return '';return /^(?:\/assets\/[A-Za-z0-9/_.-]+|\/images\/[A-Za-z0-9/_.-]+|data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s"'<>]+)$/.test(s)?s:'';}
function publicMedia(raw){if(!raw||typeof raw!=='object')return undefined;const src=safeImage(raw.src||raw.url);if((raw.svg||raw.src||raw.url)&&!src)throw new WisaaError(422,'bundle_media_requires_image','حوّل الرسم المضمّن إلى صورة معتمدة قبل مشاركته في حزمة الطالب؛ لم يُحذف الرسم بصمت.');return src?{src,alt:String(raw.alt??'')}:undefined;}
function namedList(list){return (Array.isArray(list)?list:[]).map(v=>typeof v==='string'?v:{id:String(v?.id??''),text:String(v?.text??v?.label??''),...(v?.media?{media:publicMedia(v.media)}:{})});}
function validatedBundleQuestion(raw){
 const q=copy(raw),points=q.points==null?1:parseQuestionNumber(q.points);
 if(!Number.isFinite(points)||points<=0||points>1000||Math.abs(points*100-Math.round(points*100))>0.000001)throw new WisaaError(422,'bundle_question_points','صحّح درجات الأسئلة إلى قيم موجبة بدقة منزلتين قبل إصدار الحزمة.');
 q.points=points;
 if(!String(q.stem??q.q??'').trim())throw new WisaaError(422,'bundle_question_stem','أضف نص السؤال قبل إصدار الحزمة.');
 if(q.answerLines!=null&&(!Number.isInteger(Number(q.answerLines))||Number(q.answerLines)<1||Number(q.answerLines)>24))throw new WisaaError(422,'bundle_answer_lines','مساحة الإجابة يجب أن تكون من 1 إلى 24 سطرًا؛ لم تُغيّر تلقائيًا.');
 if(Array.isArray(q.subQuestions)&&q.subQuestions.length){q.subQuestions=q.subQuestions.map(validatedBundleQuestion);const sum=q.subQuestions.reduce((n,s)=>n+s.points,0);if(Math.abs(sum-points)>0.001)throw new WisaaError(422,'bundle_composite_points','مجموع درجات الفقرات الفرعية لا يطابق درجة سؤال الفهم؛ صحّحه قبل المشاركة.');}
 return q;
}
/** Allowlist, including nested reading items: never copy an arbitrary object. */
export function studentBundleQuestion(raw){
 const out={id:String(raw.id??''),type:String(raw.type||'mcq'),stem:String(raw.stem??raw.q??''),points:Number(raw.points)||1};
 for(const k of ['passage','passageId','unit','sectionId','sectionTitle','sectionInstructions','letter','strokeHint'])if(typeof raw[k]==='string')out[k]=raw[k];
 if(raw.answerLines!=null)out.answerLines=Number(raw.answerLines);
 if(raw.shuffleOptions===false)out.shuffleOptions=false;
 if(raw.media)out.media=publicMedia(raw.media);
 if(raw.options)out.options=namedList(raw.options);
 for(const k of ['items','targets','categories','matchLeft','matchRight'])if(raw[k])out[k]=namedList(raw[k]);
 for(const k of ['labelBank','cells','sectionWordBank'])if(Array.isArray(raw[k]))out[k]=raw[k].map(v=>String(v??''));
 if(Array.isArray(raw.subQuestions))out.subQuestions=raw.subQuestions.map(studentBundleQuestion);
 // A listening script and TTS text are teacher material. Only an explicitly
 // authorized public recording URL may appear on the student sheet.
 if(raw.audio?.url && raw.audio.authorized===true){try{const u=new URL(raw.audio.url);if(u.protocol==='https:'&&!u.username&&!u.password)out.audio={url:u.href,label:String(raw.audio.label??''),authorized:true};}catch{}}
 if(raw.nodes&&typeof raw.nodes==='object'){out.startNode=String(raw.startNode??'');out.nodes=Object.fromEntries(Object.entries(raw.nodes).map(([id,node])=>[id,{text:String(node?.text??''),terminal:node?.terminal===true,choices:(Array.isArray(node?.choices)?node.choices:[]).map(c=>({label:String(c?.label??''),next:String(c?.next??'')}))}]));}
 return out;
}
function publicPrint(raw={}){
 const out={};
 // Keep the selected header/layout and all neutral role labels. Names, private
 // signatures, class rosters, and private footer notes are intentionally absent.
 const fields=['hdr','header','headerLayout','headerLanguage','color','digits','coverMode','scoreTableMode','questionLayout','turnOverStyle','tpl','template','school','schoolName','subject','subjectAr','grade','gradeAr','term','year','round','duration','date','day','period','gov1','gov2','eduDir','eduOffice','courseSection','keySignatures','logoDataUrl','font','studentGender','staffGender','teacherRole','principalRole','mirror','clicheTemplate','ministry','basmala','bismillah','sigTable','grades','student','gradeTable','studentInfo','inkSaver','border','closingSignatures','omr','embeddedOmrStrip','explain','showExplain','compactFillGrid','keyStyle','inPlaceKey','includeKey'];
 for(const key of fields)if(typeof raw[key]==='string'||typeof raw[key]==='boolean'||typeof raw[key]==='number'&&Number.isFinite(raw[key]))out[key]=raw[key];
 return out;
}

function sourceRefs(payload){const refs=new Map();const walk=(v,d=0)=>{if(!v||typeof v!=='object'||d>16)return;if(Array.isArray(v)){v.forEach(x=>walk(x,d+1));return;}if(v.sourceItemId){const id=String(v.sourceItemId),version=Number(v.sourceVersion);if(!ITEM_RE.test(id)||!Number.isInteger(version)||version<1)throw new WisaaError(422,'bundle_source_version_required','أعد إضافة المورد من المكتبة لتثبيت رقم إصدار مصدره.');refs.set(id+':'+version,{id,version});}if(v.stem||v.q)return;for(const k of ['payload','items','children','resources','sections'])if(v[k])walk(v[k],d+1);};walk(payload);return [...refs.values()];}
async function validateReferences(db,refs,actor,now){
 for(const ref of refs){
  if(actor)await getLibraryItem(db,actor,ref.id);
  const row=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(ref.id).first();
  const stored=await db.prepare('SELECT snapshot_json FROM wisaa_library_versions WHERE item_id=? AND version=?').bind(ref.id,ref.version).first();
  if(!row||row.review_status==='flagged'||!stored)throw new WisaaError(410,'bundle_source_inactive','أحد موارد الحزمة لم يعد متاحًا؛ راجع المصدر والإصدار قبل مشاركتها.');
  if(!publicationPermission(parse(row.payload_json)||{},now).ok||!publicationPermission(parse(stored.snapshot_json)?.payload||{},now).ok)throw new WisaaError(410,'bundle_source_permission_inactive','أُلغي إذن أحد مصادر الحزمة أو انتهت صلاحيته.');
 }
}
function resourceInputs(item){
 const p=item.payload||{},out=[];
 if(p.resourceType==='summary')out.push({title:item.title,sourceItemId:item.id,sourceVersion:item.version,payload:p,subject:item.subject,grade:item.grade});
 else if(Array.isArray(p.questions)&&p.questions.length)out.push({title:item.title,sourceItemId:item.id,sourceVersion:item.version,payload:{questions:p.questions,print:p.print,provenance:p.provenance},subject:item.subject,grade:item.grade});
 for(const key of ['items','children','resources','sections'])if(Array.isArray(p[key]))for(const child of p[key]){
  if(child&&typeof child==='object'&&typeof(child.stem??child.q)==='string')throw new WisaaError(422,'bundle_resource_shape','ضع الأسئلة المباشرة في قائمة الأسئلة، وأضف كل مورد مستقل من المكتبة.');
  out.push(child);
 }
 if(!out.length&&item.kind!=='collection')out.push({title:item.title,sourceItemId:item.id,sourceVersion:item.version,payload:p,subject:item.subject,grade:item.grade});
 if(!out.length)throw new WisaaError(422,'bundle_empty','أضف موارد ذات أسئلة قبل إصدار الحزمة.');
 if(out.length>MAX_RESOURCES)throw new WisaaError(413,'bundle_resource_limit','الحزمة تدعم20 موردًا كحد أقصى؛ قسّمها إلى حزم أصغر.');
 return out;
}
function publicManifest(stored,{basePath,resourceId}={}){
 const resources=stored.resources.filter(r=>!resourceId||r.id===resourceId).map(r=>({id:r.id,title:r.title,subject:r.subject,grade:r.grade,sourceVersion:r.sourceVersion,contentHash:r.studentContentHash,questionCount:r.questions.length,points:r.points,path:basePath+'?resource='+r.id,print:publicPrint(r.print),...(r.summary?{summary:r.summary}:{}),questions:r.questions.map(studentBundleQuestion)}));
 if(resourceId&&!resources.length)throw new WisaaError(404,'bundle_resource_not_found','المورد المطلوب غير موجود في هذا الإصدار من الحزمة.');
 return {schema:stored.schema,title:stored.title,description:stored.description,version:stored.version,createdAt:stored.createdAt,expiresAt:stored.expiresAt,audience:'student',resourceCount:stored.resources.length,questionCount:stored.questionCount,path:basePath,resources};
}
export async function createCollectionBundle(db,actor,itemId,body={},now=Date.now()){
 const item=await getLibraryItem(db,actor,itemId);
 requireOwner({scope_id:item.scopeId,owner_id:item.ownerId},actor);
 if(Number(body.expectedVersion)!==Number(item.version))throw new WisaaError(409,'library_version_conflict','تغيّر المورد؛ افتح الإصدار الحالي قبل إصدار الحزمة.');
 if(item.reviewStatus==='flagged')throw new WisaaError(409,'resource_under_review','المورد موقوف للمراجعة.');
 const perm=publicationPermission(item.payload,now);
 if(perm.code==='source_view_only')throw new WisaaError(403,'source_view_only','إذن العرض فقط لا يتيح إصدار حزمة أو توزيعها.');
 if(!perm.ok)throw new WisaaError(422,'source_permission_missing','أكمل مصدر الحزمة وحقوق كل مورد قبل إصدار رابط الطالب.');
 const days=Number(body.expiresInDays??30);if(!Number.isInteger(days)||days<1||days>90)throw new WisaaError(422,'invalid_share_expiry','اختر مدة من يوم إلى 90 يومًا.');
 const refs=sourceRefs(item.payload);await validateReferences(db,refs,actor,now);
 const resources=[];let count=0;
 for(const [index,input]of resourceInputs(item).entries()){
  const summary=summaryForStudent(input.payload||input);
  const questions=collectLibraryQuestions(input.payload||input,{forOutput:true}).map(validatedBundleQuestion);if(!questions.length&&!summary)throw new WisaaError(422,'bundle_resource_empty','المورد «'+clip(input.title)+'» لا يتضمن أسئلة؛ لم يُحذف من الحزمة بصمت.');
  questions.forEach(studentBundleQuestion);count+=questions.length;if(count>MAX_QUESTIONS)throw new WisaaError(413,'bundle_question_limit','قسّم الحزمة إلى أجزاء لا تتجاوز200 سؤال لكل جزء.');
  const version=Number(input.sourceVersion||input.version||item.version);
  const sourceRow=input.sourceItemId?await db.prepare('SELECT snapshot_json FROM wisaa_library_versions WHERE item_id=? AND version=?').bind(input.sourceItemId,version).first():null;
  const sourceSnapshot=sourceRow?parse(sourceRow.snapshot_json):null;
  if(summary && input.sourceItemId && (!sourceSnapshot || summaryForStudent(sourceSnapshot.payload)!==summary))throw new WisaaError(422,'summary_source_mismatch','نص الملخص مختلف عن الإصدار المعتمد في المكتبة. أعد إضافته من المصدر.');
  const source={...(summary?{summary}:{}),id:'r'+(index+1),title:clip(input.title||sourceSnapshot?.title||item.title),subject:clip(input.subject||sourceSnapshot?.subject||item.subject,100),grade:clip(input.grade||sourceSnapshot?.grade||item.grade,100),sourceItemId:clip(input.sourceItemId||item.id,120),sourceVersion:version,print:copy(input.payload?.print||input.print||item.payload.print||{}),questions,points:Math.round(questions.reduce((n,q)=>n+(Number(q.points)||1),0)*100)/100};
  source.contentHash=await hash(JSON.stringify({summary,questions,print:source.print,sourceVersion:version}));source.studentContentHash=await hash(JSON.stringify({summary,questions:questions.map(studentBundleQuestion),print:publicPrint(source.print),sourceVersion:version}));resources.push(source);
 }
 const id=newId('lbun'),rawToken=token(),expiresAt=now+days*86400000,path='/wisaa/collections/'+rawToken;
 const manifest={schema:'wisaa.collection.bundle.v1',title:item.title,description:String(item.payload.description??''),version:item.version,createdAt:now,expiresAt,questionCount:count,resources,sourceRefs:refs};
 const json=JSON.stringify(manifest);if(ENCODER.encode(json).length>400000)throw new WisaaError(413,'bundle_payload_limit','الحزمة أكبر من400 كيلوبايت؛ قسّمها إلى أجزاء أصغر.');
 await db.prepare('INSERT INTO wisaa_library_bundles (id,item_id,item_version,scope_id,owner_id,token_hash,manifest_json,expires_at,revoked_at,created_at) VALUES (?,?,?,?,?,?,?,?,NULL,?)').bind(id,item.id,item.version,actor.scopeId,actor.teacherId,await hash(rawToken),json,expiresAt,now).run();
 return {id,itemId:item.id,itemVersion:item.version,path,studentDocxPath:'/api/wisaa/collection-bundles/public/'+rawToken+'/export.docx',teacherDocxPath:'/api/wisaa/collection-bundles/'+id+'/key.docx',expiresAt,revocable:true,...publicManifest(manifest,{basePath:path})};
}
async function resolveBundle(db,rawToken,now){
 if(!TOKEN_RE.test(String(rawToken||'')))throw new WisaaError(404,'bundle_not_found','رابط الحزمة غير صالح.');
 const row=await db.prepare('SELECT * FROM wisaa_library_bundles WHERE token_hash=?').bind(await hash(rawToken)).first();
 await validateBundle(db,row,now);return {row,manifest:parse(row.manifest_json)};
}
async function validateBundle(db,row,now){
 if(!row)throw new WisaaError(404,'bundle_not_found','الحزمة غير موجودة.');
 if(row.revoked_at||Number(row.expires_at)<=now)throw new WisaaError(410,'bundle_inactive','انتهت صلاحية رابط الحزمة أو ألغاه صاحبها.');
 const source=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(row.item_id).first();
 if(!source||source.review_status==='flagged'||!publicationPermission(parse(source.payload_json)||{},now).ok)throw new WisaaError(410,'bundle_source_permission_inactive','الحزمة موقوفة أو تغيّر إذن مشاركة مصدرها.');
 const manifest=parse(row.manifest_json);if(!manifest?.resources?.length)throw new WisaaError(410,'bundle_snapshot_missing','لقطة الحزمة غير متاحة.');
 await validateReferences(db,manifest.sourceRefs||[],null,now);
 // Both current and frozen grants matter; a content update never renews an
 // expired grant embedded in the original snapshot.
 const old=await db.prepare('SELECT snapshot_json FROM wisaa_library_versions WHERE item_id=? AND version=?').bind(row.item_id,row.item_version).first();
 if(!old||!publicationPermission(parse(old.snapshot_json)?.payload||{},now).ok)throw new WisaaError(410,'bundle_source_permission_inactive','إذن إصدار الحزمة الأصلي لم يعد ساريًا.');
}
export async function getPublicCollectionBundle(db,rawToken,{resourceId=''}={},now=Date.now()){
 if(resourceId&&!RESOURCE_RE.test(resourceId))throw new WisaaError(404,'bundle_resource_not_found','المورد غير موجود.');
 const {manifest}=await resolveBundle(db,rawToken,now);return publicManifest(manifest,{basePath:'/wisaa/collections/'+rawToken,resourceId});
}
export async function listCollectionBundles(db,actor,itemId){
 const item=await getLibraryItem(db,actor,itemId);requireOwner({scope_id:item.scopeId,owner_id:item.ownerId},actor);
 const {results=[]}=await db.prepare('SELECT id,item_version,expires_at,revoked_at,created_at FROM wisaa_library_bundles WHERE item_id=? AND scope_id=? AND owner_id=? ORDER BY created_at DESC').bind(itemId,actor.scopeId,actor.teacherId).all();
 return {bundles:results.map(r=>({id:r.id,itemVersion:r.item_version,expiresAt:r.expires_at,revokedAt:r.revoked_at,createdAt:r.created_at}))};
}
export async function revokeCollectionBundle(db,actor,id,now=Date.now()){
 const row=await db.prepare('SELECT * FROM wisaa_library_bundles WHERE id=?').bind(id).first();requireOwner(row,actor);
 await db.prepare('UPDATE wisaa_library_bundles SET revoked_at=? WHERE id=? AND scope_id=? AND owner_id=?').bind(now,id,actor.scopeId,actor.teacherId).run();return {id,revokedAt:now};
}
function checkedOrigin(origin){const u=new URL(origin);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw new WisaaError(422,'bundle_origin_invalid','عنوان الموقع غير صالح.');return u.origin;}
function flatQuestions(questions){const all=[];for(const q of questions||[]){all.push(q);if(q.subQuestions)all.push(...flatQuestions(q.subQuestions));}return all;}
async function resolveResourceSvg(resource,resolveSvgAssets){
 const questions=flatQuestions(resource.questions),required=[];
 for(const q of questions){
  const image=q.img||q.media?.src||'';
  if(!image||q.media?.svg)continue;
  if(/^data:image\/(?:png|jpeg);base64,/i.test(image))continue;
  if(/^\/(?!\/)[A-Za-z0-9/_.-]+\.svg$/i.test(image)&&!image.includes('..'))required.push(image);
  else throw new WisaaError(422,'bundle_illustration_unavailable','تعذّر تضمين صورة السؤال في Word. استخدم رسم SVG محليًا أو صورة PNG/JPEG مضمّنة؛ لم تُستبدل الصورة بوصف.');
 }
 if(!required.length)return null;
 if(typeof resolveSvgAssets!=='function')throw new WisaaError(422,'bundle_illustration_unavailable','تعذّر الوصول إلى رسوم الحزمة في Word؛ أعد المحاولة من الموقع. لم تُحذف الرسوم.');
 const resolved=await resolveSvgAssets([{label:'أ',questions}]);
 for(const path of required)if(!resolved?.get||!String(resolved.get(path)||'').includes('<svg'))throw new WisaaError(422,'bundle_illustration_unavailable','أحد رسوم السؤال غير متاح للتصدير. أعد رفعه أو صحّح مساره؛ لم يُصدر ملف ناقص.');
 return resolved;
}
export async function exportPublicCollectionDocx(db,rawToken,{origin,resourceId='',resolveSvgAssets,resolvePrintAssets}={},now=Date.now()){
 const manifest=await getPublicCollectionBundle(db,rawToken,{resourceId},now),base=checkedOrigin(origin);
 const resources=await Promise.all(manifest.resources.map(async r=>({...r,url:base+r.path,svgByPath:await resolveResourceSvg(r,resolveSvgAssets),printAssets:typeof resolvePrintAssets==='function'?await resolvePrintAssets(normalizeSaudiPrintOpts(r.print)):{} })));
 const bytes=buildCollectionBundleDocx({...manifest,title:resourceId?resources[0].title:manifest.title,resources,mode:'student',resourceOnly:!!resourceId,bundleUrl:base+manifest.path});
 return {bytes,title:manifest.title,resourceCount:resources.length,questionCount:resources.reduce((n,r)=>n+r.questionCount,0)};
}
export async function exportTeacherCollectionKey(db,actor,id,{origin,resolveSvgAssets,resolvePrintAssets}={},now=Date.now()){
 const row=await db.prepare('SELECT * FROM wisaa_library_bundles WHERE id=?').bind(id).first();requireOwner(row,actor);await validateBundle(db,row,now);
 const manifest=parse(row.manifest_json);
 // Tokens cannot be recovered from their hash. Teacher keys deliberately use
 // the same resource numbers/bookmarks without minting any new public link.
 const resources=await Promise.all(manifest.resources.map(async r=>({...r,print:publicPrint(r.print),url:'',svgByPath:await resolveResourceSvg(r,resolveSvgAssets),printAssets:typeof resolvePrintAssets==='function'?await resolvePrintAssets(normalizeSaudiPrintOpts(publicPrint(r.print))):{} })));
 const bytes=buildCollectionBundleDocx({...manifest,resources,mode:'key'});
 return {bytes,title:manifest.title,resourceCount:manifest.resources.length,questionCount:manifest.questionCount};
}

export async function getTeacherCollectionBundle(db,actor,id,now=Date.now()){
 const row=await db.prepare('SELECT * FROM wisaa_library_bundles WHERE id=?').bind(id).first();requireOwner(row,actor);await validateBundle(db,row,now);
 const manifest=parse(row.manifest_json);
 return {schema:manifest.schema,title:manifest.title,description:manifest.description,version:manifest.version,createdAt:manifest.createdAt,expiresAt:manifest.expiresAt,audience:'teacher',resourceCount:manifest.resources.length,questionCount:manifest.questionCount,path:'/wisaa/collections/key/'+id,resources:manifest.resources.map(r=>({id:r.id,title:r.title,subject:r.subject,grade:r.grade,sourceVersion:r.sourceVersion,contentHash:r.contentHash,questionCount:r.questions.length,points:r.points,print:publicPrint(r.print),questions:r.questions.map(q=>copy(q))}))};
}
