import actual from '../cloudflare/published81/review-entry.js';
import {privateReviewFetch} from '../cloudflare/published81/private-review-adapter.js';
import {isPrivateAssetPath,privateReviewAssets} from '../cloudflare/published81/private-review-assets.js';
export default {fetch(request,env,ctx){
 if(isPrivateAssetPath(new URL(request.url).pathname))return new Response('Not found',{status:404});
 const isolated={...env,ASSETS:privateReviewAssets(env.ASSETS)};
 return privateReviewFetch(request,isolated,ctx,actual);
}};
