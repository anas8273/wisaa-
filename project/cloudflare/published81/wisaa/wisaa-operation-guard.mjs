// Durable generation identity: inspection never dispatches a provider. Completed
// bodies expire after 30 days, but identity tombstones remain to prevent replays.
import {WisaaError, newId, sha256Hex, createFaultAlert} from './wisaa-http.mjs';
const initialized = new WeakSet(), running = new WeakMap();
export const GENERATION_RETENTION = Object.freeze({resultDays:30, staleAfterMinutes:15, maxResultBytes:1_000_000, batchLimit:100});
async function ensureTable(db) {
  if (!db) throw new WisaaError(503, 'generation_storage_required', 'تعذر تأمين حفظ عملية التوليد؛ حاول لاحقًا. لم يبدأ استدعاء الذكاء.');
  if (initialized.has(db)) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_content_operations (scope_id TEXT NOT NULL, operation_id TEXT NOT NULL, input_hash TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('running','completed','failed')), result_json TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(scope_id, operation_id))`).run();
  initialized.add(db);
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().filter(k => k !== 'operationId').map(k => [k, canonical(value[k])]));
  return value;
}
function validId(value) {
  const id=String(value||'');
  if(!/^[A-Za-z0-9_.:-]{6,80}$/.test(id)) throw new WisaaError(400,'invalid_operation_id','معرّف عملية التوليد غير صالح.');
  return id;
}
const parse = value => {try{return JSON.parse(value||'null')}catch{return null}};
function operationError(value, operationId) {
  return new WisaaError(value.status || 503, value.code || 'generation_failed', value.messageAr || 'تعذر إكمال عملية التوليد.', {...value.extra, operationId, operationState:'failed', newAttemptAllowed:value.newAttemptAllowed !== false});
}
function resultFailed(result) { return result?.ok === false && !(result.questions?.length || result.items?.length); }
function view(row, now) {
  const stored=parse(row.result_json), stale=row.status==='running' && now-Number(row.updated_at)>GENERATION_RETENTION.staleAfterMinutes*60000;
  const state=stored?.resultExpired ? 'expired' : row.status==='running' ? (stale?'unresolved':'running') : row.status==='failed' || resultFailed(stored) ? 'failed':'completed';
  return {operationId:row.operation_id,state,createdAt:Number(row.created_at),updatedAt:Number(row.updated_at),ageSeconds:Math.max(0,Math.floor((now-Number(row.created_at))/1000)),newAttemptAllowed:(state==='failed' && stored?.newAttemptAllowed!==false) || state==='expired',retryAfterSeconds:state==='running'?2:null,resultRetentionDays:GENERATION_RETENTION.resultDays,...(state==='completed'?{result:stored}:{}),...(state==='failed'?{result:stored?.result || (resultFailed(stored)?stored:null),messageAr:stored?.messageAr || stored?.note || 'انتهت هذه المحاولة دون ناتج مكتمل. يمكنك بدء محاولة جديدة بمعرّف مستقل.'}:{}),...(state==='unresolved'?{messageAr:'انقضت مهلة المتابعة وما زالت نتيجة الطلب غير محسومة. لن نعيد استدعاء المزود؛ يلزم التحقق من سجله وتسوية العملية بواسطة المسؤول.'}:{}),...(state==='expired'?{messageAr:'انتهت مدة الاحتفاظ بناتج العملية. بقي معرّفها لمنع إعادة تشغيلها؛ استخدم نسختك المحفوظة أو أنشئ طلبًا جديدًا صراحةً.'}:{})};
}
export async function inspectContentGenerationOperation(db,scopeId,operationId,input,now=Date.now()) {
  await ensureTable(db);const id=validId(operationId);
  const row=await db.prepare('SELECT * FROM wisaa_content_operations WHERE scope_id=? AND operation_id=?').bind(scopeId,id).first();
  if(!row) return {operationId:id,state:'not_found',newAttemptAllowed:true,messageAr:'لم يعثر الخادم على معرّف الطلب في مساحتك؛ يمكنك إرسال محاولة جديدة صراحةً.'};
  if(input && row.input_hash!==await sha256Hex(JSON.stringify(canonical(input)))) throw new WisaaError(409,'operation_conflict','هذه العملية تخص مدخلات مختلفة؛ لا تُستعاد نتيجتها ضمن الطلب الحالي.');
  return view(row,now);
}
export async function maintainContentGenerationOperations(db,scopeId,now=Date.now()) {
  await ensureTable(db);const cutoff=now-GENERATION_RETENTION.resultDays*86400000;
  // Do not delete identities, timestamps, unknown/running operations, or live bodies.
  const {results=[]}=await db.prepare("SELECT operation_id,status,result_json FROM wisaa_content_operations WHERE scope_id=? AND status IN ('completed','failed') AND updated_at<? AND COALESCE(json_extract(result_json,'$.resultExpired'),0)=0 ORDER BY updated_at LIMIT 100").bind(scopeId,cutoff).all();
  if(results.length) await db.batch(results.map(r=>db.prepare("UPDATE wisaa_content_operations SET result_json=? WHERE scope_id=? AND operation_id=? AND status IN ('completed','failed') AND updated_at<?").bind(JSON.stringify({resultExpired:true,expiredAt:now,resultRetentionDays:GENERATION_RETENTION.resultDays,...(parse(r.result_json)?.reconciliation?{reconciliation:parse(r.result_json).reconciliation}:{})}),scopeId,r.operation_id,cutoff)));
  const stats=await db.prepare("SELECT COUNT(*) operationCount,SUM(CASE WHEN status='running' THEN 1 ELSE 0 END) runningCount,SUM(CASE WHEN status='running' AND updated_at<? THEN 1 ELSE 0 END) unresolvedCount,SUM(COALESCE(length(CAST(result_json AS BLOB)),0)) retainedResultBytes FROM wisaa_content_operations WHERE scope_id=?").bind(now-GENERATION_RETENTION.staleAfterMinutes*60000,scopeId).first();
  return {compactedCount:results.length,policy:GENERATION_RETENTION,...stats};
}
// Internal scheduled maintenance also covers teachers who no longer visit the
// site. There is deliberately no public HTTP endpoint for this global action.
export async function maintainAllContentGenerationOperations(db, now=Date.now()) {
  if (!Number.isFinite(now) || now <= 0) throw new WisaaError(500,'invalid_maintenance_time','تعذر تحديد وقت الصيانة.');
  await ensureTable(db);
  const cutoff=now-GENERATION_RETENTION.resultDays*86400000;
  const eligible="status IN ('completed','failed') AND updated_at<? AND CASE WHEN json_valid(result_json) THEN COALESCE(json_extract(result_json,'$.resultExpired'),0) ELSE 0 END=0";
  const {results=[]}=await db.prepare('SELECT scope_id,operation_id,status,result_json,updated_at FROM wisaa_content_operations WHERE '+eligible+' ORDER BY updated_at,scope_id,operation_id LIMIT 100').bind(cutoff).all();
  let compactedCount=0;
  if(results.length) {
    const updates=await db.batch(results.map(row=>{
      const old=parse(row.result_json);
      const tombstone={resultExpired:true,expiredAt:now,resultRetentionDays:GENERATION_RETENTION.resultDays,...(old?.reconciliation?{reconciliation:old.reconciliation}:{})};
      // Compare-and-swap preserves an operation that changed after selection.
      return db.prepare("UPDATE wisaa_content_operations SET result_json=? WHERE scope_id=? AND operation_id=? AND status=? AND updated_at=? AND result_json IS ?")
        .bind(JSON.stringify(tombstone),row.scope_id,row.operation_id,row.status,row.updated_at,row.result_json);
    }));
    compactedCount=updates.reduce((total,row)=>total+Number(row.meta?.changes||0),0);
  }
  const backlog=await db.prepare('SELECT 1 AS pending FROM wisaa_content_operations WHERE '+eligible+' LIMIT 1').bind(cutoff).first();
  return {compactedCount,selectedCount:results.length,hasMore:!!backlog,at:now,cutoff,policy:GENERATION_RETENTION};
}
export async function reconcileContentGenerationOperation(db,actor,operationId,body,now=Date.now()) {
  if(actor?.role!=='director' && actor?.admin!==true) throw new WisaaError(403,'operation_reconciliation_forbidden','تسوية عملية غير محسومة متاحة لمسؤول مخوّل بعد مراجعة سجل المزود.');
  const scopeId=String(body?.operationScope||'');
  if(!scopeId.startsWith(actor.scopeId+':teacher:') || !/^[A-Za-z0-9_.:-]{1,240}$/.test(scopeId)) throw new WisaaError(403,'operation_scope_forbidden','لا يمكن تسوية عملية خارج نطاق المدرسة.');
  const note=String(body?.evidenceNote||'').trim();
  if(body?.providerVerified!==true || !['not_dispatched','provider_failed'].includes(body?.outcome) || note.length<20 || note.length>1000) throw new WisaaError(422,'reconciliation_evidence_required','وثّق نتيجة مراجعة سجل المزود وسببها؛ الزمن وحده لا يثبت فشل الطلب أو عدم احتسابه.');
  await ensureTable(db);const id=validId(operationId);
  const row=await db.prepare('SELECT * FROM wisaa_content_operations WHERE scope_id=? AND operation_id=?').bind(scopeId,id).first();
  if(!row || view(row,now).state!=='unresolved' || running.get(db)?.has(JSON.stringify([scopeId,id]))) throw new WisaaError(409,'operation_not_reconcilable','يمكن تسوية عملية قديمة غير محسومة فقط؛ لا تتغير العمليات الجارية أو المكتملة.');
  const safe={status:409,code:'generation_reconciled_failed',messageAr:'سُوّيت العملية بعد مراجعة سجل المزود. يمكن بدء محاولة جديدة بمعرّف مستقل.',newAttemptAllowed:true,reconciliation:{outcome:body.outcome,evidenceNote:note,actorId:actor.teacherId,at:now}};
  const r=await db.prepare("UPDATE wisaa_content_operations SET status='failed',result_json=?,updated_at=? WHERE scope_id=? AND operation_id=? AND status='running' AND updated_at=?").bind(JSON.stringify(safe),now,scopeId,id,row.updated_at).run();
  if(!Number(r.meta?.changes||0)) throw new WisaaError(409,'operation_changed','تغيّرت حالة العملية؛ حدّثها قبل التسوية.');
  return inspectContentGenerationOperation(db,scopeId,id,null,now);
}
export async function runContentGenerationOperation(db, scopeId, operationId, input, execute, now = Date.now()) {
  await ensureTable(db);const id=operationId?validId(operationId):newId('gen');
  const inputHash=await sha256Hex(JSON.stringify(canonical(input)));
  await maintainContentGenerationOperations(db,scopeId,now);
  const claimed=await db.prepare(`INSERT INTO wisaa_content_operations (scope_id,operation_id,input_hash,status,result_json,created_at,updated_at) VALUES (?,?,?,'running',NULL,?,?) ON CONFLICT(scope_id,operation_id) DO NOTHING`).bind(scopeId,id,inputHash,now,now).run();
  let pending=running.get(db);if(!pending){pending=new Map();running.set(db,pending)}
  const localKey=JSON.stringify([scopeId,id]);
  if(!Number(claimed.meta?.changes||0)) {
    const row=await db.prepare('SELECT * FROM wisaa_content_operations WHERE scope_id=? AND operation_id=?').bind(scopeId,id).first();
    if(!row||row.input_hash!==inputHash) throw new WisaaError(409,'operation_conflict','هذا المعرّف مرتبط بطلب مختلف؛ ابدأ عملية جديدة للتغيير المقصود.',{operationId:id});
    const state=view(row,now),stored=parse(row.result_json);
    if(state.state==='expired') throw new WisaaError(410,'generation_result_expired',state.messageAr,{operationId:id,operationState:'expired',newAttemptAllowed:true});
    if(row.status==='completed') return {...stored,operation:state.state==='failed'?{state:'failed',newAttemptAllowed:true}:{state:'completed',newAttemptAllowed:false}};
    if(row.status==='failed') {if(stored?.result)return {...stored.result,operationId:id,operation:{state:'failed',newAttemptAllowed:stored.newAttemptAllowed!==false}};throw operationError(stored||{},id)}
    if(pending.has(localKey))return JSON.parse(JSON.stringify(await pending.get(localKey)));
    throw new WisaaError(409,state.state==='unresolved'?'generation_unresolved':'generation_in_progress',state.messageAr||'العملية جارية؛ تحقّق من نتيجتها دون إرسال طلب جديد.',{operationId:id,operationState:state.state,newAttemptAllowed:false,retryable:state.state==='running',retryAfterSeconds:state.retryAfterSeconds,ageSeconds:state.ageSeconds});
  }
  const task=(async()=>{
    let result;
    try {
      result=await execute(id);
      const failed=resultFailed(result);
      const returned={...result,operationId:id,operation:{state:failed?'failed':'completed',newAttemptAllowed:failed}};
      const stored=failed?{status:503,code:result.error||'generation_failed',messageAr:result.note||'انتهت المحاولة دون ناتج مكتمل.',newAttemptAllowed:true,result:returned}:returned;
      const serialized=JSON.stringify(stored);
      if(new TextEncoder().encode(serialized).length>GENERATION_RETENTION.maxResultBytes) throw new WisaaError(413,'generation_result_too_large','ناتج التوليد أكبر من الحد المسموح للحفظ؛ قلل حجم الطلب الجديد.');
      const saved=await db.prepare("UPDATE wisaa_content_operations SET status=?,result_json=?,updated_at=? WHERE scope_id=? AND operation_id=? AND status='running'").bind(failed?'failed':'completed',serialized,Date.now(),scopeId,id).run();
      if(!Number(saved.meta?.changes||0)) throw new Error('durable_generation_completion_failed');
      return returned;
    } catch(error) {
      // A callback that returned data but could not persist it is unresolved. Never
      // declare its provider failed or permit a blind retry merely from a DB error.
      if(result!==undefined) throw new WisaaError(503,'generation_result_unconfirmed','وصل رد التوليد ولم يتأكد حفظه. تحقّق من نتيجة الطلب؛ لن نعيد استدعاء المزود تلقائيًا.',{operationId:id,operationState:'unresolved',newAttemptAllowed:false});
      if (!(error instanceof WisaaError)) throw new WisaaError(503,'generation_unresolved','تعطلت متابعة الطلب دون نتيجة مؤكدة. تحقّق من حالته؛ لا يُسمح بإعادة مزود غير محسوم تلقائيًا.',{operationId:id,operationState:'unresolved',newAttemptAllowed:false});
      const safe={status:error.status,code:error.code,messageAr:error.messageAr,extra:error.extra,newAttemptAllowed:error.extra?.newAttemptAllowed!==false};
      await db.prepare("UPDATE wisaa_content_operations SET status='failed',result_json=?,updated_at=? WHERE scope_id=? AND operation_id=? AND status='running'").bind(JSON.stringify(safe),Date.now(),scopeId,id).run().catch(()=>{});
      throw operationError(safe,id);
    }
  })();
  pending.set(localKey,task);try{return await task}finally{pending.delete(localKey)}
}

// O02: Idempotent export receipts (operationId + stage + single-file recovery after disconnect/double-click).
export const EXPORT_STAGES = Object.freeze(['queued', 'preparing', 'saved', 'delivered', 'failed']);
const expScope = scopeId => 'export:' + String(scopeId || '');
const cleanStage = s => EXPORT_STAGES.includes(s) ? s : 'preparing';

function exportView(row, now) {
  const stored = parse(row.result_json) || {};
  const stale = row.status === 'running' && now - Number(row.updated_at) > GENERATION_RETENTION.staleAfterMinutes * 60000;
  const savedReceipt = stored?.receipt || null;
  const stage = stored.resultExpired ? 'expired' : row.status === 'completed' ? (stored.stage || 'saved') : row.status === 'failed' ? 'failed' : (stored.stage === 'saved' && savedReceipt ? 'saved' : stale ? 'unresolved' : (stored.stage || 'preparing'));
  const state = stored.resultExpired ? 'expired' : (row.status === 'completed' || (stored.stage === 'saved' && savedReceipt)) ? 'completed' : row.status === 'failed' ? 'failed' : stale ? 'unresolved' : 'running';
  return {
    operationId: row.operation_id, found: true, state, stage,
    receipt: savedReceipt, createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
    newAttemptAllowed: state === 'failed' || state === 'expired',
    retryAfterSeconds: state === 'running' ? 2 : null,
    ...(stored.traceId ? {traceId: stored.traceId} : {}),
  };
}

export async function inspectExportOperation(db, scopeId, operationId, input = null, now = Date.now()) {
  await ensureTable(db);
  const id = validId(operationId), sc = expScope(scopeId);
  const row = await db.prepare('SELECT * FROM wisaa_content_operations WHERE scope_id=? AND operation_id=?').bind(sc, id).first();
  if (!row) return {operationId: id, found: false, state: 'not_found', stage: 'not_found', receipt: null, newAttemptAllowed: true, retryAfterSeconds: null};
  if (input && row.input_hash !== await sha256Hex(JSON.stringify(canonical(input)))) {
    throw new WisaaError(409, 'operation_conflict', 'معرّف التصدير مرتبط بطلب مختلف؛ أنشئ طلبًا جديدًا.', {operationId: id, stage: 'export_docx'});
  }
  return exportView(row, now);
}

export async function markExportDelivered(db, scopeId, operationId, now = Date.now()) {
  await ensureTable(db);
  const id = validId(operationId), sc = expScope(scopeId);
  const row = await db.prepare('SELECT * FROM wisaa_content_operations WHERE scope_id=? AND operation_id=?').bind(sc, id).first();
  if (!row) throw new WisaaError(404, 'export_not_found', 'إيصال التصدير غير موجود.', {operationId: id});
  const stored = parse(row.result_json) || {};
  if (row.status !== 'completed' && stored.stage !== 'saved') throw new WisaaError(409, 'export_not_ready', 'لم يُحفظ ملف التصدير بعد.', {operationId: id, stage: stored.stage || 'preparing'});
  const next = {...stored, stage: 'delivered', deliveredAt: stored.deliveredAt || now, updatedAt: now};
  await db.prepare("UPDATE wisaa_content_operations SET status='completed',result_json=?,updated_at=? WHERE scope_id=? AND operation_id=?").bind(JSON.stringify(next), now, sc, id).run();
  return {...exportView({...row, status: 'completed', result_json: JSON.stringify(next), updated_at: now}, now), delivered: true};
}

export async function runExportOperation(db, scopeId, operationId, input, execute, now = Date.now()) {
  await ensureTable(db);
  const id = operationId ? validId(operationId) : newId('exp');
  const sc = expScope(scopeId);
  const inputHash = await sha256Hex(JSON.stringify(canonical(input)));
  const initPayload = JSON.stringify({kind: 'export', operationId: id, stage: 'preparing', receipt: null, createdAt: now, updatedAt: now});
  const claimed = await db.prepare(`INSERT INTO wisaa_content_operations (scope_id,operation_id,input_hash,status,result_json,created_at,updated_at) VALUES (?,?,?,'running',?,?,?) ON CONFLICT(scope_id,operation_id) DO NOTHING`).bind(sc, id, inputHash, initPayload, now, now).run();
  let pending = running.get(db); if (!pending) { pending = new Map(); running.set(db, pending); }
  const localKey = JSON.stringify([sc, id]);
  if (!Number(claimed.meta?.changes || 0)) {
    const row = await db.prepare('SELECT * FROM wisaa_content_operations WHERE scope_id=? AND operation_id=?').bind(sc, id).first();
    if (!row || row.input_hash !== inputHash) throw new WisaaError(409, 'operation_conflict', 'معرّف التصدير مرتبط بمدخلات مختلفة.', {operationId: id, stage: 'export_docx'});
    const v = exportView(row, now);
    if (v.state === 'expired') throw new WisaaError(410, 'export_result_expired', 'انتهت مدة حفظ إيصال التصدير.', {operationId: id, stage: 'expired', newAttemptAllowed: true});
    if (v.state === 'completed') return {kind: 'export', operationId: id, stage: v.stage, receipt: v.receipt, replayed: true, recovered: true, fileCreated: false};
    if (v.state === 'failed') { const s = parse(row.result_json) || {}; throw new WisaaError(s.status || 503, s.code || 'export_failed', s.messageAr || 'فشلت محاولة التصدير السابقة.', {operationId: id, stage: 'failed', newAttemptAllowed: true, replayed: true, ...(s.traceId ? {traceId: s.traceId} : {})}); }
    if (pending.has(localKey)) { const res = await pending.get(localKey); return {...JSON.parse(JSON.stringify(res)), replayed: true, recovered: true, fileCreated: false}; }
    throw new WisaaError(409, v.stage === 'unresolved' ? 'export_unresolved' : 'export_in_progress', 'مهمة التصدير قيد التنفيذ؛ استعد الإيصال دون إنشاء ملف ثانٍ.', {operationId: id, stage: v.stage, retryAfterSeconds: v.retryAfterSeconds, newAttemptAllowed: false});
  }
  const task = (async () => {
    let savedReceipt = null, lastStage = 'preparing';
    const setStage = async (stage, receipt = null) => {
      lastStage = cleanStage(stage);
      if (receipt) savedReceipt = receipt;
      const body = JSON.stringify({kind: 'export', operationId: id, stage: lastStage, receipt: savedReceipt, createdAt: now, updatedAt: Date.now()});
      await db.prepare("UPDATE wisaa_content_operations SET result_json=?,updated_at=? WHERE scope_id=? AND operation_id=?").bind(body, Date.now(), sc, id).run();
    };
    try {
      const out = await execute(id, setStage);
      const finalReceipt = out?.receipt ?? out ?? savedReceipt;
      const finalStage = cleanStage(out?.stage || (lastStage === 'delivered' ? 'delivered' : 'saved'));
      const stored = {kind: 'export', operationId: id, stage: finalStage, receipt: finalReceipt, createdAt: now, updatedAt: Date.now()};
      const ser = JSON.stringify(stored);
      if (new TextEncoder().encode(ser).length > GENERATION_RETENTION.maxResultBytes) throw new WisaaError(413, 'export_receipt_too_large', 'حجم إيصال التصدير أكبر من المسموح.');
      await db.prepare("UPDATE wisaa_content_operations SET status='completed',result_json=?,updated_at=? WHERE scope_id=? AND operation_id=?").bind(ser, Date.now(), sc, id).run();
      return {kind: 'export', operationId: id, stage: finalStage, receipt: finalReceipt, replayed: false, recovered: false, fileCreated: true};
    } catch (error) {
      // If the file was already saved before a transport/response drop, keep it recoverable without duplicating!
      if (savedReceipt) {
        const stored = {kind: 'export', operationId: id, stage: 'saved', receipt: savedReceipt, createdAt: now, updatedAt: Date.now()};
        await db.prepare("UPDATE wisaa_content_operations SET status='completed',result_json=?,updated_at=? WHERE scope_id=? AND operation_id=?").bind(JSON.stringify(stored), Date.now(), sc, id).run().catch(() => {});
        throw new WisaaError(503, 'export_receipt_interrupted', 'حُفظ الملف وانقطع الرد قبل وصوله؛ استعد نفس الإيصال دون إنشاء ملف جديد.', {operationId: id, stage: 'saved', recoverable: true, newAttemptAllowed: false});
      }
      const alert = createFaultAlert({stage: 'export_docx', code: error?.code || 'export_failed', status: error?.status || 503, messageAr: error?.messageAr || 'تعذّر إكمال التصدير.', retryable: true});
      const safe = {kind: 'export', operationId: id, stage: 'failed', status: alert.status, code: alert.code, messageAr: alert.messageAr, traceId: alert.traceId, newAttemptAllowed: true};
      await db.prepare("UPDATE wisaa_content_operations SET status='failed',result_json=?,updated_at=? WHERE scope_id=? AND operation_id=?").bind(JSON.stringify(safe), Date.now(), sc, id).run().catch(() => {});
      throw new WisaaError(alert.status, alert.code, alert.messageAr, {operationId: id, stage: 'failed', traceId: alert.traceId, newAttemptAllowed: true});
    }
  })();
  pending.set(localKey, task);
  try { return await task; } finally { pending.delete(localKey); }
}
