// Injected into the browser export asset. Run after all physical PDF pages
// exist. External URI annotations remain owned by the existing addLinks().
export function appendPortfolioNavigation(pdfDoc,pages){
  const result={applied:false,added:0,unresolved:0,invalidRects:0};
  if(!Array.isArray(pages)||!pages.length||!pages.every(page=>page?.classList?.contains('nafs-portfolio-pdf-page')))return result;
  const output=pdfDoc.getPages();
  if(output.length!==pages.length)throw Error('لم تكتمل صفحات ملف نافس قبل ربط الفهرس.');
  const width=595.28,height=841.89;
  if(output.some(page=>!Number.isFinite(page.getWidth())||!Number.isFinite(page.getHeight())||Math.abs(page.getWidth()-width)>1||Math.abs(page.getHeight()-height)>1))throw Error('تغيّر مقاس A4 لصفحات ملف نافس.');
  const destinations=new Map(),ambiguous=new Set();
  for(let index=0;index<pages.length;index++){
    for(const node of [pages[index],...pages[index].querySelectorAll('[id]')]){
      if(!node.id)continue;
      if(destinations.has(node.id)&&destinations.get(node.id)!==index)ambiguous.add(node.id);
      else destinations.set(node.id,index);
    }
  }
  for(const id of ambiguous)destinations.delete(id);
  const clamp=(value,max)=>Math.max(0,Math.min(max,value));
  for(let index=0;index<pages.length;index++){
    const element=pages[index],base=element.getBoundingClientRect();
    if(![base.left,base.top,base.width,base.height].every(Number.isFinite)||base.width<=0||base.height<=0)throw Error('تعذّر قياس روابط ملف نافس.');
    const scaleX=width/base.width,scaleY=height/base.height;
    for(const anchor of element.querySelectorAll('a[href^="#"]')){
      const raw=anchor.getAttribute('href');if(!raw?.startsWith('#')||raw.length<2)continue;
      let id;try{id=decodeURIComponent(raw.slice(1));}catch{result.unresolved++;continue;}
      const target=destinations.get(id);
      if(target===undefined){result.unresolved++;continue;}
      const rectangles=anchor.getClientRects?Array.from(anchor.getClientRects()):[anchor.getBoundingClientRect()];
      for(const box of rectangles){
        if(![box.left,box.right,box.top,box.bottom].every(Number.isFinite)){result.invalidRects++;continue;}
        const left=clamp(box.left-base.left,base.width),right=clamp(box.right-base.left,base.width);
        const top=clamp(box.top-base.top,base.height),bottom=clamp(box.bottom-base.top,base.height);
        if(right<=left||bottom<=top){result.invalidRects++;continue;}
        const annotation=pdfDoc.context.obj({Type:PDFLib.PDFName.of('Annot'),Subtype:PDFLib.PDFName.of('Link'),
          Rect:[left*scaleX,(base.height-bottom)*scaleY,right*scaleX,(base.height-top)*scaleY],Border:[0,0,0],
          Dest:pdfDoc.context.obj([output[target].ref,PDFLib.PDFName.of('Fit')])});
        output[index].node.addAnnot(pdfDoc.context.register(annotation));result.added++;
      }
    }
  }
  result.applied=true;return result;
}
