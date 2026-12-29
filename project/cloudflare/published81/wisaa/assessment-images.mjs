// The existing 400k row and plain text limits remain in force. Move ONLY
// verified images into the same transaction, with no public asset endpoint.
import {WisaaError,sha256Hex} from './wisaa-http.mjs';
import {parseLogoDataUrl} from './docx-export.mjs';
import {walkPrintItems} from './exam-media-contract.mjs';
function slots(data) {
  const result=[];
  for(const form of data.forms||[])walkPrintItems(form.items,(q)=>{
    for(const [parent,key] of [[q.media,'src'],[q.media,'fallbackSrc'],[q,'img']]){
      if(parent && typeof parent[key]==='string')result.push([parent,key]);
    }
  });
  return result;
}
const refused=()=>{throw new WisaaError(409,'assessment_media_incomplete','تعذّر التحقق من إحدى صور الاختبار. أعد فتح المسودة قبل المتابعة.');};
export async function packAssessment(data,force=false) {
  const original=JSON.stringify(data),assets=new Map();
  if(!force&&original.length<=400000)return {json:original,assets};
  const copy=JSON.parse(original);
  const refs=[];
  const cache=new Map();
  for(const [i,[parent,key]] of slots(copy).entries()){
    const src=parent[key];
    if(!/^data:image\/(?:png|jpeg);base64,/i.test(src))continue;
    if(!cache.has(src)){
      if(!parseLogoDataUrl(src))refused();
      if(cache.size>=60)throw new WisaaError(413,'assessment_media_count','قسّم الاختبار أو استخدم حتى ٦٠ صورة مختلفة.');
      const digest=await sha256Hex(src);
      cache.set(src,digest);assets.set(digest,src);
    }
    refs.push([i,cache.get(src)]);
    parent[key]='';
  }
  if(refs.length)copy.imageSlots=refs;
  return {json:JSON.stringify(copy),assets};
}
export async function readAssessment(db,row) {
  const data=JSON.parse(row.forms_json);
  const policy=JSON.parse(row.policy_json||'{}');
  if(!data.imageSlots&&!policy.imageMapHash)return data;
  if(!data.imageSlots||!policy.imageMapHash||await sha256Hex(JSON.stringify(data.imageSlots))!==policy.imageMapHash)refused();
  if(!row.id||data.assessmentId!==row.id||!Array.isArray(data.imageSlots)||!data.imageSlots.length)refused();
  const {results}=await db.prepare('SELECT digest,src FROM wisaa_assessment_media WHERE assessment_id=? AND scope_id=? AND owner_id=?').bind(row.id,row.scope_id,row.owner_id).all();
  const assets=new Map();
  for(const x of results){
    if(await sha256Hex(x.src)!==x.digest)refused();
    assets.set(x.digest,x.src);
  }
  const locations=slots(data);
  for(const [i,digest] of data.imageSlots){
    if(!Number.isInteger(i)||!locations[i]||!assets.has(digest))refused();
    const [parent,key]=locations[i];
    if(parent[key]!=='')refused();
    parent[key]=assets.get(digest);
  }
  delete data.imageSlots;
  return data;
}
export async function rekeyStorage(row,data){
  const before=JSON.parse(row.forms_json).imageSlots;
  if(!before)return JSON.stringify(data);
  const {json}=await packAssessment(data,true);
  if(JSON.stringify(JSON.parse(json).imageSlots)!==JSON.stringify(before))refused();
  return json;
}
