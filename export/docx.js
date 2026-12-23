// Turns plans and roadmaps into Word files.
const { fillQuotes } = require('../checks/plan');
const { KINDS, GROUPS } = require('../core/defaults');
const { label } = require('../core/dates');
const { analyze, fill, FIELDS } = require('./template');

const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
function blockLines(b, plan, head = true) {
  const f = t => fillQuotes(t, plan), out = head ? [`**${KINDS[b.kind]} (${b.minutes} min)`] : [`**${b.minutes} min`];
  if (b.teacher_does) out.push(...lines('Teacher: ' + f(b.teacher_does)));
  if (b.students_do) out.push(...lines('Students: ' + f(b.students_do)));
  if (b.prompt) out.push(...lines('Ask: ' + f(b.prompt)));
  if (b.reading_pages?.length) out.push(`Read: ${pp(b.reading_pages)}${b.reading_mode === 'aloud' ? ', aloud' : b.reading_mode === 'silent' ? ', silently' : ''}`);
  const more = (b.cites || []).filter(p => !(b.reading_pages || []).includes(p));
  if (more.length) out.push(`Textbook: ${pp(more)}`);
  if (b.if_behind) out.push(...lines('If class runs behind: ' + f(b.if_behind)));
  return out;
}
function pp(a) { const s = [...new Set(a)].sort((x, y) => x - y), out = []; for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; out.push(i === j ? `${s[i]}` : `${s[i]}–${s[j]}`); i = j; } return `${s.length > 1 ? 'pp' : 'p'}. ${out.join(', ')}`; }

function values(plan, { date, unit, standards }) {
  const f = t => lines(fillQuotes(t, plan)), pick = (...k) => plan.blocks.filter(b => k.includes(b.kind));
  const by = new Map(standards.map(s => [s.code, s.text]));
  // Transitions print with the work they sit beside, so the printed minutes still add up to 45.
  return {
    date: [label(date) + ', ' + date.slice(0, 4)], unit: [unit], title: [plan.title].filter(Boolean),
    objective: f(plan.objective), standards: plan.standards.map(c => `${c}  ${by.get(c) || ''}`.trim()),
    warmup: pick('warm').flatMap(b => blockLines(b, plan, false)), direct: pick('direct').flatMap(b => blockLines(b, plan, false)),
    work: pick('read', 'talk', 'write', 'move').flatMap(b => blockLines(b, plan)), exit: pick('exit').flatMap(b => blockLines(b, plan, false)),
    materials: plan.materials.flatMap(f), differentiation: Object.entries(GROUPS).flatMap(([k, n]) => (plan.differentiation[k] ? ['**' + n, ...f(plan.differentiation[k])] : [])),
    assessment: f(plan.assessment), absent: f(plan.absent_catch_up),
  };
}

async function builtin(weekly = false) {
  const d = require('docx'), p = (t, o = {}) => new d.Paragraph({ children: [new d.TextRun({ text: t, ...o })] });
  const cell = (t, w, fillc) => new d.TableCell({ width: { size: w, type: d.WidthType.DXA }, shading: fillc ? { fill: fillc, type: d.ShadingType.CLEAR, color: 'auto' } : undefined, margins: { top: 80, bottom: 80, left: 110, right: 110 }, children: [p(t, { bold: !!t })] });
  const order = ['date', 'unit', 'title', 'standards', 'objective', 'materials', 'warmup', 'direct', 'work', 'exit', 'differentiation', 'absent', 'assessment'];
  const rows = order.map(id => FIELDS.find(f => f[0] === id)).map(([, name]) => new d.TableRow({ children: [cell(name, 2300, 'F3EDE4'), cell('', 7780)] }));
  return d.Packer.toBuffer(new d.Document({ styles: { default: { document: { run: { font: 'Arial', size: 21 } } } }, sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 } } }, children: [new d.Table({ width: { size: 10080, type: d.WidthType.DXA }, columnWidths: [2300, 7780], rows })] }] }));
}
// items: [{ plan, date, approved }]. A daily template takes one; a weekly template takes up to five.
async function planDocx(items, { unit, standards, template }) {
  const names = Object.fromEntries(FIELDS.map(([id, n]) => [id, n]));
  let buf, map, kind = 'day';
  if (template) ({ buf, map, kind } = template);
  else { buf = await builtin(); map = analyze(buf).map; }
  const draft = items.some(i => !i.approved);
  if (kind !== 'week') return fill(buf, map, values(items[0].plan, { date: items[0].date, unit, standards }), { draft, names });
  const { weekday } = require('../core/dates'), v = {};
  for (const i of items) { const d = weekday(i.date) - 1; for (const [k, l] of Object.entries(values(i.plan, { date: i.date, unit, standards }))) { v[`${d}.${k}`] = l; names[`${d}.${k}`] = `${label(i.date)}: ${names[k]}`; } }
  return fill(buf, map, v, { draft, names });
}
async function roadmapDocx(unit, rows) {
  const d = require('docx'), W = [1700, 3300, 1100, 3000, 1900, 1960], b = t => new d.TableCell({ margins: { top: 60, bottom: 60, left: 90, right: 90 }, children: [new d.Paragraph(String(t || ''))] });
  const row = (c, h) => new d.TableRow({ tableHeader: h, children: c.map((t, i) => (h ? new d.TableCell({ width: { size: W[i], type: d.WidthType.DXA }, shading: { fill: 'F6B73C', type: d.ShadingType.CLEAR, color: 'auto' }, margins: { top: 60, bottom: 60, left: 90, right: 90 }, children: [new d.Paragraph({ children: [new d.TextRun({ text: t, bold: true })] })] }) : b(t))) });
  return d.Packer.toBuffer(new d.Document({ styles: { default: { document: { run: { font: 'Arial', size: 20 } } } }, sections: [{ properties: { page: { size: { width: 12240, height: 15840, orientation: d.PageOrientation.LANDSCAPE }, margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } }, children: [new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, children: [new d.TextRun(unit.title)] }), new d.Table({ width: { size: 12960, type: d.WidthType.DXA }, columnWidths: W, rows: [row(['Day', 'Focus', 'Pages', 'Main activity', 'Assessment', 'Skill'], true), ...rows.map(r => row([label(r.date), r.focus + (r.origin === 'suggested' ? ' (suggested)' : ''), r.pages, r.activity, r.assessment, r.skill]))] })] }] }));
}
module.exports = { planDocx, roadmapDocx, builtin, values, pp };
