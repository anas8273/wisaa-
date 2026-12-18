// The optional renderer receives document bytes only, never a session or DB binding.
export async function renderNativePortfolio(request,env,{input,authorize,fail}) {
  if(typeof env.NAFES_PORTFOLIO_PDF?.fetch!=='function')fail(503,'portfolio_native_unavailable');
  if(Object.keys(input).some(key=>!['html','pages'].includes(key))||typeof input.html!=='string'||
     !input.html.trim()||!Number.isSafeInteger(input.pages)||input.pages<1||input.pages>600)fail(400,'invalid_portfolio_document');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.html))),n=>n.toString(16).padStart(2,'0')).join('');
  const rendered=await env.NAFES_PORTFOLIO_PDF.fetch(new Request('http://portfolio-render.internal/',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:request.signal,
  }));
  if(!rendered.ok){await rendered.body?.cancel();fail(rendered.status===429?429:503,rendered.status===429?'portfolio_native_busy':'portfolio_native_failed');}
  if(rendered.headers.get('Content-Type')?.split(';')[0]!=='application/pdf'||Number(rendered.headers.get('X-Nafes-Pdf-Pages'))!==input.pages){await rendered.body?.cancel();fail(503,'portfolio_native_failed');}
  const reader=rendered.body?.getReader(),chunks=[];let length=0;
  if(!reader)fail(503,'portfolio_native_failed');
  for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>24*1024*1024){await reader.cancel();fail(413,'portfolio_native_too_large');}chunks.push(part.value);}
  const bytes=new Uint8Array(length);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  if(length<5||new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')fail(503,'portfolio_native_failed');
  // Membership, plan and session may have changed while Chromium was running.
  await authorize();
  return new Response(bytes,{headers:{'Content-Type':'application/pdf','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive',
    'X-Nafes-Pdf-Pages':String(input.pages),'X-Nafes-Document-Sha256':digest}});
}
