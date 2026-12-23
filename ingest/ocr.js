// On-device OCR for scanned pages. The English data ships with the app, so nothing is downloaded or uploaded.
const path = require('path');
let worker;
async function ocr(png) {
  if (!worker) {
    const { createWorker } = require('tesseract.js');
    const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
    worker = createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' }).catch(e => { worker = null; throw e; });
  }
  const { data } = await (await worker).recognize(png, {}, { blocks: true });
  const { loadImage } = require('@napi-rs/canvas');
  const H = (await loadImage(png)).height, out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
    const text = l.text.replace(/\s+/g, ' ').trim();
    if (text) out.push({ text, y: 1 - l.bbox.y1 / H, x: l.bbox.x0, h: (l.bbox.y1 - l.bbox.y0) / H * 792 });
  }
  return out;
}
async function stopOcr() { if (worker) { const w = await worker.catch(() => null); worker = null; if (w) await w.terminate(); } }
module.exports = { ocr, stopOcr };
