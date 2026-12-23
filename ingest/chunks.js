// Splits pages into small pieces that each know their page. A piece never crosses a page.
const words = t => (String(t).match(/\S+/g) || []).length;

function median(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; }

function pageText(page) { return page.lines.map(l => l.text).join('\n'); }

// Lines that hold only the page number or repeat across many pages (running headers) are dropped from counts and chunks.
function furniture(pages) {
  const seen = new Map();
  for (const p of pages) for (const t of new Set(p.lines.filter(l => l.y > 0.88 || l.y < 0.12).map(l => l.text.replace(/\d+/g, '#')))) seen.set(t, (seen.get(t) || 0) + 1);
  return l => (l.y > 0.88 || l.y < 0.12) && (/^\d{1,4}$/.test(l.text) || (seen.get(l.text.replace(/\d+/g, '#')) || 0) >= Math.max(3, pages.length * 0.15));
}

function makeChunks(source, pages) {
  const skip = furniture(pages), body = median(pages.flatMap(p => p.lines.map(l => l.h)));
  const chunks = [];
  let section = '';
  for (const p of pages) {
    let buf = [], n = 0;
    const flush = () => {
      if (!buf.length) return;
      chunks.push({ chunk_id: `${source.id}:p${p.printed ?? 'x' + p.pdf}-${++n}`, source_id: source.id, pdf: p.pdf, page: p.printed, section, teacher_only: !!source.teacher_only, ocr: !!p.ocr, text: buf.join('\n') });
      buf = [];
    };
    for (const l of p.lines) {
      if (skip(l)) continue;
      const heading = body && l.h > body * 1.25 && words(l.text) <= 14 && /[a-z]/i.test(l.text);
      if (heading) { flush(); section = l.text; }
      buf.push(l.text);
      if (words(buf.join(' ')) >= 130 && /[.!?”"’]$/.test(l.text)) flush();
    }
    flush();
  }
  return chunks;
}

// One row per heading: where it starts and ends and how many words it holds. Sent when planning the roadmap.
function unitMap(chunks) {
  const rows = [];
  for (const c of chunks) {
    if (c.teacher_only) continue;
    const last = rows[rows.length - 1];
    if (last && last.title === c.section && last.source_id === c.source_id) { last.to = c.page ?? last.to; last.words += words(c.text); }
    else rows.push({ source_id: c.source_id, title: c.section || '(start of the file)', from: c.page, to: c.page, words: words(c.text) });
  }
  return rows;
}
const wordsByPage = chunks => { const m = {}; for (const c of chunks) if (!c.teacher_only && c.page != null) m[c.page] = (m[c.page] || 0) + words(c.text); return m; };
module.exports = { makeChunks, unitMap, wordsByPage, words, pageText };
