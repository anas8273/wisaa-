// Internal assets contain teacher keys. The static binding may read them, but
// no external request (including a signed-in teacher) can fetch the raw packs.
export const PRIVATE_BANK_ASSET_ROOT='/__wisaa_private/bank/v8-1447h';
export function isPrivateBankAssetPath(pathname) {
  let value=String(pathname||'').replace(/\\/g,'/');
  for(let i=0;i<5;i++){
    if(/(?:^|\/)(?:__wisaa_private|wisaa-bank)(?:\/|$)/i.test(value))return true;
    let decoded;try{decoded=decodeURIComponent(value);}catch{return /__wisaa|wisaa-bank/i.test(value);}
    if(decoded===value)break;value=decoded.replace(/\\/g,'/');
  }
  return /(?:^|\/)(?:__wisaa_private|wisaa-bank)(?:\/|$)/i.test(value);
}
