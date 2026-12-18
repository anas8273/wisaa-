/* One print-only identity layer, shared by every HTML export route. */
(() => {
  'use strict';
  const base = new URL('.', document.currentScript?.src || location.href);
  const logo = new URL('brand/upgrade-original.png', base).href;
  const stylesheet = new URL('print-brand.css?v=17', base).href;
  const contacts = [
    { number: '053 323 4429', href: 'https://wa.me/966533234429' },
    { number: '054 759 7535', href: 'https://wa.me/966547597535' },
  ];
  const pending = new WeakMap();

  function numberLinks(doc, parent) {
    for (const contact of contacts) {
      const link = doc.createElement('a');
      link.className = 'nafs-print-brand-number';
      link.href = contact.href;
      link.textContent = contact.number;
      link.dir = 'ltr';
      link.tabIndex = -1;
      link.rel = 'noopener noreferrer';
      parent.append(link);
    }
  }

  function install(doc = document) {
    let style = doc.querySelector('link[data-print-brand-style]');
    if (!style) {
      style = doc.createElement('link');
      style.rel = 'stylesheet';
      style.href = stylesheet;
      style.dataset.printBrandStyle = '';
      doc.head.append(style);
    }
    let layer = doc.querySelector('.nafs-print-brand');
    if (!layer) {
      layer = doc.createElement('div');
      layer.className = 'nafs-print-brand';
      layer.dataset.printBrandMode = 'numbers';
      // Resource sheets already occupy all of A4. Their repeated contacts are
      // sufficient; a negative-margin contact strip would fall outside paper.
      const fullBleed = Boolean(doc.querySelector('.sheet, .cover'));
      layer.dataset.printBrandPage = fullBleed ? 'full-bleed' : 'inset';
      layer.setAttribute('aria-hidden', 'true');
      // Inline hiding prevents a flash in ordinary previews if CSS is delayed.
      layer.style.display = 'none';
      for (let i = 0; i < 12; i++) {
        const tile = doc.createElement('div');
        tile.className = 'nafs-print-brand-tile';
        tile.style.setProperty('--brand-x', (i % 2 ? 75 : 25) + '%');
        tile.style.setProperty('--brand-y', ((Math.floor(i / 2) + .5) / 6 * 100) + '%');
        const img = doc.createElement('img');
        img.src = logo;
        img.alt = 'منصة الترقية الإلكترونية';
        img.width = 1790;
        img.height = 878;
        img.loading = 'eager';
        tile.append(img);
        numberLinks(doc, tile);
        layer.append(tile);
      }
      if (!fullBleed) {
        const footer = doc.createElement('div');
        footer.className = 'nafs-print-brand-contact';
        const img = doc.createElement('img');
        img.src = logo;
        img.alt = 'منصة الترقية الإلكترونية';
        img.width = 1790;
        img.height = 878;
        footer.append(img);
        numberLinks(doc, footer);
        layer.append(footer);
      }
      doc.body.prepend(layer);
    }
    return { layer, style };
  }

  function ready(doc = document) {
    if (pending.has(doc)) return pending.get(doc);
    const { layer, style } = install(doc);
    const cleanups = [];
    let timer;
    const styles = [...doc.querySelectorAll('link[rel="stylesheet"]')];
    if (!styles.includes(style)) styles.push(style);
    const waitForStyles = styles.map(link => link.sheet ? Promise.resolve() : new Promise((resolve, reject) => {
      const cleanup = () => { link.removeEventListener('load', loaded); link.removeEventListener('error', failed); };
      const loaded = () => { cleanup(); resolve(); };
      const failed = () => { cleanup(); if (link === style) link.remove(); reject(Error('Print stylesheet unavailable')); };
      cleanups.push(cleanup);
      link.addEventListener('load', loaded, { once: true });
      link.addEventListener('error', failed, { once: true });
    }));
    // Every print entry point waits for this task. Include educational images,
    // the page styles and fonts so a stalled resource can never leave its print
    // button waiting indefinitely. No partially prepared page is announced ready.
    // The main page also contains an unused PDF preview image and closed
    // dialogs. Only the current worksheet is part of its print scope. Popup
    // documents are purpose-built exports, so every image there is required.
    const images = doc === document
      ? [...layer.querySelectorAll('img'), ...doc.querySelectorAll('#activitySheet img')]
      : Array.from(doc.images);
    const assets = Promise.all([...waitForStyles, ...images.map(image => image.decode())])
      .then(() => doc.fonts?.ready);
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Print preparation timed out')), 30000); });
    const task = Promise.race([assets, deadline])
      .then(() => { doc.documentElement.dataset.printBrandState = 'ready'; })
      .catch(error => {
        pending.delete(doc);
        doc.documentElement.dataset.printBrandState = 'unavailable';
        // A failed image must be requested again on the next deliberate retry.
        layer.remove();
        throw error;
      }).finally(() => {
        clearTimeout(timer); cleanups.forEach(cleanup => cleanup());
        // Coalesce only in-flight preparation. A later worksheet must have
        // its own images checked, even after the initial identity preload.
        if (pending.get(doc) === task) pending.delete(doc);
      });
    pending.set(doc, task);
    return task;
  }

  window.NafsPrintBrand = Object.freeze({ install, ready });
  // Preload before native Ctrl+P. App print controls also await ready().
  ready().catch(() => {});
})();
