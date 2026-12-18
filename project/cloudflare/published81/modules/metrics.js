const ORIGIN='https://upgrade-nafes.top';
const PROJECT='appgprj_6adcf2185ea881919e5750e350178fdf';
const COOKIE='nafs-visitor-v1';
const cache=new WeakMap();
const query="SELECT (SELECT value FROM nafs_stats_aggregate WHERE name='visitors') visitors,(SELECT value FROM nafs_stats_aggregate WHERE name='teachers') teachers,(SELECT total FROM site_operation_totals WHERE kind='pdf_prepared') pdfs,(SELECT total FROM site_operation_totals WHERE kind='learning_completed') rounds,(SELECT COUNT(*) FROM nafs_site_presence WHERE last_seen>=?) active";
const reply=(x,status=200,extra={})=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
const prefetched=r=>['purpose','sec-purpose','x-purpose'].some(k=>/\b(prefetch|prerender)\b/i.test(r.headers.get(k)||''));
const sameSite=r=>new URL(r.url).origin===ORIGIN&&r.headers.get('Origin')===ORIGIN&&r.headers.get('Sec-Fetch-Site')==='same-origin'&&['cors','same-origin'].includes(r.headers.get('Sec-Fetch-Mode')||'')&&!prefetched(r);
function visitor(r){const parts=(r.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));if(parts.length!==1)return null;const value=parts[0].slice(COOKIE.length+1);return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)?value.toLowerCase():null;}
function withCookie(response){response.headers.set('Set-Cookie',COOKIE+'='+crypto.randomUUID()+'; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax');return response;}
async function key(value){const raw='nafs-site-stats:v1:'+PROJECT+':visitor:'+value;return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),n=>n.toString(16).padStart(2,'0')).join('');}
async function empty(r){if(Number(r.headers.get('Content-Length')||0)>0)return false;if(!r.body)return true;const reader=r.body.getReader();try{const part=await reader.read();if(!part.done&&part.value?.byteLength){await reader.cancel();return false;}return part.done;}finally{reader.releaseLock();}}
async function snapshot(db){const now=Date.now(),old=cache.get(db);if(old&&now-old.at<30000)return old.data;const row=await db.prepare(query).bind(now-300000).first();if(!row||!['visitors','teachers','pdfs','rounds','active'].every(k=>Number.isSafeInteger(row[k])&&row[k]>=0))throw Error('counts_unavailable');const data={visitors:row.visitors,users:row.teachers,registeredTeachers:row.teachers,preparedPdfs:row.pdfs,completedRounds:row.rounds,activeNow:row.active,activeWindowSeconds:300,generatedAt:now,startedAt:null,updatedAt:now,preview:false,methodology:'browser_cookie_visitors;teacher_accounts;successful_pdf_preparations;active_visible_browsers_5m'};cache.set(db,{at:now,data});return data;}
export async function metricsFetch(request,env){
 try{
  const url=new URL(request.url),path=url.pathname;if(!env.DB)return reply({error:'statistics_unavailable'},503);
  if(new URL(request.url).origin!==ORIGIN)return reply({error:'invalid_origin'},403);
  if(path==='/api/public-metrics'&&request.method==='GET')return reply(await snapshot(env.DB));
  if(path==='/api/site-stats'&&request.method==='GET'){
   const data=await snapshot(env.DB),present=!!visitor(request),prepare=url.searchParams.get('prepare')==='1'&&request.headers.get('Sec-Fetch-Site')==='same-origin'&&!prefetched(request);
   const result=reply({...data,recorded:false,cookieReady:present||prepare});return prepare&&!present?withCookie(result):result;
  }
  if(!['/api/site-stats','/api/presence'].includes(path)||request.method!=='POST')return reply({error:'method_not_allowed'},405,{Allow:'GET, POST'});
  if(!sameSite(request))return reply({error:'invalid_origin'},403);
  if(!await empty(request))return reply({error:'unexpected_payload'},400);
  const value=visitor(request);if(!value)return withCookie(reply({recorded:false,cookieReady:false,error:'visitor_cookie_required'},path==='/api/presence'?409:200));
  const hash=await key(value),now=Date.now();
  if(path==='/api/site-stats'){
   const r=await env.DB.prepare('INSERT OR IGNORE INTO site_visitors(visitor_key,first_seen_at) VALUES (?,?)').bind(hash,now).run();if(r.meta?.changes)cache.delete(env.DB);return reply({...await snapshot(env.DB),recorded:!!r.meta?.changes,cookieReady:true});
  }
  const found=await env.DB.prepare('SELECT 1 AS present FROM site_visitors WHERE visitor_key=?').bind(hash).first();if(!found)return reply({error:'visitor_required'},409);
  const result=await env.DB.batch([
   env.DB.prepare('INSERT INTO nafs_site_presence(visitor_key,last_seen) VALUES (?,?) ON CONFLICT(visitor_key) DO UPDATE SET last_seen=excluded.last_seen WHERE nafs_site_presence.last_seen<=?').bind(hash,now,now-60000),
   env.DB.prepare('DELETE FROM nafs_site_presence WHERE visitor_key IN (SELECT visitor_key FROM nafs_site_presence WHERE last_seen<? ORDER BY last_seen LIMIT 64)').bind(now-86400000)
  ]);
  return reply({ok:true,windowSeconds:300});
 }catch{return reply({error:'statistics_unavailable'},503);}
}
export const testInternals={visitor,sameSite,key,snapshot,cache};
