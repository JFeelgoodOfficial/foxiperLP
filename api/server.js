// The door Foxiper knocks on. Listens on this Mac only, needs the token, and has no way to approve a plan:
// it is handed service.forFoxiper(), which doesn't contain one.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { label } = require('../core/dates');
const { KINDS, GROUPS } = require('../core/defaults');
const { fillQuotes } = require('../checks/plan');

const CODES = { not_found: 404, bad_input: 400, busy: 409, needs_setup: 409, model_unavailable: 503, limit_reached: 429, unauthorized: 401 };
const STATUS = { empty: 'not planned yet', draft: 'a draft waiting for your review', attention: 'a draft with something to fix', approved: 'approved' };
const short = (t, n = 390) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t);
const oops = (code, message) => Object.assign(new Error(message), { code });
const need = (b, k) => { if (typeof b[k] !== 'string' || !b[k].trim()) throw oops('bad_input', `I need ${k.replace('_', ' ')} for that.`); return b[k].trim(); };

function routes(api, hooks) {
  const mayDraft = () => { const w = hooks.ready?.(); if (w) throw oops('needs_setup', w); };
  const title = id => api.units().find(u => u.unit_id === id)?.title || 'that unit';
  return [
    ['GET', /^\/v1\/units$/, () => { const units = api.units(); return { units, say: units.length ? `You have ${units.length} unit${units.length === 1 ? '' : 's'}: ${units.map(u => `${u.title}, ${u.days_planned} days planned and ${u.days_approved} approved`).join('; ')}.` : 'There are no units yet. Open the Lesson Planner to set one up.' }; }],
    ['GET', /^\/v1\/units\/([^/]+)\/roadmap$/, ([id], _, q) => { const rows = api.roadmap(id, q.get('from'), q.get('to')); return { rows, say: rows.length ? rows.slice(0, 5).map(r => `${label(r.date)}: ${r.focus.split('\n')[0]}${r.pages ? `, pages ${r.pages}` : ''}`).join('. ') + (rows.length > 5 ? `. And ${rows.length - 5} more days.` : '.') : `The roadmap for ${title(id)} is empty for those days.` }; }],
    ['POST', /^\/v1\/plans\/draft$/, (_, b) => { mayDraft(); const j = api.draftDay(need(b, 'unit_id'), need(b, 'date'), b.request); return { job_id: j.job_id, say: `I'm drafting ${label(b.date)}. You'll get a notification when it's ready for your review.` }; }],
    ['POST', /^\/v1\/weeks\/draft$/, (_, b) => { mayDraft(); const j = api.draftWeek(need(b, 'unit_id'), need(b, 'week_of'), b.request); return { job_id: j.job_id, dates: j.dates, skipped: j.skipped, say: `I'm drafting ${j.dates.length} day${j.dates.length === 1 ? '' : 's'}. You'll get a notification when they're ready for your review.` }; }],
    ['POST', /^\/v1\/weeks\/revise$/, (_, b) => { mayDraft(); const j = api.reviseWeek(need(b, 'unit_id'), need(b, 'week_of'), need(b, 'notes')); return { job_id: j.job_id, say: 'I passed your notes along. Suggested changes will wait for your yes or no in the Lesson Planner.' }; }],
    ['GET', /^\/v1\/plans\/([^/]+)\/([^/]+)$/, ([id, date], _, q) => {
      const v = api.plan(id, date), p = v.plan;
      const out = { status: v.status, version: v.version || 0, summary: p ? short(`${p.title}. ${p.blocks.map(x => `${KINDS[x.kind]} ${x.minutes} min`).join(', ')}.`) : '', problems: v.issues.map(i => i.message), waiting_suggestion: !!v.proposal, say: short(p ? `${v.label} is ${STATUS[v.status]}. ${p.title}. ${p.objective}` : `${v.label} is not planned yet.`) };
      if (q.get('detail') === 'full' && p) out.plan = { title: p.title, objective: fillQuotes(p.objective, p), standards: p.standards, materials: p.materials.map(m => fillQuotes(m, p)), blocks: p.blocks.map(x => ({ section: KINDS[x.kind], minutes: x.minutes, teacher_does: fillQuotes(x.teacher_does, p), students_do: fillQuotes(x.students_do, p), prompt: fillQuotes(x.prompt, p) })), differentiation: Object.fromEntries(Object.entries(GROUPS).map(([k, n]) => [n, fillQuotes(p.differentiation[k], p)])), absent_catch_up: fillQuotes(p.absent_catch_up, p) };
      return out;
    }],
    ['POST', /^\/v1\/plans\/([^/]+)\/([^/]+)\/export$/, async ([id, date]) => { const r = await api.exportPlan(id, date); return { ...r, say: `Saved as ${path.basename(r.path)}${r.is_draft ? '. It is marked DRAFT because you haven\'t approved it' : ''}.` }; }],
    ['POST', /^\/v1\/plans\/([^/]+)\/([^/]+)\/open$/, ([id, date]) => { api.plan(id, date); hooks.open?.(id, date); return { say: `I opened ${label(date)} in the Lesson Planner. Only you can approve a plan.` }; }],
    ['GET', /^\/v1\/jobs\/([^/]+)$/, ([id]) => { const j = api.job(id); return { state: j.state, progress: j.progress, result: j.result, problem: j.error, say: short(j.state === 'done' ? j.result?.say || 'Done.' : j.state === 'failed' ? j.error.message : `${j.title}. ${j.progress || 'Waiting for its turn'}.`) }; }],
  ];
}

function readBody(req) {
  return new Promise((res, rej) => {
    let s = '';
    req.on('data', d => { s += d; if (s.length > 200000) { rej(oops('bad_input', 'That message is too long.')); req.destroy(); } });
    req.on('end', () => { try { const b = s ? JSON.parse(s) : {}; if (!b || typeof b !== 'object' || Array.isArray(b)) throw 0; res(b); } catch { rej(oops('bad_input', 'I couldn’t read that request.')); } });
    req.on('error', rej);
  });
}
// file: where the port and token are written, readable only by her account.
function startApi(api, { file, hooks = {} }) {
  const token = crypto.randomBytes(32).toString('hex'), want = Buffer.from(`Bearer ${token}`), table = routes(api, hooks);
  const server = http.createServer(async (req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
    try {
      const got = Buffer.from(req.headers.authorization || '');
      if (req.headers.origin || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || got.length !== want.length || !crypto.timingSafeEqual(got, want)) throw oops('unauthorized', 'That request isn’t allowed.');
      const url = new URL(req.url, 'http://127.0.0.1'), hit = table.map(([m, re, fn]) => [m, url.pathname.match(re), fn]).find(([m, x]) => m === req.method && x);
      if (!hit) throw oops('not_found', /approve|final/i.test(url.pathname) ? 'Only you can approve a plan, in the Lesson Planner.' : 'The Lesson Planner doesn’t know that request.');
      const out = await hit[2](hit[1].slice(1).map(decodeURIComponent), req.method === 'POST' ? await readBody(req) : {}, url.searchParams);
      send(200, { ok: true, ...out, say: short(out.say) });
    } catch (e) {
      const known = CODES[e.code]; if (!known) console.error(e);
      send(known || 500, { ok: false, error: known ? e.code : 'error', say: short(known ? e.message : 'Something went wrong in the Lesson Planner.') });
    }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      fs.rmSync(file, { force: true }); fs.writeFileSync(file, JSON.stringify({ port, token, pid: process.pid }), { mode: 0o600 });
      resolve({ port, token, stop: () => { fs.rmSync(file, { force: true }); server.close(); server.closeAllConnections?.(); } });
    });
  });
}
module.exports = { startApi };
