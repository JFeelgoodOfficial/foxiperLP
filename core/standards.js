// Reads a state standards document into { code, text } rows. Codes and wording come only from her file.
// Understands the TEKS outline: (1) strand, (A) expectation, (i) detail.
function parseStandards(raw, prefix = 'E4') {
  const text = String(raw).replace(/\r/g, '').replace(/\u00a0/g, ' ');
  const simple = text.split('\n').map(l => l.trim()).filter(Boolean).map(l => l.match(/^([A-Z]{1,6}[\w.]*\.?\d+[\w.()]*)\s*(?:\||\t|:|,|\s[-–]\s)\s*(.{8,})$/)).filter(Boolean);
  if (simple.length >= 5) return dedupe(simple.map(m => ({ code: m[1], text: m[2].replace(/^"|"$/g, '').trim() })));
  const start = text.search(/\([a-z]\)\s*Knowledge and skills/i);
  const flat = (start >= 0 ? text.slice(start).replace(/^\([a-z]\)\s*Knowledge and skills\.?/i, '') : text).replace(/-\n(?=[a-z])/g, '').replace(/\s+/g, ' ');
  const marks = [...flat.matchAll(/(?:^|(?<=[\s.;:,]))\((\d{1,2}|[A-Z]|[ivx]{1,5})\)\s+(?=\S)/g)];
  const rows = [];
  let n = 0, L = '', stem = '', strand = '';
  marks.forEach((m, i) => {
    const body = flat.slice(m.index + m[0].length, marks[i + 1] ? marks[i + 1].index : undefined).replace(/\s*(?:;\s*and|;|\.)\s*$/, '').trim();
    if (/^\d/.test(m[1])) { if (+m[1] === n + 1) { n = +m[1]; L = ''; strand = body.replace(/\s*The student (?:uses|is expected|develops|reads|responds|recognizes|analyzes).*$/s, '').split('. ')[0]; } return; }
    if (!n) return;
    if (/^[A-Z]$/.test(m[1]) && m[1].charCodeAt(0) === (L ? L.charCodeAt(0) + 1 : 65)) {
      L = m[1]; stem = body;
      rows.push({ code: `${prefix}.${n}${L}`, text: body, strand });
    } else if (L && /^[ivx]+$/.test(m[1])) rows.push({ code: `${prefix}.${n}${L}.${m[1]}`, text: `${stem.replace(/[:,]?\s*(?:including)?:?$/, '')}: ${body}`, strand });
  });
  return dedupe(rows.filter(r => r.text.length > 2));
}
const dedupe = rows => [...new Map(rows.map(r => [r.code, r])).values()];
module.exports = { parseStandards };
