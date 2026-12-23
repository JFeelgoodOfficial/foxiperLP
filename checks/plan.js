// Everything a plan must pass. Each problem is { level, code, where, message }.
// "error" stops approval. "note" is shown to her, and is sent back to the model once, but she can approve anyway.
const { checkQuote, findIn } = require('./quotes');
const { words } = require('../ingest/chunks');
const { KINDS, GROUPS, PERIOD } = require('../core/defaults');

const HOMEWORK = /\b(home\s?work|(?:at|from|take(?:s|n)?(?: it| this| them)?) home(?! (?:group|table|row|team|base|page))|tonight|after school|before (?:the )?next class|over the weekend|finish (?:it |this |them )?for (?:tomorrow|next class|monday|tuesday|wednesday|thursday|friday))\b/i;
const TOKEN = /\{\{(Q\d+)\}\}/g;
const PAGES = /\bp(?:p|ages?|gs?)?\.?\s*(\d{1,4})(?:\s*(?:[-–—]|to|and|&)\s*(\d{1,4}))?/gi;
const total = bl => bl.reduce((a, b) => a + (Number(b.minutes) || 0), 0);

// Every piece of writing in the plan, with a name for where it lives. get/set let code repair it in place.
function fields(plan) {
  const out = [];
  const f = (o, k, where) => { if (typeof o?.[k] === 'string') out.push({ where, get: () => o[k], set: v => { o[k] = v; } }); };
  f(plan, 'title', 'title'); f(plan, 'objective', 'objective');
  plan.blocks.forEach((b, i) => ['teacher_does', 'students_do', 'prompt', 'if_behind'].forEach(k => f(b, k, `blocks.${i}.${k}`)));
  Object.keys(GROUPS).forEach(k => f(plan.differentiation, k, `differentiation.${k}`));
  f(plan, 'absent_catch_up', 'absent_catch_up'); f(plan, 'assessment', 'assessment');
  plan.materials.forEach((_, i) => f(plan.materials, i, `materials.${i}`));
  return out;
}
const mentioned = t => { const out = []; for (const m of String(t).matchAll(PAGES)) { const a = +m[1], b = m[2] ? +m[2] : a; for (let n = a; n <= Math.min(b, a + 60); n++) out.push(n); if (b < a) out.push(b); } return out; };

// ctx: { pages:[{source_id,page,text}], words:{page:count}, standards:[{code}], settings, byTeacher }
function checkPlan(plan, ctx) {
  const out = [], add = (level, code, where, message, extra) => out.push({ level, code, where, message, ...extra });
  const soft = ctx.byTeacher ? 'note' : 'error';                      // her own wording is hers; she gets a note
  const known = new Set(ctx.pages.map(p => p.page).filter(n => n != null));

  const t = total(plan.blocks);
  if (t !== PERIOD) add('error', 'time', 'blocks', `The blocks add up to ${t} minutes, not ${PERIOD}.`);
  plan.blocks.forEach((b, i) => {
    if (!KINDS[b.kind]) add('error', 'shape', `blocks.${i}`, `“${b.kind}” isn’t a kind of block.`);
    if (!Number.isInteger(b.minutes) || b.minutes < 1) add('error', 'time', `blocks.${i}`, 'Every block needs at least one whole minute.');
    if (b.reading_mode === 'silent' || b.reading_mode === 'aloud') {
      const n = (b.reading_pages || []).reduce((a, p) => a + (ctx.words[p] || 0), 0), wpm = b.reading_mode === 'aloud' ? ctx.settings.aloudWpm : ctx.settings.silentWpm;
      const need = Math.ceil(n / Math.max(40, wpm || 150));
      if (need > b.minutes) add('note', 'reading', `blocks.${i}`, `These pages are about ${n} words and need about ${need} minutes. Add time or assign less.`, { need });
    }
    (b.reading_pages || []).forEach(p => { if (!known.has(p)) add('error', 'page', `blocks.${i}`, `There is no p. ${p} in this unit.`); });
  });
  for (const [k, name] of [['warm', 'a warm-up'], ['direct', 'direct instruction'], ['exit', 'an exit ticket']]) if (!plan.blocks.some(b => b.kind === k)) add(soft, 'section', 'blocks', `The plan is missing ${name}.`);
  if (!plan.blocks.some(b => ['read', 'talk', 'write'].includes(b.kind))) add(soft, 'section', 'blocks', 'The plan has no independent or group work.');
  plan.blocks.forEach((b, i) => { if (b.kind === 'talk' && b.uses_groups && i > 0 && !plan.blocks.slice(Math.max(0, i - 1), i).some(x => x.kind === 'move' && x.minutes >= 3)) add('note', 'move', `blocks.${i}`, 'Moving a large class into groups takes at least 3 minutes. There is no time set aside for it.'); });

  if (!plan.objective.trim()) add(soft, 'section', 'objective', 'The objective is empty.');
  if (!plan.materials.some(m => m.trim())) add('note', 'section', 'materials', 'The materials list is empty.');
  for (const [k, name] of Object.entries(GROUPS)) if (!(plan.differentiation[k] || '').trim()) add(soft, 'groups', `differentiation.${k}`, `Support for ${name} is empty.`);
  if (!plan.absent_catch_up.trim()) add(soft, 'absent', 'absent_catch_up', 'There is no catch-up path for absent students.');

  const codes = new Set(ctx.standards.map(s => s.code));
  if (!codes.size) add('note', 'standards', 'standards', 'No standards list has been added yet, so this plan has no standards. Add the English IV list in Settings.');
  else if (!plan.standards.length) add('note', 'standards', 'standards', 'No standard is chosen for this day.');
  plan.standards.forEach(c => { if (!codes.has(c)) add('error', 'standards', 'standards', `${c} isn’t in your standards list.`); });

  const byId = new Map(plan.quotes.map(q => [q.id, q])), used = new Set();
  for (const f of fields(plan)) {
    const text = f.get();
    for (const m of text.matchAll(TOKEN)) { used.add(m[1]); if (!byId.has(m[1])) add('error', 'quote', f.where, 'A quote is missing here.', { quote: m[1] }); }
    if (text.includes('[needs a quote]')) add('error', 'gap', f.where, 'A quote was removed because it couldn’t be verified. Add one, or delete the placeholder.');
    const hw = text.match(HOMEWORK);
    if (hw && !/\bno homework\b/i.test(text)) add(soft, 'homework', f.where, `“${hw[0]}” sounds like homework. Students do none.`);
    for (const n of new Set(mentioned(text))) if (!known.has(n)) add(soft, 'page', f.where, `There is no p. ${n} in ${ctx.byTeacher ? 'this unit' : 'the pages supplied'}.`);
    for (const m of text.matchAll(/[“"]([^“”"]+)[”"]/g)) {                 // quoted words typed straight into the plan
      if (words(m[1]) < 5 || /_{2,}|\{\{/.test(m[1])) continue;            // sentence frames have blanks
      if (ctx.pages.some(p => findIn(p.text, m[1]))) add('note', 'loose', f.where, `“${m[1].slice(0, 60)}” is in the textbook but has no page. Add it as a quote.`);
      else add('note', 'loose', f.where, `“${m[1].slice(0, 60)}” is in quotation marks but isn’t in the textbook pages.`);
    }
  }
  for (const q of plan.quotes) {
    if (!used.has(q.id)) continue;
    const r = checkQuote(q, ctx.pages);
    if (!r.ok) add('error', 'quote', (fields(plan).find(f => f.get().includes(`{{${q.id}}}`)) || {}).where || 'quotes', r.reason, { quote: q.id, found: r.found });
    else if (ctx.ocrPages?.has(q.pages[0])) add('note', 'ocr', 'quotes', `The quote on p. ${q.pages[0]} came from a scanned page. Compare it with the book.`, { quote: q.id });
  }
  return out;
}

// Repairs that need no judgment, done after the model's last try. Returns what was changed, in plain words.
function repairPlan(plan, ctx) {
  const did = [];
  plan.blocks = plan.blocks.filter(b => KINDS[b.kind]).map(b => ({ ...b, minutes: Math.max(1, Math.round(Number(b.minutes) || 1)) }));
  const diff = PERIOD - total(plan.blocks);
  if (diff && plan.blocks.length) {
    let left = diff;
    for (const b of [...plan.blocks].sort((x, y) => y.minutes - x.minutes)) {
      const to = Math.max(b.kind === 'move' ? 3 : 4, b.minutes + left);
      if (left < 0 && to >= b.minutes) continue;
      did.push(`Changed ${KINDS[b.kind]} from ${b.minutes} to ${to} minutes so the period adds up to ${PERIOD}.`);
      left -= to - b.minutes; b.minutes = to;
      if (!left) break;
    }
  }
  const codes = new Set(ctx.standards.map(s => s.code));
  const bad = plan.standards.filter(c => !codes.has(c));
  if (bad.length) { plan.standards = plan.standards.filter(c => codes.has(c)); did.push(`Removed ${bad.join(', ')}, which isn’t in your standards list.`); }
  const ids = new Set(plan.quotes.map(q => q.id)), drop = new Set();
  for (const q of plan.quotes) {
    const r = checkQuote(q, ctx.pages);
    if (r.ok) q.text = r.text; else { drop.add(q.id); did.push(`Removed a quote that failed its check. ${r.reason}`); }
  }
  for (const f of fields(plan)) f.set(f.get().replace(TOKEN, (m, id) => (drop.has(id) || !ids.has(id) ? '[needs a quote]' : m)));
  plan.quotes = plan.quotes.filter(q => !drop.has(q.id));
  const known = new Set(ctx.pages.map(p => p.page));
  plan.blocks.forEach(b => { b.reading_pages = (b.reading_pages || []).filter(p => known.has(p)); b.cites = (b.cites || []).filter(p => known.has(p)); });
  return did;
}

// Verified quotes are rewritten with the textbook's own characters.
function settleQuotes(plan, ctx) { for (const q of plan.quotes) { const r = checkQuote(q, ctx.pages); if (r.ok) q.text = r.text; } }
const fillQuotes = (text, plan) => String(text || '').replace(TOKEN, (_, id) => { const q = plan.quotes.find(x => x.id === id); return q ? `“${q.text}” (p${q.pages.length > 1 ? 'p' : ''}. ${q.pages.join('–')})` : '[needs a quote]'; });
module.exports = { checkPlan, repairPlan, settleQuotes, fillQuotes, fields, total, mentioned, HOMEWORK };
