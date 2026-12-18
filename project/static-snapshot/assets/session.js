'use strict';
(() => {
  let value = null;
  try { value = JSON.parse(document.getElementById('nafs-session-context')?.textContent || 'null'); } catch {}
  const authenticated = value?.version === 1 && value.authenticated === true && /^account-[a-f0-9]{64}$/.test(value.scope);
  const scope = authenticated ? value.scope : 'guest';
  const validContext = authenticated || value?.version === 1 && value.authenticated === false && value.scope === 'guest';
  const activeScopeKey = 'nafs-active-scope-v1';
  let changing = false;
  const allowed = new Set(['nafs-school-v1', 'nafs-learning-v2', 'nafs-games-v1', 'nafs-sync-v3']);
  const storageKey = base => {
    if (!allowed.has(base)) throw Error('unknown-storage-key');
    return base + ':' + scope;
  };
  function storedWork(source) {
    if (!['legacy', 'guest'].includes(source) || source === 'guest' && scope === 'guest') return null;
    const suffix = source === 'guest' ? ':guest' : '';
    const defaults = [
      ['nafs-school-v1', 'schoolState', {version: 1, favorites: [], queue: [], done: [], weeks: [], notes: {}, pathPlans: {}, school: '', teacher: ''}],
      ['nafs-learning-v2', 'learningState', {version: 2, grade: 'g3', subject: 'math', answers: {}, sessions: [], active: null, week: 1}],
      ['nafs-games-v1', 'gamesState', {version: 1, history: [], active: null, drafts: {}, printQueue: []}],
    ];
    const state = {version: 3};
    let found = false;
    for (const [base, field, empty] of defaults) {
      const raw = localStorage.getItem(base + suffix);
      if (raw !== null) { found = true; state[field] = JSON.parse(raw); }
      else state[field] = empty;
    }
    return found ? state : null;
  }
  function availableRestores() {
    // Only test presence here. Never display or associate another person's
    // unscoped legacy work without an explicit restore choice.
    return ['legacy', ...(authenticated ? ['guest'] : [])].filter(source => {
      try { const suffix = source === 'guest' ? ':guest' : ''; return [...allowed].filter(k => k !== 'nafs-sync-v3').some(k => localStorage.getItem(k + suffix) !== null); }
      catch { return false; }
    });
  }
  const signIn = path => typeof path === 'string' && /^\/signin-with-chatgpt\?return_to=/.test(path) ? path : null;
  const signInPath = signIn(value?.signInPath), coachSignInPath = signIn(value?.coachSignInPath);
  const signOutPath = typeof value?.signOutPath === 'string' && /^\/signout-with-chatgpt\?return_to=/.test(value.signOutPath) ? value.signOutPath : null;
  window.nafsSession = Object.freeze({authenticated, scope, storageKey, availableRestores, storedWork, signInPath, coachSignInPath, signOutPath, isCurrent: () => !changing});
  function checkActiveScope(){
    if(changing||!validContext)return;
    try{
      const latest=localStorage.getItem(activeScopeKey);
      if(latest===scope||!(latest==='guest'||/^account-[a-f0-9]{64}$/.test(latest||'')))return;
      changing=true;
      // Engines save locally before emitting state changes. Leave those scoped
      // keys intact, stop any cloud work, then obtain the new server identity.
      window.dispatchEvent(new Event('nafs-session-changed'));
      location.reload();
    }catch{}
  }
  window.addEventListener('storage',event=>{if(event.key===activeScopeKey)checkActiveScope();});
  window.addEventListener('pageshow',checkActiveScope);
  if(validContext)try{localStorage.setItem(activeScopeKey,scope);}catch{}
})();
