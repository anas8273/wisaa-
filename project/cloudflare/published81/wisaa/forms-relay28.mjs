// The devices encrypt and authenticate the payloads. The relay never gets
// the pairing secret. A room is a locator, not a substitute for authentication.
import {WisaaError} from './wisaa-http.mjs';

const ops = {
  open: [], close: [], ping: [], check: [], put: ['id','index','count','data'],
  cancel:['id'], commit:['id','count'], get:['id','index'], finish:['id','data'], result:['id']
};
const token = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{32}$/.test(s);
const invalid = () => {throw new WisaaError(422,'relay_invalid','راجع بيانات النقل.');};
const conflict = () => {throw new WisaaError(409,'relay_conflict','تحقّق من اتصال الجهاز وحالة المهمة قبل المحاولة مجددًا.');};
const missing = () => {throw new WisaaError(404,'relay_missing','انتهى الربط أو لم يعد متاحًا لهذا الحساب.');};

export async function relay(db,actor,body,nowMs=Date.now()){
  try {
    return await exchange(db,actor,body,nowMs);
  } catch (e) {
    if (e instanceof WisaaError) throw e;
    throw new WisaaError(503,'relay_unavailable','خدمة الربط غير متاحة الآن. راجع حالة المهمة قبل تكرارها.');
  }
}

async function exchange(db,actor,body,nowMs){
  const {teacherId,scopeId} = actor || {};
  if(![teacherId,scopeId].every(v=>typeof v==='string' && v.trim())) throw new WisaaError(401,'login_required');
  const {room,op,id,count,index,data} = body || {};
  if(!token(room) || typeof op!=='string' || !Object.hasOwn(ops,op)) invalid();
  const keys=ops[op];
  if(Object.keys(body).some(k=>k!=='op' && k!=='room' && !keys.includes(k))) invalid();
  if(keys.includes('id') && !token(id)) invalid();
  if((op==='put'||count!==undefined) && !(Number.isInteger(count)&&count>0&&count<=46)) invalid();
  if(keys.includes('index') && !(Number.isInteger(index)&&index>=0&&index<(count??46))) invalid();
  if(keys.includes('data') && !(typeof data==='string' && data.length<=(op==='put'?524288:32768)
        && /^[a-zA-Z0-9_-]+$/.test(data))) invalid();

  const sql=(s,...args)=>db.prepare(s).bind(...args);
  const owner='room=? AND scope=? AND teacher=? AND expires>?';
  const mine='room IN (SELECT room FROM wisaa_relay_rooms WHERE '+owner+')';
  const auth=[room,scopeId,teacherId,nowMs];
  const fresh=nowMs-45000, stale=nowMs-600000;
  if(op==='open'){
    // One atomic conditional INSERT also caps concurrent opens across scopes.
    const [,ins]=await db.batch([
      sql('DELETE FROM wisaa_relay_rooms WHERE expires<=?',nowMs),
      sql('INSERT OR IGNORE INTO wisaa_relay_rooms SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM wisaa_relay_rooms WHERE teacher=?)<2',
        ...auth,nowMs+7200000,teacherId)
    ]);
    if(!ins.meta.changes) conflict();
    return {};
  }
  if(op==='check'){
    const r=await sql('SELECT heartbeat FROM wisaa_relay_rooms WHERE '+owner,...auth).first();
    return {online:!!r && r.heartbeat>fresh};
  }
  if(op==='close'){
    const r=await sql('DELETE FROM wisaa_relay_rooms WHERE '+owner,...auth).run();
    if(!r.meta.changes) missing();
    return {};
  }
  if(op==='ping'){
    const [up,row]=await db.batch([
      sql('UPDATE wisaa_relay_rooms SET heartbeat=MAX(heartbeat,?) WHERE '+owner,nowMs,...auth),
      sql('SELECT id,n AS count FROM wisaa_relay_jobs WHERE ready=1 AND done IS NULL AND '+mine,...auth)
    ]);
    if(!up.meta.changes) missing();
    return row.results[0]||{};
  }
  const owned=mine+' AND id=?';
  const job=[...auth,id];
  if(op==='put'){
    // Discard stalled incomplete uploads only. A committed job is retained
    // until the desktop returns the encrypted result or the room expires.
    const uploading=owned+' AND n=? AND done IS NULL AND ready=0';
    const [, , , write]=await db.batch([
      sql("UPDATE wisaa_relay_jobs SET done='' WHERE ready=0 AND done IS NULL AND touched<=? AND "+mine,stale,...auth),
      sql('INSERT OR IGNORE INTO wisaa_relay_jobs(room,id,n,touched) SELECT room,?,?,? FROM wisaa_relay_rooms WHERE '+owner+
        ' AND heartbeat>? AND (SELECT COUNT(*) FROM wisaa_relay_jobs WHERE room=?)<128',id,count,nowMs,...auth,fresh,room),
      sql('INSERT OR IGNORE INTO wisaa_relay_parts SELECT room,id,?,? FROM wisaa_relay_jobs WHERE '+uploading,index,data,...job,count),
      // A retransmission must match the already stored bytes exactly.
      sql('UPDATE wisaa_relay_jobs SET touched=MAX(touched,?) WHERE '+uploading+
        ' AND EXISTS (SELECT 1 FROM wisaa_relay_parts WHERE room=? AND id=? AND idx=? AND data=?)',
        nowMs,...job,count,room,id,index,data)
    ]);
    if(!write.meta.changes) conflict();
    return {};
  }
  if(op==='cancel'){
    // A lost receipt must not allow a committed job to be silently removed.
    const r=await sql('DELETE FROM wisaa_relay_jobs WHERE '+owned+' AND ready=0 AND done IS NULL',...job).run();
    if(!r.meta.changes) conflict();
    return {};
  }
  if(op==='commit'){
    const r=await sql('UPDATE wisaa_relay_jobs SET ready=1 WHERE '+owned+
      ' AND done IS NULL AND (ready=1 OR touched>?) AND n=COALESCE(?,n) AND n=(SELECT COUNT(*) FROM wisaa_relay_parts WHERE room=? AND id=?)',
      ...job,stale,count??null,room,id).run();
    if(!r.meta.changes) conflict();
    return {};
  }
  if(op==='get'){
    const row=await sql('SELECT data FROM wisaa_relay_parts WHERE '+owned+
      ' AND idx=? AND EXISTS(SELECT 1 FROM wisaa_relay_jobs WHERE room=? AND id=? AND ready=1 AND done IS NULL)',...job,index,room,id).first();
    if(!row) missing();
    return row;
  }
  if(op==='finish'){
    // The trigger removes all encrypted parts in the same transaction.
    const r=await sql('UPDATE wisaa_relay_jobs SET done=? WHERE '+owned+
      ' AND ready=1 AND (done IS NULL OR done=?)',data,...job,data).run();
    if(!r.meta.changes) conflict();
    return {};
  }
  const row=await sql('SELECT (SELECT done FROM wisaa_relay_jobs WHERE room=? AND id=?) AS data FROM wisaa_relay_rooms WHERE '+owner,room,id,...auth).first();
  if(!row || row.data==='') missing();
  return row.data?row:{};
}
