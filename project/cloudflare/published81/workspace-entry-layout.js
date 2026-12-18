// Run as soon as the native card or the classroom body exists, before their longer modules load.
const entryCard = document.getElementById('card-review');
if (entryCard && (location.hash === '#card-review' || new URLSearchParams(location.search).get('mode') === 'card')) {
  entryCard.open = true;
  entryCard.dataset.entryOpened = 'true';
}
if (/^\/classroom(?:\.html)?$/.test(location.pathname) && /^#(?:student|join\/|report\/)/.test(location.hash)) {
  document.body.classList.add('nu-student-view');
}
