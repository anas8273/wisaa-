// Decorative vector art served by the Worker from the same origin so it
// passes strict `img-src 'self'` policies (no data: URIs needed).
export const nafsArtSvg = {
  // Curved top edge that blends page canvas into the dark footer.
  '/art/wave-top.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 56" preserveAspectRatio="none"><path fill="#0a4b44" d="M0 56V30c120-22 240-30 360-18s240 34 360 30 240-34 360-38 240 12 360 22v30Z"/><path fill="#3fb6c6" fill-opacity=".35" d="M0 30c120-22 240-30 360-18s240 34 360 30 240-34 360-38 240 12 360 22v4c-120-10-240-26-360-22S840 46 720 46 480 22 360 12 120 10 0 34Z"/></svg>',
  // Eight-point Islamic star lattice, drawn as thin white strokes.
  '/art/pattern.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke="#fff" stroke-width="1.2"><path d="M60 14 72 48 106 60 72 72 60 106 48 72 14 60 48 48Z"/><path d="M27.5 27.5 60 41l32.5-13.5L79 60l13.5 32.5L60 79 27.5 92.5 41 60Z"/><circle cx="60" cy="60" r="9"/><path d="M0 0l14 14M120 0l-14 14M0 120l14-14M120 120l-14-14"/></svg>',
  // Soft blob used behind the hero characters.
  '/art/blob.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3fb6c6" stop-opacity=".35"/><stop offset=".55" stop-color="#3fbf86" stop-opacity=".22"/><stop offset="1" stop-color="#f4a62a" stop-opacity=".28"/></linearGradient></defs><path fill="url(#g)" d="M455 92c62 48 108 128 101 206-7 79-67 156-142 205-76 49-167 71-241 39S41 422 33 335 64 156 128 102 249 30 326 34s67 10 129 58Z"/></svg>',
};
