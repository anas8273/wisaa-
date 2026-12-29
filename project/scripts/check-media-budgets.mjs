import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const src=file=>readFileSync(new URL('../cloudflare/published81/wisaa/'+file,import.meta.url),'utf8');
const text=src('create-wizard.js'),bound=text.slice(text.indexOf('function assertLibrarySize('),text.indexOf('async function openLibraryConflictDialog('));
function guard(withUI,withEncoder=true){
 const sandbox=vm.createContext({window:{},ar:String,TextEncoder:withEncoder?TextEncoder:undefined});
 if(withUI)vm.runInContext(src('visual-assets/wisaa-import-ui.js'),sandbox);
 vm.runInContext(bound,sandbox);
 return sandbox.assertLibrarySize;
}
const image=s=>({media:{src:'data:image/png;base64,'+s}});
for (const ui of [true,false])for (const enc of [true,false]) {
 const run=guard(ui,enc);
 test('Illustrations and exact rejection reason / ui '+ui+' / encoder '+enc,()=>{
   assert.doesNotThrow(()=>run({questions:Array.from({length:5},(_,i)=>image('A'.repeat(109330)+i+'='))}));
   assert.throws(()=>run({comment:'س'.repeat(100001)}),/٢٠٠/);
   assert.throws(()=>run({questions:Array.from({length:61},(_,i)=>image(('000'+i).slice(-4)))}),/٦٠/);
   assert.throws(()=>run({questions:[image('A'.repeat(1050000))]}),/الصورة|الصور/);
   assert.throws(()=>run({questions:Array(3).fill(image('A'.repeat(520000)))}),/الإجمالي/);
   assert.doesNotThrow(()=>run({questions:Array(2).fill(image('A'.repeat(760000)))}));
 });
}
