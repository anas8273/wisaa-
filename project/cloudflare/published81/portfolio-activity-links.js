// Student links only. The reviewed map contains neither answer keys nor identity.
const grades=new Set(['g3','g6','g9']),subjects=new Set(['reading','math','science']);
export function validatePortfolioCardActivities(data,resources){
  if(data?.version!==1||!Array.isArray(data.activities)||!Array.isArray(resources))throw Error('تعذّر التحقق من روابط أنشطة الملف.');
  const expected=new Map(resources.map(r=>[r.id,r])),links=new Map();
  const fields=['id','grade','subject','title','prompt','guided','remedial','extension'];
  for(const row of data.activities){
    const resource=expected.get(row.id);
    if(!resource||links.has(row.id)||!grades.has(row.grade)||!subjects.has(row.subject)||
      Object.keys(row).some(key=>!fields.includes(key))||fields.some(key=>typeof row[key]!=='string'||row[key]!==resource[key]))
      throw Error('تغيّر ربط بطاقة النشاط. حدّث الصفحة وأعد تجهيز الملف.');
    links.set(row.id,{...row});
  }
  if(links.size!==expected.size)throw Error('لم يكتمل ربط جميع بطاقات الملف بأنشطتها.');
  return links;
}
export function createPortfolioActivityLinks(map,{origin,qrcode}){
  const base=new URL(origin);
  if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.search||base.hash||
    !['','/'].includes(base.pathname)||typeof qrcode!=='function')throw Error('تعذّر تجهيز رموز أنشطة الملف.');
  const result=new Map(),cache=new Map();
  for(const [id,row] of map){
    const url=new URL('/card-activity.html?resource='+encodeURIComponent(row.id),base).href;
    let image=cache.get(url);
    if(!image){
      const code=qrcode(0,'M');code.addData(url,'Byte');code.make();
      image='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(code.createSvgTag({cellSize:2,margin:8,scalable:true}));
      cache.set(url,image);
    }
    result.set(id,{url,image,label:row.title,coverage:'full',activityId:'card-'+row.id});
  }
  return result;
}
export function appendPortfolioActivity(parent,resource,context){
  const link=context.activityLinks?.get(resource.id);
  if(!link)throw Error('تعذّر تحديد نشاط البطاقة '+resource.id+'.');
  const doc=parent.ownerDocument,box=doc.createElement('aside'),image=doc.createElement('img');
  box.className='np-activity-link';box.dataset.keepTogether='';box.dataset.activityResource=resource.id;
  box.dataset.activityId=link.activityId;box.dataset.activityCoverage=link.coverage;
  image.src=link.image;image.width=96;image.height=96;image.alt='رمز QR لنشاط '+link.label;
  const anchor=doc.createElement('a');anchor.href=link.url;
  anchor.setAttribute('aria-label','نشاط كتابي يراجعه المعلم: '+link.label);
  const caption=doc.createElement('span');caption.textContent='نشاط البطاقة';
  anchor.rel='noopener';anchor.dataset.activityUrl='';
  anchor.append(image,caption);box.append(anchor);parent.prepend(box);
}

let qrPromise;
export async function loadPortfolioQr(){
  if(typeof window.qrcode==='function')return window.qrcode;
  if(!qrPromise)qrPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='/vendor/qrcode.js?v=2.0.4';script.async=true;
    script.onload=()=>{script.remove();typeof window.qrcode==='function'?resolve(window.qrcode):reject(Error('تعذّر تحميل مولّد رموز الأنشطة.'));};
    script.onerror=()=>{script.remove();reject(Error('تعذّر تحميل مولّد رموز الأنشطة. أعد المحاولة.'));};
    document.head.append(script);
  }).catch(error=>{qrPromise=undefined;throw error;});
  return qrPromise;
}
