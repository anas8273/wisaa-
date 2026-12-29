// Provision only operator-supplied, licensed font files. Never downloads fonts.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {validateExamFontAsset} from '../cloudflare/published81/wisaa/docx-export.mjs';
const args=process.argv.slice(2),value=name=>{const i=args.indexOf(name);return i<0?'':args[i+1]||'';};
if(!value('--regular')||!value('--bold')||!args.includes('--license-confirmed')){
  console.error('Usage: node scripts/provision-wisaa-exam-font.mjs --regular /licensed/majalla.ttf --bold /licensed/majallab.ttf --license-confirmed [--replace]\nThe operator must hold permission for both web hosting and editable-document embedding. A desktop license alone is not confirmation.');
  process.exitCode=2;
}else{
  const root=path.resolve(import.meta.dirname,'..'),target=path.join(root,'cloudflare/published81/wisaa/visual-assets/fonts');
  const files=[['regular','sakkal-majalla-regular.ttf'],['bold','sakkal-majalla-bold.ttf']];
  const prepared=[];
  for(const [style,name] of files){
    const bytes=new Uint8Array(await fs.readFile(path.resolve(value('--'+style))));
    validateExamFontAsset(bytes,'Sakkal Majalla',style);
    prepared.push({style,name,bytes,hash:createHash('sha256').update(bytes).digest('hex')});
  }
  const manifestName='sakkal-majalla-license.json';
  await fs.mkdir(target,{recursive:true});
  if(!args.includes('--replace'))for(const name of [...files.map(x=>x[1]),manifestName]){
    try{await fs.access(path.join(target,name));throw new Error('Existing font package; review it before using --replace: '+name);}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  for(const item of prepared)await fs.writeFile(path.join(target,item.name),item.bytes);
  const manifest={family:'Sakkal Majalla',webEmbedding:true,documentEmbedding:true,regularSha256:prepared[0].hash,boldSha256:prepared[1].hash};
  await fs.writeFile(path.join(target,manifestName),JSON.stringify(manifest,null,2)+'\n');
  console.log(JSON.stringify({provisioned:true,font:manifest.family,files:prepared.map(x=>x.name),next:'Rebuild, then verify /api/wisaa/content/print-fonts and rendered PDF/Word.'},null,2));
}
