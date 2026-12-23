// Fills a copy of the school's own Word template. The original is never changed: we find the cells and lines in it,
// match them to parts of a plan, and write text into them using the formatting already there.
const PizZip = require('pizzip');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

// Order matters: the first pattern that fits a label wins.
const FIELDS = [
  ['date', 'Date', /^(?:date|day\s*(?:\/|and)\s*date|lesson date)\b/i],
  ['unit', 'Unit', /^unit\b(?!.*(?:objective|standard))/i],
  ['title', 'Lesson title', /^(?:lesson(?: title| topic| name)?|topic|title)\s*:?$/i],
  ['standards', 'Standards', /\b(?:standards?|TEKS)\b/i],
  ['objective', 'Objective', /\b(?:objectives?|learning (?:target|goal|intention)s?|SWBAT|I can|we will)\b/i],
  ['warmup', 'Warm-up', /\b(?:warm[\s-]?up|bell[\s-]?ringer|do[\s-]?now|bell work|opening|anticipatory set|engage)\b/i],
  ['exit', 'Exit ticket', /\b(?:exit (?:ticket|slip)s?|closure|closing|wrap[\s-]?up)\b/i],
  ['direct', 'Direct instruction', /\b(?:direct (?:instruction|teach(?:ing)?)|mini[\s-]?lesson|instructional input|I do|modell?ing|direct teach)\b/i],
  ['work', 'Independent or group work', /\b(?:independent|guided|group|student) (?:work|practice|activit\w+)\b|\bactivit(?:y|ies)\b|\byou do\b|\blesson (?:cycle|procedures?)\b|\bprocedures?\b/i],
  ['materials', 'Materials', /\b(?:materials?|resources?|supplies)\b/i],
  ['differentiation', 'Differentiation', /\b(?:differentiat\w+|accommodations?|modifications?|IEP|504|scaffold\w*|ELL|emergent bilingual)\b/i],
  ['assessment', 'Assessment', /\b(?:assessments?|evaluation|check(?:s|ing)? for understanding)\b/i],
  ['absent', 'Absent students', /\b(?:absent|absence|make[\s-]?up work|catch[\s-]?up)\b/i],
];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const HOLDER = /^\s*(?:\[[^\]]*\]|<[^>]*>|click (?:or tap )?here.*|(?:type|enter|insert|add) .{0,60}(?:here|text)\.?|_{3,}|\.{3,}|(?:TBD|N\/A))\s*$/i;

const kids = (n, name) => Array.from(n.childNodes).filter(c => c.localName === name && c.namespaceURI === W);
const all = (n, name) => Array.from(n.getElementsByTagNameNS(W, name));
const textOf = n => all(n, 'p').map(pText).join('\n').trim();
const pText = p => all(p, 't').map(t => t.textContent).join('');
const inside = (n, name, stop) => { for (let p = n.parentNode; p && p !== stop; p = p.parentNode) if (p.localName === name) return true; return false; };

function open(buf) {
  let zip, xml;
  try { zip = new PizZip(buf); xml = zip.file('word/document.xml').asText(); } catch { throw new Error('That file isn’t a Word document (.docx). In Google Docs, use File > Download > Microsoft Word.'); }
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const body = all(doc, 'body')[0], slots = [], byNode = new Map();
  // Document order: cells that hold no smaller table, and lines outside tables.
  (function walk(n) {
    for (const c of Array.from(n.childNodes)) {
      if (c.localName === 'tc' && !all(c, 'tbl').length) { const s = { id: `c${slots.length}`, node: c, cell: true, text: textOf(c) }; slots.push(s); byNode.set(c, s); }
      else if (c.localName === 'p' && !inside(c, 'tc', body)) { const s = { id: `p${slots.length}`, node: c, cell: false, text: pText(c).trim() }; slots.push(s); byNode.set(c, s); }
      else if (c.childNodes) walk(c);
    }
  })(body);
  const tables = all(doc, 'tbl').map(t => kids(t, 'tr').map(r => {
    let col = 0; const row = [];
    const cells = Array.from(r.childNodes).flatMap(c => (c.localName === 'sdt' ? all(c, 'tc') : c.localName === 'tc' ? [c] : []));
    for (const c of cells) { const pr = kids(c, 'tcPr')[0], span = pr && kids(pr, 'gridSpan')[0]; const w = span ? +span.getAttributeNS(W, 'val') || 1 : 1; row.push({ slot: byNode.get(c), col, w }); col += w; }
    return row;
  }));
  return { zip, doc, body, slots, tables };
}
const fieldOf = t => { const s = String(t).trim(); if (!s || s.length > 90) { const head = s.split(/[:\n]/)[0]; return head && head.length <= 60 && head !== s ? fieldOf(head) : null; } const f = FIELDS.find(([, , re]) => re.test(s)); return f ? f[0] : null; };
const free = s => s && (!s.text || HOLDER.test(s.text));
const put = s => ({ slot: s.id, mode: s.text && HOLDER.test(s.text) ? 'replace' : 'add' });
const dayOf = t => DAYS.findIndex(d => new RegExp(`^\\W*(?:${d}|${d.slice(0, 3)})\\b`, 'i').test(String(t).trim()));

function analyze(buf) {
  const { slots, tables } = open(buf), map = {};
  let kind = 'day';
  for (const t of tables) {                                      // a weekly grid: day names across the top or down the side
    const grid = t.map(r => r.filter(c => c.slot));
    const top = grid.findIndex(r => new Set(r.map(c => dayOf(c.slot.text)).filter(d => d >= 0)).size >= 4);
    if (top >= 0) {
      kind = 'week';
      const cols = grid[top].filter(c => dayOf(c.slot.text) >= 0);
      for (const r of grid.slice(top + 1)) { const f = r[0] && fieldOf(r[0].slot.text); if (f) for (const h of cols) { const c = r.slice(1).find(c => c.col <= h.col && h.col < c.col + c.w); const k = `${dayOf(h.slot.text)}.${f}`; if (c && !map[k]) map[k] = put(c.slot); } }
      continue;
    }
    const side = grid.filter(r => r[0] && dayOf(r[0].slot.text) >= 0);
    if (side.length >= 4) {
      kind = 'week';
      const head = grid[grid.indexOf(side[0]) - 1] || [];
      for (const h of head) { const f = fieldOf(h.slot.text); if (f) for (const r of side) { const c = r.find(c => c.col <= h.col && h.col < c.col + c.w), k = `${dayOf(r[0].slot.text)}.${f}`; if (c && c !== r[0] && !map[k]) map[k] = put(c.slot); } }
    }
  }
  if (kind === 'day') {
    for (const t of tables) t.forEach((r, ri) => r.forEach((c, ci) => {
      const f = c.slot && fieldOf(c.slot.text); if (!f || map[f]) return;
      const next = r[ci + 1]?.slot, below = t[ri + 1]?.find(x => x.col <= c.col && c.col < x.col + x.w)?.slot;
      map[f] = put(free(next) ? next : free(below) ? below : c.slot);
    }));
    slots.forEach((s, i) => { if (s.cell) return; const f = fieldOf(s.text); if (f && !map[f]) { const n = slots[i + 1]; map[f] = put(n && !n.cell && n.text && HOLDER.test(n.text) ? n : s); } });
  }
  return { kind, map, slots: slots.filter(s => s.cell || s.text).map(s => ({ id: s.id, cell: s.cell, text: s.text.replace(/\s+/g, ' ').slice(0, 70) })), fields: FIELDS.map(([id, name]) => ({ id, name })) };
}

// values: { field: ["line", ...] } or { "0.field": [...] } for a weekly template. A line may start with "**" to be bold.
function fill(buf, map, values, { draft = false, names = {} } = {}) {
  const { zip, doc, body, slots } = open(buf), byId = new Map(slots.map(s => [s.id, s]));
  const el = n => doc.createElementNS(W, 'w:' + n);
  const para = (line, pPr, rPr) => {
    const p = el('p'), bold = line.startsWith('**');
    if (pPr) { const c = pPr.cloneNode(true); kids(c, 'sectPr').forEach(x => c.removeChild(x)); p.appendChild(c); }
    const r = el('r'), pr = rPr ? rPr.cloneNode(true) : el('rPr');
    for (const n of ['b', 'bCs']) kids(pr, n).forEach(x => pr.removeChild(x));
    if (bold) { const after = Array.from(pr.childNodes).find(x => !['rStyle', 'rFonts'].includes(x.localName)); pr.insertBefore(el('b'), after || null); }
    if (pr.childNodes.length) r.appendChild(pr);
    line.replace(/^\*\*/, '').split('\n').forEach((t, i) => { if (i) r.appendChild(el('br')); const x = el('t'); x.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); x.appendChild(doc.createTextNode(t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''))); r.appendChild(x); });
    p.appendChild(r); return p;
  };
  const style = p => { const pPr = kids(p, 'pPr')[0], run = all(p, 'r')[0]; return [pPr, (run && kids(run, 'rPr')[0]) || (pPr && kids(pPr, 'rPr')[0])]; };
  const left = [];
  for (const [k, lines] of Object.entries(values)) {
    if (!lines.length) continue;
    const m = map[k], s = m && byId.get(m.slot);
    if (!s) { left.push([k, lines]); continue; }
    if (s.cell) {
      const ps = kids(s.node, 'p'), first = ps[0], [pPr, rPr] = first ? style(first) : [];
      const now = textOf(s.node), wipe = m.mode === 'replace' || !now;
      if (wipe) Array.from(s.node.childNodes).forEach(c => { if (c.localName !== 'tcPr') s.node.removeChild(c); });
      lines.forEach(l => s.node.appendChild(para(l, pPr, rPr)));
    } else {
      const [pPr, rPr] = style(s.node); let at = s.node;
      const same = m.mode !== 'replace' && lines.length === 1 && lines[0].length < 60 && /:\s*$/.test(s.text);       // "Date: ____" stays on one line
      if (same) { const r = para(' ' + lines[0], null, rPr); s.node.appendChild(all(r, 'r')[0]); continue; }
      for (const l of lines) { const p = para(l, pPr, rPr); at.parentNode.insertBefore(p, at.nextSibling); at = p; }
      if (m.mode === 'replace') s.node.parentNode.removeChild(s.node);
    }
  }
  const end = kids(body, 'sectPr').pop() || null, tail = p => body.insertBefore(p, end);
  if (left.length) { tail(para('**Also in this plan (no matching place in the template)')); for (const [k, lines] of left) { tail(para('**' + (names[k] || k))); lines.forEach(l => tail(para(l))); } }
  if (draft) body.insertBefore(para('**DRAFT: not yet approved'), body.firstChild);
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}
module.exports = { analyze, fill, FIELDS };
