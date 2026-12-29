// Shared by the browser archive and the document serializers. ECC M, versions 1–9 (up to 180 UTF-8 bytes).
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

// QR Version tables for Error Correction Level M (1..9, supports up to 180 UTF-8 bytes)
// [version, size, totalDataBytes, ecPerBlock, numBlocks, alignmentCenters]
const QR_VERSIONS_M = [
  [1, 21, 16, 10, 1, []],
  [2, 25, 28, 16, 1, [6, 18]],
  [3, 29, 44, 26, 1, [6, 22]],
  [4, 33, 64, 18, 2, [6, 26]],
  [5, 37, 86, 24, 2, [6, 30]],
  [6, 41, 108, 16, 4, [6, 34]],
  [7, 45, 124, 18, 4, [6, 22, 38]],
  [8, 49, 154, 22, 4, [6, 24, 42]],
  [9, 53, 182, 22, 5, [6, 26, 46]],
];

// Format info 15-bit strings for ECC Level M (00) + mask 0..7 (ISO/IEC 18004 Annex C)
const QR_FORMAT_M = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0];

export function encodeQrMatrix(text) {
  // Reject the complete destination before producing *any* output. A byte
  // prefix can be a valid, scannable, but entirely different URL.
  const payload = new TextEncoder().encode(String(text ?? ''));
  const spec = QR_VERSIONS_M.find(v => payload.length + 2 <= v[2]);
  if (!spec || !payload.length) throw new RangeError('QR payload must contain 1–180 UTF-8 bytes');
  const [ver, size, totalData, ecPerBlock, numBlocks, alignCenters] = spec;

  // Build bit stream: Byte mode (0100) + 8-bit length + bytes + terminator + pad bytes
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataBytes = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let k = 0; k < 8; k++) v = (v << 1) | bits[i * 8 + k];
    dataBytes[i] = v;
  }
  let padIdx = bits.length / 8;
  let padToggle = 0;
  while (padIdx < totalData) {
    dataBytes[padIdx++] = padToggle++ % 2 === 0 ? 0xEC : 0x11;
  }

  // Split into RS blocks (handles equal & 2-group unequal sizes for Versions 1..9 ECC-M)
  const shortLen = Math.floor(totalData / numBlocks);
  const shortBlocks = numBlocks - (totalData % numBlocks);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0, off = 0; b < numBlocks; b++) {
    const len = shortLen + (b >= shortBlocks ? 1 : 0);
    const blk = dataBytes.subarray(off, off += len);
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, ecPerBlock));
  }

  // Interleave codewords
  const codewords = [];
  for (let i = 0; i <= shortLen; i++) for (let b = 0; b < numBlocks; b++) if (i < dataBlocks[b].length) codewords.push(dataBlocks[b][i]);
  for (let i = 0; i < ecPerBlock; i++) for (let b = 0; b < numBlocks; b++) codewords.push(ecBlocks[b][i]);

  // Initialize module grid & function mask
  const mod = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);
  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mod[r * size + c] = dark ? 1 : 0;
    isFunc[r * size + c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark = inOuter && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6
          || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        );
        setFunc(r0 + dr, c0 + dc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const ar of alignCenters) {
    for (const ac of alignCenters) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(ar + dr, ac + dc, dist !== 1);
        }
      }
    }
  }

  // Dark module & reserve format info areas
  setFunc(size - 8, 8, 1);
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, 0);
      setFunc(i, 8, 0);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, 0);
    if (i < 7) setFunc(size - 1 - i, 8, 0);
  }
  if (ver >= 7) {
    let rem = ver << 12;
    for (let i = 5; i >= 0; i--) if (rem & (1 << (i + 12))) rem ^= 0x1F25 << i;
    const vi = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = (vi >> i) & 1, a = Math.floor(i / 3), b = size - 11 + (i % 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }

  // Place data bits in upward/downward zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? (size - 1 - vert) : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r * size + c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        mod[r * size + c] = bit;
      }
    }
  }

  // Evaluate 8 standard masks and pick minimum penalty
  const maskCond = (k, r, c) => {
    switch (k) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (((r >> 1) + Math.floor(c / 3)) % 2) === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      default: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    }
  };

  function applyMask(k) {
    const g = mod.slice();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r * size + c] && maskCond(k, r, c)) {
          g[r * size + c] ^= 1;
        }
      }
    }
    const fmt = QR_FORMAT_M[k];
    // Bit 0 is LSB, bit 14 is MSB
    const b = i => (fmt >> i) & 1;
    // Top-left horizontal & vertical
    for (let i = 0; i <= 5; i++) g[8 * size + i] = b(14 - i);
    g[8 * size + 7] = b(8);
    g[8 * size + 8] = b(7);
    g[7 * size + 8] = b(6);
    for (let i = 0; i <= 5; i++) g[(5 - i) * size + 8] = b(5 - i);
    // Top-right horizontal (bits 7..0 left to right) & bottom-left vertical (bits 14..8 bottom to top)
    for (let i = 0; i < 8; i++) g[8 * size + (size - 8 + i)] = b(7 - i);
    for (let i = 0; i < 7; i++) g[(size - 1 - i) * size + 8] = b(14 - i);
    return g;
  }

  function penalty(g) {
    let p = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (g[r * size + c] === g[r * size + c - 1]) run++;
        else { if (run >= 5) p += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) p += 3 + (run - 5);
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (g[r * size + c] === g[(r - 1) * size + c]) run++;
        else { if (run >= 5) p += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) p += 3 + (run - 5);
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = g[r * size + c];
        if (v === g[r * size + c + 1] && v === g[(r + 1) * size + c] && v === g[(r + 1) * size + c + 1]) p += 3;
      }
    }
    let dark = 0;
    for (let i = 0; i < g.length; i++) dark += g[i];
    const pct = (dark * 100) / g.length;
    p += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return p;
  }

  let best = null;
  let bestScore = Infinity;
  for (let k = 0; k < 8; k++) {
    const cand = applyMask(k);
    const sc = penalty(cand);
    if (sc < bestScore) { bestScore = sc; best = cand; }
  }
  return { size, modules: best };
}

if (typeof window !== 'undefined') window.wisaaArchiveQr = encodeQrMatrix;
