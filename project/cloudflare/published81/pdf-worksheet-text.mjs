// Both functions are included verbatim in the browser's local PDF exporter.
export function worksheetTextLines(pageElement) {
  const doc = pageElement.ownerDocument;
  const win = doc.defaultView;
  const pageBox = pageElement.getBoundingClientRect();
  const range = doc.createRange();
  const walker = doc.createTreeWalker(pageElement, win.NodeFilter.SHOW_TEXT);
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ar', {granularity: 'grapheme'}) : null;
  const parents = new WeakMap();
  const lastLine = new Map();
  const lines = [];

  function parentLayout(element) {
    if (parents.has(element)) return parents.get(element);
    const parent = element === pageElement ? null : parentLayout(element.parentElement);
    const style = win.getComputedStyle(element);
    const hidden = parent?.hidden || element.matches('script,style,title,desc,[hidden],[aria-hidden="true"],.sr-only,.visually-hidden')
      || style.display === 'none' || Number(style.opacity) === 0
      || (style.clip !== 'auto' && style.clip !== '') || /inset\(50%/.test(style.clipPath);
    const clip = {...(parent?.clip || {left: pageBox.left, right: pageBox.right, top: pageBox.top, bottom: pageBox.bottom})};
    if (!hidden && (style.overflowX !== 'visible' || style.overflowY !== 'visible')) {
      const box = element.getBoundingClientRect();
      if (style.overflowX !== 'visible') {clip.left = Math.max(clip.left, box.left); clip.right = Math.min(clip.right, box.right);}
      if (style.overflowY !== 'visible') {clip.top = Math.max(clip.top, box.top); clip.bottom = Math.min(clip.bottom, box.bottom);}
    }
    const inline = style.display === 'inline' || style.display === 'contents';
    const layout = {hidden, clip, style, block: inline && parent ? parent.block : element};
    parents.set(element, layout);
    return layout;
  }

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const {hidden, clip, style, block} = parentLayout(node.parentElement);
    const transparent = /^rgba\([^)]*,\s*0(?:\.0*)?\)$|\/\s*0(?:\.0*)?\)$/.test(style.color);
    if (hidden || style.visibility !== 'visible' || transparent) continue;
    const chars = segmenter ? Array.from(segmenter.segment(node.data), part => part.segment) : Array.from(node.data);
    let offset = 0;
    for (const part of chars) {
      range.setStart(node, offset);
      offset += part.length;
      range.setEnd(node, offset);
      const box = range.getBoundingClientRect();
      if (!box.width || !box.height || box.right <= clip.left || box.left >= clip.right || box.bottom <= clip.top || box.top >= clip.bottom) continue;
      const text = /^\s+$/u.test(part) ? ' ' : part;
      const middle = (box.top + box.bottom) / 2;
      let line = lastLine.get(block);
      if (!line || Math.abs(line.middle - middle) > Math.min(line.height, box.height) * .4) {
        line = {middle, height: box.height, chars: [], rtl: style.direction === 'rtl'};
        lastLine.set(block, line);
        lines.push(line);
      }
      line.chars.push({text, left: Math.max(box.left, clip.left), right: Math.min(box.right, clip.right), top: box.top, bottom: box.bottom});
    }
  }

  return lines.flatMap(line => {
    const actual = line.chars.map(char => char.text).join('').trim();
    if (!actual) return [];
    // ActualText retains the source reading order. The glyph positions and
    // their Unicode map follow the browser's bidi layout, including numbers.
    const visual = line.chars.map((char, index) => ({...char, index})).sort((a, b) =>
      a.left - b.left || a.right - b.right || (line.rtl ? b.index - a.index : a.index - b.index));
    while (visual[0]?.text === ' ') visual.shift();
    while (visual.at(-1)?.text === ' ') visual.pop();
    return [{actual, visual, top: Math.min(...visual.map(c => c.top)), bottom: Math.max(...visual.map(c => c.bottom))}];
  });
}

export function addWorksheetTextLayer(pdf, page, pageElement) {
  if (!pageElement.querySelector?.('.nafs-paper')) return;
  const lines = worksheetTextLines(pageElement);
  if (!lines.length) throw Error('تعذّر استخراج نص الورقة من الصفحات المعروضة. أعد تجهيز الورقة.');
  const {PDFHexString, PDFName, PDFOperator, beginText, endText, setFontAndSize, setTextMatrix, setTextRenderingMode, showText} = PDFLib;
  const context = pdf.context;
  const origin = pageElement.getBoundingClientRect();
  const horizontal = page.getWidth() / origin.width;
  const vertical = page.getHeight() / origin.height;
  const hex = n => n.toString(16).padStart(2, '0');
  const utf16 = text => text.split('').map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  const outlines = new Map();
  pdf.setLanguage('ar');

  // Keep a line of contiguous, correctly positioned glyphs in a single text
  // run. Individual positioning instructions cause readers to split joined
  // Arabic letters before applying the Unicode bidirectional algorithm.
  const batches = [];
  let batch;
  for (const line of lines) {
    line.size = (line.bottom - line.top) * vertical;
    line.glyphs = line.visual.map((char, i) => {
      const right = line.visual[i + 1]?.left ?? char.right;
      const advance = Math.round((right - char.left) * horizontal * 1000 / line.size);
      return {text: char.text, advance, key: advance + ':' + char.text};
    });
    const keys = new Set(line.glyphs.map(glyph => glyph.key));
    const missing = batch ? [...keys].filter(key => !batch.codes.has(key)).length : keys.size;
    if (!batch || batch.codes.size + missing > 254) {
      batch = {codes: new Map(), glyphs: []};
      batches.push(batch);
    }
    for (const glyph of line.glyphs) {
      if (!batch.codes.has(glyph.key) && batch.codes.size === 254) {
        batch = {codes: new Map(), glyphs: []};
        batches.push(batch);
      }
      if (!batch.codes.has(glyph.key)) {
        batch.glyphs.push(glyph);
        batch.codes.set(glyph.key, hex(batch.glyphs.length));
      }
      glyph.batch = batch;
    }
  }

  for (const font of batches) {
    const procs = {}, differences = [1];
    const cmap = ['/CIDInit /ProcSet findresource begin', '12 dict begin', 'begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /NafesWorksheetText def', '/CMapType 2 def',
      '1 begincodespacerange', '<00> <FF>', 'endcodespacerange'];
    for (let start = 0; start < font.glyphs.length; start += 100) {
      const entries = font.glyphs.slice(start, start + 100);
      cmap.push(entries.length + ' beginbfchar');
      entries.forEach(({text, advance}, i) => {
        const code = start + i + 1;
        // A bounded glyph also gives a single answer letter or row number a
        // selectable area in PDFium. The glyph program paints no marks.
        if (!outlines.has(advance)) outlines.set(advance, context.register(context.flateStream(advance + ' 0 0 -200 ' + Math.max(1, advance) + ' 800 d1')));
        procs['g' + code] = outlines.get(advance);
        differences.push('g' + code);
        cmap.push('<' + hex(code) + '> <' + utf16(text) + '>');
      });
      cmap.push('endbfchar');
    }
    cmap.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
    const source = context.register(context.obj({Type: 'Font', Subtype: 'Type3', Name: 'NafesWorksheetText',
      FontBBox: [0, -200, 1000, 800], FontMatrix: [.001, 0, 0, .001, 0, 0], CharProcs: procs, Resources: {},
      FirstChar: 1, LastChar: font.glyphs.length, Widths: font.glyphs.map(g => g.advance),
      Encoding: {Type: 'Encoding', Differences: differences}, ToUnicode: context.register(context.flateStream(cmap.join('\n')))}));
    font.resource = page.node.newFontDictionary('NafesText', source);
  }

  for (const {actual, visual, glyphs, size, bottom} of lines) {
    const baseline = page.getHeight() - (bottom - origin.top) * vertical + size * .2;
    page.pushOperators(PDFOperator.of('BDC', [PDFName.of('Span'), context.obj({ActualText: PDFHexString.fromText(actual)})]),
      beginText(), setTextRenderingMode(3), setTextMatrix(1, 0, 0, 1, (visual[0].left - origin.left) * horizontal, baseline));
    for (let start = 0; start < glyphs.length;) {
      const font = glyphs[start].batch;
      let encoded = '';
      do { encoded += font.codes.get(glyphs[start++].key); } while (start < glyphs.length && glyphs[start].batch === font);
      page.pushOperators(setFontAndSize(font.resource, size), showText(PDFHexString.of(encoded)));
    }
    page.pushOperators(endText(), PDFOperator.of('EMC'));
  }
}
