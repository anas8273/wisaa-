// Build-time only. Share identical, id-matched data in the two server bundles.
// Never change the frozen module on disk or expose the answer catalogue as an asset.
import {parse} from 'acorn';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const fields = new Map(Object.entries({question:'q',options:'o',skill:'s',hint:'h',explanation:'e'}));
const parseModule = text => parse(text, {ecmaVersion:'latest',sourceType:'module'});
const prop = p => p.type==='Property' && p.kind==='init' && !p.computed && !p.method && !p.shorthand;
function visit(n, fn){
  if(!n||typeof n!=='object')return;
  if(n.type==='ObjectExpression')fn(n.properties);
  for(const v of Object.values(n))if(v&&typeof v==='object')visit(v,fn);
}

export function shareKernelCatalog(source,generated){
  const kernel=path.join(generated,'worker-v46.js');
  const catalog=path.join(source,'wisaa','catalog-data.mjs');
  return {name:'share-kernel-catalogues',setup(build){
    build.onLoad({filter:/[\\/]worker-v46\.js$/},async ({path:file})=>{
      if(file!==kernel)return;
      const raw=await readFile(file,'utf8'), data=await readFile(catalog,'utf8');
      // A leaf of pure literals. Refuse any import/reexport, call or dynamic dependency.
      const catalogAst=parseModule(data);
      for(const node of catalogAst.body){
        const decl=node.declaration;
        assert(node.type==='ExportNamedDeclaration'&&decl?.kind==='const'&&decl.declarations.length===1,'catalog must remain a data-only leaf');
        const v=decl.declarations[0].init;
        JSON.parse(data.slice(v.start,v.end));
      }
      const {CATALOG_ITEMS:items}=await import(pathToFileURL(catalog).href);
      const symbol='__wisaaSharedItemsV1';
      assert(!raw.includes(symbol),'reserved name collision');
      const patches=[],counts={};
      visit(parseModule(raw),props=>{
        const keys=props.filter(p=>prop(p)&&p.key.name==='id');
        if(keys.length!==1||keys[0].value.type!=='Literal')return;
        const id=keys[0].value.value;
        if(typeof id!=='string'||!Object.hasOwn(items,id))return;
        for(const p of props){
          if(!prop(p)||!fields.has(p.key.name))continue;
          const field=fields.get(p.key.name),value=p.value;
          let original;
          if(field==='o'){
            if(value.type!=='ArrayExpression'||!value.elements.every(x=>x?.type==='Literal'&&typeof x.value==='string'))continue;
            original=value.elements.map(x=>x.value);
          }else if(value.type==='Literal'&&typeof value.value==='string')original=value.value;
          else continue;
          const shared=items[id][field];
          if(JSON.stringify(original)!==JSON.stringify(shared))continue;
          assert.deepStrictEqual(original,field==='o'?shared.slice():shared);
          counts[field]=(counts[field]||0)+1;
          patches.push({from:value.start,to:value.end,expr:symbol+'['+JSON.stringify(id)+'].'+field+(field==='o'?'.slice()':'')});
        }
      });
      assert(counts.q>=300 && counts.o>=230 && counts.e>=300,'check kernel and catalog drift');
      const chunks=[];let pos=0;
      for(const {from,to,expr} of patches.sort((a,b)=>a.from-b.from)){
        assert(pos<=from&&from<to,'overlapping constant replacements');
        chunks.push(raw.slice(pos,from),expr);
        pos=to;
      }
      chunks.push(raw.slice(pos));
      const link=path.relative(path.dirname(file),catalog).split(path.sep).join('/');
      const contents='import {CATALOG_ITEMS as '+symbol+'} from '+JSON.stringify(link.startsWith('.')?link:'./'+link)+';\n'+chunks.join('');
      console.log('Shared verified server fields',JSON.stringify(counts));
      return {contents,loader:'js',resolveDir:path.dirname(file)};
    });
  }};
}
