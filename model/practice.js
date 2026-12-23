// Practice mode: no AI. Builds a plain, generic plan so every screen can be tried without an account. It still obeys
// the checks, and its text says what it is. Not for teaching from.
const { words } = require('../ingest/chunks');
const words45 = { warm: 5, direct: 9, read: 10, move: 3, talk: 12, exit: 6 };

function sentence(chunks) {
  for (const c of chunks) {
    if (c.teacher_only || c.page == null) continue;
    const s = c.text.replace(/([a-z])-\n([a-z])/g, '$1$2').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).slice(1).find(x => words(x) >= 6 && words(x) <= 24 && /^[A-Z]/.test(x) && !/["“”]/.test(x));
    if (s) return { id: 'Q1', text: s, chunk_id: c.chunk_id, pages: [c.page] };
  }
  return null;
}
const blk = (kind, minutes, o = {}) => ({ kind, minutes, teacher_does: '', students_do: '', prompt: '', if_behind: '', uses_groups: false, reading_mode: 'none', reading_pages: [], cites: [], ...o });

function plan(ctx) {
  const q = sentence(ctx.chunks), pages = [...new Set(ctx.chunks.filter(c => !c.teacher_only && c.page != null).map(c => c.page))].slice(0, 1), pp = pages.length ? `p. ${pages[0]}` : 'the day’s pages';
  const quote = q ? '{{Q1}}' : 'the passage';
  return {
    title: ctx.row?.focus || 'Practice plan', objective: `Explain one choice the author makes on ${pp}, using a cited line.`,
    standards: ctx.standards.slice(0, 1).map(s => s.code), materials: [`Textbook, ${pp}`, 'Exit slips'],
    blocks: [
      blk('warm', words45.warm, { students_do: 'Write two sentences.', prompt: 'What do people give up to get what they want?' }),
      blk('direct', words45.direct, { teacher_does: `Model how to read one sentence slowly: ${quote}`, cites: pages }),
      blk('read', words45.read, { students_do: `Read ${pp} silently and mark one line.`, reading_mode: 'silent', reading_pages: pages, cites: pages }),
      blk('move', words45.move, { teacher_does: 'Form groups of four or five. Hand out roles.' }),
      blk('talk', words45.talk, { students_do: 'Each person shares a marked line. The group chooses one to defend.', prompt: 'Which line matters most, and what would be lost without it?', uses_groups: true, if_behind: 'Have two groups share out instead of all of them.' }),
      blk('exit', words45.exit, { students_do: 'Write one claim and cite the line that supports it.' })],
    differentiation: { iep: 'Give directions one step at a time and accept a spoken answer. Each student’s own plan controls.', ell: 'Offer the frame “The author shows ___ by ___.” Practice with a partner first.', advanced: `Argue against your group’s choice, using a different line from ${pp}.`, struggling: `Reread the first paragraph of ${pp} with a partner before starting.` },
    absent_catch_up: `During the next class’s reading time, read ${pp} with a partner who kept notes. Eight minutes.`, assessment: 'Short response (exit ticket)',
    skill_step: { skill_id: '', step: 0, how: '', fallback: '' }, quotes: q ? [q] : [], outside_text_requests: [],
    needs_teacher_input: [],
  };
}
// Outline lines become rows without any model. A date she wrote is kept; a line without one takes the next class day.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const LEAD = /^(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri)(?:day)?\.?,?\s*)?(?:(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?|(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?)\s*[:.,|–-]*\s*/i;
const PAGE = /\bp(?:p|gs?|ages?)?\.?\s*(\d+(?:\s*(?:[-–,&]|and)\s*\d+)*)/i;
function outlineRows(text, days) {
  const rows = [], left = [];
  let next = 0;
  for (const l of String(text).split('\n').map(x => x.trim()).filter(Boolean)) {
    const m = l.match(LEAD), month = m && (m[1] ? +m[1] : MONTHS.indexOf(m[3].slice(0, 3).toLowerCase()) + 1), day = m && +(m[2] || m[4]);
    const at = m ? days.findIndex(d => +d.slice(5, 7) === month && +d.slice(8) === day) : next;
    if (at < 0 || at >= days.length) { left.push(l); continue; }
    next = at + 1;
    const body = m ? l.slice(m[0].length) || l : l, same = rows.find(r => r.date === days[at]), pages = (body.match(PAGE) || [])[1]?.replace(/\s+/g, '') || '';
    if (same) { same.focus += '\n' + body; same.pages = same.pages || pages; } else rows.push({ date: days[at], focus: body, pages, standards: [], activity: '', assessment: '', skill: '', origin: 'hers' });
  }
  return { rows, needs_teacher_input: left.length ? [`${left.length} line${left.length === 1 ? '' : 's'} didn’t match a class day in this unit.`] : [] };
}
async function ask({ mode, ctx, onProgress = () => {} }) {
  onProgress('Practice mode: no AI is used');
  await new Promise(r => setTimeout(r, Number(process.env.LP_PRACTICE_MS ?? 700)));
  if (mode === 'DAILY_PLAN') return plan(ctx);
  if (mode === 'IMPORT_OUTLINE') return outlineRows(ctx.outline, ctx.days);
  if (mode === 'ROADMAP') return { rows: ctx.gaps.map(d => ({ date: d, focus: 'Open day', pages: '', standards: [], activity: 'Catch-up and small groups', assessment: '', skill: '', origin: 'suggested' })), needs_teacher_input: [] };
  if (mode === 'REDO_SECTION') { const b = ctx.plan.blocks[ctx.index]; return { block: { ...b, prompt: 'Practice text: a different question would go here.' }, quotes: ctx.plan.quotes, needs_teacher_input: [] }; }
  if (mode === 'REVISE_WEEK') return { changes: ctx.planned.slice(0, 1).map(d => ({ date: d, reason: 'Practice mode always suggests one change, whatever your notes say.', instruction: 'Give the warm-up two more minutes.' })), needs_teacher_input: [] };
  const p = JSON.parse(JSON.stringify(ctx.plan)), w = p.blocks.find(b => b.kind === 'warm'), big = [...p.blocks].sort((a, b) => b.minutes - a.minutes)[0];
  if (w && big !== w && big.minutes > 4) { w.minutes += 2; big.minutes -= 2; }
  return p;
}
module.exports = { ask, outlineRows };
