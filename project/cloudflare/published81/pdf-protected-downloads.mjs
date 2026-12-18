// Narrow fixes for the effective, recovered browser assets. Recheck the
// teacher session immediately before PDF delivery and on each download/view
// action, using the export engine's existing authorize callback.
const authorize="async()=>{let allowed=false;await paidAction(()=>{allowed=true;});return allowed;}";
const targets=Object.freeze({
 '/classroom.js':{
  sha256:'4dd8e97018182e4092d4d0300eaaf128e5edab923c354a4ec9ed107b9d84ccfa',
  before:'window.NafsExport.pdf(outputOptions())',
  after:'window.NafsExport.pdf({...outputOptions(),authorize:'+authorize+'})',
  labels:[[ '<option value="summary">ملخص · صفحة واحدة</option>','<option value="summary">ملخص النتائج</option>' ]],
 },
 '/easy-remediation.js':{
  sha256:'be4dbc36776d66182473c7d310b48f6b2c6a4463f92e93dd25d785a49ecb4104',
  before:"current:isCurrent,onError:message});",
  after:"current:isCurrent,onError:message,authorize:async()=>{if(!paidAction)return false;let allowed=false;await paidAction(()=>{allowed=true;});return allowed&&isCurrent();}});",
 },
 '/easy-overview-v3.js':{
  sha256:'5d667902912b9584757a1e8861bb52c8e6dc9128aa30c6093ba5a54c3737d378',
  before:'window.NafsExport.pdf(options(snapshot))',
  after:'window.NafsExport.pdf({...options(snapshot),authorize:'+authorize+'})',
 },
});
const sha=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(n=>n.toString(16).padStart(2,'0')).join('');
export const protectedPdfPaths=Object.freeze(Object.keys(targets));
export async function patchProtectedPdfAsset(path,code){
 const target=targets[path];
 if(!target)return code;
 if(await sha(code)!==target.sha256)throw Error('protected_pdf_source_changed:'+path);
 if(code.split(target.before).length!==2)throw Error('protected_pdf_call_not_unique:'+path);
 let patched=code.replace(target.before,()=>target.after);
 for(const [before,after]of target.labels||[]){if(patched.split(before).length!==2)throw Error('protected_pdf_label_not_unique:'+path);patched=patched.replace(before,()=>after);}
 return patched;
}
