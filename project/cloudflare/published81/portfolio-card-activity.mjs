// Public card activities contain the authored task and scaffolds only.
// Teacher answers, answer keys, account data and source metadata never cross
// this boundary, even when the input is the protected reference response.
const limits={R3:12,R6:12,R9:12,M3:13,M6:21,M9:25,S6:33,S9:48};
const textFields=['title','prompt','guided','remedial','extension'];

export function isPortfolioCardResourceId(value) {
  if(typeof value!=='string')return false;
  const match=/^([RMS][369])-(\d{2})$/.exec(value);
  return !!match&&Object.hasOwn(limits,match[1])&&Number(match[2])>=1&&Number(match[2])<=limits[match[1]];
}

export function projectPortfolioCardActivities(referenceMaterials) {
  const skills=referenceMaterials?.skills;
  if(!Array.isArray(skills)||skills.length!==176)throw Error('portfolio_card_catalog_incomplete');
  const seen=new Set(),activities=[];
  for(const row of skills){
    if(!row||!isPortfolioCardResourceId(row.id)||seen.has(row.id))throw Error('portfolio_card_resource_invalid');
    const grade='g'+row.id[1],subject={R:'reading',M:'math',S:'science'}[row.id[0]];
    if(row.grade!==grade||row.subject!==subject)throw Error('portfolio_card_scope_invalid');
    for(const field of textFields){
      if(field==='prompt'){if(row.prompt!=null&&typeof row.prompt!=='string')throw Error('portfolio_card_content_incomplete');}
      else if(typeof row[field]!=='string'||!row[field].trim())throw Error('portfolio_card_content_incomplete');
    }
    seen.add(row.id);
    activities.push({id:row.id,grade,subject,title:row.title,prompt:row.prompt||'',guided:row.guided,remedial:row.remedial,extension:row.extension});
  }
  return {version:1,activities};
}
