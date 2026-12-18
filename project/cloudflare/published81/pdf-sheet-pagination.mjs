// Inserted into the verified export asset. The legacy paginator remains the
// fallback for reports; authored worksheets keep their questions and answer
// rows together, using measured A4 geometry instead of estimated text length.
export async function paginateSheetPages({source, pages, newPage, getState, doc, inlineSvg, maxHeight = 955}) {
  const paper = source.querySelector('.nafs-paper');
  const originals = paper ? Array.from(paper.children).filter(node => node.matches('.nafs-sheet-page')) : [];
  if (!originals.length) return null;
  const teacherKey = paper.dataset.paperKind === 'teacher-key';
  const selector = teacherKey ? '.sheet-answer-table tbody .exam-answer' : '.sheet-question';
  const expectedIds = originals.flatMap(sheet => Array.from(sheet.querySelectorAll(selector), node => node.dataset.questionId));
  if (!expectedIds.length || expectedIds.some(id => !id) || new Set(expectedIds).size !== expectedIds.length) {
    throw Error('تحتوي الورقة على أرقام أسئلة مكررة أو غير مكتملة. أعد تجهيز التدريب.');
  }
  const started = Date.now();
  const yieldLayout = async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (!source.isConnected) throw Error('تغيّرت الورقة أثناء تجهيز الصفحات. أعد فتح المعاينة.');
    if (Date.now() - started > 20000) throw Error('استغرق توزيع الورقة وقتًا طويلًا. جرّب عددًا أقل من الأسئلة.');
  };
  function synchronize(sheet, ids) {
    const keep = new Set(ids);
    for (const node of sheet.querySelectorAll(selector)) if (!keep.has(node.dataset.questionId)) node.remove();
    for (const row of sheet.querySelectorAll('.sheet-bubbles tbody [data-answer-for]')) if (!keep.has(row.dataset.answerFor)) row.remove();
    const cards = Array.from(sheet.querySelectorAll(selector));
    const passages = new Set(cards.map(node => node.dataset.passageRun).filter(Boolean));
    for (const passage of sheet.querySelectorAll('.sheet-passage[data-passage-run]')) {
      if (!passages.has(passage.dataset.passageRun)) passage.remove();
    }
    sheet.dataset.questionNumbers = cards.map(node => node.dataset.questionNumber).join(',');
  }
  function fits(content, availableHeight) {
    const rectangle = content.getBoundingClientRect();
    return Math.max(Math.ceil(rectangle.height), content.scrollHeight) <= availableHeight
      && content.scrollWidth <= 731;
  }
  for (const original of originals) {
    const queue = Array.from(original.querySelectorAll(selector), node => node.dataset.questionId);
    if (!queue.length) throw Error('توجد صفحة فارغة ضمن الورقة. أعد تجهيز التدريب.');
    while (queue.length) {
      if (pages.length >= 120) throw Error('الورقة طويلة جدًا. اختر عددًا أقل من الأسئلة.');
      newPage();
      const state = getState();
      const wrapper = paper.cloneNode(false);
      const sheet = original.cloneNode(true);
      // The chosen design applies to the whole physical page, including the
      // shared header, footer and images outside the worksheet wrapper.
      state.page.dataset.paperLayout = original.dataset.paperLayout;
      if (original.dataset.paperLowInk === '') state.page.dataset.paperLowInk = '';
      let availableHeight = maxHeight;
      if (pages.length === 1) {
        // The paper supplies the document title below the brand strip.
        state.page.querySelector('.nafs-pdf-doclabel span')?.remove();
      } else {
        const top = state.content.offsetTop;
        state.page.dataset.paperContinuation = '';
        state.page.querySelector('.nafs-pdf-topline')?.replaceChildren();
        availableHeight += top - state.content.offsetTop;
        for (const detail of ['.sheet-heading', '.sheet-identity', '.sheet-instructions', '.sheet-page-note']) {
          sheet.querySelector(detail)?.remove();
        }
      }
      wrapper.removeAttribute('id');
      sheet.removeAttribute('id');
      const accepted = queue.slice();
      synchronize(sheet, accepted);
      wrapper.append(sheet);
      state.content.append(wrapper);
      await yieldLayout();
      while (!fits(state.content, availableHeight)) {
        if (accepted.length <= 1) {
          const number = sheet.querySelector(selector)?.dataset.questionNumber || '';
          throw Error('السؤال ' + number + ' أو نصّه أطول من مساحة صفحة A4 بهذا التنسيق. اختر «واضح ومريح» أو قلّل حجم بيانات الترويسة.');
        }
        accepted.pop();
        synchronize(sheet, accepted);
        await yieldLayout();
      }
      state.items = accepted.length;
      queue.splice(0, accepted.length);
    }
  }
  const actualIds = pages.flatMap(page => Array.from(page.querySelectorAll(selector), node => node.dataset.questionId));
  if (actualIds.length !== expectedIds.length || actualIds.some((id, i) => id !== expectedIds[i])) {
    throw Error('تغيّر ترتيب الأسئلة أثناء توزيع الورقة. أعد المحاولة.');
  }
  const number = value => Number(value).toLocaleString('ar-SA-u-nu-arab');
  for (const [index, page] of pages.entries()) {
    const sheet = page.querySelector('.nafs-sheet-page');
    sheet.dataset.sheetPage = String(index + 1);
    page.querySelector('.nafs-pdf-page-number').textContent = 'صفحة ' + number(index + 1) + ' من ' + number(pages.length);
    if (!teacherKey && sheet.dataset.paperLayout === 'sidebar') {
      const questions = Array.from(sheet.querySelectorAll('.sheet-question'), node => node.dataset.questionId);
      const answers = Array.from(sheet.querySelectorAll('.sheet-bubbles tbody [data-answer-for]'), node => node.dataset.answerFor);
      if (questions.length !== answers.length || questions.some((id, i) => id !== answers[i])) {
        throw Error('لم تتطابق ورقة التظليل مع أسئلة الصفحة. أعد المحاولة.');
      }
    }
    inlineSvg(doc, page);
    await yieldLayout();
  }
  source.remove();
  return pages;
}

// html2canvas's computed renderer does not reliably reproduce CSS filters.
// Convert the shared raster itself so preview, print and downloaded PDF all
// contain identical grayscale bytes, including logos and embedded diagrams.
// Process 128 rows at a time instead of retaining another full-page buffer.
export async function applySheetMonochrome(canvas, page, current = () => true) {
  if (page?.dataset?.paperLayout !== 'mono') return false;
  const width = canvas.width, height = canvas.height;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 8192 || height > 16384) {
    throw Error('تعذّر تجهيز مقاس النسخة بالأبيض والأسود. أعد المحاولة.');
  }
  const context = canvas.getContext('2d');
  if (!context) throw Error('تعذّر تجهيز النسخة بالأبيض والأسود. أعد المحاولة.');
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  let deadline = now() + 8;
  for (let top = 0; top < height; top += 128) {
    if (!current()) throw Error('تغيّر المستند؛ أعد فتح المعاينة.');
    const rows = Math.min(128, height - top);
    const pixels = context.getImageData(0, top, width, rows);
    const values = pixels.data;
    for (let offset = 0; offset < values.length; offset += 4) {
      const luminance = (77 * values[offset] + 150 * values[offset + 1] + 29 * values[offset + 2] + 128) >> 8;
      values[offset] = values[offset + 1] = values[offset + 2] = luminance;
    }
    context.putImageData(pixels, 0, top);
    // A timer for every strip can cost seconds in a background/throttled tab.
    // Keep the pixel buffer bounded, but yield only after an actual CPU budget
    // and only when another strip remains. The next strip rechecks cancellation.
    if (top + rows < height && now() >= deadline) {
      await new Promise(resolve => setTimeout(resolve, 0));
      deadline = now() + 8;
    }
  }
  return true;
}
