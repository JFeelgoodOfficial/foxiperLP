// The whole app behind one object. The screens, the local API and the tests all use it.
// approve() is here but is deliberately NOT part of forFoxiper(): only the editor's button reaches it.
const { EventEmitter } = require('events');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { readJson, writeJson, writeFile, safeName, newId } = require('./store');
const dates = require('./dates');
const { SKILLS, SETTINGS, KINDS, GROUPS, PERIOD } = require('./defaults');
const { parseStandards } = require('./standards');
const { readPdf, pageImage, correctPrinted } = require('../ingest/pdf');
const { ocr } = require('../ingest/ocr');
const { makeChunks, unitMap, wordsByPage, words } = require('../ingest/chunks');
const { textOf } = require('../ingest/files');
const { checkPlan, repairPlan, settleQuotes, total } = require('../checks/plan');
const { checkQuote } = require('../checks/quotes');
const { SCHEMAS } = require('../model/schemas');
const { buildPrompt, sourceText } = require('../model/prompt');
const { planDocx, roadmapDocx } = require('../export/docx');
const template = require('../export/template');

const APP = '_app data';
const RESOURCES = { textbook: 'Textbook', pacing: 'Pacing guide', answers: 'Answer key', vocabulary: 'Vocabulary list', assessments: 'Assessments', slides: 'Slides', audio: 'Audio list', other: 'Other' };
const SECRET = new Set(['answers', 'pacing', 'assessments']);
const clone = o => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
class Oops extends Error { constructor(code, message) { super(message); this.code = code; } }

function pagesIn(text) {                                        // "210-212, 215" -> [210,211,212,215]
  const out = [];
  for (const m of String(text || '').matchAll(/(\d{1,4})(?:\s*(?:[-–—]|to)\s*(\d{1,4}))?/g)) { const a = +m[1]; let b = m[2] ? +m[2] : a; if (m[2] && b < a && m[2].length < m[1].length) b = +(m[1].slice(0, -m[2].length) + m[2]); for (let n = a; n <= Math.min(b, a + 80); n++) out.push(n); }
  return [...new Set(out)];
}
const S = (v, n = 6000) => (typeof v === 'string' ? v.replace(/\r/g, '').slice(0, n) : '');
const ints = a => (Array.isArray(a) ? [...new Set(a.map(Number).filter(Number.isInteger))].slice(0, 100) : []);
// Whatever arrives, from a model or a screen, becomes a plan of exactly this shape.
function shapePlan(p = {}) {
  return {
    title: S(p.title, 200), objective: S(p.objective), standards: (p.standards || []).map(String).slice(0, 12), materials: (p.materials || []).map(m => S(m, 500)).slice(0, 40),
    blocks: (p.blocks || []).slice(0, 14).map(b => ({ kind: b.kind, minutes: Number(b.minutes), teacher_does: S(b.teacher_does), students_do: S(b.students_do), prompt: S(b.prompt), if_behind: S(b.if_behind), uses_groups: !!b.uses_groups, reading_mode: ['silent', 'aloud'].includes(b.reading_mode) ? b.reading_mode : 'none', reading_pages: ints(b.reading_pages), cites: ints(b.cites) })),
    differentiation: Object.fromEntries(Object.keys(GROUPS).map(k => [k, S(p.differentiation?.[k])])), absent_catch_up: S(p.absent_catch_up), assessment: S(p.assessment),
    skill_step: { skill_id: S(p.skill_step?.skill_id, 40), step: Number(p.skill_step?.step) || 0, how: S(p.skill_step?.how), fallback: S(p.skill_step?.fallback) },
    quotes: (p.quotes || []).slice(0, 40).map(q => ({ id: S(q.id, 12), text: S(q.text, 1500), chunk_id: S(q.chunk_id, 80), source_id: S(q.source_id, 40), pages: ints(q.pages) })),
    outside_text_requests: (p.outside_text_requests || []).map(x => S(x, 500)), needs_teacher_input: (p.needs_teacher_input || []).map(x => S(x, 800)),
  };
}

class Service extends EventEmitter {
  // home: her readable folder. data: the app's private folder. secrets: { get, set } for the API key.
  constructor({ home, data, secrets, ask }) {
    super();
    Object.assign(this, { home, data, secrets: secrets || { get: () => process.env.OPENAI_API_KEY || '', set() {} }, askWith: ask });
    this.jobs = new Map(); this.queue = Promise.resolve(); this.cache = new Map(); this.docTimers = new Map();
    fs.mkdirSync(path.join(home, APP), { recursive: true }); fs.mkdirSync(data, { recursive: true });
  }
  // ---------------------------------------------------------------- settings, skills, standards
  shared(f) { return path.join(this.home, APP, f); }
  settings() { return { ...SETTINGS, ...readJson(path.join(this.data, 'settings.json'), {}) }; }
  saveSettings(patch) {
    const s = this.settings();
    for (const k of Object.keys(SETTINGS)) if (k in patch) s[k] = typeof SETTINGS[k] === 'number' ? Math.min(1000, Math.max(1, Math.round(+patch[k]) || SETTINGS[k])) : typeof SETTINGS[k] === 'boolean' ? !!patch[k] : S(patch[k], 300);
    if (!['codex', 'openai', 'practice'].includes(s.provider)) s.provider = 'codex';
    writeJson(path.join(this.data, 'settings.json'), s);
    if (typeof patch.openaiKey === 'string' && patch.openaiKey.trim()) this.secrets.set(patch.openaiKey.trim());
    return this.settings();
  }
  skills() { return readJson(this.shared('skills.json'), clone(SKILLS)); }
  saveSkill(id, { step, steps }) {
    const all = this.skills(), s = all.find(x => x.id === id); if (!s) throw new Oops('not_found', 'That skill isn’t on the list.');
    if (Array.isArray(steps) && steps.length) s.steps = steps.map(x => S(x, 200)).filter(Boolean).slice(0, 10);
    if (Number.isInteger(step)) s.step = step;
    s.step = Math.max(0, Math.min(s.steps.length, s.step));
    writeJson(this.shared('skills.json'), all); return all;
  }
  standards() { return readJson(this.shared('standards.json'), []); }
  async readStandards({ file, text, prefix }) {
    const rows = parseStandards(file ? await textOf(file) : text || '', /^[A-Z][\w.]{0,9}$/i.test(prefix || '') ? prefix : 'E4');
    if (!rows.length) throw new Oops('bad_input', 'I couldn’t find any standards in that. It should be the state’s English IV document, or a list with one “code: wording” per line.');
    return rows;
  }
  saveStandards(rows) { const r = (rows || []).map(x => ({ code: S(x.code, 30).trim(), text: S(x.text, 1500).trim(), strand: S(x.strand, 200) })).filter(x => x.code && x.text); writeJson(this.shared('standards.json'), r); return r; }

  // ---------------------------------------------------------------- units and textbook files
  unitDirs() { return fs.readdirSync(this.home, { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(this.home, e.name, APP, 'unit.json'))).map(e => path.join(this.home, e.name)); }
  units() { return this.unitDirs().map(d => ({ ...readJson(path.join(d, APP, 'unit.json')), dir: d })).sort((a, b) => String(b.start).localeCompare(a.start)); }
  unit(id) { const u = this.units().find(x => x.id === id); if (!u) throw new Oops('not_found', 'I can’t find that unit.'); return u; }
  saveUnit(u) { const { dir, ...rest } = u; writeJson(path.join(dir, APP, 'unit.json'), rest); }
  unitFields(o, u = {}) {
    const t = S(o.title ?? u.title, 100).trim(), start = o.start ?? u.start, end = o.end ?? u.end;
    if (!t) throw new Oops('bad_input', 'Give the unit a name.');
    if (!dates.isDate(start) || !dates.isDate(end)) throw new Oops('bad_input', 'Choose a first day and a last day.');
    if (end < start) throw new Oops('bad_input', 'The last day is before the first day.');
    return { title: t, start, end, no_school: (o.no_school ?? u.no_school ?? []).filter(dates.isDate).sort() };
  }
  createUnit(o) {
    const f = this.unitFields(o), base = safeName(f.title); let dir = path.join(this.home, base), n = 2;
    while (fs.existsSync(dir)) dir = path.join(this.home, `${base} ${n++}`);
    const u = { id: newId('unit'), ...f, sources: [], created: new Date().toISOString(), dir };
    this.saveUnit(u); return this.unit(u.id);
  }
  updateUnit(id, o) { const u = this.unit(id); Object.assign(u, this.unitFields(o, u)); this.saveUnit(u); return this.unit(id); }
  indexFile(id, sid) { return path.join(this.data, 'index', id, `${sid}.json`); }
  addSource(id, { file, type = 'textbook' }) {
    const u = this.unit(id);
    if (!RESOURCES[type]) throw new Oops('bad_input', 'Choose what kind of file this is.');
    if (!fs.existsSync(file)) throw new Oops('not_found', 'That file isn’t there any more.');
    if (type === 'textbook' && !/\.pdf$/i.test(file)) throw new Oops('bad_input', 'The textbook unit needs to be a PDF.');
    return this.job('read', `Reading ${path.basename(file)}`, async (say) => {
      const src = { id: newId('src'), file, name: path.basename(file), type, teacher_only: SECRET.has(type), confirmed: type !== 'textbook' };
      let data;
      if (type === 'textbook') {
        const pages = await readPdf(file, { ocr, onProgress: say });
        if (!pages.some(p => p.lines.length)) throw new Oops('bad_input', 'I couldn’t read any words in that PDF.');
        data = { pages }; src.page_count = pages.length; src.scanned = pages.filter(p => p.ocr).length; src.unread = pages.filter(p => !p.lines.length).length;
      } else { const text = await textOf(file, { ocr, onProgress: say }); if (!text.trim()) throw new Oops('bad_input', 'I couldn’t read any words in that file.'); data = { text }; src.word_count = words(text); }
      writeJson(this.indexFile(id, src.id), data);
      const now = this.unit(id); now.sources.push(src); this.saveUnit(now); this.cache.delete(id);
      return { source_id: src.id, say: `${src.name} is ready.` };
    });
  }
  removeSource(id, sid) { const u = this.unit(id); u.sources = u.sources.filter(s => s.id !== sid); this.saveUnit(u); fs.rmSync(this.indexFile(id, sid), { force: true }); this.cache.delete(id); return this.unit(id); }
  // The searchable textbook: pieces, page texts and word counts.
  book(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const u = this.unit(id), chunks = [], resources = [], missing = [];
    for (const s of u.sources) {
      const d = readJson(this.indexFile(id, s.id), null);
      if (!d) { missing.push(s.name); continue; }
      if (s.type === 'textbook') chunks.push(...makeChunks(s, d.pages)); else resources.push({ ...s, text: d.text });
    }
    const pages = [];
    for (const c of chunks) { const l = pages[pages.length - 1]; if (l && l.source_id === c.source_id && l.pdf === c.pdf) l.text += '\n' + c.text; else pages.push({ source_id: c.source_id, pdf: c.pdf, page: c.page, ocr: c.ocr, section: c.section, text: c.text }); }
    const b = { chunks, resources, pages, words: wordsByPage(chunks), ocrPages: new Set(pages.filter(p => p.ocr).map(p => p.page)), missing };
    this.cache.set(id, b); return b;
  }
  samples(id, sid) {
    const { pages } = readJson(this.indexFile(id, sid), { pages: [] }), n = pages.length;
    const pick = new Set([Math.floor(n * 0.15), Math.floor(n * 0.5), Math.floor(n * 0.85)]);
    pages.forEach((p, i) => { if (i && p.printed !== null && pages[i - 1].printed !== null && p.printed !== pages[i - 1].printed + 1 && pick.size < 6) pick.add(i); });
    return [...pick].sort((a, b) => a - b).filter(i => pages[i]).map(i => ({ pdf: pages[i].pdf, printed: pages[i].printed, how: pages[i].how, start: (pages[i].lines.find(l => words(l.text) > 3) || {}).text || '' }));
  }
  setPrinted(id, sid, pdf, printed) { const f = this.indexFile(id, sid), d = readJson(f, null); if (!d) throw new Oops('not_found', 'That file needs to be added again.'); d.pages = correctPrinted(d.pages, pdf, printed); writeJson(f, d); this.cache.delete(id); return this.samples(id, sid); }
  confirmPages(id, sid) { const u = this.unit(id), s = u.sources.find(x => x.id === sid); if (!s) throw new Oops('not_found', 'That file isn’t in this unit.'); s.confirmed = true; this.saveUnit(u); return this.unit(id); }
  async image(id, sid, pdf, width = 900) { const s = this.unit(id).sources.find(x => x.id === sid); if (!s || !fs.existsSync(s.file)) throw new Oops('not_found', 'The PDF has moved. Add it again to see its pages.'); return 'data:image/png;base64,' + (await pageImage(s.file, pdf, Math.min(1400, width))).toString('base64'); }
  page(id, n) {
    const { pages } = this.book(id), list = [...new Set(pages.map(p => p.page).filter(x => x != null))].sort((a, b) => a - b);
    const p = pages.find(x => x.page === Number(n)) || pages.find(x => x.page === list[0]);
    if (!p) return null;
    const i = list.indexOf(p.page);
    return { ...p, prev: list[i - 1] ?? null, next: list[i + 1] ?? null, first: list[0], last: list[list.length - 1] };
  }
  findQuote(id, text, page) {
    const { pages } = this.book(id), n = Number(page), r = checkQuote({ text, pages: [n] }, pages);
    if (r.ok) return { ok: true, text: r.text, pages: [n] };
    if (r.found) { const again = checkQuote({ text, pages: r.found }, pages); if (again.ok) return { ok: true, text: again.text, pages: r.found }; }
    return r;
  }

  // ---------------------------------------------------------------- roadmap
  roadFile(u) { return path.join(u.dir, APP, 'roadmap.json'); }
  roadmap(id) {
    const u = this.unit(id), days = dates.classDays(u), r = readJson(this.roadFile(u), { rows: [], questions: [], unplaced: [] });
    return { ...r, rows: r.rows.sort((a, b) => a.date.localeCompare(b.date)), days, map: unitMap(this.book(id).chunks) };
  }
  saveRoad(u, r) { writeJson(this.roadFile(u), { rows: r.rows, questions: r.questions || [], unplaced: r.unplaced || [] }); this.later('road' + u.id, async () => writeFile(path.join(u.dir, 'Roadmap.docx'), await roadmapDocx(u, r.rows))); }
  row(x, origin) { return { id: x.id || newId('row'), date: x.date, focus: S(x.focus, 1000).trim(), pages: S(x.pages, 60).trim(), standards: (x.standards || []).map(String), activity: S(x.activity, 1000).trim(), assessment: S(x.assessment, 400).trim(), skill: S(x.skill, 300).trim(), origin: origin || x.origin || 'hers' }; }
  saveRow(id, x) {
    if (!dates.isDate(x.date)) throw new Oops('bad_input', 'Choose a date for this row.');
    const u = this.unit(id), r = this.roadmap(id), i = r.rows.findIndex(y => y.id === x.id), n = this.row(x, 'hers');
    if (i >= 0) r.rows[i] = n; else r.rows.push(n);
    this.saveRoad(u, r); return this.roadmap(id);
  }
  dropRow(id, rid) { const r = this.roadmap(id); r.rows = r.rows.filter(x => x.id !== rid); this.saveRoad(this.unit(id), r); return this.roadmap(id); }
  answerRow(id, rid, yes) { const r = this.roadmap(id), x = r.rows.find(y => y.id === rid); if (!x) return r; if (yes) x.origin = 'accepted'; else r.rows = r.rows.filter(y => y !== x); this.saveRoad(this.unit(id), r); return this.roadmap(id); }
  async outlineText(file) { return textOf(file, { ocr }); }
  importOutline(id, { text, simple = false }) {
    const u = this.unit(id), days = dates.classDays(u), outline = S(text, 60000).trim();
    if (!outline) throw new Oops('bad_input', 'Paste your outline, or choose the file it’s in.');
    writeFile(path.join(u.dir, 'My notes', 'My original outline.txt'), outline + '\n');
    return this.job('outline', 'Reading your outline', async (say, ctl) => {
      const got = simple ? require('../model/practice').outlineRows(outline, days) : await this.ask('IMPORT_OUTLINE', { OUTLINE: outline, CALENDAR: this.calendar(u), TEACHER_REQUEST: 'Import my outline. Use only dates from the calendar. If a line has no date, place it on the next open class day.' }, { outline, days }, say, ctl);
      const rows = got.rows.filter(r => dates.isDate(r.date)).map(r => this.row({ ...r, id: null, standards: r.standards.filter(c => this.standards().some(s => s.code === c)) }, r.origin === 'suggested' ? 'suggested' : 'hers'));
      // Nothing of hers may vanish: any outline line whose words aren't in the rows is shown to her.
      const flat = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), hay = ' ' + flat(rows.filter(r => r.origin === 'hers').map(r => [r.focus, r.pages, r.activity, r.assessment, r.skill, r.standards.join(' ')].join(' ')).join(' ')) + ' ';
      const unplaced = outline.split('\n').map(l => l.trim()).filter(l => { const w = flat(l).split(' ').filter(x => x.length > 3 && !/^(monday|tuesday|wednesday|thursday|friday|week|january|february|march|april|august|september|october|november|december|pages?)$/.test(x)); return w.length && w.filter(x => hay.includes(` ${x} `)).length / w.length < 0.8; });
      const old = this.roadmap(id); if (old.rows.length) writeJson(path.join(u.dir, APP, 'versions', `roadmap ${Date.now()}.json`), old.rows);
      const keep = old.rows.filter(r => !rows.some(n => n.date === r.date));
      this.saveRoad(u, { rows: [...keep, ...rows], questions: got.needs_teacher_input, unplaced });
      return { say: `Your outline is in: ${rows.length} days.${unplaced.length ? ` ${unplaced.length} lines need a place.` : ''}` };
    });
  }
  suggestRoadmap(id) {
    const u = this.unit(id), r = this.roadmap(id), gaps = r.days.filter(d => !r.rows.some(x => x.date === d));
    if (!gaps.length) throw new Oops('bad_input', 'Every class day already has a row.');
    return this.job('roadmap', 'Filling the open days', async (say, ctl) => {
      const got = await this.ask('ROADMAP', { CALENDAR: this.calendar(u), ROADMAP: r.rows, OUTLINE: '', SOURCE_CHUNKS: 'UNIT MAP (titles, pages, word counts):\n' + r.map.map(m => `${m.title}: pp. ${m.from}-${m.to}, ${m.words} words`).join('\n'), RESOURCES: this.resourceText(id), TEACHER_REQUEST: `Suggest rows only for these open days: ${gaps.join(', ')}` }, { gaps }, say, ctl);
      const known = new Set(this.book(id).pages.map(p => p.page)), now = this.roadmap(id);
      const rows = got.rows.filter(x => gaps.includes(x.date) && !now.rows.some(y => y.date === x.date)).map(x => this.row({ ...x, id: null, pages: pagesIn(x.pages).every(p => known.has(p)) ? x.pages : '', standards: x.standards.filter(c => this.standards().some(s => s.code === c)) }, 'suggested'));
      this.saveRoad(u, { ...now, rows: [...now.rows, ...rows], questions: got.needs_teacher_input });
      return { say: `${rows.length} suggested days are waiting for your yes or no.` };
    });
  }

  // ---------------------------------------------------------------- plans
  planFile(u, date) { return path.join(u.dir, APP, 'plans', `${date}.json`); }
  rawPlan(u, date) { return readJson(this.planFile(u, date), null); }
  ctx(id, byTeacher = true) { const b = this.book(id); return { pages: b.pages, words: b.words, ocrPages: b.ocrPages, standards: this.standards(), settings: this.settings(), byTeacher }; }
  view(id, date, ctx) {
    const u = this.unit(id), p = this.rawPlan(u, date), row = this.roadmap(id).rows.find(r => r.date === date && r.origin !== 'suggested') || null;
    const base = { unit_id: id, date, label: dates.label(date), day: dates.dayName(date), row, day_number: dates.classDays(u).indexOf(date) + 1 };
    if (!p || !p.draft) return { ...base, status: 'empty', plan: null, issues: [], proposal: p?.proposal || null };
    const issues = checkPlan(p.draft.plan, ctx || this.ctx(id)), approved = !!p.approved && same(p.approved.plan, p.draft.plan);
    return { ...base, status: approved ? 'approved' : issues.some(i => i.level === 'error') ? 'attention' : 'draft', plan: p.draft.plan, by: p.draft.by, practice: !!p.draft.practice, changed_by_app: p.draft.changes || [], approved_at: p.approved?.at || null, issues, proposal: p.proposal || null, version: p.version || 1 };
  }
  week(id, of) {
    const mon = dates.monday(dates.isDate(of) ? of : dates.today()), u = this.unit(id), ctx = this.ctx(id), days = dates.classDays(u);
    return { monday: mon, days: dates.weekDays(mon).map(d => ({ ...this.view(id, d, ctx), school: days.includes(d), reason: u.no_school.includes(d) ? 'No school' : d < u.start ? 'Before this unit' : d > u.end ? 'After this unit' : '' })) };
  }
  keep(u, date, why) { const p = this.rawPlan(u, date); if (p?.draft) writeJson(path.join(u.dir, APP, 'versions', `${date} ${new Date().toISOString().replace(/[:.]/g, '-')} ${why}.json`), p); }
  put(u, date, p) { p.version = (p.version || 0) + 1; p.saved = new Date().toISOString(); writeJson(this.planFile(u, date), p); this.later(u.id + date, () => this.writePlanDoc(u.id, date)); this.emit('changed', { unit_id: u.id, date }); }
  editPlan(id, date, plan) {
    const u = this.unit(id), p = this.rawPlan(u, date); if (!p?.draft) throw new Oops('not_found', 'There is no plan for that day yet.');
    const next = shapePlan(plan); settleQuotes(next, this.ctx(id));
    if (same(next, p.draft.plan)) return this.view(id, date);
    if (Date.now() - (p.kept || 0) > 5 * 60 * 1000 || (p.approved && same(p.approved.plan, p.draft.plan))) { this.keep(u, date, 'before edit'); p.kept = Date.now(); }
    p.draft.plan = next; p.draft.edited = true; this.put(u, date, p); return this.view(id, date);
  }
  approve(id, date) {
    const v = this.view(id, date); if (!v.plan) throw new Oops('not_found', 'There is no plan for that day yet.');
    const bad = v.issues.find(i => i.level === 'error'); if (bad) throw new Oops('bad_input', `Not yet. ${bad.message}`);
    const u = this.unit(id), p = this.rawPlan(u, date); this.keep(u, date, 'approved');
    p.approved = { plan: clone(p.draft.plan), at: new Date().toISOString() }; this.put(u, date, p);
    const f = path.join(u.dir, APP, 'approvals.json'), log = readJson(f, []);
    log.push({ date, at: p.approved.at, sha256: crypto.createHash('sha256').update(JSON.stringify(p.approved.plan)).digest('hex') }); writeJson(f, log);
    return this.view(id, date);
  }
  answerProposal(id, date, yes) {
    const u = this.unit(id), p = this.rawPlan(u, date); if (!p?.proposal) throw new Oops('not_found', 'There is no suggestion waiting for that day.');
    if (yes) { if (p.draft) this.keep(u, date, 'before suggestion'); p.draft = { ...p.proposal.draft, edited: false }; }
    delete p.proposal;
    if (!p.draft) fs.rmSync(this.planFile(u, date), { force: true }); else this.put(u, date, p);
    this.emit('changed', { unit_id: id, date }); return this.view(id, date);
  }

  // ---------------------------------------------------------------- asking the model
  calendar(u) { return `Unit: ${u.title}\nClass days:\n${dates.classDays(u).map((d, i) => `${d} ${dates.dayName(d)} (day ${i + 1})`).join('\n')}\nNo school: ${u.no_school.join(', ') || 'none listed'}`; }
  resourceText(id) { let left = 5000; return this.book(id).resources.map(r => { const w = r.text.split(/\s+/), take = Math.min(left, w.length); left -= take; return take ? `[${RESOURCES[r.type]}: ${r.name}${r.teacher_only ? ' | TEACHER-ONLY, never show to students' : ''}]\n${w.slice(0, take).join(' ')}${take < w.length ? ' [cut for length]' : ''}` : ''; }).filter(Boolean).join('\n\n'); }
  common(id) {
    const s = this.settings();
    return { CLASS_SIZE: s.classSize, STUDENT_TECH: s.studentTech || 'none', ALLOWED_PROGRAMS: s.allowedPrograms || 'none listed, so do not name any',
      STANDARDS: this.standards().map(x => `${x.code}: ${x.text}`).join('\n') || 'No list has been added. Return an empty standards array.',
      SKILL_LADDERS: this.skills().map(k => `${k.id} (${k.name}), current step ${k.step} of ${k.steps.length}${k.step ? '' : ' (not started)'}\n${k.steps.map((t, i) => `  ${i + 1}. ${t}`).join('\n')}`).join('\n'),
      READING_SPEEDS: `Read aloud: ${s.aloudWpm} words per minute. Silent: ${s.silentWpm} words per minute.` };
  }
  async ask(mode, data, ctx, say, ctl) {
    const s = this.settings();
    if (this.askWith) return this.askWith({ mode, ctx, prompt: buildPrompt({ MODE: mode, ...data }), schema: SCHEMAS[mode], onProgress: say });
    if (s.provider === 'practice') return require('../model/practice').ask({ mode, ctx, onProgress: say });
    const o = { prompt: buildPrompt({ MODE: mode, ...data }), schema: SCHEMAS[mode], onProgress: say, onStart: stop => { ctl.stop = stop; if (ctl.cancelled) stop(); } };
    if (s.provider === 'openai') return require('../model/openai').ask({ ...o, model: s.openaiModel, key: this.secrets.get(), onUsage: u => this.countUsage(u) });
    return require('../model/codex').ask({ ...o, model: s.codexModel });
  }
  countUsage(u) { const f = path.join(this.data, 'usage.json'), all = readJson(f, {}), k = dates.today().slice(0, 7), m = all[k] || { calls: 0, input: 0, output: 0 }; m.calls++; m.input += u.input_tokens || 0; m.output += u.output_tokens || 0; all[k] = m; writeJson(f, all); }
  usage() { return readJson(path.join(this.data, 'usage.json'), {})[dates.today().slice(0, 7)] || { calls: 0, input: 0, output: 0 }; }
  recent(id, date) { return dates.classDays(this.unit(id)).filter(d => d < date).slice(-4).map(d => this.view(id, d)).filter(v => v.plan).map(v => `${v.date} ${v.plan.title}: ${v.plan.blocks.map(b => `${KINDS[b.kind]} ${b.minutes}`).join(', ')}. Skill: ${v.plan.skill_step.skill_id || 'none'} ${v.plan.skill_step.step || ''}`).join('\n'); }
  dayPages(id, date) {
    const r = this.roadmap(id).rows.filter(x => x.origin !== 'suggested'), at = r.find(x => x.date === date), known = new Set(this.book(id).pages.map(p => p.page));
    let pages = pagesIn(at?.pages).filter(p => known.has(p));
    if (!pages.length) for (const x of r.filter(x => x.date < date).reverse()) { pages = pagesIn(x.pages).filter(p => known.has(p)); if (pages.length) break; }   // a day with no pages of its own builds on the last reading
    return pages;
  }
  async writePlan(id, date, mode, data, extra, say, ctl) {
    const b = this.book(id), old = extra.plan, pages = new Set(this.dayPages(id, date));
    if (old) { old.quotes.forEach(q => q.pages.forEach(p => pages.add(p))); old.blocks.forEach(x => [...x.reading_pages, ...x.cites].forEach(p => pages.add(p))); }
    let left = 12000; const chunks = b.chunks.filter(c => pages.has(c.page) && (left -= words(c.text)) > 0);
    if (!chunks.length) throw new Oops('needs_setup', b.chunks.length ? `The roadmap has no textbook pages for ${dates.label(date)}. Add them there first.` : 'Add the unit’s PDF first.');
    const row = this.roadmap(id).rows.find(r => r.date === date) || null;
    const shown = new Set(chunks.map(c => c.page)), ctx = { ...this.ctx(id, false), pages: b.pages.filter(p => shown.has(p.page)) };
    const fields = { ...this.common(id), CALENDAR: this.calendar(this.unit(id)), ROADMAP: row || 'No row for this day.', RECENT_DAYS: this.recent(id, date), RESOURCES: this.resourceText(id), SOURCE_CHUNKS: sourceText(chunks), ...data };
    say(`Reading ${require('../export/docx').pp([...shown])}`);
    const mctx = { ...extra, row, chunks, standards: this.standards() };
    const run = async more => { const p = shapePlan(await this.ask(mode, more ? { ...fields, PLAN: more.plan, TEACHER_REQUEST: more.request } : fields, mctx, say, ctl)); p.quotes.forEach(q => { q.source_id = (chunks.find(c => c.chunk_id === q.chunk_id) || {}).source_id || ''; }); return p; };
    say('Drafting the lesson');
    let plan = await run();
    say(`Checking ${plan.quotes.length} quote${plan.quotes.length === 1 ? '' : 's'} and the clock`);
    // One retry, for problems the model can fix.
    let issues = checkPlan(plan, ctx).filter(i => i.level === 'error' || ['reading', 'move', 'loose', 'standards'].includes(i.code)).filter(i => !(i.code === 'standards' && !ctx.standards.length));
    if (issues.length) {
      say(`Fixing ${issues.length} thing${issues.length === 1 ? '' : 's'} the checks found`);
      const again = await run({ plan, request: `${data.TEACHER_REQUEST}\n\nThe PLAN above is your last draft. It failed these checks. Fix them and return the whole plan:\n${issues.map(i => `- ${i.where}${i.quote ? ` (${i.quote})` : ''}: ${i.message}`).join('\n')}` });
      const bad = p => checkPlan(p, ctx).filter(i => i.level === 'error').length;
      if (bad(again) <= bad(plan)) plan = again;
    }
    const changes = repairPlan(plan, ctx);
    return { plan, changes, practice: this.settings().provider === 'practice' && !this.askWith };
  }
  needDay(id, date) { if (!dates.isDate(date)) throw new Oops('bad_input', 'That date doesn’t look right. Use a date like 2027-01-14.'); if (!dates.classDays(this.unit(id)).includes(date)) throw new Oops('bad_input', `${dates.label(date)} isn’t a class day in this unit.`); }
  async draftOne(id, date, request, by, say, ctl) {
    const out = await this.writePlan(id, date, 'DAILY_PLAN', { TEACHER_REQUEST: `Draft the plan for ${date} (${dates.dayName(date)}).${request ? ` She asks: ${S(request, 2000)}` : ''}` }, {}, say, ctl);
    const u = this.unit(id), p = this.rawPlan(u, date) || {}, draft = { ...out, by, at: new Date().toISOString() };
    if (p.draft) { p.proposal = { draft, reason: request ? `Asked for: ${S(request, 300)}` : 'A fresh draft of this day.', by }; this.put(u, date, p); return 'proposal'; }      // never writes over a plan that exists
    p.draft = draft; this.put(u, date, p); return 'draft';
  }
  draftDay(id, date, { request = '', by = 'app' } = {}) { this.needDay(id, date); return this.job('draft', `Drafting ${dates.label(date)}`, async (say, ctl) => ({ date, say: (await this.draftOne(id, date, request, by, say, ctl)) === 'draft' ? `${dates.label(date)} is drafted and ready for your review.` : `A new version of ${dates.label(date)} is waiting beside your current plan.` }), { unit_id: id, date }); }
  draftWeek(id, of, { request = '', by = 'app' } = {}) {
    if (!dates.isDate(of)) throw new Oops('bad_input', 'That week doesn’t look right. Use a date like 2027-01-11.');
    const w = this.week(id, of), todo = w.days.filter(d => d.school && d.status === 'empty').map(d => d.date), skipped = w.days.filter(d => !todo.includes(d.date)).map(d => ({ date: d.date, reason: d.school ? 'It already has a plan.' : d.reason }));
    if (!todo.length) throw new Oops('bad_input', 'Every class day that week already has a plan.');
    const j = this.job('draft', 'Drafting the week', async (say, ctl) => {
      const failed = [];
      for (const [i, d] of todo.entries()) { try { await this.draftOne(id, d, request, by, t => say(`${dates.dayName(d)}: ${t}`, d), ctl); } catch (e) { if (['cancelled', 'limit_reached', 'model_unavailable'].includes(e.code)) { if (i) e.message += ` ${i} of ${todo.length} days were saved.`; throw e; } failed.push(`${dates.dayName(d)}: ${e.message}`); } }
      if (failed.length === todo.length) throw new Oops('needs_setup', failed[0]);
      return { dates: todo, failed, say: `${todo.length - failed.length} days are drafted and ready for your review.${failed.length ? ' ' + failed.join(' ') : ''}` };
    }, { unit_id: id });
    return Object.assign(j, { dates: todo, skipped });
  }
  redoSection(id, date, index, request = '') {
    const v = this.view(id, date), block = v.plan?.blocks[index]; if (!block) throw new Oops('not_found', 'That section isn’t there.');
    return this.job('redo', `Redoing ${KINDS[block.kind].toLowerCase()}`, async (say, ctl) => {
      const b = this.book(id), pages = new Set([...this.dayPages(id, date), ...v.plan.quotes.flatMap(q => q.pages)]), chunks = b.chunks.filter(c => pages.has(c.page)).slice(0, 80);
      const got = await this.ask('REDO_SECTION', { ...this.common(id), PLAN: v.plan, ROADMAP: v.row || '', SOURCE_CHUNKS: sourceText(chunks), RESOURCES: this.resourceText(id), TEACHER_REQUEST: `Redo block number ${index + 1} (${KINDS[block.kind]}) only. Keep it a ${block.kind} block of ${block.minutes} minutes. Make it clearly different from the current one. Give new quotations ids that PLAN does not already use, and list only the quotations this block needs.${request ? ` She asks: ${S(request, 1000)}` : ''}` }, { plan: v.plan, index, chunks }, say, ctl);
      const u = this.unit(id), p = this.rawPlan(u, date), now = p.draft.plan.blocks[index];
      if (!now || now.kind !== block.kind) throw new Oops('busy', 'The plan changed while I was working, so I left it alone. Try again.');
      const next = clone(p.draft.plan), ids = new Map();
      let n = Math.max(0, ...next.quotes.map(q => +q.id.slice(1) || 0));
      const qs = shapePlan({ quotes: got.quotes }).quotes.map(q => { const have = next.quotes.find(x => x.text === q.text && same(x.pages, q.pages)), nid = have ? have.id : `Q${++n}`; ids.set(q.id, nid); return have ? null : { ...q, id: nid, source_id: (chunks.find(c => c.chunk_id === q.chunk_id) || {}).source_id || '' }; }).filter(Boolean);
      const nb = shapePlan({ blocks: [{ ...got.block, kind: now.kind, minutes: now.minutes }] }).blocks[0];
      for (const k of ['teacher_does', 'students_do', 'prompt', 'if_behind']) nb[k] = nb[k].replace(/\{\{(Q\d+)\}\}/g, (m, q) => (ids.has(q) ? `{{${ids.get(q)}}}` : m));
      next.blocks[index] = nb; next.quotes.push(...qs);
      const changes = repairPlan(next, this.ctx(id));
      this.keep(u, date, 'before redo'); p.draft.plan = next; p.draft.changes = changes; this.put(u, date, p);
      return { date, say: 'Only that section changed. Undo brings the old one back.' };
    }, { unit_id: id, date, index });
  }
  reviseWeek(id, of, notes, by = 'app', edited = '') {
    let text = S(notes, 8000).trim(); if (!text) throw new Oops('bad_input', 'Write a few words about what happened first.');
    if (!dates.isDate(of)) throw new Oops('bad_input', 'That week doesn’t look right. Use a date like 2027-01-11.');
    const u = this.unit(id), w = this.week(id, of), planned = w.days.filter(d => d.plan).map(d => d.date);
    writeFile(path.join(u.dir, 'My notes', `${dates.today()} what happened.txt`), text + '\n');
    if (!planned.length) throw new Oops('bad_input', 'That week has no plans to revise yet. Your notes are saved. Draft the week first.');
    if (edited) text += `\n\nWhat she actually taught, from the copy she edited:\n${S(edited, 20000)}`;
    return this.job('revise', 'Reading your notes', async (say, ctl) => {
      const last = this.week(id, dates.add(w.monday, -7)).days.filter(d => d.plan).map(d => ({ date: d.date, plan: d.plan })), next = w.days.filter(d => d.plan).map(d => ({ date: d.date, plan: d.plan }));
      const got = await this.ask('REVISE_WEEK', { ...this.common(id), CALENDAR: this.calendar(u), ROADMAP: this.roadmap(id).rows, RECENT_DAYS: last, PLAN: next, NOTES: text, TEACHER_REQUEST: `Decide what should change in these planned days: ${planned.join(', ')}` }, { planned }, say, ctl);
      const done = [], failed = [];
      for (const c of got.changes.filter(c => planned.includes(c.date))) {
        const cur = this.view(id, c.date);
        try {
          const out = await this.writePlan(id, c.date, 'REVISE_DAY', { PLAN: cur.plan, NOTES: text, TEACHER_REQUEST: `Change the plan for ${c.date}. ${S(c.instruction, 2000)}` }, { plan: cur.plan }, t => say(`${cur.day}: ${t}`), ctl);
          const p = this.rawPlan(u, c.date); p.proposal = { draft: { ...out, by, at: new Date().toISOString() }, reason: S(c.reason, 600), by }; this.put(u, c.date, p); done.push(c.date);
        } catch (e) { if (['cancelled', 'limit_reached', 'model_unavailable'].includes(e.code)) throw e; failed.push(`${cur.day}: ${e.message}`); }
      }
      return { dates: done, questions: got.needs_teacher_input, failed, say: done.length ? `${done.length} suggested change${done.length === 1 ? '' : 's'} for you to accept or reject.` : 'Nothing in your notes calls for a change to that week.' };
    }, { unit_id: id });
  }

  // ---------------------------------------------------------------- jobs: one at a time
  job(kind, title, run, extra = {}) {
    const j = { job_id: newId('job'), kind, title, state: 'queued', progress: '', result: null, error: null, ...extra }, ctl = {};
    this.jobs.set(j.job_id, j); this.controls = this.controls || new Map(); this.controls.set(j.job_id, ctl);
    if (this.jobs.size > 60) { const k = [...this.jobs].find(([, x]) => ['done', 'failed'].includes(x.state))?.[0]; this.jobs.delete(k); this.controls.delete(k); }
    const tell = () => this.emit('job', { ...j });
    const say = (t, date) => { if (ctl.cancelled) throw new Oops('cancelled', 'Stopped.'); j.progress = t; if (date) j.date = date; tell(); };
    j.done = this.queue = this.queue.then(async () => {
      if (ctl.cancelled) { j.state = 'failed'; j.error = { code: 'cancelled', message: 'Stopped.' }; return tell(); }
      j.state = 'running'; tell();
      try { j.result = await run(say, ctl); j.state = 'done'; } catch (e) { j.state = 'failed'; j.error = { code: e.code || 'error', message: e.message }; if (!e.code) console.error(e); }
      tell();
    });
    Object.defineProperty(j, 'done', { enumerable: false });
    tell(); return j;
  }
  getJob(id) { const j = this.jobs.get(id); if (!j) throw new Oops('not_found', 'I can’t find that job.'); return { ...j }; }
  activeJobs() { return [...this.jobs.values()].filter(j => ['queued', 'running'].includes(j.state)).map(j => ({ ...j })); }
  cancel(id) { const c = this.controls?.get(id); if (c) { c.cancelled = true; c.stop?.(); } return true; }

  // ---------------------------------------------------------------- Word files
  later(key, fn) { clearTimeout(this.docTimers.get(key)?.t); this.docTimers.set(key, { fn, t: setTimeout(() => { this.docTimers.delete(key); Promise.resolve().then(fn).catch(e => console.error('Could not write a Word copy:', e.message)); }, 1500) }); }
  async flush() { const all = [...this.docTimers.values()]; this.docTimers.clear(); for (const x of all) { clearTimeout(x.t); await Promise.resolve().then(x.fn).catch(e => console.error(e.message)); } }
  template() { const m = readJson(this.shared('template.json'), null), f = this.shared('template.docx'); return m && fs.existsSync(f) ? { ...m, buf: fs.readFileSync(f) } : null; }
  templateInfo() { const t = this.template(); return t ? { name: t.name, kind: t.kind, map: t.map, ...pick(template.analyze(t.buf), ['slots', 'fields']) } : null; }
  setTemplate(file) { const buf = fs.readFileSync(file), a = template.analyze(buf); fs.copyFileSync(file, this.shared('template.docx')); writeJson(this.shared('template.json'), { name: path.basename(file), kind: a.kind, map: a.map }); return this.templateInfo(); }
  mapTemplate(map) { const m = readJson(this.shared('template.json'), null); if (!m) throw new Oops('needs_setup', 'Add your school’s template first.'); m.map = Object.fromEntries(Object.entries(map).filter(([, v]) => v?.slot).map(([k, v]) => [k, { slot: String(v.slot), mode: v.mode === 'replace' ? 'replace' : 'add' }])); writeJson(this.shared('template.json'), m); return this.templateInfo(); }
  dropTemplate() { fs.rmSync(this.shared('template.json'), { force: true }); fs.rmSync(this.shared('template.docx'), { force: true }); return null; }
  docOpts(u) { return { unit: u.title, standards: this.standards() }; }
  // The readable copy kept beside the app's own files. Always one day per file, in the app's plain layout.
  async writePlanDoc(id, date) { const u = this.unit(id), v = this.view(id, date); if (v.plan) writeFile(path.join(u.dir, 'Plans', `${date} Day ${String(Math.max(0, v.day_number)).padStart(2, '0')}.docx`), await planDocx([{ plan: v.plan, date, approved: v.status === 'approved' }], this.docOpts(u))); }
  async exportPlan(id, date) {
    const u = this.unit(id), v = this.view(id, date), t = this.template(); if (!v.plan) throw new Oops('not_found', 'There is no plan for that day yet.');
    if (t?.kind === 'week') return (await this.exportWeek(id, date))[0];
    return this.writeExport(u, `${date} ${safeName(v.plan.title)}`, [v], t);
  }
  async exportWeek(id, of) {
    const u = this.unit(id), t = this.template(), w = this.week(id, of), have = w.days.filter(d => d.plan); if (!have.length) throw new Oops('not_found', 'That week has no plans yet.');
    if (t?.kind === 'week') return [await this.writeExport(u, `Week of ${w.monday}`, have, t)];
    const out = []; for (const v of have) out.push(await this.writeExport(u, `${v.date} ${safeName(v.plan.title)}`, [v], t)); return out;
  }
  async writeExport(u, name, vs, t) {
    const isDraft = vs.some(v => v.status !== 'approved'), file = path.join(u.dir, 'Exports', `${isDraft ? 'DRAFT ' : ''}${name}.docx`);
    writeFile(file, await planDocx(vs.map(v => ({ plan: v.plan, date: v.date, approved: v.status === 'approved' })), { ...this.docOpts(u), template: t }));
    return { path: file, is_draft: isDraft };
  }
  async readEdited(file) { return { name: path.basename(file), text: S(await textOf(file), 20000) }; }
  // Capitalized words in her notes that aren't in the book or the calendar. They may be student names.
  nameHints(id, text) {
    const book = this.book(id).pages.map(p => p.text).join(' ') + ' Monday Tuesday Wednesday Thursday Friday January February March April May June August September October November December English Socratic Google Canvas TEKS IEP ELL Foxiper I';
    return [...new Set([...String(text).matchAll(/(?<=[a-z,;]\s)([A-Z][a-z]{2,})\b/g)].map(m => m[1]))].filter(w => !new RegExp(`\\b${w}\\b`).test(book)).slice(0, 5);
  }

  overview() { return { settings: this.settings(), hasKey: !!this.secrets.get(), units: this.units().map(u => ({ ...u, days: dates.classDays(u).length })), skills: this.skills(), standards: this.standards(), template: this.templateInfo(), jobs: this.activeJobs(), home: this.home, today: dates.today(), usage: this.usage(), kinds: KINDS, groups: GROUPS, period: PERIOD, resources: RESOURCES }; }

  // Everything Foxiper may do. No approve, no delete, no edit.
  forFoxiper() {
    const s = this;
    return Object.freeze({
      units: () => s.units().map(u => { const v = dates.classDays(u).map(d => s.rawPlan(u, d)); return { unit_id: u.id, title: u.title, start: u.start, end: u.end, days_planned: v.filter(p => p?.draft).length, days_approved: v.filter(p => p?.approved && same(p.approved.plan, p.draft?.plan)).length }; }),
      roadmap: (id, from, to) => s.roadmap(id).rows.filter(r => (!from || r.date >= from) && (!to || r.date <= to)).map(({ date, focus, pages, activity, assessment, origin }) => ({ date, focus, pages, activity, assessment, origin })),
      draftDay: (id, date, request) => s.draftDay(id, date, { request, by: 'foxiper' }),
      draftWeek: (id, of, request) => s.draftWeek(id, of, { request, by: 'foxiper' }),
      reviseWeek: (id, of, notes) => s.reviseWeek(id, of, notes, 'foxiper'),
      plan: (id, date) => { s.needDay(id, date); return s.view(id, date); },
      exportPlan: (id, date) => { s.needDay(id, date); return s.exportPlan(id, date); },
      job: id => s.getJob(id),
    });
  }
}
const pick = (o, k) => Object.fromEntries(k.map(x => [x, o[x]]));
module.exports = { Service, Oops, pagesIn, shapePlan };
