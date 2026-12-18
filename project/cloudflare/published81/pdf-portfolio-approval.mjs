// Shared by the browser download and the local vector publisher. The blank
// fields sit above the same writing lines that are used when a copy is printed.
export async function addSchoolApprovalFields(pdfDoc,fields,lib,fontBytes){
  if(!fields.length)return;
  const page=pdfDoc.getPages().at(-1),form=pdfDoc.getForm();
  const donor=await lib.PDFDocument.load(fontBytes);
  const name=lib.PDFName.of('SchoolArabic'),font=donor.getPages()[0].node.Resources().lookup(lib.PDFName.of('Font'),lib.PDFDict).get(name);
  const copied=lib.PDFObjectCopier.for(donor.context,pdfDoc.context).copy(font);
  const resources=pdfDoc.context.obj({Font:pdfDoc.context.obj({SchoolArabic:copied})});
  form.acroForm.dict.set(lib.PDFName.of('DR'),resources);
  for(const {name,label,x,y,width,height} of fields){
    if(!/^(school|term|prepared|reviewer|principal|date|next|decision)$/.test(name)||
       ![x,y,width,height].every(Number.isFinite)||x<0||y<0||width<12||height<8||x+width>page.getWidth()+1||y+height>page.getHeight()+1)
      throw Error('تعذّر تحديد مواضع حقول اعتماد المدرسة.');
    const field=form.createTextField('nafes_approval_'+name);
    field.acroField.dict.set(lib.PDFName.of('TU'),lib.PDFHexString.fromText(label));
    if(name==='decision')field.enableMultiline();
    field.setAlignment(lib.TextAlignment.Right);
    field.addToPage(page,{x:x+2,y:y+2,width:width-4,height:height-4,borderWidth:0,borderColor:undefined,backgroundColor:undefined,textColor:lib.rgb(29/255,39/255,57/255)});
    field.acroField.setDefaultAppearance('0.11372549 0.15294118 0.22352941 rg /SchoolArabic 12 Tf');
    form.markFieldAsClean(field.ref);
  }
}

export async function addPrintedApprovalFields(pdfDoc,pages){
  const leaf=pages.at(-1);
  if(leaf?.dataset?.section!=='approval')return;
  const base=leaf.getBoundingClientRect(),output=pdfDoc.getPages().at(-1),fields=[];
  for(const space of leaf.querySelectorAll('.np-approval-fields dd')){
    const name=space.className.replace('np-approval-field-','');
    if(name==='signature')continue;
    const r=space.getBoundingClientRect(),sx=output.getWidth()/base.width,sy=output.getHeight()/base.height;
    fields.push({name,label:space.previousElementSibling.textContent,x:(r.left-base.left)*sx,y:(base.bottom-r.bottom)*sy,width:r.width*sx,height:r.height*sy});
  }
  if(fields.length!==8)throw Error('لم تكتمل حقول اعتماد نسخة المدرسة.');
  const response=await fetch('/fonts/portfolio-form-ar.pdf',{credentials:'same-origin'});
  if(!response.ok)throw Error('تعذّر تحميل خط حقول الاعتماد العربية.');
  await addSchoolApprovalFields(pdfDoc,fields,PDFLib,await response.arrayBuffer());
}
