// The ministry header and logo are opt-in. Nafes is an independent practice
// platform, so papers and reports carry them only when the teacher asks for
// them. One browser preference covers the paper, both reports and PDF export.
export const OFFICIAL_HEADER_KEY = 'nafs-official-header-v1';

// Evaluated in the browser each time a document is rendered.
const enabled = "(()=>{try{return localStorage.getItem('" + OFFICIAL_HEADER_KEY + "')==='1';}catch{return false;}})()";

function once(code, before, after, label) {
  if (code.split(before).length !== 2) throw Error('official_header_boundary_changed: ' + label);
  return code.replace(before, () => after);
}

const kingdom = '<b>المملكة العربية السعودية</b><span>وزارة التعليم</span>';
// Inside a single-quoted markup string: close it, branch, reopen it.
const quoted = markup => "'+(" + enabled + "?'" + markup + "':'')+'";
// Inside a template literal.
const templated = markup => '${' + enabled + "?'" + markup + "':''}";

const patches = {
  // Student paper, answer key and their PDF pages.
  '/easy-export.js': code => {
    const logo = '<img src="/education-logo.png" width="104" height="64" alt="وزارة التعليم">';
    code = once(code, '<div class="nafs-pdf-gov">' + kingdom + '</div>', '<div class="nafs-pdf-gov">' + quoted(kingdom) + '</div>', 'paper kingdom');
    return once(code, '<div class="nafs-pdf-moe">' + logo + '</div>', '<div class="nafs-pdf-moe">' + quoted(logo) + '</div>', 'paper logo');
  },
  // PDF pages of classroom reports.
  '/classroom-export.js': code => {
    const logo = '<img src="/education-logo.png" alt="وزارة التعليم">';
    return once(code, '<div class="nafs-pdf-moe">' + logo + '</div>', '<div class="nafs-pdf-moe">' + quoted(logo) + '</div>', 'report export logo');
  },
  // Assignment report. The school name stays in both modes.
  '/classroom-report.js': code => {
    const logo = '<img src="/education-logo.png" alt="وزارة التعليم">';
    code = once(code, '<div class="summary-school">' + kingdom, '<div class="summary-school">' + templated(kingdom), 'report kingdom');
    return once(code, '<div class="summary-moe">' + logo + '</div>', '<div class="summary-moe">' + templated(logo) + '</div>', 'report logo');
  },
  // Period report.
  '/classroom-overview.js': code => {
    const logo = '<img src="/education-logo.png" alt="وزارة التعليم">';
    code = once(code, '<header class="operations-identity"><div>' + kingdom, '<header class="operations-identity"><div>' + templated(kingdom), 'overview kingdom');
    return once(code, '<div class="operations-moe">' + logo + '</div>', '<div class="operations-moe">' + templated(logo) + '</div>', 'overview logo');
  },
  // Report screen: the switch itself. Re-rendering reuses the layout handler.
  '/classroom.js': code => {
    code = once(code, '<p class="report-font-note no-print">',
      '<label class="report-official-toggle no-print"><input type="checkbox" id="officialHeaderToggle" ${' + enabled + "?'checked':''}> إظهار ترويسة وشعار وزارة التعليم في التقرير</label><p class=\"report-font-note no-print\"${" + enabled + "?'':' hidden'}>", 'report toggle');
    return once(code, 'bindReport();document.querySelector(\'#assignmentQr\').onclick=',
      "bindReport();document.querySelector('#officialHeaderToggle').onchange=event=>{try{localStorage.setItem('" + OFFICIAL_HEADER_KEY + "',event.target.checked?'1':'0');}catch{}try{window.NafsExport?.clear?.();}catch{}const note=document.querySelector('.report-font-note');if(note)note.hidden=!event.target.checked;document.querySelector('#reportLayout').dispatchEvent(new Event('change'));};document.querySelector('#assignmentQr').onclick=", 'report toggle handler');
  },
};

// The pages load these names; the classroom-* files are the same sources kept
// in the static snapshot under their older names.
patches['/easy-report.js'] = patches['/classroom-report.js'];
patches['/easy-overview-v3.js'] = patches['/classroom-overview.js'];

export const officialHeaderPaths = Object.freeze(Object.keys(patches));
export function patchOfficialHeader(path, code) {
  return patches[path] ? patches[path](code) : code;
}
