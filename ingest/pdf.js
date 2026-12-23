// Reads a PDF page by page and works out the page number printed on each page. Pages never merge.
const fs = require('fs');
const path = require('path');

let lib;
async function pdfjs() { return lib || (lib = await import('pdfjs-dist/legacy/build/pdf.mjs')); }
const root = path.dirname(require.resolve('pdfjs-dist/package.json'));
const dir = n => path.join(root, n) + path.sep;

async function openPdf(file) {
  const { getDocument } = await pdfjs();
  try {
    return await getDocument({ data: new Uint8Array(fs.readFileSync(file)), standardFontDataUrl: dir('standard_fonts'), cMapUrl: dir('cmaps'), cMapPacked: true, wasmUrl: dir('wasm'), verbosity: 0 }).promise;
  } catch (e) {
    if (e.name === 'PasswordException') throw new Error(`${path.basename(file)} is password-protected, so it can't be read.`);
    throw new Error(`${path.basename(file)} couldn't be opened as a PDF (${e.message}).`);
  }
}

// Text of one page as lines, in the order the PDF lists them.
async function pageLines(page) {
  const { height } = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const lines = [];
  let cur = null;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const x = it.transform[4], y = it.transform[5], h = Math.abs(it.height || it.transform[3]) || 0;
    if (it.str.trim()) {
      const same = cur && Math.abs(cur.y - y) < Math.max(2, Math.min(cur.h, h) * 0.6) && x >= cur.end - 3;
      if (!same) { if (cur) lines.push(cur); cur = { text: '', y, x, h, end: x }; }
      const gap = x - cur.end;
      if (cur.text && !/\s$/.test(cur.text) && !/^\s/.test(it.str) && gap > Math.max(1, h * 0.15)) cur.text += ' ';
      cur.text += it.str; cur.end = x + it.width; cur.h = Math.max(cur.h, h);
    } else if (cur && it.str && !/\s$/.test(cur.text)) cur.text += ' ';
    if (it.hasEOL && cur) { lines.push(cur); cur = null; }
  }
  if (cur) lines.push(cur);
  return { height, lines: lines.map(l => ({ text: l.text.replace(/\s+/g, ' ').trim(), y: l.y / height, x: l.x, h: l.h })).filter(l => l.text) };
}

// Numbers sitting alone (or at either end of a running header) in the top or bottom of the page.
function numberCandidates(lines) {
  const out = new Set();
  for (const l of lines) {
    if (l.y < 0.9 && l.y > 0.1) continue;
    for (const re of [/^(\d{1,4})(?=\s|$)/, /(?:^|\s)(\d{1,4})$/]) { const m = l.text.match(re); if (m) out.add(+m[1]); }
  }
  return [...out];
}

// pages: [{pdf, candidates}], labels: PDF page labels or null -> adds printed (number or null) and how it was found.
function detectPrinted(pages, labels) {
  const votes = new Map();
  for (const p of pages) for (const n of p.candidates) votes.set(n - p.pdf, (votes.get(n - p.pdf) || 0) + 1);
  const need = Math.max(2, Math.ceil(pages.length * 0.05));
  const ok = new Set([...votes].filter(([, c]) => c >= Math.min(need, pages.length)).map(([o]) => o));
  const best = [...ok].sort((a, b) => votes.get(b) - votes.get(a));
  const off = pages.map(p => { const o = best.find(o => p.candidates.includes(p.pdf + o)); return o === undefined ? null : o; });
  const plain = !labels || labels.every((l, i) => String(l) === String(i + 1));
  return pages.map((p, i) => {
    if (off[i] !== null) return { printed: p.pdf + off[i], how: 'seen' };
    let a = i - 1, b = i + 1;
    while (a >= 0 && off[a] === null) a--;
    while (b < pages.length && off[b] === null) b++;
    const l = a >= 0 ? off[a] : null, r = b < pages.length ? off[b] : null;
    if (l !== null && l === r) return { printed: p.pdf + l, how: 'between' };
    if (!plain && /^\d+$/.test(labels[i] || '')) return { printed: +labels[i], how: 'label' };
    const g = l !== null ? l : r;
    if (g !== null && p.pdf + g > 0) return { printed: p.pdf + g, how: 'guess' };
    return { printed: null, how: 'none' };
  });
}

// She says "PDF page X is printed page N". Every page that shared X's numbering moves with it.
function correctPrinted(pages, pdf, printed) {
  const i = pages.findIndex(p => p.pdf === pdf);
  if (i < 0 || !Number.isInteger(printed) || printed < 1) throw new Error('That page number doesn’t look right.');
  const off = p => (p.printed === null ? null : p.printed - p.pdf), was = off(pages[i]), now = printed - pdf;
  let a = i, b = i;
  while (a > 0 && off(pages[a - 1]) === was) a--;
  while (b < pages.length - 1 && off(pages[b + 1]) === was) b++;
  return pages.map((p, k) => (k >= a && k <= b && p.pdf + now > 0 ? { ...p, printed: p.pdf + now, how: 'confirmed' } : p));
}

async function renderPage(doc, n, width = 900) {
  const { createCanvas } = require('@napi-rs/canvas');
  const page = await doc.getPage(n);
  const vp1 = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: width / vp1.width });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise;
  page.cleanup();
  return canvas.toBuffer('image/png');
}

async function readPdf(file, { ocr, onProgress = () => {} } = {}) {
  const doc = await openPdf(file);
  try {
    const labels = await doc.getPageLabels().catch(() => null);
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      let { lines } = await pageLines(page);
      page.cleanup();
      let scanned = false;
      if (lines.reduce((a, l) => a + l.text.length, 0) < 40 && ocr) {
        onProgress(`Page ${n} looks like a picture. Reading it with OCR`);
        const read = await ocr(await renderPage(doc, n, 1700));
        if (read.length) { lines = read; scanned = true; }
      }
      pages.push({ pdf: n, lines, ocr: scanned, candidates: numberCandidates(lines) });
      if (n % 5 === 0 || n === doc.numPages) onProgress(`Read ${n} of ${doc.numPages} pages`);
    }
    const nums = detectPrinted(pages, labels);
    return pages.map((p, i) => ({ pdf: p.pdf, ...nums[i], ocr: p.ocr, lines: p.lines }));
  } finally { await doc.loadingTask.destroy(); }
}
async function pageImage(file, n, width) { const doc = await openPdf(file); try { return await renderPage(doc, n, width); } finally { await doc.loadingTask.destroy(); } }

module.exports = { readPdf, pageImage, detectPrinted, correctPrinted, numberCandidates };
