// Copy the restored browser layer as assets; never import its artwork/CSS
// into the Worker. Reference JSON remains behind the school API.
import fs from 'node:fs/promises';
import path from 'node:path';
import {PORTFOLIO_STATIC_FILES} from '../cloudflare/published81/portfolio-static-assets.mjs';
import {projectPortfolioCardActivities} from '../cloudflare/published81/portfolio-card-activity.mjs';

export async function buildPortfolioAssets(root,destination){
  const source=path.join(root,'cloudflare/published81');
  const materials=JSON.parse(await fs.readFile(path.join(source,'portfolio-drive-materials.json'),'utf8'));
  const activities=JSON.parse(await fs.readFile(path.join(source,'portfolio-reference-activities.json'),'utf8'));
  const studentActivities=projectPortfolioCardActivities({...materials,skills:materials.skills.map(row=>({...row,...activities[row.id]}))});
  let bytes=0;
  for(const name of PORTFOLIO_STATIC_FILES){
    if(path.isAbsolute(name)||name.split(/[\\/]/).includes('..'))throw Error('Unsafe portfolio asset path');
    const input=path.join(source,name),output=path.join(destination,name);
    const data=name==='portfolio-card-activities.json'?Buffer.from(JSON.stringify(studentActivities)):await fs.readFile(input);
    await fs.mkdir(path.dirname(output),{recursive:true});
    await fs.writeFile(output,data);
    bytes+=data.length;
  }
  return {files:PORTFOLIO_STATIC_FILES.length,bytes};
}
