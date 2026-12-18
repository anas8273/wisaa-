import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..');
const commit='63d7f1f20f53a28cc9af38a8ea309da1f2d1be18';
export async function prepareStatic(){
 const out=path.join(root,'.sites-runtime/public81-static-source');
 const marker=path.join(out,'.static-source-commit');
 let current='';try{current=await fs.readFile(marker,'utf8');}catch{}
 if(current!==commit){
  await fs.rm(out,{recursive:true,force:true});await fs.mkdir(out,{recursive:true});
  const restored=spawnSync('bash',['-o','pipefail','-c','git archive "$1" | tar -x -C "$2"','public81-static',commit,out],{cwd:root,stdio:'inherit'});
  if(restored.status!==0)throw Error('Static source restore failed');
  await fs.symlink(path.join(root,'node_modules'),path.join(out,'node_modules'),'dir');
  await new Promise((resolve,reject)=>{const p=spawn(process.execPath,['cloudflare/build.mjs'],{cwd:out,stdio:'inherit'});p.on('error',reject).on('close',c=>c===0?resolve():reject(Error('Static source build failed')));});
  await fs.writeFile(marker,commit);
 }
 const assets=path.join(out,'dist/cloudflare/assets');
 const manifest=await fs.readFile(path.join(out,'dist/cloudflare/manifest.json'));
 // Commit63 also contains private-Sites-only copy in raw HTML/sharing files.
 // Restore their pre-private versions; the immutable public81 worker then
 // applies its own current home/classroom/help transformations. Effective
 // responses are checked against GETs of the real published domain.
 const overrides=[];
 for(const row of [
  {name:'classroom.html',sha256:'2a638878fbba642b391a8e36cc40a594064e6afec8a1de055b1d32e4998d5b13'},
  {name:'help.html',sha256:'8578b115132f6c3d7ed49e180c16a606b7a093e366b43e5849f379c942b158ca'},
  {name:'classroom-sharing.js',sha256:'4fdb2bd3b44b7c5912959440d5ca2cf72b4fe261b4abdfb797930012454a7e65'},
 ]){
  // The authored FAQ changes with the product. Recover this base document from the pinned snapshot.
  const directory=row.name==='help.html'?'static-snapshot/assets':'cloudflare/published81/static-overrides';
  const bytes=await fs.readFile(path.join(root,directory,row.name));
  if(createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw Error('Published static override changed: '+row.name);
  await fs.writeFile(path.join(assets,row.name),bytes);overrides.push(row);
 }
 return {assets,commit,manifestSha256:createHash('sha256').update(manifest).digest('hex'),staticOverrides:{sourceCommit:'0991d0ec8c8e30f9401edddb071ac8fa47a8ffe0',files:overrides}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===import.meta.filename)console.log(JSON.stringify(await prepareStatic()));
