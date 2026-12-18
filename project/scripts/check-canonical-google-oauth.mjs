import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';

const root=path.resolve(import.meta.dirname,'..');
const worker=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const resultFile=path.resolve(process.argv[2]||path.join(root,'.sites-runtime/canonical-google-oauth.json'));
const origin='https://oauth-nafes.example.test';
const api='/api/classroom';
const redirect=origin+api+'/auth/callback';
const clientId='isolated-nafes-oauth-test';
const clientSecret='fixture-no-live-secret';
const kid='isolated-rs256-key';
const compatibilityDate=process.env.NAFES_OAUTH_COMPAT_DATE||'2026-05-22';
const sha256=(input,encoding='hex')=>createHash('sha256').update(input).digest(encoding);
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const wrongKey=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
const jwk={...publicKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig'};
const base64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const token=(claims,key)=>{
 const input=base64({alg:'RS256',kid,typ:'JWT'})+'.'+base64(claims);
 return input+'.'+sign('RSA-SHA256',Buffer.from(input),key).toString('base64url');
};
const fixtureCodes=new Map();
const outbound={token:0,certificates:0,unexpected:0};
const checks=[];

const mf=new Miniflare({
 modules:true,scriptPath:worker,cf:false,telemetry:{enabled:false},compatibilityDate,
 d1Databases:{DB:'google-oauth-local-test'},
 bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,GOOGLE_CLIENT_ID:clientId,
  GOOGLE_CLIENT_SECRET:clientSecret,CLASSROOM_ADMIN_EMAIL:'admin@example.test'},
 serviceBindings:{ASSETS:async()=>new Response(null,{status:404})},
 outboundService:async request=>{
  if(request.url==='https://www.googleapis.com/oauth2/v3/certs'&&request.method==='GET'){
   outbound.certificates++;
   return Response.json({keys:[jwk]});
  }
  if(request.url==='https://oauth2.googleapis.com/token'&&request.method==='POST'){
   outbound.token++;
   const form=new URLSearchParams(await request.text());
   const code=form.get('code'),fixture=fixtureCodes.get(code);
   assert(fixture,'Unexpected provider code');
   fixtureCodes.delete(code);
   assert.equal(form.get('grant_type'),'authorization_code');
   assert.equal(form.get('client_id'),clientId);
   assert.equal(form.get('client_secret'),clientSecret);
   assert.equal(form.get('redirect_uri'),redirect);
   assert.equal(sha256(form.get('code_verifier'),'base64url'),fixture.challenge);
   if(fixture.providerFailure)return Response.json({error:'invalid_grant'},{status:400});
   const now=Math.floor(Date.now()/1000);
   return Response.json({id_token:token({iss:'https://accounts.google.com',aud:clientId,sub:'local-google-subject',
    email:'Fixture@EXAMPLE.test',email_verified:true,name:'معلم الاختبار',nonce:fixture.nonce,
    iat:now,exp:now+300,...fixture.claims},fixture.badSignature?wrongKey:privateKey)});
  }
  outbound.unexpected++;
  return new Response(null,{status:502});
 },
});

const request=(route,{method='GET',cookie,csrf,requestOrigin=origin,fetchSite='same-origin',accept='application/json',data,providerNavigation=false}={})=>mf.dispatchFetch(origin+api+route,{
 method,redirect:'manual',headers:{Accept:accept,...(providerNavigation?{'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}:{Origin:requestOrigin,'Sec-Fetch-Site':fetchSite}),
  ...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(data?{'Content-Type':'application/json'}:{})},
 ...(data?{body:JSON.stringify(data)}:{}),
});
async function failure(response,status,error){
 const received=await response;
 assert.equal(received.status,status);
 assert.equal((await received.json()).error,error);
}

function checkCookie(response,name,ttl){
 const cookie=response.headers.getSetCookie().find(value=>value.startsWith(name+'='));
 assert(cookie,name);
 for(const attribute of ['Path=/','HttpOnly','Secure','SameSite=Lax','Max-Age='+ttl])assert(cookie.split('; ').includes(attribute),attribute);
 assert(!cookie.includes('Domain='));
 return cookie.split(';')[0];
}

let codeNumber=0;
async function start(variant={}){
 const response=await request('/auth/start',{method:'POST'});
 assert.equal(response.status,200);
 const address=new URL((await response.json()).url);
 assert.equal(address.origin+address.pathname,'https://accounts.google.com/o/oauth2/v2/auth');
 const params=address.searchParams;
 assert.equal(params.get('redirect_uri'),redirect);
 assert.equal(params.get('client_id'),clientId);
 assert.equal(params.get('response_type'),'code');
 assert.equal(params.get('scope'),'openid email profile');
 assert.equal(params.get('code_challenge_method'),'S256');
 const state=params.get('state'),nonce=params.get('nonce'),challenge=params.get('code_challenge');
 assert.match(state,/^[a-f0-9]{64}$/);
 assert.match(nonce,/^[a-f0-9]{64}$/);
 assert.match(challenge,/^[A-Za-z0-9_-]{43}$/);
 const code='fixture-code-'+(++codeNumber);
 fixtureCodes.set(code,{nonce,challenge,...variant});
 return {state,code,cookie:checkCookie(response,'__Host-nafs_oauth',600)};
}
const callback=(flow,{cookie=flow.cookie,state=flow.state,accept,error}={})=>request('/auth/callback?'+new URLSearchParams({state,...(error?{error}:{code:flow.code})}),{cookie,accept,providerNavigation:true});

try{
 const db=await mf.getD1Database('DB');
 const schema=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index','trigger'])for(const row of schema.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')))await db.prepare(row.sql).run();
 const tableCount=async table=>(await db.prepare('SELECT COUNT(*) AS count FROM '+table).first()).count;
 await failure(request('/auth/start',{method:'POST',requestOrigin:'https://other.example.test'}),403,'origin_rejected');
 await failure(request('/auth/start',{method:'POST',fetchSite:'cross-site'}),403,'origin_rejected');
 assert.equal(await tableCount('classroom_oauth'),0);
 const flow=await start();
 const another=await start();
 assert.notEqual(flow.state,another.state);
 await failure(callback(flow,{cookie:''}),401,'invalid_login_state');
 await failure(callback(flow,{cookie:another.cookie}),401,'invalid_login_state');
 await failure(callback(flow,{state:'0'.repeat(64)}),401,'invalid_login_state');
 const cancelled=await callback(another,{accept:'text/html',error:'access_denied'});
 assert.equal(cancelled.status,303);
 assert.equal(cancelled.headers.get('Location'),origin+'/classroom#auth-error/cancelled');
 checkCookie(cancelled,'__Host-nafs_oauth',0);
 await failure(callback(another),401,'invalid_login_state');
 const expired=await start();
 await db.prepare('UPDATE classroom_oauth SET expires_at=0 WHERE state_hash=?').bind(sha256(expired.state)).run();
 await failure(callback(expired),401,'invalid_login_state');
 assert.equal(outbound.token,0);
 checks.push('Origin, browser cookie, state binding, expiry and user cancellation are enforced before token exchange.');

 for(const variant of [
  {claims:{nonce:'wrong-nonce'}},{claims:{iss:'https://imposter.example.test'}},{claims:{aud:'wrong-client'}},
  {claims:{exp:1}},{claims:{iat:Math.floor(Date.now()/1000)-720}},{claims:{email_verified:false}},
  {claims:{email_verified:undefined}},{claims:{nonce:undefined}},{claims:{azp:'wrong-client'}},{badSignature:true},{providerFailure:true},
 ]){
  const invalid=await start(variant);
  await failure(callback(invalid),401,'google_login_failed');
  await failure(callback(invalid),401,'invalid_login_state');
 }
 assert.equal(await tableCount('classroom_teachers'),0);
 assert.equal(await tableCount('classroom_sessions'),0);
 checks.push('Wrong signature, nonce, issuer, audience, expiry, verification, authorized party and provider denial create no teacher session. A failed exchange consumes its state.');

 const tokensBefore=outbound.token;
 const [success,duplicate]=(await Promise.all([callback(flow),callback(flow)])).sort((a,b)=>a.status-b.status);
 assert.equal(success.status,303);
 assert.equal(success.headers.get('Location'),origin+'/classroom.html');
 const cookie=checkCookie(success,'__Host-nafs_teacher',7*86400);
 checkCookie(success,'__Host-nafs_oauth',0);
 await failure(Promise.resolve(duplicate),401,'invalid_login_state');
 assert.equal(outbound.token,tokensBefore+1);
 assert.equal(await tableCount('classroom_sessions'),1);
 assert.equal(await tableCount('classroom_teachers'),1);
 const me=await request('/me',{cookie});
 assert.equal(me.status,200);
 const {teacher,csrf}=await me.json();
 assert.equal(teacher.email,'fixture@example.test');
 assert.equal(teacher.active,false);
 assert.equal(teacher.admin,false);
 const profile={name:'معلم الاختبار',school:'مدرسة تحقق معزولة'};
 const forbidden=await request('/profile',{method:'PUT',cookie,data:profile});
 assert.equal(forbidden.status,403);
 assert.equal((await request('/profile',{method:'PUT',cookie,csrf,data:profile})).status,200);
 const logout=await request('/logout',{method:'POST',cookie,csrf});
 assert.equal(logout.status,200);
 checkCookie(logout,'__Host-nafs_teacher',0);
 await failure(request('/me',{cookie}),401,'login_required');
 assert.equal(await tableCount('classroom_sessions'),0);
 checks.push('Concurrent callbacks exchange one code and create one least-privilege teacher session. The session protects the profile with CSRF and is revoked by logout.');
 assert.equal(outbound.unexpected,0);
 assert(outbound.certificates>=1);
 const report={passed:true,source:'Actual built public Worker and isolated D1',workerSha256:sha256(await fs.readFile(worker)),checks,
  outboundMock:outbound,compatibilityDate,hostedIdentity:false,liveGoogleRequests:0,
  scope:'Runtime intercepts only Google token and certificate URLs. Locally generated signing keys, synthetic identity, no account or production binding. The simulated external navigation supplies a cookie to the kernel; this does not verify browser cookie delivery.'};
 await fs.mkdir(path.dirname(resultFile),{recursive:true});
 await fs.writeFile(resultFile,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report));
}finally{await mf.dispose();}
