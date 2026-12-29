import fs from 'node:fs';
import {registerHooks} from 'node:module';
const hooks=registerHooks({
  resolve(specifier,ctx,next){
    if(specifier.endsWith('?raw')&&specifier.startsWith('./'))
      return {url:new URL(specifier,ctx.parentURL).href,shortCircuit:true};
    return next(specifier,ctx);
  },
  load(url,ctx,next){
    if(url.endsWith('?raw'))return {format:'module',source:'export default '+JSON.stringify(fs.readFileSync(new URL(url),'utf8')),shortCircuit:true};
    return next(url,ctx);
  }
});
const {renderPage}=await import('../cloudflare/published81/wisaa/feature-create.mjs')
process.stdout.write(renderPage('/wisaa/create'))
