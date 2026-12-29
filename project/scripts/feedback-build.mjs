// Share verified strings already in the server catalog. Only replace options
// and question text that are byte-for-byte identical. Preserve key order.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

function expand(records,catalog){
  for(const [id,row] of Object.entries(records)){
    if(row.options===null && row.question===null){
      const item=catalog[id];
      row.question=item.q;
      row.options=item.o.slice();
    }
  }
  return records
}

export function compactFeedback(source) {
 return {name:'lossless-educational-reviews',setup(b){
  b.onLoad({filter:/[\\/]reviewed-distractors\.mjs$/},async ({path:file})=>{
    if(path.dirname(file)!==source)return;
    const catalogPath=path.join(source,'wisaa/catalog-data.mjs');
    const {CATALOG_ITEMS}=await import(pathToFileURL(catalogPath).href);
    let body=await readFile(file,'utf8');
    const imports=[...body.matchAll(/^import (\w+) from '\.\/([a-z-]+(?:-option-feedback|-distractor-reviews)\.json)' with \{type: 'json'\};$/gm)];
    const statements=[];
    for(const [line,name,filename] of imports){
      const original=JSON.parse(await readFile(path.join(source,filename),'utf8'));
      const trimmed=structuredClone(original);let changed=0;
      for(const [id,row] of Object.entries(trimmed)){
        const item=CATALOG_ITEMS[id];
        if(!item||row.question!==item.q||!Array.isArray(item.o)||JSON.stringify(row.options)!==JSON.stringify(item.o))continue;
        row.question=null;row.options=null;changed++;
      }
      if(!changed)continue;
      assert.equal(JSON.stringify(expand(structuredClone(trimmed),CATALOG_ITEMS)),JSON.stringify(original),'review roundtrip '+filename);
      body=body.replace(line,'');
      statements.push('const '+name+'=restoreFeedback('+JSON.stringify(trimmed)+',sharedCatalog);');
      console.log('Verified feedback roundtrip',filename,changed);
    }
    assert(statements.length>=4,'Expected shared review text');
    return {loader:'js',contents:"import {CATALOG_ITEMS as sharedCatalog} from './wisaa/catalog-data.mjs';\nconst restoreFeedback="+expand.toString()+';\n'+statements.join('\n')+'\n'+body};
  });
 }};
}
