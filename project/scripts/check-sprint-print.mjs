// Exercise actual DOCX student & teacher export with synthetic image containers.
import assert from 'node:assert/strict';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {crc32,readZipStoredSync} from '../cloudflare/published81/wisaa/zip.mjs';
import {readJson,WisaaError} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {createLocalPrintAssetsBinding} from './wisaa-local-print-assets.mjs';
registerHooks({load(url,c,next){return url.endsWith('?raw')?{format:'module',source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8')),shortCircuit:true}:next(url,c)}});
const {handleApi}=await import('../cloudflare/published81/wisaa/feature-create.mjs');
const origin='https://wisaa.test',env={ASSETS:createLocalPrintAssetsBinding(origin)};
const marker='PRIVATE_STAFF_PROBE_6440', answer='KEY_STAFF_PROBE_7091';
const c=createCanvas(80,120),ctx=c.getContext('2d');
ctx.fillStyle='#762b91';ctx.fillRect(0,0,80,120);ctx.fillStyle='#fff';ctx.fillRect(12,42,23,54);
const png=c.toBuffer('image/png'),jpeg=c.toBuffer('image/jpeg');
const pngTag=(type,contents)=>{
 const d=Buffer.from(type+contents),tag=Buffer.alloc(12+d.length-4);
 tag.writeUInt32BE(d.length-4);d.copy(tag,4);tag.writeUInt32BE(crc32(d)>>>0,d.length+4);return tag;
};
const withTag=(t,data)=>Buffer.concat([png.subarray(0,33),pngTag(t,data),png.subarray(33)]);
const comment=Buffer.from(marker);
const embed=(code,data=comment)=>Buffer.concat([jpeg.subarray(0,2),Buffer.from([255,code,0,data.length+2]),data,jpeg.subarray(2)]);
const noScan=Buffer.concat([jpeg.subarray(0,jpeg.indexOf(Buffer.from([255,218]))),Buffer.from([255,217])]);
const results=[];
async function run(label,bytes,format='png',deny=false,key=false,logo=false){
 const src='data:image/'+format+';base64,'+bytes.toString('base64');
 const q={id:'q_safe',type:'mcq',stem:'ما لون الشكل؟',options:['بنفسجي','أحمر','برتقالي','أخضر'],correctIndex:0,answerKey:'بنفسجي',points:1,explanation:answer,...(!logo&&{media:{type:'image',src,alt:'شكل الاختبار'}})};
 const opts={header:'saudi',font:'arial',grade:'الخامس الابتدائي',subject:'العلوم',language:'ar',total:1,showExplain:true,...(logo&&{logoDataUrl:src})};
 const req=new Request(origin+'/api/wisaa/create/'+(key?'key':'sheet')+'.docx',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({sheets:[{items:[q]}],opts,teacherApproved:true,includeKey:key,title:'اختبار المراجعة'})});
 const rec={label,deny,key,logo,ok:false};results.push(rec);
 try {
  const out=await handleApi(req,env,{}, {readJson,WisaaError,binaryRes:v=>v});
  const parts=[...readZipStoredSync(out)];
  rec.markers=parts.filter(([,v])=>Buffer.from(v).includes(marker)).map(([k])=>k);
  rec.key=parts.some(([,v])=>Buffer.from(v).includes(answer));
  const media=parts.filter(([n])=>n.startsWith('word/media/'));
  rec.images=media.length;
  if(!key){
   rec.byteExact=media.length===1&&Buffer.from(media[0][1]).equals(format==='png'?png:jpeg);
   if(media.length)try{const image=await loadImage(Buffer.from(media[0][1]));rec.decoded=image.width===80&&image.height===120}catch{rec.decoded=false}
  }
  rec.ok=!deny&&!rec.markers.length&&rec.key===key&&(key||(rec.byteExact&&rec.decoded));
 } catch(e) {rec.error=e.code??e.message; rec.ok=deny&&e.status===422&&/image|media/.test(rec.error);}
}
await run('ordinary PNG',png);
await run('ordinary JPEG',jpeg,'jpeg');
await run('teacher answer control',png,'png',false,true);
await run('metadata PNG tEXt',withTag('tEXt','Comment\0'+marker));
await run('metadata PNG iTXt',withTag('iTXt','Comment\0\0\0\0\0'+marker));
await run('JPEG comment',embed(254),'jpeg');
await run('JPEG metadata',embed(237),'jpeg');
await run('JPEG no scan',noScan,'jpeg',true);
await run('logo with hidden text',withTag('tEXt','Comment\0'+marker),'png',false,false,true);
await run('JPEG ambiguous Exif orientation',embed(225,Buffer.from('Exif\0\0unknown')),'jpeg',true);
await run('EXIF logo cannot disappear silently',embed(225,Buffer.from('Exif\0\0unknown')),'jpeg',true,false,true);
await run('PNG EXIF orientation',withTag('eXIf','invalid'),'png',true);
console.log(JSON.stringify(results,null,2));
assert.ok(results.every(x=>x.ok),results.filter(x=>!x.ok).map(x=>x.label).join(', '));
