// Test Naskh mixed-language authoring without any client, provider or network.
import {runXml} from '../cloudflare/published81/wisaa/docx-export.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const options = {font:'Noto Sans', csFont:'Noto Naskh Arabic', rtl:false, forceLtr:true};
const fragments = xml => Array.from(xml.matchAll(/<w:t xml:space="preserve">([^<]*)<\/w:t>/g), m=>m[1]);
for(const phrase of ['Which substance is a liquid at room temperature?', 'Plant  life  cycle', 'Test-one: Save water']){
  test('single editable Latin phrase: '+phrase,()=>{
    const body=runXml(phrase,{...options,bold:true,underline:true});
    assert.deepEqual(fragments(body),[phrase]);
    assert.match(body,/w:cs="Noto Sans"/);
    assert.match(body,/<w:rtl w:val="0"\/>/);
    assert.match(body,/<w:b\/>/);
    assert.match(body,/<w:u w:val="single"/);
  });
}
for(const text of ['الْمَاءُ Water treatment يمرّ بمراحل', '٢ + ٣ = ٥', 'Rhythm 2026 A1', 'من A إلى B', 'C \u200f C', '  Two words   ', 'حسْبُك', 'لُغَتي \u2066English class\u2069 ١٤٤٨']){
  test('preserve exact token order, marks, controls and spaces: '+text,()=>{
    const body=runXml(text,{...options,rtl:true,forceLtr:false});
    assert.equal(fragments(body).join(''),text);
    for(const run of body.match(/<w:r>.*?<\/w:r>/gs)){
      const token=fragments(run)[0];
      assert.match(run,/<w:rtl\/>/);
      if(/[أ-ي]/.test(token))assert.match(run,/w:cs="Noto Naskh Arabic"/);
      if(/[A-Za-z]/.test(token))assert.match(run,/w:cs="Noto Sans"/);
    }
  });
}
test('literal XML syntax remains escaped',()=>{
  assert.deepEqual(fragments(runXml('Green < Leaf & Tree',options)).join(''),'Green &lt; Leaf &amp; Tree');
});
