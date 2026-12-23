const { test, after } = require('node:test');
after(() => require('../ingest/ocr').stopOcr());
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.LP_PRACTICE_MS = '0';
const { checkQuote } = require('../checks/quotes');
const { checkPlan, repairPlan, mentioned } = require('../checks/plan');
const { detectPrinted, correctPrinted } = require('../ingest/pdf');
const { parseStandards } = require('../core/standards');
const dates = require('../core/dates');
const { Service, pagesIn, shapePlan } = require('../core/service');
const practice = require('../model/practice');
const { SETTINGS } = require('../core/defaults');
const SAMPLE = path.join(__dirname, '../samples/Sample unit.pdf');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lp-'));

const PG = [{ source_id: 'a', page: 10, text: '“You’ve built something,” he said at last. It was not praise. She was well-\nknown for si-\nlence.' }, { source_id: 'a', page: 11, text: 'Tomas looked up. The ﬁrst boat — hers — was gone.' }, { source_id: 'a', page: 14, text: 'It rained.' }];
const q = (text, ...pages) => checkQuote({ text, pages }, PG);
test('quotes: exact words pass; spacing, curly marks, ligatures and line breaks may differ', () => {
  assert.equal(q("You've built something", 10).text, 'You’ve built something');
  assert.equal(q('known for silence', 10).text, 'known for silence');
  assert(q('She was well-known', 10).ok); assert(q('The first boat - hers - was gone', 11).ok);
  assert.equal(q('for silence. Tomas looked up.', 10, 11).text, 'for silence. Tomas looked up.');
});
test('quotes: changed words, wrong pages, trims and edits fail', () => {
  assert(!q('It was not a praise', 10).ok); assert(!q('it was not praise', 10).ok); assert(!q('t was not praise', 10).ok);
  assert.deepEqual(q('It was not praise', 11).found, [10]); assert.deepEqual(q('It was not praise', 10, 11).found, [10]);
  assert.deepEqual(q('for silence. Tomas looked up.', 10).found, [10, 11]);
  assert.match(q('It was ... praise', 10).reason, /ellipses/); assert.match(q('It [really] was not praise', 10).reason, /brackets/);
  assert.match(q('It rained', 99).reason, /p\. 14/); assert(!q('gone. It rained', 11, 14).ok); assert(!q('', 10).ok);
});

const ctx = o => ({ pages: PG, words: { 10: 400, 11: 90 }, standards: [{ code: 'E4.1A' }], settings: SETTINGS, ...o });
const blk = (kind, minutes, o) => ({ kind, minutes, teacher_does: '', students_do: 'x', prompt: '', if_behind: '', uses_groups: false, reading_mode: 'none', reading_pages: [], cites: [], ...o });
const good = () => shapePlan({ title: 't', objective: 'Do it.', standards: ['E4.1A'], materials: ['Book p. 10'], blocks: [blk('warm', 5), blk('direct', 10, { teacher_does: 'Show {{Q1}}' }), blk('read', 20), blk('exit', 10)], differentiation: { iep: 'a', ell: 'b', advanced: 'c', struggling: 'd' }, absent_catch_up: 'In class.', quotes: [{ id: 'Q1', text: 'It was not praise', pages: [10] }] });
const codes = (p, c = ctx()) => checkPlan(p, c).filter(i => i.level === 'error').map(i => i.code);
test('a clean plan passes, and each planted mistake is stopped', () => {
  assert.deepEqual(codes(good()), []);
  const bad = (f, code) => { const p = good(); f(p); assert(codes(p).includes(code), code); };
  bad(p => { p.blocks[2].minutes = 22; }, 'time'); bad(p => { p.quotes[0].pages = [11]; }, 'quote'); bad(p => { p.quotes[0].text = 'It was hardly praise'; }, 'quote'); bad(p => { p.quotes = []; }, 'quote');
  bad(p => { p.blocks[2].students_do = 'Finish this at home.'; }, 'homework'); bad(p => { p.assessment = 'Homework check'; }, 'homework'); bad(p => { p.standards = ['E4.9Z']; }, 'standards');
  bad(p => { p.objective = 'Read pp. 10-12'; }, 'page'); bad(p => { p.differentiation.ell = ''; }, 'groups'); bad(p => { p.absent_catch_up = ' '; }, 'absent'); bad(p => { p.blocks.pop(); p.blocks[2].minutes = 30; }, 'section');
});
test('reading that can’t fit, rushed moves and loose quotes are noted', () => {
  const p = good(); Object.assign(p.blocks[2], { kind: 'talk', uses_groups: true, prompt: 'He said “It was a strange kind of praise” once.' }); p.blocks[1].reading_mode = 'aloud'; p.blocks[1].reading_pages = [10]; p.blocks[1].minutes = 2; p.blocks[2].minutes = 28;
  const n = checkPlan(p, ctx()).map(i => i.code); for (const c of ['reading', 'move', 'loose']) assert(n.includes(c), c);
});
test('her own edits get notes for tone rules, but never a false quote or wrong clock', () => {
  const p = good(); p.objective = ''; p.assessment = 'homework'; assert.deepEqual(codes(p, ctx({ byTeacher: true })), []);
  p.quotes[0].pages = [11]; assert.deepEqual(codes(p, ctx({ byTeacher: true })), ['quote']);
});
test('repair fixes the clock, drops bad quotes and unknown standards, and says so', () => {
  for (const m of [3, 60]) { const p = good(); p.blocks[2].minutes = m; p.quotes[0].text = 'made up words here'; p.standards.push('X1'); const did = repairPlan(p, ctx()); assert.equal(p.blocks.reduce((a, b) => a + b.minutes, 0), 45); assert.match(p.blocks[1].teacher_does, /\[needs a quote\]/); assert.deepEqual(p.standards, ['E4.1A']); assert.equal(did.length, 3); assert.deepEqual(codes(p), ['gap']); }
});
test('page mentions are read in the ways teachers write them', () => assert.deepEqual(mentioned('p. 5, pp. 7–9 and page 12; Map 3'), [5, 7, 8, 9, 12]));

test('printed page numbers: offsets, breaks, gaps, and her corrections', () => {
  const mk = a => a.map((c, i) => ({ pdf: i + 1, candidates: c }));
  assert.deepEqual(detectPrinted(mk([[], [210], [211, 3], [], [213], [214]]), null).map(p => p.printed), [209, 210, 211, 212, 213, 214]);
  assert.deepEqual(detectPrinted(mk([[1], [2], [3], [40], [41], [42]]), null).map(p => p.printed), [1, 2, 3, 40, 41, 42]);
  assert.deepEqual(detectPrinted(mk([[], [], []]), ['i', '7', '8']).map(p => p.printed), [null, 7, 8]);
  assert.deepEqual(detectPrinted(mk([[], [], []]), null).map(p => p.printed), [null, null, null]);
  const fixed = correctPrinted(detectPrinted(mk([[1], [2], [3], [40], [41], [42]]), null).map((p, i) => ({ ...p, pdf: i + 1 })), 5, 51); assert.deepEqual(fixed.map(p => p.printed), [1, 2, 3, 50, 51, 52]);
});
test('dates and page lists', () => {
  assert.deepEqual(dates.classDays({ start: '2027-01-14', end: '2027-01-20', no_school: ['2027-01-18'] }), ['2027-01-14', '2027-01-15', '2027-01-19', '2027-01-20']);
  assert.equal(dates.monday('2027-01-17'), '2027-01-11'); assert(!dates.isDate('2027-02-30'));
  assert.deepEqual(pagesIn('210-12, 215'), [210, 211, 212, 215]);
});
test('standards: TEKS outline and plain lists', () => {
  const r = parseStandards('(a) Introduction. (1) Not this.\n(c) Knowledge and skills.\n(1) Oral language. The student develops skills. The student is expected to:\n(A) engage in talk;\n(B) follow directions; and\n(C) speak.\n(2) Reading. The student is expected to:\n(A) use print, including:\n(i) one thing; and\n(ii) two things.');
  assert.deepEqual(r.map(x => x.code), ['E4.1A', 'E4.1B', 'E4.1C', 'E4.2A', 'E4.2A.i', 'E4.2A.ii']);
  assert.equal(parseStandards('A.1: first standard\nA.2: second standard\nA.3: third standard\nA.4: fourth standard\nA.5: fifth standard').length, 5);
});
test('outline, line by line: her dates win, nothing disappears', () => {
  const days = ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'], r = practice.outlineRows('Intro day\nJan 13: Groups, pp. 5-6\nNext part\n2/20: Too late\n1/13 also this', days);
  assert.deepEqual(r.rows.map(x => [x.date, x.focus, x.pages]), [['2027-01-11', 'Intro day', ''], ['2027-01-13', 'Groups, pp. 5-6\nalso this', '5-6'], ['2027-01-14', 'Next part', '']]); assert.equal(r.needs_teacher_input.length, 1);
});

async function ready(ask) {
  const d = tmp(), s = new Service({ home: d + '/home', data: d + '/data', ask }); s.saveSettings({ provider: 'practice' });
  const u = s.createUnit({ title: 'U', start: '2027-01-11', end: '2027-01-29', no_school: [] }), j = s.addSource(u.id, { file: SAMPLE }); await j.done; assert.equal(j.state, 'done', j.error?.message);
  s.saveRow(u.id, { date: '2027-01-11', focus: 'Day one', pages: '213-214' }); return { s, id: u.id, d };
}
test('the sample PDF reads correctly, scanned page included', async () => {
  const { s, id } = await ready(); const pages = s.book(id).pages.map(p => p.page); assert.deepEqual(pages, [208, 209, 210, 211, 212, 213, 214, 215, 216]);
  assert(s.findQuote(id, 'Did he forget?', 213).ok); assert.deepEqual(s.findQuote(id, 'There was no line', 214).pages, [215]); assert(s.page(id, 216).ocr); assert.match(s.page(id, 216).text, /Tomas asks one question/);

});
test('a draft with a false quote gets one retry; if it fails again the quote is removed and approval is refused', async () => {
  let calls = 0, sent = [];
  const { s, id } = await ready(async o => { calls++; sent.push(o.prompt); const p = await practice.ask({ mode: o.mode, ctx: o.ctx }); p.quotes[0].text = 'She loved the ledger dearly'; return p; });
  const j = s.draftDay(id, '2027-01-11'); await j.done; assert.equal(j.state, 'done', j.error?.message); assert.equal(calls, 2); assert.match(sent[1], /failed these checks/); assert(/Did\s+he\s+forget/.test(sent[0]) && !/fever\s+took/.test(sent[0]));   // only that day's pages go out
  const v = s.view(id, '2027-01-11'); assert.equal(v.status, 'attention'); assert.throws(() => s.approve(id, '2027-01-11'), /Not yet/); assert(!JSON.stringify(v.plan).includes('dearly'));
  await s.flush();
});
test('approval, edits, and new drafts keep her version safe', async () => {
  const { s, id, d } = await ready(); await s.draftDay(id, '2027-01-11').done; assert.equal(s.approve(id, '2027-01-11').status, 'approved');
  const before = s.view(id, '2027-01-11').plan; await s.draftDay(id, '2027-01-11', { by: 'foxiper' }).done; let v = s.view(id, '2027-01-11'); assert.equal(v.status, 'approved'); assert.deepEqual(v.plan, before); assert(v.proposal);
  s.answerProposal(id, '2027-01-11', false); const p = JSON.parse(JSON.stringify(before)); p.objective = 'New words'; assert.equal(s.editPlan(id, '2027-01-11', p).status, 'draft'); assert(fs.readdirSync(d + '/home/U/_app data/versions').length >= 2);
  assert.throws(() => s.reviseWeek(id, '2027-01-18', 'It went fine'), /no plans/); await s.reviseWeek(id, '2027-01-11', 'Ran long').done; v = s.view(id, '2027-01-11'); assert(v.proposal); assert.equal(v.plan.objective, 'New words');
  await s.flush(); assert(fs.readdirSync(d + '/home/U/Plans')[0].endsWith('.docx')); assert.equal(fs.readdirSync(d + '/home/U/My notes').length, 1);
});
test('jobs run one at a time and can be stopped', async () => {
  let live = 0, most = 0; const { s, id } = await ready(async o => { most = Math.max(most, ++live); await new Promise(r => setTimeout(r, 15)); live--; return practice.ask({ mode: o.mode, ctx: o.ctx }); });
  s.saveRow(id, { date: '2027-01-12', focus: 'Two', pages: '210' }); const a = s.draftDay(id, '2027-01-11'), b = s.draftDay(id, '2027-01-12'); s.cancel(b.job_id); await b.done; assert.equal(a.state, 'done'); assert.equal(b.error.code, 'cancelled'); assert.equal(most, 1); assert.equal(s.view(id, '2027-01-12').status, 'empty'); await s.flush();
});
