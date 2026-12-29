import app from './review-entry.js';
import { withPublicSeo } from './seo/public-seo.js';

const seoApp = withPublicSeo(app);
export default {
  async scheduled(controller, env, ctx) {
    return app.scheduled(controller, env, ctx);
  },
  async fetch(request, env, ctx) {
    const response = await seoApp.fetch(request, env, ctx);
    if (new URL(request.url).protocol === 'https:' && !response.headers.has('Strict-Transport-Security')) {
      const headers = new Headers(response.headers);
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    return response;
  },
};
