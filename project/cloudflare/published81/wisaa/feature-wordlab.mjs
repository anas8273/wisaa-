// Feature: Word Lab (/wisaa/language-lab/*) — Wisa'a English Alphabet, 44 Sounds, Core Vocabulary & Game Rounds.
// Pure Cloudflare Workers ESM; zero node:* imports.
import wordlabCss from './wordlab.css?raw';
import wordlabJs from './wordlab-client.js?raw';
import {renderWordlabPage} from './wordlab-pages.mjs';
import {wordlabPayload, wordlabStats} from './wordlab-data.mjs';

export const assets = {
  '/wisaa/wordlab.css': {type: 'text/css; charset=utf-8', body: wordlabCss},
  '/wisaa/wordlab-client.js': {type: 'application/javascript; charset=utf-8', body: wordlabJs},
};

export function renderPage(path, url) {
  return renderWordlabPage(path, url);
}

export async function handleApi(request, _env, _ctx, helpers) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (request.method === 'GET') {
    if (path === '/api/wisaa/wordlab/data') {
      return helpers.jsonRes(wordlabPayload(), 200, {'Cache-Control': 'public, max-age=300'});
    }
    if (path === '/api/wisaa/wordlab/stats') {
      return helpers.jsonRes(wordlabStats(), 200, {'Cache-Control': 'public, max-age=300'});
    }
  }
  return null;
}
