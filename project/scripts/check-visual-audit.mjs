// Visual + structural audit across public and authenticated routes.
// Usage: node scripts/check-visual-audit.mjs [--out DIR] [--skip-build]
// Runs the disposable local draft (QA fixtures only), drives headless Chrome via CDP,
// captures screenshots at 390/1280 in light/dark and reports automated findings.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const outArg = args.indexOf('--out');
const outDir = path.resolve(outArg >= 0 ? args[outArg + 1] : path.join(root, '.sites-runtime', 'visual-audit'));
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = Number(process.env.VISUAL_PORT || 8811);
const cdpPort = Number(process.env.VISUAL_CDP_PORT || 9241);
const origin = `http://127.0.0.1:${port}`;

const publicRoutes = ['/', '/app', '/classroom', '/easy-help', '/easy-school', '/easy-reports', '/learning-sources', '/suggestions', '/school-plan', '/create-test', '/classroom-privacy', '/terms', '/subscribe'];
const teacherRoutes = ['/classroom', '/teacher-bank', '/activation', '/school-readiness', '/family'];
const ownerRoutes = ['/plans', '/admin', '/admin/activation'];
const widths = [390, 1280];
const themes = ['light', 'dark'];

class Cdp {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map(); this.listeners = new Map();
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const {resolve, reject} = this.pending.get(msg.id); this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) for (const fn of this.listeners.get(msg.method) || []) fn(msg.params);
    });
  }
  on(m, fn) { if (!this.listeners.has(m)) this.listeners.set(m, []); this.listeners.get(m).push(fn); }
  off(m, fn) { this.listeners.set(m, (this.listeners.get(m) || []).filter(x => x !== fn)); }
  send(method, params = {}) { const id = ++this.seq; return new Promise((resolve, reject) => { this.pending.set(id, {resolve, reject}); this.ws.send(JSON.stringify({id, method, params})); }); }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
}

async function waitFor(url, ms = 60000) {
  const t = Date.now();
  while (Date.now() - t < ms) { try { const r = await fetch(url); if (r.status < 500) return r; } catch {} await new Promise(r => setTimeout(r, 300)); }
  throw new Error('timeout ' + url);
}

const probe = `(() => {
  const vw = window.innerWidth, issues = [];
  const overflow = document.documentElement.scrollWidth - vw;
  if (overflow > 0) issues.push({kind:'overflow', detail: overflow + 'px'});
  if (document.documentElement.dir !== 'rtl') issues.push({kind:'dir', detail: document.documentElement.dir || 'missing'});
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const bad = new Set();
  while (walker.nextNode()) {
    const n = walker.currentNode, el = n.parentElement;
    if (!el || ['SCRIPT','STYLE','TEMPLATE','NOSCRIPT'].includes(el.tagName)) continue;
    if (/\\b(undefined|NaN|null|\\[object Object\\])\\b/.test(n.data) && el.offsetParent !== null) bad.add(n.data.trim().slice(0,80));
  }
  for (const t of bad) issues.push({kind:'raw-value', detail:t});
  const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  for (const el of document.querySelectorAll('button, a[href], [role=button], input:not([type=hidden]), select, textarea')) {
    if (!visible(el) || el.getAttribute('aria-hidden') === 'true' || el.tabIndex === -1) continue;
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.value || el.getAttribute('placeholder') || (el.labels && el.labels[0]?.textContent) || el.getAttribute('aria-labelledby') || el.querySelector?.('img[alt]')?.alt || '').trim();
    if (!name) issues.push({kind:'unnamed-control', detail: el.outerHTML.slice(0,120)});
    const r = el.getBoundingClientRect();
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li');
    if (!inline && (r.width < 24 || r.height < 24) && !['checkbox','radio'].includes(el.type)) issues.push({kind:'small-target', detail: Math.round(r.width)+'x'+Math.round(r.height)+' '+el.outerHTML.slice(0,90)});
  }
  for (const img of document.images) if (img.complete && img.naturalWidth === 0 && visible(img)) issues.push({kind:'broken-image', detail: img.src.slice(0,120)});
  const parse = c => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(',').map(Number); return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1}; };
  const lum = ({r,g,b}) => { const f = v => { v/=255; return v <= .03928 ? v/12.92 : ((v+.055)/1.055)**2.4; }; return .2126*f(r)+.7152*f(g)+.0722*f(b); };
  const bgOf = el => { while (el) { const c = parse(getComputedStyle(el).backgroundColor); if (c && c.a > 0.9 && !getComputedStyle(el).backgroundImage.includes('gradient')) return c; if (getComputedStyle(el).backgroundImage !== 'none') return null; el = el.parentElement; } return parse(getComputedStyle(document.documentElement).backgroundColor) || {r:255,g:255,b:255,a:1}; };
  let low = 0; const samples = [];
  for (const el of document.querySelectorAll('p, span, a, li, h1, h2, h3, h4, label, button, small, strong, td, th, dt, dd')) {
    if (!visible(el) || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
    const s = getComputedStyle(el); if (parseFloat(s.opacity) < 1) continue;
    const fg = parse(s.color), bg = bgOf(el); if (!fg || !bg || fg.a < 0.9) continue;
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
    const size = parseFloat(s.fontSize), bold = parseInt(s.fontWeight) >= 700, need = (size >= 24 || (bold && size >= 18.66)) ? 3 : 4.5;
    if (ratio < need) { low++; if (samples.length < 6) samples.push(ratio.toFixed(2)+':1 '+el.tagName+' "'+el.textContent.trim().slice(0,40)+'"'); }
  }
  if (low) issues.push({kind:'contrast', detail: low + ' elements; ' + samples.join(' | ')});
  return {title: document.title, h1: document.querySelector('h1')?.textContent.trim().slice(0,80) || '', theme: document.documentElement.dataset.theme || 'light', issues};
})()`;

async function main() {
  await fs.rm(outDir, {recursive: true, force: true});
  await fs.mkdir(outDir, {recursive: true});
  const server = spawn(process.execPath, [path.join(root, 'scripts', 'dev-public81-draft.mjs'), '--host', '127.0.0.1', '--port', String(port),
    '--teacher-qa', '--plan-qa', '--teacher-bank-qa', '--activation-qa', '--qa-origin', origin + '/'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
  let serverLog = ''; server.stdout.on('data', d => serverLog += d); server.stderr.on('data', d => serverLog += d);
  const profile = path.join(outDir, '.profile');
  let chrome, cdp;
  const report = {origin, routes: {}, consoleErrors: [], exceptions: []};
  try {
    await waitFor(origin + '/', 180000);
    chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu', '--hide-scrollbars', 'about:blank'], {stdio: 'ignore'});
    const targets = await (await waitFor(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, {once: true}); ws.addEventListener('error', rej, {once: true}); });
    cdp = new Cdp(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); await cdp.send('Log.enable');
    let current = '';
    cdp.on('Runtime.consoleAPICalled', p => { if (p.type === 'error') report.consoleErrors.push(current + ' :: ' + p.args.map(a => a.value || a.description).join(' ').slice(0, 300)); });
    cdp.on('Runtime.exceptionThrown', p => report.exceptions.push(current + ' :: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 300)));
    cdp.on('Log.entryAdded', p => { if (p.entry?.level === 'error' && p.entry.source !== 'network' && !String(p.entry.text || '').includes('kaspersky-labs.com')) report.consoleErrors.push(current + ' :: [' + p.entry.source + '] ' + p.entry.text.slice(0, 300)); });

    async function go(url, width) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {width, height: width <= 480 ? 844 : 900, deviceScaleFactor: 1, mobile: width <= 480});
      let done; const loaded = new Promise(r => done = r); const h = () => done(); cdp.on('Page.loadEventFired', h);
      await cdp.send('Page.navigate', {url});
      await Promise.race([loaded, new Promise(r => setTimeout(r, 10000))]); cdp.off('Page.loadEventFired', h);
      await new Promise(r => setTimeout(r, 1500));
    }
    async function loginAs(action) {
      await go(origin + '/qa-teacher.html', 1280);
      await cdp.eval(`document.querySelector('button[value="${action}"]').click()`);
      await new Promise(r => setTimeout(r, 2500));
    }
    async function audit(route, group) {
      for (const theme of themes) {
        for (const width of widths) {
          current = `${group}:${route} ${width} ${theme}`;
          await go(origin + '/', 390);
          await cdp.eval(`localStorage.setItem('nafs-theme-v1', ${JSON.stringify(theme)})`);
          await go(origin + route, width);
          let status = await cdp.eval(`performance.getEntriesByType('navigation')[0]?.responseStatus || 0`);
          const info = await cdp.eval(probe);
          const metrics = await cdp.send('Page.getLayoutMetrics');
          const fullH = Math.min(Math.ceil(metrics.cssContentSize?.height || 900), 6000);
          const shot = await cdp.send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: true, clip: {x: 0, y: 0, width, height: fullH, scale: 1}});
          const name = `${group}${route === '/' ? '_home' : route.replace(/\//g, '_')}-${width}-${theme}.png`;
          await fs.writeFile(path.join(outDir, name), Buffer.from(shot.data, 'base64'));
          report.routes[current] = {status, file: name, ...info};
        }
      }
    }
    for (const r of publicRoutes) await audit(r, 'public');
    // Seed a school + active plan + director portfolio + completed task with before->after growth for teacher-a
    const schoolId = '0000000000000000000000000000d404';
    await loginAs('plan-owner');
    await cdp.eval(`(async () => {
      const me = await (await fetch('/api/classroom/me')).json();
      const h = {'Content-Type':'application/json','X-CSRF-Token':me.csrf};
      await fetch('/api/classroom/school/schools', {method:'POST', headers:h, body:JSON.stringify({id:'${schoolId}',name:'مدرسة النموذج الموحد'})});
      await fetch('/api/classroom/plans/school/${schoolId}', {method:'PUT', headers:h, body:JSON.stringify({requestId:'0000000000000000000000000000e501',action:'activate',expectedVersion:0,days:90,seats:10})});
      await fetch('/api/classroom/school/schools/${schoolId}/invites', {method:'POST', headers:h, body:JSON.stringify({role:'director',email:'teacher-a@nafes-local.example.test'})});
    })()`);
    for (const r of ownerRoutes) await audit(r, 'owner');
    await loginAs('teacher-a');
    await cdp.eval(`(async () => {
      const me = await (await fetch('/api/classroom/me')).json();
      const h = {'Content-Type':'application/json','X-CSRF-Token':me.csrf};
      const ctx = await (await fetch('/api/classroom/school')).json();
      const inv = ctx.invitations?.[0];
      if (inv) await fetch('/api/classroom/school/join', {method:'POST', headers:h, body:JSON.stringify({id:inv.id})});
      await fetch('/api/classroom/school/schools/${schoolId}/portfolio', {method:'PUT', headers:h, body:JSON.stringify({key:'overview',text:'خطة المدرسة المجمعة لاختبارات نافس ٢٠٢٦ — متابعة المهارات وقياس الأثر قبل وبعد.',revision:0})});
    })()`);
    for (const r of teacherRoutes) await audit(r, 'teacher');
  } finally {
    cdp?.ws.close(); chrome?.kill(); server.kill();
    await new Promise(r => setTimeout(r, 600));
    await fs.rm(profile, {recursive: true, force: true}).catch(() => {});
  }
  const summary = {};
  for (const [k, v] of Object.entries(report.routes)) for (const i of v.issues) summary[i.kind] = (summary[i.kind] || 0) + 1;
  report.summary = {screens: Object.keys(report.routes).length, issueCounts: summary, consoleErrors: report.consoleErrors.length, exceptions: report.exceptions.length};
  await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({outDir, ...report.summary}, null, 2));
}

main().catch(e => { console.error(e); process.exit(1); });
