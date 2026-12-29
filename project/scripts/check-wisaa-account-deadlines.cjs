const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('cloudflare/published81/wisaa/create-wizard.js','utf8');
const probe=src.slice(src.indexOf('async function probeAccount('),src.indexOf('function errMsg(d, status)'));
async function run(times,denied=false){
 let now=0,i=0;const timers=new Map();
 const ctx={science34:true,AbortController,selectedSchool:()=>'',csrf:null,signedIn:null,me:null,
 setTimeout(fn,n){timers.set(fn,now+n);return fn},clearTimeout(fn){timers.delete(fn)},
 async fetch(url,opts){
  now+=times[i++];for(const [fn,t]of timers)if(t<=now)fn();
  opts.signal.throwIfAborted();
  return {ok:!denied,status:denied?401:200,json:async()=>({signedIn:true,scopeId:'demo',teacherId:'test',csrf:'synthetic'})}
 }};
 await vm.runInNewContext(probe+';probeAccount(false)',ctx);
 assert.equal(timers.size,0);return [ctx.signedIn,ctx.me?.teacherId||null,i]
}
(async()=>{
 assert.deepEqual(await run([2100,2200,2100]),[true,'test',3]);
 assert.deepEqual(await run([100],true),[false,null,1]);
 assert.deepEqual(await run([100,100,31000]),[null,null,3]);
 console.log('PASS slow account, unauthorized, timeout, timer cleanup (virtual clock)')
})();
