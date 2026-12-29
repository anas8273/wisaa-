// Browser-only resources served at their existing public routes. Keeping them
// in Static Assets leaves room for assessment logic without removing features.
// This is a fixed allowlist; request paths never become filesystem paths.
export const REVIEW_STATIC_ASSETS = Object.freeze({
  '/review-teacher.css': 'teacher-upgrade.css',
  '/review-teacher-workspace.css': 'teacher-workspace.css',
  '/review-mobile-layout.js': 'mobile-layout.js',
  '/review-learning-followup.css': 'learning-followup.css',
  '/review-journey-search.css': 'journey-search.css',
  '/review-journey-experience.css': 'journey-experience.css',
  '/review-readable.css': 'readable-ui.css',
  '/plans.css': 'plans.css',
  '/workspace-entry-layout.css': 'workspace-entry-layout.css',
  '/report-assistant.css': 'report-assistant.css',
  '/subscribe.css': 'subscribe.css',
  '/nafes-app-v2.css': 'nafes-app-v2.css',
  '/review-teacher.js': 'teacher-upgrade.js',
  '/review-teacher-workspace.js': 'teacher-workspace.js',
  '/review-journey-search.js': 'journey-search.js',
  '/review-journey-experience.js': 'journey-experience.js',
  '/workspace-entry-layout.js': 'workspace-entry-layout.js',
  '/school-plan.js': 'school-plan.js',
  '/school-plan-model.js': 'school-plan-model.mjs',
  '/school-intervention-client.js': 'school-intervention-client.js',
  '/school-reassessment-panel.js': 'school-reassessment-panel.js',
  '/result-card.js': 'result-card.js',
  '/result-card-model.js': 'result-card-model.mjs',
  '/plans.js': 'plans-client.js',
  '/report-assistant.js': 'report-assistant-client.js',
  '/nafes-app-v2.js': 'nafes-app-v2.js',
  '/review-platform-polish.js': 'platform-polish.js',
  '/review-platform-polish.css': 'platform-polish.css',
  '/review-learning-followup.js': 'learning-followup.js',
  '/review-mobile-layout.css': 'mobile-layout.css',
  '/school-plan.css': 'school-plan.css',
  '/nafs-ui.css': 'nafs-ui.css',
});

// Feature-flag-gated browser assets (served only when their module flag is enabled,
// still offloaded out of worker.js into /runtime-review/ Static Assets).
export const GATED_REVIEW_STATIC_ASSETS = Object.freeze({
  '/school-report-filters.js': 'school-report-filters.js',
  '/family.js': 'family-client.js',
  '/teacher-bank.js': 'teacher-bank-client.js',
  '/teacher-bank.css': 'teacher-bank.css',
  '/activation.js': 'teacher-activation-client.js',
  '/activation.css': 'teacher-bank.css',
  '/suggestions.js': 'suggestions-client.js',
  '/suggestions.css': 'suggestions.css',
});

export async function readReviewStaticAsset(env, requestUrl, publicPath) {
  const filename = Object.hasOwn(REVIEW_STATIC_ASSETS, publicPath)
    ? REVIEW_STATIC_ASSETS[publicPath]
    : (Object.hasOwn(GATED_REVIEW_STATIC_ASSETS, publicPath) ? GATED_REVIEW_STATIC_ASSETS[publicPath] : null);
  if (!filename || typeof env?.ASSETS?.fetch !== 'function') return null;
  const response = await env.ASSETS.fetch(new Request(new URL('/runtime-review/' + filename, requestUrl), {method: 'GET'}));
  const contentType = response.headers.get('Content-Type') || '';
  const expectedType = filename.endsWith('.css') ? /^(?:text\/css|application\/octet-stream|text\/plain)(?:;|$)/i : /^(?:application\/javascript|text\/javascript|application\/octet-stream|text\/plain)(?:;|$)/i;
  if (!response.ok || !expectedType.test(contentType)) {
    await response.body?.cancel?.();
    return null;
  }
  const body = await response.text();
  return body.trim() ? body : null;
}
