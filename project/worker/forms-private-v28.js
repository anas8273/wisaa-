import {ownerDevice,eligible,observe} from './owner-device.mjs';
import {cloudQuiz,cloudCapability} from './cloud-quiz23.mjs';
// Only deploy with the private Sites gateway and the same owner-only audience.
import app from './public81-review.js';
import {isPrivateAssetPath,privateReviewAssets} from '../cloudflare/published81/private-review-assets.js';
import {privateReviewIdentity,privateOwner} from '../cloudflare/published81/private-review-adapter.js';

const common={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow,noarchive','Cross-Origin-Resource-Policy':'same-origin'};
const expected='cb329265801c4c995a87bb623f49f97ae34d57d6500e2898b6f21569a282c45d';
async function companion(request,env){
  const asset=await env.ASSETS.fetch(new Request(new URL('/__review81_static__/downloads/Wisaa-Teacher.pyz',request.url)));
  if(!asset.ok)throw Error('unavailable');
  const bytes=await asset.arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==expected)throw Error('checksum');
  return bytes;
}
// No identifiers, session information or curriculum data are exposed. Probes
// never create a teacher account, write a response, or touch Microsoft.
async function check(request,env){
  let ok=false;
  try{
    const values=await Promise.all([
      env.DB.prepare('SELECT 1 AS ok').first('ok'),companion(request,env),
      ...['create-wizard.js','create-wizard.css','google-draft.mjs','wisaa-author.js'].map(async file=>{
        const r=await env.ASSETS.fetch(new Request(new URL('/__review81_static__/wisaa-visuals/'+file,request.url)));
        const t=await r.text();
        return r.ok&&t.length>10000&&!t.trim().startsWith('<')&&(file!=='google-draft.mjs'||(t.includes('prepareMs25')&&t.includes('cloud23')));
      })
    ]);
    ok=values.every(Boolean);
  }catch{}
  return Response.json({release:'unified35',ok},{status:ok?200:503,headers:common});
}
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    if(env.NAFS_REVIEW81_PRIVATE!=='1')return new Response(null,{status:404,headers:common});
    if(url.pathname==='/__wisaa_status'&&request.method==='GET')return check(request,env);
    const identity=privateReviewIdentity(request);
    if(!identity)return new Response('Private review only',{status:401,headers:common});
    if(['/wisaa/field','/wisaa/field.js','/wisaa/field.json'].includes(url.pathname))return ownerDevice(request,env,privateOwner(identity,env));
    // Owner-triggered inspection goes through the actual authenticated editor.
    // Neither source text nor account identifiers are returned in this receipt.
    if(url.pathname==='/wisaa/editor-check'){
      if(!privateOwner(identity,env))return new Response(null,{status:403,headers:common});
      if(request.method!=='GET')return new Response(null,{status:405,headers:common});
      const report={version:4,tables:false,status:null,html:false,title:false,nativeFirst:false,teacher:false,wizard:false,complete:false};
      try{
        report.tables=await env.DB.prepare("SELECT 1 AS ok FROM (SELECT COUNT(*) FROM review81_native_accounts),(SELECT COUNT(*) FROM review81_classroom_teachers)").first('ok')===1;
      }catch{}
      try{
        const req=new Request(new URL('/wisaa/create?sample=science34',url),request);
        const response=await app.fetch(req,{...env,ASSETS:privateReviewAssets(env.ASSETS)},ctx);
        report.status=response.status;
        report.html=!!response.headers.get('content-type')?.includes('text/html');
        const html=await response.text();
        report.title=/<title>[^<]+<\/title>/i.test(html);
        report.nativeFirst=/<script\s+src="\/review81-native.js"/.test(html.slice(html.indexOf('<script'),html.indexOf('<script')+60))&&html.includes('nafs-review-scope');
        report.teacher=html.includes('wisaa-teacher-tools');
        report.wizard=html.includes('create-wizard.js');
        report.complete=html.includes('</html>');
      }catch{}
      return Response.json(report,{headers:common});
    }
    if(url.pathname==='/api/wisaa/forms/capability'&&request.method==='GET'){
      return Response.json(cloudCapability(env,identity),{headers:common});
    }
    if(url.pathname==='/api/wisaa/teacher/cloud-quiz'){
      if(env.WISAA_RUNNER_MULTI_TEACHER!=='1'&&!privateOwner(identity,env))return new Response(null,{status:403,headers:common});
      const headers=new Headers(request.headers);
      for(const k of ['content-length','content-type','transfer-encoding'])headers.delete(k);
      return cloudQuiz(request,env,identity,path=>app.fetch(new Request(new URL(path,url),{headers}),{...env,ASSETS:privateReviewAssets(env.ASSETS)},ctx));
    }
    if(isPrivateAssetPath(url.pathname)||url.pathname.startsWith('/__wisaa_private/'))return new Response(null,{status:404,headers:common});
    if(/^\/wisaa\/welcome\/plex-(400|600|700)\.woff2$/.test(url.pathname)&&['GET','HEAD'].includes(request.method)){
      const asset=await env.ASSETS.fetch(new Request(new URL('/__review81_static__/welcome/'+url.pathname.split('/').pop(),url),request));
      const headers=new Headers(asset.headers);
      if(asset.ok)headers.set('Content-Type','font/woff2');
      headers.set('Cache-Control','private, max-age=3600');
      return new Response(asset.body,{status:asset.status,headers});
    }
    if(url.pathname==='/wisaa/review-center'){
      if(!privateOwner(identity,env))return new Response(null,{status:403,headers:common});
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...common,Allow:'GET, HEAD'}});
      const asset=await env.ASSETS.fetch(new Request(new URL('/__review81_static__/downloads/review-center.bin',url)));
      const buf=await asset.arrayBuffer();
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),n=>n.toString(16).padStart(2,'0')).join('');
      if(!asset.ok||actual!=='7c1315633f8dd5ee8afc284b1706804c34b3dc84c977e7c90e08d8a79574a6da')return new Response('Review unavailable',{status:503,headers:common});
      return new Response(request.method==='HEAD'?null:buf,{headers:{...common,'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer','Content-Security-Policy':"frame-ancestors 'none'; form-action 'none'; object-src 'none'; base-uri 'none'"}});
    }
    if(url.pathname==='/wisaa/Wisaa-Teacher.pyz'){
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...common,Allow:'GET, HEAD'}});
      if(request.headers.get('Sec-Fetch-Site')==='cross-site')return new Response(null,{status:403,headers:common});
      try{
        const bytes=await companion(request,env);
        return new Response(request.method==='HEAD'?null:bytes,{headers:{...common,
          'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="Wisaa-Teacher.pyz"'
        }});
      }catch{return new Response(null,{status:503,headers:common})}
    }
    if(url.pathname==='/'&&['GET','HEAD'].includes(request.method)){
      url.pathname='/wisaa/home';
      return new Response(null,{status:302,headers:{...common,Location:url.toString()}});
    }
    const response=await app.fetch(request,{...env,ASSETS:privateReviewAssets(env.ASSETS)},ctx);
    if(eligible(url,request.method)&&privateOwner(identity,env))return observe(response);
    if(request.method==='GET'&&url.pathname==='/wisaa/archive'&&response.status===200&&privateOwner(identity,env)){
      const headers=new Headers(response.headers);
      for(const name of ['Content-Length','Content-Encoding','ETag','Last-Modified'])headers.delete(name);
      headers.set('Cache-Control','private, no-store');
      const html=(await response.text()).replace('</details>','<p><a href="/wisaa/review-center">مراجعة الوارد الخاص بالمالك</a></p></details>');
      return new Response(html,{headers})
    }
    return response;
  }
};
