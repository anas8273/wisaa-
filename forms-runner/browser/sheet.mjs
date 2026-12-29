// Opt-in synthetic review & multi-teacher production validator. Node-compatible runtime, no remote imports.
import {inflateSync} from 'node:zlib';
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';

// Compare rendered content, independent of PNG compression, filter and colour type.
// Decode at most two scanlines at a time. Transparent pixels are rendered over white.
function renderedDigest(bytes,w,h,channels){
  const digest=createHash('sha256'),stride=w*channels;
  let prior=new Uint8Array(stride), curr=new Uint8Array(stride), pos=0;
  const rgba=new Uint8Array(w*4);
  for(let y=0;y<h;y++){
    const filter=bytes[pos++];
    for(let x=0;x<stride;x++){
      const a=x<channels?0:curr[x-channels], b=prior[x], c=x<channels?0:prior[x-channels];
      let predict=0;
      if(filter===1)predict=a;
      if(filter===2)predict=b;
      if(filter===3)predict=(a+b)>>>1;
      if(filter===4){
        const p=a+b-c, da=Math.abs(p-a), db=Math.abs(p-b), dc=Math.abs(p-c);
        predict=da<=db&&da<=dc?a:db<=dc?b:c;
      }
      curr[x]=bytes[pos++]+predict;
    }
    for(let i=0,j=0;i<stride;i+=channels,j+=4){
      const alpha=channels===2||channels===4?curr[i+channels-1]:255;
      for(let k=0;k<3;k++)rgba[j+k]=255-Math.round((255-curr[i+(channels>2?k:0)])*alpha/255);
      rgba[j+3]=255;
    }
    digest.update(rgba);
    [prior,curr]=[curr,prior];
  }
  return digest.digest('hex');
}
const check = condition => { if (!condition) throw Error('unsupported sheet'); };
const only = (o, keys) => o && typeof o==='object' && !Array.isArray(o) && Object.keys(o).every(k=>keys.includes(k));
const safe = text => typeof text==='string' && /[^\s\p{M}ـ]/u.test(text) &&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text) &&
  !/(?:https?|ftp|javascript|blob|(?<![a-z0-9])file):|file:[/\\]|\/\/[a-z0-9.-]+\./i.test(text);
const crcTable = Uint32Array.from({length:256},(_,i)=>{
  let c=i;
  for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);
  return c>>>0;
});
function png(src, fingerprint, maxBytes=700000){
  check(typeof src==='string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(src));
  const encoded=src.split(',')[1], b=Buffer.from(encoded,'base64');
  check(b.length<=maxBytes && b.toString('base64')===encoded && b.subarray(0,8).toString('hex')==='89504e470d0a1a0a');
  let w,h,channels,parts=[],done=false;
  for(let pos=8;pos<b.length;){
    const n=b.readUInt32BE(pos),type=b.toString('ascii',pos+4,pos+8),end=pos+8+n;
    check(!done && end+4<=b.length && b.subarray(pos+4,pos+8).equals(Buffer.from(type)));
    let crc=0xffffffff;
    for(const byte of b.subarray(pos+4,end))crc=crcTable[(crc^byte)&255]^(crc>>>8);
    check(((crc^0xffffffff)>>>0)===b.readUInt32BE(end));
    if(type==='IHDR'){
      check(pos===8 && n===13);
      w=b.readUInt32BE(16);h=b.readUInt32BE(20);
      channels=({0:1,2:3,4:2,6:4})[b[25]];
      check(w>0&&h>0&&w<=6144&&h<=6144&&w*h<=12000000&&channels&&b[24]===8&&!b[26]&&!b[27]&&!b[28]);
    }else if(type==='IDAT'){check(w);parts.push(b.subarray(pos+8,end))}
    else if(type==='IEND'){check(n===0&&parts.length);done=true}
    else check(['sBIT','sRGB','gAMA','cHRM','pHYs'].includes(type) && w && !parts.length &&
      n===({sBIT:channels,sRGB:1,gAMA:4,cHRM:32,pHYs:9})[type]);
    pos=end+4;
  }
  check(done);
  const stride=w*channels+1, raw=Buffer.concat(parts);
  const {buffer,engine}=inflateSync(raw,{maxOutputLength:h*stride, info:true});
  check(buffer.length===h*stride && engine.bytesWritten===raw.length);
  for(let i=0;i<buffer.length;i+=stride)check(buffer[i]<=4);
  return {w,h,...(fingerprint?{pixels:renderedDigest(buffer,w,h,channels)}:{})};
}
export function validateSheet(d, fingerprint=false, opts={}) {
  const extended = Boolean(opts.extended || d?.schema === 'wisaa.ms.teacher.v29');
  const allowTemplate = Boolean(opts.allowTemplate);
  const maxPngBytes = Number(opts.maxPngBytes || (extended ? 4*1024*1024 : 700000));
  const maxTotalPixels = Number(opts.maxTotalPixels || (extended ? 96000000 : 24000000));
  const rootKeys = ['schema','title','description','questions','formCode','totalPoints','teacherReviewRequired','liveVerified','createTemplate',...(extended?['language','examId']:[])];
  check(only(d,rootKeys) &&
    d.teacherReviewRequired===true && d.liveVerified===false && (d.createTemplate===false || (allowTemplate && d.createTemplate===true)) &&
    safe(d.title) && (d.description===undefined || d.description==='' || safe(d.description)) &&
    [undefined,'','أ','ب','ج','د','A','B','C','D'].includes(d.formCode) && Array.isArray(d.questions) && d.questions.length>=1 && d.questions.length<=98);
  let pixels=0;
  const unique=new Set(),images=[],parsedCache=new Map();
  const parsePng = src => {
    if(parsedCache.has(src)) return {...parsedCache.get(src)};
    const out = png(src, fingerprint, maxPngBytes);
    parsedCache.set(src, out);
    return {...out};
  };
  const qAllowedKeys = extended
    ? ['type','title','options','key','keys','acceptedAnswers','points','image','optionImages']
    : ['type','title','options','key','points','image','optionImages'];
  const allowedTypes = extended ? ['choice','multi','short','true_false'] : ['choice'];
  for(const [i,q] of d.questions.entries()){
    check(only(q,qAllowedKeys) && allowedTypes.includes(q.type) && safe(q.title));
    if(q.type==='short'){
      const ans = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : q.key;
      check(Array.isArray(ans) && ans.length>=1 && ans.length<=20 && ans.every(safe) && (!q.options || (Array.isArray(q.options) && q.options.length===0)));
    }else{
      check(Array.isArray(q.options) && q.options.length>=2 && q.options.length<=10 && q.options.every(safe) &&
        new Set(q.options.map(s=>s.normalize('NFC').replace(/\s+/gu,' '))).size===q.options.length);
      if(q.type==='multi'){
        const ks = Array.isArray(q.keys) ? q.keys : q.key;
        check(Array.isArray(ks) && ks.length>=1 && new Set(ks).size===ks.length &&
          ks.every(k=>Number.isInteger(k) && k>=0 && k<q.options.length));
      }else{
        check(Number.isInteger(q.key) && q.key>=0 && q.key<q.options.length);
      }
    }
    const title=q.title.normalize('NFC').replace(/\s+/gu,' ');
    check(!unique.has(title) && !/^(?:اسم الطالب(?: الكامل)?|الصف والشعبة|student name|class and section)$/iu.test(title));
    unique.add(title);
    if(q.image!==undefined){
      const image=parsePng(q.image); pixels+=image.w*image.h; check(pixels<=maxTotalPixels);
      images.push({number:i+1,...image});
    }
    if(q.optionImages!==undefined){
      check(Array.isArray(q.optionImages) && Array.isArray(q.options) && q.optionImages.length===q.options.length);
      for(let j=0;j<q.optionImages.length;j++){
        const src=q.optionImages[j];
        if(src===null||src===undefined||src==='')continue;
        const optImg=parsePng(src); pixels+=optImg.w*optImg.h; check(pixels<=maxTotalPixels);
        images.push({number:i+1,optionIndex:j,...optImg});
      }
    }
  }
  return images;
}
