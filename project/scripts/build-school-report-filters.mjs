import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'vite';
import react from '@vitejs/plugin-react';

export async function buildSchoolReportFilters(root,output) {
 const result=await build({
  root,
  configFile:false,
  publicDir:false,
  logLevel:'error',
  plugins:[react()],
  define:{'process.env.NODE_ENV':JSON.stringify('production')},
  build:{
   write:false,
   target:['chrome111','safari16.4','firefox128'],
   lib:{
    entry:path.join(root,'cloudflare/published81/school-report-filters.tsx'),
    name:'NafsSchoolReportFilters',formats:['iife'],fileName:()=> 'school-report-filters.js',
   },
  },
 });
 const outputFiles=(Array.isArray(result)?result:[result]).flatMap(chunk=>chunk.output||[]);
 const [script]=outputFiles;
 if(outputFiles.length!==1||script.type!=='chunk'||script.fileName!=='school-report-filters.js'){
  throw Error('Unexpected school report filters build output');
 }
 const license=await fs.readFile(path.join(root,'node_modules/react/LICENSE'),'utf8');
 await fs.writeFile(path.join(output,script.fileName),'/*! React and React DOM\n'+license+'\n*/\n'+script.code);
}
