// The school composer already measures, numbers and indexes physical A4 leaves.
// Preserve those leaves instead of flowing them into the general report header.
export async function paginatePortfolioPages({doc,source,inlineSvg}) {
  const book=source.querySelector('.np-book.np-paginated');
  if(!book)return null;
  const leaves=Array.from(book.children);
  const expected=Number(book.dataset.pages);
  if(!leaves.length||leaves.length>600||expected!==leaves.length||
    leaves.some((leaf,index)=>!leaf.matches('.np-page')||Number(leaf.dataset.page)!==index+1))
    throw Error('تغيّر ترقيم صفحات ملف نافس. أعد تجهيز الملف.');
  const holder=doc.querySelector('#nafsPdfPages');
  // Keep the template ancestor: the two designs scope their artwork and typography to it.
  holder.className=book.className;
  if(book.dataset.template)holder.dataset.template=book.dataset.template;
  const pages=[];
  for(const leaf of leaves){
    leaf.classList.add('nafs-portfolio-pdf-page');
    // The shared rasterizer uses integral CSS pixels (794 x 1123). Physical
    // A4 mm dimensions differ by less than one pixel in Chromium.
    leaf.style.setProperty('width','794px','important');
    leaf.style.setProperty('height','1123px','important');
    leaf.style.setProperty('max-width','none','important');
    leaf.style.margin='0';
    holder.append(leaf);
    const bounds=leaf.getBoundingClientRect();
    if(bounds.width<790||bounds.width>796||bounds.height<1120||bounds.height>1126||
      leaf.scrollWidth>Math.ceil(bounds.width)+2||leaf.scrollHeight>Math.ceil(bounds.height)+2)
      throw Error('يتجاوز محتوى ملف نافس حدود صفحة A4. راجع النطاق أو المرفقات.');
    const flow=leaf.querySelector('.np-flow');
    if(flow&&(flow.scrollHeight>flow.clientHeight+2||flow.scrollWidth>flow.clientWidth+2))
      throw Error('يتجاوز محتوى أحد أقسام ملف نافس مساحة الصفحة. لم يُنشأ ملف مقصوص.');
    inlineSvg(doc,leaf);
    pages.push(leaf);
    if(pages.length%8===0)await new Promise(resolve=>setTimeout(resolve,0));
    if(!source.isConnected)throw Error('تغيّر الملف أثناء تجهيز صفحاته.');
  }
  source.remove();
  return pages;
}
