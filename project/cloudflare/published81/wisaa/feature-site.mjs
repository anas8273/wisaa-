// Feature: site (marketing landing /wisaa, tools hub, pro, about, privacy, terms, contact).
// Pure ESM, safe for Cloudflare Worker SSR (zero node: imports).
import landingCss from './site-landing.css?raw';
import pagesCss from './site-pages.css?raw';
import clientJs from './site-client.js?raw';
import {renderLanding} from './site-landing.mjs';
import {
  renderToolsHubPage,
  renderProPage,
  renderAboutPage,
  renderPrivacyPage,
  renderTermsPage,
  renderContactPage,
  renderLoginPage,
  renderNotFoundPage,
} from './site-pages.mjs';
import {resolveEntitlements} from './wisaa-entitlements.mjs';

export {renderNotFoundPage};

export const assets = {
  '/wisaa/site-landing.css': {type: 'text/css; charset=utf-8', body: landingCss},
  '/wisaa/site-pages.css': {type: 'text/css; charset=utf-8', body: pagesCss},
  '/wisaa/site-client.js': {type: 'application/javascript; charset=utf-8', body: clientJs},
};

const ROUTES = {
  '/wisaa': renderLanding,
  '/wisaa/': renderLanding,
  '/wisaa/tools': renderToolsHubPage,
  '/wisaa/pro': renderProPage,
  '/wisaa/about': renderAboutPage,
  '/wisaa/privacy': renderPrivacyPage,
  '/wisaa/terms': renderTermsPage,
  '/wisaa/contact': renderContactPage,
  '/wisaa/login': renderLoginPage,
};

export function renderPage(path) {
  const fn = ROUTES[path];
  return fn ? fn() : null;
}

export async function handleApi(request, env, ctx, helpers) {
  const url = new URL(request.url);
  if (url.pathname === '/api/wisaa/site/plan-status' && request.method === 'GET') {
    const actor = await helpers.optionalTeacher();
    if (!actor) return helpers.jsonRes({signedIn: false});
    const entitlements = await resolveEntitlements(helpers.requireDb(env), actor, env, helpers.nowMs(request, env));
    return helpers.jsonRes({
      signedIn: true,
      name: actor.name || '',
      schoolId: actor.schoolId || null,
      entitlements,
    });
  }
  return null;
}
