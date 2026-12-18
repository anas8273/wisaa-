import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

// Verify the bytes that the local/private runtime will actually serve.
export async function copyVerifiedAssets(source,destination){
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
  const tree=createHash('sha256');
  let files=0,bytes=0;
  async function visit(relative=''){
    const directory=path.join(source,relative);
    await fs.mkdir(path.join(destination,relative),{recursive:true});
    for(const entry of (await fs.readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
      const name=path.join(relative,entry.name);
      if(entry.isDirectory())await visit(name);
      else if(entry.isFile()){
        const data=await fs.readFile(path.join(source,name));
        const target=path.join(destination,name);
        await fs.writeFile(target,data);
        if(sha(await fs.readFile(target))!==sha(data))throw Error('Packaged asset differs: '+name);
        tree.update(name.replaceAll(path.sep,'/')+'\0'+sha(data)+'\n');
        files++;bytes+=data.length;
      }else throw Error('Unsupported asset entry: '+name);
    }
  }
  await visit();
  return {files,bytes,verified:true,treeSha256:tree.digest('hex')};
}
