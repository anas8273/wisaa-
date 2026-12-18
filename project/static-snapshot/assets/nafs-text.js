'use strict';
(() => {
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const digits=value=>value.replace(/[0-9]/g,c=>'٠١٢٣٤٥٦٧٨٩'[Number(c)]);
 // A whole mathematical run is isolated together, so its operands and signs
 // keep their source order in an Arabic paragraph. Arabic words stay outside.
 const variable='(?<![ء-يً-ٟ])[سصعمنلك](?![ء-يً-ٟ])';
 const atom='(?:[0-9٠-٩]+(?:[.,٫٬][0-9٠-٩]+)*(?:'+variable+')?|[A-Za-z\\u0370-\\u03ff]+|'+variable+')';
 const run=new RegExp('[([{√∛∜|+\\-−±]*'+atom+'(?:'+atom+'|[\\s.,،؛;:+\\-−±×÷=<>≤≥≠≈∝/%٪°^()[\\]{}√∛∜|!?…²³¹\\u2070-\\u209f])*','gu');
 function format(value){
  const raw=String(value??'').replace(/[\u202a-\u202e\u2066-\u2069]/g,'');let out='',at=0;
  for(const match of raw.matchAll(run)){
   const expression=match[0].replace(/[\s.,،؛;:!?]+$/u,'');
   if(!expression)continue;
   const space=expression.length>40?'normal':'nowrap';
   const direction=/[سصعمنلك]/.test(expression)?'rtl':'ltr';
   const body=escape(digits(expression)).replace(/[0-9٠-٩]+(?:[.,٫٬][0-9٠-٩]+)*/g,n=>'<bdi dir="ltr">'+n+'</bdi>');
   out+=escape(raw.slice(at,match.index))+'<bdi class="nafs-math" dir="'+direction+'" style="direction:'+direction+';unicode-bidi:isolate-override;white-space:'+space+';display:inline;vertical-align:baseline" translate="no">'+body+'</bdi>'+escape(match[0].slice(expression.length));at=match.index+match[0].length;
  }
  return out+escape(raw.slice(at));
 }
 window.NafsText=Object.freeze({format,digits});
})();
