// Algorithm tests with explicit geometry fixtures. These are not a browser
// rendering claim; the browser acceptance must verify the actual CSS/fonts.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {paginateSheetPages, applySheetMonochrome} from '../cloudflare/published81/pdf-sheet-pagination.mjs';

class Element {
  constructor(tag = 'div', classes = '', data = {}, height = 0) {
    this.tagName = tag.toUpperCase(); this.classNames = classes.split(' ').filter(Boolean);
    this.dataset = {...data}; this.children = []; this.parentNode = null; this.fixedHeight = height; this.label = '';
  }
  append(...nodes) { for (const node of nodes) { node.remove(); node.parentNode = this; this.children.push(node); } }
  replaceChildren(...nodes) { for (const node of [...this.children]) node.remove(); this.label = ''; this.append(...nodes); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(node => node !== this); this.parentNode = null; }
  removeAttribute() {}
  get isConnected() { return this.connected === true || this.parentNode?.isConnected === true; }
  get textContent() { return this.label + this.children.map(node => node.textContent).join(''); }
  set textContent(value) { this.replaceChildren(); this.label = String(value); }
  cloneNode(deep) { const node = new Element(this.tagName, this.classNames.join(' '), this.dataset, this.fixedHeight); node.label = this.label; if (deep) node.append(...this.children.map(child => child.cloneNode(true))); return node; }
  matches(selector) {
    const attribute = selector.match(/\[data-([^\]]+)\]/)?.[1];
    const attrKey = attribute?.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    const className = selector.match(/\.([\w-]+)/)?.[1];
    const tagName = selector.match(/^[a-z]+/i)?.[0];
    return (!attribute || Object.hasOwn(this.dataset, attrKey)) && (!className || this.classNames.includes(className)) && (!tagName || tagName.toUpperCase() === this.tagName);
  }
  querySelectorAll(selector) {
    const parts = selector.split(' '), result = [];
    const visit = node => {
      for (const child of node.children) {
        if (child.matches(parts.at(-1))) {
          let ancestor = child.parentNode, index = parts.length - 2;
          while (ancestor && index >= 0) { if (ancestor.matches(parts[index])) index--; ancestor = ancestor.parentNode; }
          if (index < 0) result.push(child);
        }
        visit(child);
      }
    };
    visit(this); return result;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  getBoundingClientRect() {
    const height = this.fixedHeight || (this.classNames.includes('sheet-columns') ? Math.max(0, ...this.children.map(node => node.getBoundingClientRect().height)) : this.children.reduce((sum, node) => sum + node.getBoundingClientRect().height, 0));
    return {height, width: 730};
  }
  get scrollHeight() { return this.getBoundingClientRect().height; }
  get scrollWidth() { return 730; }
  get offsetTop() { return this.parentNode?.dataset.paperContinuation === '' ? 36 : 112; }
}
const el = (...args) => new Element(...args);
function fixture({count = 4, questionHeight = 250, answer = false, passageHeight = 0, passageIds = [], duplicate = false, layout = 'sidebar', lowInk = false} = {}) {
  const root = el(); root.connected = true;
  const source = el('div', 'nafs-pdf-source'), holder = el('div'), paper = el('article', 'nafs-paper', {paperKind: answer ? 'teacher-key' : 'student'});
  root.append(source, holder); source.append(paper);
  const sheet = el('section', 'nafs-sheet-page', {paperLayout: layout}), heading = el('header', 'sheet-heading', {}, 120), note = el('p', 'sheet-page-note', {}, 20);
  if (lowInk) sheet.dataset.paperLowInk = '';
  note.textContent = 'تدريب مستقل من منصة الترقية'; paper.append(sheet); sheet.append(heading);
  let container;
  if (answer) { const table = el('table', 'sheet-answer-table'); container = el('tbody'); table.append(container); sheet.append(table); }
  else {
    const columns = el('div', 'sheet-columns'), sidebar = el('aside', 'sheet-sidebar'), bubbles = el('table', 'sheet-bubbles'), rows = el('tbody');
    container = el('main', 'sheet-questions'); columns.append(container, sidebar); sidebar.append(bubbles); bubbles.append(rows); sheet.append(columns);
    for (let i = 1; i <= count; i++) rows.append(el('tr', '', {answerFor: `q${i}`}, 30));
  }
  let previousPassage, passageRun = '';
  for (let i = 1; i <= count; i++) {
    const passageId = passageIds[i - 1] ?? (passageHeight ? 'reading-a' : '');
    if (passageId !== previousPassage) {
      previousPassage = passageId;
      passageRun = passageId ? String(i) : '';
      if (passageId) container.append(el('section', 'sheet-passage', {passageId, passageRun}, passageHeight));
    }
    container.append(el(answer ? 'tr' : 'section', answer ? 'exam-answer' : 'sheet-question', {questionId: duplicate && i === count ? 'q1' : `q${i}`, questionNumber: String(i), passageId, passageRun}, questionHeight));
  }
  sheet.append(note);
  const pages = []; let state;
  const input = {source, pages, getState: () => state, inlineSvg: () => {}, newPage: () => {
    const page = el('section', 'nafs-pdf-page'), content = el('div', 'nafs-pdf-content'), number = el('span', 'nafs-pdf-page-number'), brand = el('header', 'nafs-pdf-topline');
    brand.append(el('img'));
    page.append(brand, content, number); holder.append(page); pages.push(page); state = {page, content, items: 0};
  }};
  return {input, source, pages};
}
const cases = [];
{
  const f=fixture({count:30,questionHeight:180});
  const pages=await paginateSheetPages(f.input);
  assert.deepEqual(pages.map(page=>page.querySelectorAll('.sheet-question').length),[4,5,5,5,5,5,1]);
  assert.deepEqual(pages.flatMap(page=>page.querySelectorAll('.sheet-bubbles tbody [data-answer-for]').map(row=>row.dataset.answerFor)),Array.from({length:30},(_,i)=>'q'+(i+1)));
  assert.deepEqual(pages.map(page=>page.querySelectorAll('.sheet-heading').length),[1,0,0,0,0,0,0]);
  assert.deepEqual(pages.map(page=>page.querySelector('.nafs-pdf-topline').children.length),[1,0,0,0,0,0,0]);
  cases.push('thirty-item-run-uses-reclaimed-header-space-with-ordered-answer-rows');
}
{
  const f = fixture(); const pages = await paginateSheetPages(f.input);
  assert.equal(pages.length, 2);
  assert.deepEqual(pages.map(page => page.querySelectorAll('.sheet-question').map(q => q.dataset.questionId)), [['q1', 'q2', 'q3'], ['q4']]);
  assert.deepEqual(pages.map(page => page.querySelectorAll('.sheet-bubbles tbody [data-answer-for]').map(q => q.dataset.answerFor)), [['q1', 'q2', 'q3'], ['q4']]);
  assert.equal(pages[1].querySelector('.sheet-page-note'), null);
  assert.equal(pages[1].querySelector('.nafs-pdf-page-number').textContent, 'صفحة ٢ من ٢');
  assert.equal(f.source.isConnected, false);
  cases.push('measured-overflow-preserves-order-and-matching-bubbles');
}
{
  for (const answer of [false, true]) {
    const regular = await paginateSheetPages(fixture({count: 8, answer}).input);
    const economy = await paginateSheetPages(fixture({count: 8, answer, lowInk: true}).input);
    const questions = page => page.querySelectorAll(answer ? '.exam-answer' : '.sheet-question').map(node => node.dataset.questionId);
    assert.deepEqual(economy.map(questions), regular.map(questions));
    assert.ok(regular.every(page => page.dataset.paperLowInk === undefined));
    assert.ok(economy.every(page => page.dataset.paperLowInk === '' && page.dataset.paperLayout === 'sidebar'));
    assert.equal(await applySheetMonochrome({getContext: () => {throw Error('decorative ink mode must preserve stimulus colors');}}, economy[0]), false);
  }
  cases.push('optional-low-ink-applies-to-every-physical-page-without-changing-layout-or-stimulus-colors');
}
{
  const f = fixture({count: 3, passageHeight: 300}); const pages = await paginateSheetPages(f.input);
  assert.equal(pages.length, 2); assert.deepEqual(pages.map(p => p.querySelectorAll('.sheet-passage').length), [1, 1]);
  cases.push('reading-passage-repeats-with-remaining-questions');
}
{
  const f = fixture({count: 3, questionHeight: 340, passageHeight: 80, passageIds: ['a', 'b', 'a']});
  const pages = await paginateSheetPages(f.input);
  assert.deepEqual(pages.map(page=>page.querySelectorAll('.sheet-question').map(node=>node.dataset.questionId)), [['q1'], ['q2', 'q3']]);
  assert.deepEqual(pages.map(page=>page.querySelectorAll('.sheet-passage').map(node=>node.dataset.passageRun)), [['1'], ['2','3']]);
  cases.push('different-passage-runs-share-a-page-and-repeated-ids-keep-their-own-intro');
}
{
  const f = fixture({count: 12, questionHeight: 100, answer: true}); const pages = await paginateSheetPages(f.input);
  assert.deepEqual(pages.map(p => p.querySelectorAll('.exam-answer').length), [8, 4]);
  assert.equal(pages.flatMap(p => p.querySelectorAll('.sheet-bubbles')).length, 0);
  cases.push('teacher-answer-table-splits-without-student-bubbles');
}
await assert.rejects(() => paginateSheetPages(fixture({count: 1, questionHeight: 1000}).input), /أطول من مساحة صفحة/);
cases.push('oversized-single-question-rejected-without-cropping');
await assert.rejects(() => paginateSheetPages(fixture({duplicate: true}).input), /مكررة/);
cases.push('duplicate-question-ids-rejected');
{
  const source = el(); source.connected = true;
  assert.equal(await paginateSheetPages({source}), null);
  cases.push('ordinary-reports-use-legacy-paginator');
}
{
  const pages = await paginateSheetPages(fixture({layout: 'mono'}).input);
  assert.ok(pages.every(page => page.dataset.paperLayout === 'mono'));
  const samples = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 127, 0, 0, 255, 0, 255, 255, 255, 255, 0, 0, 0, 255]);
  const writes = [], reads = [];
  const canvas = {width: 5, height: 260, getContext: () => ({
    getImageData: (x, y, width, height) => { reads.push({x, y, width, height}); return {data: samples.slice()}; },
    putImageData: (image, x, y) => writes.push({data: [...image.data], x, y}),
  })};
  assert.equal(await applySheetMonochrome(canvas, pages[0]), true);
  assert.deepEqual(reads.map(read => read.height), [128, 128, 4]);
  assert.deepEqual(writes[0].data, [77, 77, 77, 255, 149, 149, 149, 127, 29, 29, 29, 0, 255, 255, 255, 255, 0, 0, 0, 255]);
  assert.equal(await applySheetMonochrome({getContext: () => {throw Error('unexpected conversion');}}, {dataset: {paperLayout: 'classic'}}), false);
  cases.push('monochrome-entire-page-raster-in-bounded-strips-preserves-alpha');
}
{
  // Virtual CPU time makes yielding deterministic. Both paths execute the
  // exported converter, with full strip buffers and exact pixel comparisons.
  async function convert({millisecondsPerRead=0,cancelOnYield=false}={}) {
    const width=5,height=2305,sample=[255,0,0,255,0,255,0,127,0,0,255,0,255,255,255,255,0,0,0,255];
    const source=new Uint8ClampedArray(width*height*4),output=new Uint8ClampedArray(source.length);
    for(let row=0;row<height;row++)source.set(sample,row*width*4);
    let time=0,yields=0,current=true;const sizes=[];
    const runtime=vm.createContext({performance:{now(){const value=time;time+=millisecondsPerRead;return value;}},setTimeout(fn){yields++;if(cancelOnYield)current=false;fn();}});
    vm.runInContext(applySheetMonochrome.toString(),runtime);
    const canvas={width,height,getContext:()=>({
      getImageData(x,y,w,rows){assert.equal(x,0);assert.equal(w,width);sizes.push(rows);return {data:source.slice(y*width*4,(y+rows)*width*4)};},
      putImageData(pixels,x,y){assert.equal(x,0);output.set(pixels.data,y*width*4);},
    })};
    const operation=runtime.applySheetMonochrome(canvas,{dataset:{paperLayout:'mono'}},()=>current);
    if(cancelOnYield)await assert.rejects(operation,/تغيّر المستند/);else assert.equal(await operation,true);
    return {output,yields,sizes};
  }
  const fast=await convert(),budgeted=await convert({millisecondsPerRead:1});
  assert.equal(fast.sizes.length,19);assert.equal(fast.yields,0,'fast strips should not incur throttled timers');
  assert.equal(budgeted.yields,2,'19 strips should share their elapsed CPU budget');
  assert.deepEqual(budgeted.output,fast.output);
  assert.deepEqual([...fast.output.slice(0,20)],[77,77,77,255,149,149,149,127,29,29,29,0,255,255,255,255,0,0,0,255]);
  assert([...fast.sizes,...budgeted.sizes].every(rows=>rows<=128));assert.equal(fast.sizes.at(-1),1);
  const cancelled=await convert({millisecondsPerRead:9,cancelOnYield:true});assert.equal(cancelled.yields,1);assert.equal(cancelled.sizes.length,1,'cancel before processing another strip');
  cases.push('monochrome-coalesces-19-strips-into-0-or-2-timers-with-identical-pixels-and-cancellation');
}
const report = {passed: true, cases, geometry: 'controlled DOM fixture; actual browser layout still required'};
const output = process.argv[2];
if (output) await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
