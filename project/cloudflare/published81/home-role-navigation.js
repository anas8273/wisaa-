const homeRoleLinks = [
  ['#improvement', 'تدرّب على مهارة'],
  ['/classroom', 'لوحة المعلم'],
  ['/easy-school', 'ملف نافس والمدرسة'],
  ['#coach', 'المساعد الذكي'],
  ['/suggestions', 'اقتراحات التطوير'],
];

const roleNavigation = homeRoleLinks.map(([href, label]) => `<a href="${href}">${label}</a>`).join('');

export function attachHomeRoleNavigation(page) {
  page.on('#easy-home .nafs-intro', {
    element(intro) {
      intro.setInnerContent('تدرّب على مهارة، أو جهّز اختبارًا للحل والطباعة.');
      intro.after(`<nav class="review-home-paths" aria-label="مسارات نافس">${roleNavigation}</nav>`, { html: true });
    },
  });
}
