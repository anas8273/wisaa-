// Private teacher text references, immutable versions and explicit review.
// This service never fetches a URL, calls a model or claims external verification.
import {WisaaError,newId,sha256Hex} from './wisaa-http.mjs';
export const SOURCE_LIMITS=Object.freeze({textChars:40000,payloadBytes:200000,contextChars:6000,chunkChars:1400,ownerSources:100,versions:100,list:100});
const encoder=new TextEncoder(),KINDS=new Set(['authored','file','web','telegram']),RIGHTS=new Set(['original','authorized','open_license','public_domain']);
const fail=(status,code,message)=>{throw new WisaaError(status,code,message)};
function actorRequired(actor){if(!actor?.scopeId||!actor?.teacherId)fail(401,'login_required','سجّل الدخول بحساب المعلم لفتح مراجعك.');}
function textField(value,max,label,{required=false}={}){const text=String(value??'').trim();if(text.length>max||required&&!text)fail(422,'source_field_invalid','راجع حقل «'+label+'»؛ قد يكون فارغًا أو تجاوز طوله المسموح.');return text;}
function sourceId(value){const id=String(value||'');if(!/^[A-Za-z0-9_]{1,120}$/.test(id))fail(404,'source_not_found','لم نجد المصدر في مراجعك.');return id;}
function versionNumber(value){const version=Number(value);if(!Number.isInteger(version)||version<1||version>SOURCE_LIMITS.versions)fail(422,'source_version_required','اختر إصدارًا صالحًا للمصدر.');return version;}
function sourceUrl(value){const raw=textField(value,2000,'رابط المصدر');if(!raw)return '';try{const url=new URL(raw);if(url.protocol!=='https:'||url.username||url.password)throw Error();url.hash='';return url.href}catch{fail(422,'source_url_invalid','أدخل رابط HTTPS كاملًا دون بيانات دخول.');}}
function dateOnly(value){const v=textField(value,10,'تاريخ المصدر');if(!v)return '';if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)fail(422,'source_date_invalid','تاريخ المصدر غير صالح.');return v;}
function ensureNow(now){if(!Number.isFinite(now)||now<=0)fail(500,'source_time_unavailable','تعذر تحديد وقت المراجعة.');return Math.trunc(now);}
const RKEYS=['view','attribution','copy','edit','distribute','automate'],ALL_R={view:true,attribution:true,copy:true,edit:true,distribute:true,automate:true},VO_R={view:true,attribution:true,copy:false,edit:false,distribute:false,automate:false};
const denyV=v=>v===false||v===0||v==null||(typeof v==='string'&&/^(?:false|0|revoked|withdrawn|blocked|denied|rejected|expired|unknown|unverified|suspended)$/i.test(v.trim()));
function normalizePerms(b,prev){
 const base=prev?{...prev}:{...ALL_R},raw=b?.permissions&&typeof b.permissions==='object'?b.permissions:b?.rights&&typeof b.rights==='object'?b.rights:null;
 if(b?.permissionScope==='view_only'||b?.permissions==='view_only'||raw?.scope==='view_only')return {...VO_R};
 if(!raw)return base;
 const map=[['view','view','read'],['attribution','attribution','link','reference'],['copy','copy','reproduce'],['edit','edit','modify','adapt'],['distribute','distribute','distribution','share','export'],['automate','automate','automation','ai','retrieve']];
 const rest=typeof b?.reviewDecision==='string'&&b.reviewDecision.trim().length>=8,out={...base};
 for(const [k,...fs] of map)for(const f of fs)if(Object.hasOwn(raw,f)){if(denyV(raw[f]))out[k]=false;else if(raw[f]===true&&(base[k]!==false||rest))out[k]=true;}
 if(!out.view||!out.attribution)out.copy=out.edit=out.distribute=out.automate=false;
 return out;
}
export function checkSourceRight(s,r){
 if(!s||s.status==='revoked'||s.status==='expired')return {ok:false,code:s?.status==='expired'?'source_grant_expired':'source_revoked'};
 const p=s.permissions||ALL_R;
 return p[r]===false?{ok:false,code:(p.view!==false&&!p.copy&&!p.edit&&!p.distribute)?'source_view_only':'source_'+r+'_denied'}:{ok:true};
}
export function isArchiveSourceBlocked(list,item){
 const arr=Array.isArray(list)?list:list&&typeof list==='object'?Object.entries(list).map(([k,v])=>({id:k,urlHash:k,...(v&&typeof v==='object'?v:{})})):[];
 const d=new Set(),cu=String(item?.url||'').split('#')[0];let reason='';
 for(const r of arr){
  if(!r||typeof r!=='object')continue;
  if(!((r.id&&item?.id&&r.id===item.id)||(r.urlHash&&item?.urlHash&&r.urlHash===item.urlHash)||(r.contentHash&&item?.contentHash&&r.contentHash===item.contentHash)||(r.url&&cu&&String(r.url).split('#')[0]===cu)))continue;
  if(r.revoked||r.status==='revoked'||r.status==='withdrawn')for(const k of ['link','copy','distribution','automation'])d.add(k);
  if(Array.isArray(r.denied))for(const k of r.denied)d.add(String(k));
  if(r.reason&&!reason)reason=String(r.reason);
 }
 return {blocked:d.has('link')||d.has('attribution'),denied:[...d],attributionOnly:!d.has('link')&&(d.has('distribution')||d.has('copy')),noAutomation:d.has('automation'),reason};
}
function sourceMetadata(body,text,prevMeta=null){
 const raw=body.curriculum&&typeof body.curriculum==='object'&&!Array.isArray(body.curriculum)?body.curriculum:{},curriculum={};
 for(const key of ['bookId','bookTitle','edition','gradeId','subjectId','unitId','lessonId']){const value=textField(raw[key],key==='bookTitle'?180:80,key);if(value)curriculum[key]=value;}
 if(raw.semester!==undefined&&raw.semester!==null&&raw.semester!==''){const value=Number(raw.semester);if(![1,2,3].includes(value))fail(422,'source_semester_invalid','الفصل المدوّن على المصدر غير صالح.');curriculum.semester=value;}
 if(raw.learningOutcomeIds!==undefined){if(!Array.isArray(raw.learningOutcomeIds)||raw.learningOutcomeIds.length>50)fail(422,'source_outcomes_invalid','حدّد حتى50 ناتج تعلم بمعرّفات قصيرة.');curriculum.learningOutcomeIds=[...new Set(raw.learningOutcomeIds.map(value=>textField(value,120,'ناتج التعلم',{required:true})))];}
 if(Object.keys(curriculum).length)curriculum.status='teacher_declared';
 const fileSha256=String(body.fileSha256||'').toLowerCase();if(fileSha256&&!/^[a-f0-9]{64}$/.test(fileSha256))fail(422,'source_file_hash_invalid','بصمة ملف المصدر غير صالحة.');
 const spans=body.pageSpans===undefined?[]:body.pageSpans;if(!Array.isArray(spans)||spans.length>200)fail(422,'source_pages_invalid','عدد إحالات الصفحات أكبر من200 أو غير صالح.');
 const pageSpans=spans.map(span=>{
  if(!span||!Number.isSafeInteger(span.page)||span.page<1||span.page>100000||!Number.isSafeInteger(span.start)||!Number.isSafeInteger(span.end)||span.start<0||span.end<span.start||span.end>text.length)fail(422,'source_page_range_invalid','إحالة الصفحة لا تطابق حدود النص المخزن.');
  const confidence=span.ocrConfidence==null?null:Number(span.ocrConfidence);if(confidence!==null&&(!Number.isFinite(confidence)||confidence<0||confidence>100))fail(422,'source_ocr_confidence_invalid','قيمة ثقة قراءة الصفحة غير صالحة.');
  return {page:span.page,start:span.start,end:span.end,ocr:span.ocr===true,...(confidence===null?{}:{ocrConfidence:confidence}),unitId:textField(span.unitId,80,'وحدة الصفحة'),lessonId:textField(span.lessonId,80,'درس الصفحة'),status:'teacher_declared'};
 });
 const permissions=normalizePerms(body,prevMeta?.permissions);
 const rightsAudit=Array.isArray(prevMeta?.rightsAudit)?prevMeta.rightsAudit.slice(-30):[];
 return {curriculum:Object.keys(curriculum).length?curriculum:null,fileSha256:fileSha256||null,pageSpans,permissions,rightsAudit};
}
function storedMetadata(version){try{const raw=version.source_meta_json?JSON.parse(version.source_meta_json):JSON.parse(version.chunks_json||'[]')[0]?.sourceMetadata;return raw&&typeof raw==='object'?raw:{}}catch{return {}}}
export async function splitSourceText(text){
 const chunks=[];let start=0;
 while(start<text.length){
  let end=Math.min(text.length,start+SOURCE_LIMITS.chunkChars);
  if(end<text.length){const floor=start+700;let cut=text.lastIndexOf('\n\n',end);if(cut<floor)cut=text.lastIndexOf('\n',end);if(cut<floor)cut=text.lastIndexOf(' ',end);if(cut>=floor)end=cut+1;if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]))end--;}
  const body=text.slice(start,end);chunks.push({id:'c'+(chunks.length+1),start,end,text:body,sha256:await sha256Hex(body)});start=end;
 }
 return chunks;
}
async function normalizeInput(body,now,prevMeta=null){
 if(!body||typeof body!=='object'||Array.isArray(body))fail(422,'source_body_invalid','بيانات المصدر غير مكتملة.');
 if(encoder.encode(JSON.stringify(body)).length>SOURCE_LIMITS.payloadBytes)fail(413,'source_payload_limit','بيانات المصدر أكبر من200 كيلوبايت؛ قسّمها إلى مراجع أصغر.');
 const title=textField(body.title,180,'العنوان',{required:true}),kind=String(body.kind||''),rightsKind=String(body.rightsKind||'');
 if(!KINDS.has(kind))fail(422,'source_kind_invalid','اختر نوع المصدر.');
 if(!RIGHTS.has(rightsKind))fail(422,'source_rights_unknown','حدّد حق استخدام النص؛ المصدر مجهول الإذن لا يُعتمد.');
 const url=sourceUrl(body.url);if(['web','telegram'].includes(kind)&&!url)fail(422,'source_url_required','أضف رابط المصدر الذي نقلت منه النص.');
 const rightsNote=textField(body.rightsNote,1500,'بيان حق الاستخدام',{required:true});if(rightsNote.length<8)fail(422,'source_rights_note_required','وضّح حق الاستخدام أو مرجع الإذن باختصار.');
 const text=String(body.text??'').replace(/\r\n?/g,'\n').trim();if(text.length<20)fail(422,'source_text_short','أضف نصًا مرجعيًا من20 محرفًا على الأقل.');if(text.length>SOURCE_LIMITS.textChars)fail(413,'source_text_limit','حد المصدر40 ألف محرف؛ قسّمه دون حذف محتوى بصمت.');if(text.includes('\0'))fail(422,'source_text_invalid','النص يحتوي محارف غير قابلة للاستخدام.');
 const expires=body.grantExpiresAt==null||body.grantExpiresAt===''?null:Number(body.grantExpiresAt);if(expires!==null&&(!Number.isSafeInteger(expires)||expires<=now))fail(422,'source_grant_expired','إذن الاستخدام منتهي أو غير صالح.');
 const normalized={title,kind,url,publishedOn:dateOnly(body.publishedOn),rightsKind,rightsNote,grantExpiresAt:expires,text,sourceMetadata:sourceMetadata(body,text,prevMeta)};
 const chunks=await splitSourceText(text);chunks[0].sourceMetadata=normalized.sourceMetadata;
 return {...normalized,sha256:await sha256Hex(text),snapshotHash:await sha256Hex(JSON.stringify(normalized)),chunks};
}
async function sourceRow(db,actor,id){actorRequired(actor);const row=await db.prepare('SELECT * FROM wisaa_sources WHERE id=? AND scope_id=? AND owner_id=?').bind(sourceId(id),actor.scopeId,actor.teacherId).first();if(!row)fail(404,'source_not_found','لم نجد المصدر في مراجعك.');return row;}
function requireCurrent(row,version){if(row.status==='revoked'||row.revoked_at)fail(410,'source_revoked','أُبطل هذا المصدر. أضف مصدرًا جديدًا بإذن صالح إذا أردت استخدامه لاحقًا.');if(Number(row.current_version)!==version)fail(409,'source_version_conflict','تغيّر إصدار المصدر؛ افتح النسخة الحالية قبل المتابعة.');}
function meta(row,version,review,now){const metadata=storedMetadata(version);return {id:row.id,version:Number(version.version),currentVersion:Number(row.current_version),title:version.title,kind:version.kind,url:version.source_url,publishedOn:version.published_on,rightsKind:version.rights_kind,rightsNote:version.rights_note,grantExpiresAt:version.grant_expires_at?Number(version.grant_expires_at):null,permissions:metadata.permissions||{...ALL_R},rightsAudit:metadata.rightsAudit||[],status:row.status==='revoked'?'revoked':version.grant_expires_at&&Number(version.grant_expires_at)<=now?'expired':Number(row.current_version)!==Number(version.version)?'superseded':row.status,sha256:version.text_hash,snapshotHash:version.snapshot_hash,curriculum:metadata.curriculum||null,fileSha256:metadata.fileSha256||null,textChars:version.text_body?.length??Number(version.text_chars||0),createdAt:Number(version.created_at),updatedAt:Number(row.updated_at),review:review?{reviewedAt:Number(review.reviewed_at),note:review.review_note,kind:'teacher_self_review'}:null};}
export async function listSources(db,actor,query={},now=Date.now()){
 actorRequired(actor);ensureNow(now);const filter=textField(query.q,120,'البحث'),status=String(query.status||'');if(status&&!['pending','approved','revoked'].includes(status))fail(422,'source_status_invalid','حالة المصدر غير صالحة.');
 const term='%'+filter.replace(/[\\%_]/g,x=>'\\'+x)+'%';
 const {results=[]}=await db.prepare("SELECT s.*,v.title,v.kind,v.source_url,v.published_on,v.rights_kind,v.rights_note,v.grant_expires_at,v.text_hash,v.snapshot_hash,v.version,v.created_at AS version_created_at,length(v.text_body) AS text_chars,json_extract(v.chunks_json,'$[0].sourceMetadata') AS source_meta_json,r.reviewed_at,r.review_note FROM wisaa_sources s JOIN wisaa_source_versions v ON v.source_id=s.id AND v.version=s.current_version LEFT JOIN wisaa_source_reviews r ON r.source_id=s.id AND r.version=s.current_version WHERE s.scope_id=? AND s.owner_id=? AND (?='' OR s.status=?) AND (?='' OR v.title LIKE ? ESCAPE '\\') ORDER BY s.updated_at DESC,s.id LIMIT 101").bind(actor.scopeId,actor.teacherId,status,status,filter,term).all();
 return {sources:results.slice(0,100).map(row=>meta(row,{...row,created_at:row.version_created_at},row.reviewed_at?row:null,now)),hasMore:results.length>100,limit:100};
}
export async function getSource(db,actor,id,{version}={},now=Date.now()){
 ensureNow(now);const row=await sourceRow(db,actor,id),number=version==null?Number(row.current_version):versionNumber(version);
 const v=await db.prepare('SELECT * FROM wisaa_source_versions WHERE source_id=? AND version=?').bind(row.id,number).first();if(!v)fail(404,'source_version_not_found','إصدار المصدر غير موجود.');
 const review=await db.prepare('SELECT * FROM wisaa_source_reviews WHERE source_id=? AND version=?').bind(row.id,number).first();
 const {results:history=[]}=await db.prepare('SELECT version,title,created_at,text_hash FROM wisaa_source_versions WHERE source_id=? ORDER BY version DESC LIMIT 100').bind(row.id).all();
 return {source:{...meta(row,v,review,now),text:v.text_body,chunks:JSON.parse(v.chunks_json),pageSpans:storedMetadata(v).pageSpans||[],revokeReason:row.revoke_reason||'',history:history.map(h=>({version:Number(h.version),title:h.title,createdAt:Number(h.created_at),sha256:h.text_hash}))}};
}
export async function createSource(db,actor,body,now=Date.now()){
 actorRequired(actor);ensureNow(now);const input=await normalizeInput(body,now),id=newId('src');
 // One statement owns the quota decision. The paired insert rolls back if the
 // source was not created; a concurrent request cannot exceed the owner cap.
 const inserted=await db.batch([
  db.prepare("INSERT INTO wisaa_sources (id,scope_id,owner_id,current_version,status,created_at,updated_at) SELECT ?,?,?,1,'pending',?,? WHERE (SELECT COUNT(*) FROM wisaa_sources WHERE scope_id=? AND owner_id=?)<100").bind(id,actor.scopeId,actor.teacherId,now,now,actor.scopeId,actor.teacherId),
  db.prepare('INSERT INTO wisaa_source_versions (source_id,version,title,kind,source_url,published_on,rights_kind,rights_note,grant_expires_at,text_body,text_hash,snapshot_hash,chunks_json,created_at) SELECT ?,1,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM wisaa_sources WHERE id=?)').bind(id,input.title,input.kind,input.url,input.publishedOn,input.rightsKind,input.rightsNote,input.grantExpiresAt,input.text,input.sha256,input.snapshotHash,JSON.stringify(input.chunks),now,id)
 ]);
 if(!Number(inserted[0].meta?.changes||0))fail(413,'source_owner_limit','وصلت مكتبتك إلى100 مصدر. استخدم إصدارًا جديدًا لمصدر قائم أو نظّم المراجع قبل إضافة المزيد.');
 return getSource(db,actor,id,{},now);
}
export async function updateSource(db,actor,id,body,now=Date.now()){
 ensureNow(now);const row=await sourceRow(db,actor,id),expected=versionNumber(body.expectedVersion);requireCurrent(row,expected);if(expected>=SOURCE_LIMITS.versions)fail(413,'source_version_limit','بلغ المصدر حد الإصدارات؛ أضف مصدرًا جديدًا عند الحاجة.');
 const previous=(await getSource(db,actor,row.id,{version:expected},now)).source;
 const editCheck=checkSourceRight(previous,'edit');if(!editCheck.ok)fail(403,editCheck.code,'إذن هذا المصدر لا يسمح بالتعديل.');
 const sameText=String(body.text??'').replace(/\r\n?/g,'\n').trim()===previous.text;
 const input=await normalizeInput({...body,curriculum:body.curriculum===undefined?previous.curriculum:body.curriculum,fileSha256:body.fileSha256===undefined&&sameText?previous.fileSha256:body.fileSha256,pageSpans:body.pageSpans===undefined&&sameText?previous.pageSpans:body.pageSpans},now,{permissions:previous.permissions,rightsAudit:previous.rightsAudit}),version=expected+1;
 const results=await db.batch([
  db.prepare("UPDATE wisaa_sources SET current_version=?,status='pending',updated_at=? WHERE id=? AND scope_id=? AND owner_id=? AND current_version=? AND status<>'revoked'").bind(version,now,row.id,actor.scopeId,actor.teacherId,expected),
  db.prepare('INSERT INTO wisaa_source_versions (source_id,version,title,kind,source_url,published_on,rights_kind,rights_note,grant_expires_at,text_body,text_hash,snapshot_hash,chunks_json,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM wisaa_sources WHERE id=? AND current_version=? AND status=\'pending\') AND NOT EXISTS(SELECT 1 FROM wisaa_source_versions WHERE source_id=? AND version=?)').bind(row.id,version,input.title,input.kind,input.url,input.publishedOn,input.rightsKind,input.rightsNote,input.grantExpiresAt,input.text,input.sha256,input.snapshotHash,JSON.stringify(input.chunks),now,row.id,version,row.id,version)
 ]);
 if(!Number(results[0].meta?.changes||0))fail(409,'source_version_conflict','حُفظ تحديث آخر للمصدر. افتح النسخة الحالية قبل المتابعة.');
 return getSource(db,actor,row.id,{},now);
}
export async function updateSourceRights(db,actor,id,body,now=Date.now()){
 ensureNow(now);const row=await sourceRow(db,actor,id),version=versionNumber(body.expectedVersion??row.current_version);if(Number(row.current_version)!==version)fail(409,'source_version_conflict','افتح إصدار المصدر الحالي قبل تحديث حقوقه.');
 const reason=textField(body.reason,1000,'سبب تحديث الحقوق',{required:true});if(reason.length<8)fail(422,'source_revoke_reason','وضّح سبب سحب أو تقييد الحق باختصار.');
 const v=await db.prepare('SELECT * FROM wisaa_source_versions WHERE source_id=? AND version=?').bind(row.id,version).first();if(!v)fail(404,'source_version_not_found','إصدار المصدر غير موجود.');
 const chunks=JSON.parse(v.chunks_json||'[]'),prevMeta=storedMetadata(v),nextPerms=normalizePerms(body,prevMeta.permissions),denied=RKEYS.filter(k=>nextPerms[k]===false);
 const audit=[...(Array.isArray(prevMeta.rightsAudit)?prevMeta.rightsAudit.slice(-29):[]),{at:now,by:actor.teacherId,version,denied,reason,note:'لا يسترجع نسخًا نُزّلت سابقًا.'}];
 if(chunks[0])chunks[0].sourceMetadata={...prevMeta,permissions:nextPerms,rightsAudit:audit};
 const fullRevoke=!nextPerms.attribution||!nextPerms.view;
 await db.batch([
  db.prepare('UPDATE wisaa_source_versions SET chunks_json=? WHERE source_id=? AND version=?').bind(JSON.stringify(chunks),row.id,version),
  fullRevoke
   ? db.prepare("UPDATE wisaa_sources SET status='revoked',revoked_at=COALESCE(revoked_at,?),revoke_reason=?,updated_at=? WHERE id=? AND scope_id=? AND owner_id=? AND current_version=?").bind(now,reason,now,row.id,actor.scopeId,actor.teacherId,version)
   : db.prepare('UPDATE wisaa_sources SET updated_at=? WHERE id=? AND scope_id=? AND owner_id=? AND current_version=?').bind(now,row.id,actor.scopeId,actor.teacherId,version)
 ]);
 return {id:row.id,version,status:fullRevoke?'revoked':row.status,permissions:nextPerms,denied,auditEntry:audit.at(-1)};
}
export async function reviewSource(db,actor,id,body,now=Date.now()){
 ensureNow(now);const row=await sourceRow(db,actor,id),version=versionNumber(body.expectedVersion);requireCurrent(row,version);
 if(body.contentReviewed!==true||body.rightsConfirmed!==true)fail(422,'source_review_confirmation','راجع النص وحق استخدامه ثم أقرّ بهما لهذا الإصدار.');
 const note=textField(body.note,1200,'ملاحظة المراجعة',{required:true});if(note.length<12)fail(422,'source_review_note','أضف ملاحظة مراجعة واضحة من12 محرفًا على الأقل.');
 const detail=await getSource(db,actor,id,{},now);if(detail.source.status==='expired')fail(410,'source_grant_expired','انتهى إذن استخدام المصدر. أنشئ إصدارًا جديدًا بإذن صالح.');
 const results=await db.batch([
  db.prepare("UPDATE wisaa_sources SET status='approved',updated_at=? WHERE id=? AND scope_id=? AND owner_id=? AND current_version=? AND status<>'revoked'").bind(now,row.id,actor.scopeId,actor.teacherId,version),
  db.prepare("INSERT INTO wisaa_source_reviews (source_id,version,reviewer_id,review_note,reviewed_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM wisaa_sources WHERE id=? AND current_version=? AND status='approved') ON CONFLICT(source_id,version) DO NOTHING").bind(row.id,version,actor.teacherId,note,now,row.id,version)
 ]);
 if(!Number(results[0].meta?.changes||0))fail(409,'source_version_conflict','تغيّر المصدر أثناء المراجعة؛ افتح النسخة الحالية.');
 return getSource(db,actor,row.id,{},now);
}
export async function revokeSource(db,actor,id,body,now=Date.now()){
 ensureNow(now);const row=await sourceRow(db,actor,id),version=versionNumber(body.expectedVersion);if(Number(row.current_version)!==version)fail(409,'source_version_conflict','افتح إصدار المصدر الحالي قبل إبطاله.');const reason=textField(body.reason,1000,'سبب الإبطال',{required:true});if(reason.length<8)fail(422,'source_revoke_reason','وضّح سبب إبطال المصدر باختصار.');
 const result=await db.prepare("UPDATE wisaa_sources SET status='revoked',revoked_at=COALESCE(revoked_at,?),revoke_reason=?,updated_at=? WHERE id=? AND scope_id=? AND owner_id=? AND current_version=?").bind(now,reason,now,row.id,actor.scopeId,actor.teacherId,version).run();if(!Number(result.meta?.changes||0))fail(409,'source_version_conflict','تغيّر المصدر؛ حدّث الصفحة.');return {id:row.id,version,status:'revoked',revokedAt:row.revoked_at||now};
}
function normalizedWords(text,limit=2000){return [...new Set(String(text).normalize('NFKC').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>1))].slice(0,limit);}
export async function resolveSourceContext(db,actor,body,now=Date.now()){
 ensureNow(now);const id=sourceId(body.sourceId),version=versionNumber(body.version),row=await sourceRow(db,actor,id);requireCurrent(row,version);
 if(row.status!=='approved')fail(409,'source_not_reviewed','راجع الإصدار الحالي واعتمده قبل استخدامه في توليد الأسئلة.');
 const {source}=await getSource(db,actor,id,{version},now);if(source.status==='expired')fail(410,'source_grant_expired','انتهى إذن استخدام المصدر.');if(!source.review)fail(409,'source_review_missing','سجل مراجعة هذا الإصدار غير مكتمل.');
 for(const reqRight of ['automate','copy']){const chk=checkSourceRight(source,reqRight);if(!chk.ok)fail(403,chk.code,'حقوق هذا المصدر لا تسمح بالاسترجاع الآلي أو النسخ؛ تبقى الإحالة فقط إن أجيزت.');}
 let selected=[];const ids=body.chunkIds;
 if(ids!==undefined){if(!Array.isArray(ids)||!ids.length||ids.length>50||ids.some(id=>typeof id!=='string'||!/^c[1-9]\d{0,2}$/.test(id))||new Set(ids).size!==ids.length)fail(422,'source_chunks_invalid','اختر مقاطع مختلفة وصالحة من المصدر.');selected=source.chunks.filter(chunk=>ids.includes(chunk.id));if(selected.length!==ids.length)fail(409,'source_chunk_mismatch','تغيّر اختيار المقاطع أو لم يعد يطابق هذا الإصدار.');}
 else {
  const query=textField(body.query,300,'كلمات البحث'),words=normalizedWords(query,30);if(!words.length)fail(422,'source_query_required','اكتب كلمات للبحث أو اختر المقاطع التي تحتاجها.');
  selected=source.chunks.map(chunk=>{const chunkWords=new Set(normalizedWords(chunk.text));return {chunk,score:words.reduce((n,w)=>n+(chunkWords.has(w)?1:0),0)}}).filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.chunk.start-b.chunk.start).slice(0,3).map(row=>row.chunk).sort((a,b)=>a.start-b.start);
  if(!selected.length)fail(404,'source_no_matching_excerpt','لم نجد مقطعًا مطابقًا لهذه الكلمات في المصدر المعتمد. جرّب كلمات أخرى أو اختر المقاطع يدويًا.');
 }
 const sourceText=selected.map(chunk=>chunk.text).join('\n\n');if(sourceText.length>SOURCE_LIMITS.contextChars)fail(413,'source_context_limit','المقاطع المختارة تتجاوز6000 محرف. قلّل الاختيار؛ لم يُقتطع النص.');
 if(await sha256Hex(source.text)!==source.sha256)fail(503,'source_integrity_failed','تعذّر إثبات سلامة نص المرجع المخزن. لم يبدأ التوليد.');
 for(const chunk of selected)if(source.text.slice(chunk.start,chunk.end)!==chunk.text||await sha256Hex(chunk.text)!==chunk.sha256)fail(503,'source_segment_integrity_failed','تعذّر إثبات سلامة المقطع المخزن. أعد مراجعة المصدر.');
 // Recheck the current grant immediately before returning the prepared text.
 // The generation endpoint also resolves it again before dispatching a model.
 const latest=await sourceRow(db,actor,id);requireCurrent(latest,version);if(latest.status!=='approved')fail(409,'source_not_reviewed','لم يعد هذا الإصدار معتمدًا للاستخدام.');
 const registrySelection={sourceId:id,version,chunkIds:selected.map(chunk=>chunk.id)};
 const segments=selected.map(chunk=>({...chunk,pageSpans:source.pageSpans.filter(page=>page.start<chunk.end&&page.end>chunk.start)}));
 const groundingContext={sourceId:id,version,sourceName:source.title,sourceSha256:source.sha256,snapshotHash:source.snapshotHash,fileSha256:source.fileSha256,curriculum:source.curriculum,reviewedAt:source.review.reviewedAt,segments:segments.map(chunk=>({id:chunk.id,start:chunk.start,end:chunk.end,text:chunk.text,sha256:chunk.sha256,pageSpans:chunk.pageSpans,pages:[...new Set(chunk.pageSpans.map(page=>page.page))]}))};
 return {sourceText,registrySelection,groundingContext,sourceReference:{name:source.title,type:'txt',url:source.url,sha256:source.sha256,snapshotHash:source.snapshotHash,curriculum:source.curriculum,fileSha256:source.fileSha256,selectedTextSha256:await sha256Hex(sourceText),selectedChars:sourceText.length,selectionScope:'registry_chunks',selectedRange:selected.length===1?{start:selected[0].start,end:selected[0].end}:null,selectedPageNumbers:[...new Set(segments.flatMap(chunk=>chunk.pageSpans.map(page=>page.page)))],coverage:'selected_registry_chunks',extractionReviewed:true,visualContentExtracted:false,registrySelection,segments:segments.map(chunk=>({id:chunk.id,start:chunk.start,end:chunk.end,sha256:chunk.sha256,pages:[...new Set(chunk.pageSpans.map(page=>page.page))]})),reviewedAt:source.review.reviewedAt,rightsKind:source.rightsKind,permissions:source.permissions},retrieval:{method:ids?'explicit_chunks':'keyword_overlap',modelTraining:false,futureExamPrediction:false}};
}
