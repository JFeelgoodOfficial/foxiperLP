'use strict';
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], root = $('#root');
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const clone = o => JSON.parse(JSON.stringify(o));
const S = { screen: 'week', unit: null, week: null, date: null, view: null, wk: null, road: null, page: null, hl: '', pic: null, showPic: false, grp: 'iep', undo: [], notes: '', edited: null, jobs: new Map(), o: null, find: null, samples: {}, codex: null };
let K, G, anim = '';

const call = async (m, ...a) => { const r = await lp.call(m, ...a); if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code }); return r.value; };
const toast = (t, ms = 4200) => { const e = $('#toast'); e.textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => { e.textContent = ''; }, Math.max(ms, t.length * 60)); };
const safely = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, 7000); if (!e.code) console.error(e); } };
const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const dow = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
const plus = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const unit = () => S.o.units.find(u => u.id === S.unit);
const sum = b => b.reduce((a, x) => a + (x.minutes || 0), 0);
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const pp = a => { const s = [...new Set(a)].sort((x, y) => x - y), o = []; for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; o.push(i === j ? s[i] : `${s[i]}–${s[j]}`); i = j; } return o.join(', '); };

// ------------------------------------------------------------------ pieces
const strip = (bl, big, drop) => `<div class="strip ${big ? '' : 's'} ${drop ? 'drop' : ''}" ${big ? '' : `role="img" aria-label="${bl.map(b => K[b.kind] + ' ' + b.minutes + ' minutes').join(', ')}"`}>${bl.map((b, i) => `<div class="b ${b.kind} ${b.minutes < 5 ? 'tiny' : ''}" style="flex-grow:${b.minutes};--i:${i}" title="${K[b.kind]}, ${b.minutes} min">${big ? `<b>${b.minutes}</b><span>${b.minutes > 4 ? K[b.kind].split(' or ')[0] : ''}</span>` : ''}</div>`).join('')}${big ? grips(bl) : ''}</div>`;
const grips = bl => { let t = 0; const all = sum(bl); return bl.slice(0, -1).map((b, i) => { t += b.minutes; return `<div class="grip" role="slider" tabindex="0" data-g="${i}" data-k="g${i}" aria-label="Edge between ${K[b.kind]} and ${K[bl[i + 1].kind]}" aria-valuemin="1" aria-valuemax="${b.minutes + bl[i + 1].minutes - 1}" aria-valuenow="${b.minutes}" aria-valuetext="${K[b.kind]} ${b.minutes} minutes" style="left:${t / all * 100}%"></div>`; }).join(''); };
const ICON = { approved: '<path d="M4 10l4 4 8-9"/>', draft: '<path d="M4 16l1-4 8-8 3 3-8 8z"/>', attention: '<path d="M10 3v8M10 15v1"/>', empty: '<circle cx="10" cy="10" r="6"/>' };
const NAME = { approved: 'Approved', draft: 'Draft, ready to review', attention: 'Needs a look', empty: 'Not planned yet' };
const status = s => `<span class="st ${s}"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[s]}</svg>${NAME[s]}</span>`;
const quoteChip = (id, plan, bad) => { const q = plan.quotes.find(x => x.id === id); return q ? `<span class="q ${bad?.has(id) ? 'bad' : ''}" contenteditable="false" data-q="${id}" title="Show this on the page">“${esc(q.text)}” <i>p. ${esc(pp(q.pages))}</i></span>` : `<span class="q bad" contenteditable="false" data-q="${esc(id)}">quote missing</span>`; };
const rich = (t, plan, bad) => esc(t).replace(/\{\{(Q\d+)\}\}/g, (_, id) => quoteChip(id, plan, bad));
const plain = (t, plan) => String(t || '').replace(/\{\{(Q\d+)\}\}/g, (_, id) => { const q = plan.quotes.find(x => x.id === id); return q ? `“${q.text}” (p. ${pp(q.pages)})` : '[needs a quote]'; });
const mix = p => { const k = ['read', 'talk', 'write'].filter(x => p.blocks.some(b => b.kind === x)); return list(k.map(x => ({ read: 'Reading', talk: 'discussion', write: 'writing' }[x]))).replace(/^./, c => c.toUpperCase()); };
const jobs = kinds => [...S.jobs.values()].filter(j => ['queued', 'running'].includes(j.state) && (!kinds || kinds.includes(j.kind)));
const drafting = d => jobs(['draft']).find(j => j.unit_id === S.unit && j.date === d && j.state === 'running');

const header = () => `<div class="band"><div class="wrap bar"><b>Lesson Planner</b>${S.o.units.length ? `<select data-c="unit" data-k="unit" aria-label="Unit">${S.o.units.map(u => `<option value="${u.id}" ${u.id === S.unit ? 'selected' : ''}>${esc(u.title)}</option>`).join('')}<option value="new">New unit…</option></select>` : ''}<nav aria-label="Screens">${[['week', 'Week'], ['day', 'Day'], ['revise', 'Next week'], ['road', 'Roadmap'], ['unit', 'Unit'], ['settings', 'Settings']].filter(([k]) => S.unit || ['settings', 'week'].includes(k)).map(([k, t]) => `<button data-a="go" data-v="${k}" data-k="n${k}" ${S.screen === k ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav></div></div>`;

const greet = () => {
  const ds = S.wk.days.filter(d => d.school), g = s => ds.filter(d => d.status === s).map(d => d.day), e = g('empty'), a = g('attention'), r = g('draft');
  if (!ds.length) return ['No class days this week.', S.wk.days[0].date > unit().end ? 'This unit ends before this week.' : 'This unit starts later.'];
  if (!e.length && !a.length && !r.length) return ['The whole week is approved.', `All ${ds.length} days are ready to export.`];
  const h = a.length ? `${a.length > 3 ? `${a.length} days` : list(a)} ${a.length > 1 ? 'have' : 'has'} something to fix.` : r.length ? `${r.length === ds.length ? 'All ' + r.length + ' days' : r.length > 3 ? r.length + ' days' : list(r)} ${r.length > 1 ? 'are' : 'is'} ready for your review.` : e.length === ds.length ? 'A fresh week to plan.' : `${list(e)} still ${e.length > 1 ? 'need plans' : 'needs a plan'}.`;
  return [h, `${g('approved').length} of ${ds.length} days approved${e.length && e.length < ds.length ? `. ${list(e)} still empty` : ''}.`];
};
const setupLeft = () => { const u = unit(), o = []; if (!u.sources.some(s => s.type === 'textbook')) o.push(['unit', 'Add the unit’s PDF']); else if (u.sources.some(s => s.type === 'textbook' && !s.confirmed)) o.push(['unit', 'Check the page numbers']); if (S.road && !S.road.rows.length) o.push(['road', 'Add your outline']); if (S.o.settings.provider === 'practice' && u.title !== 'Sample unit') o.push(['settings', 'Turn on Codex for real drafts']); if (!S.o.standards.length) o.push(['settings', 'Add the English IV standards']); return o; };

// ------------------------------------------------------------------ screens
const V = {
  start: () => `<main class="start"><div class="strip drop" aria-hidden="true">${[['warm', 5], ['direct', 10], ['write', 13], ['talk', 12], ['exit', 5]].map(([k, m], i) => `<div class="b ${k}" style="flex-grow:${m};--i:${i}"></div>`).join('')}</div><h1>Forty-five minutes, planned from your own book.</h1><p>Add a unit PDF and the outline you already have. You get daily drafts with page numbers you can trust, and nothing is final until you approve it.</p><div class="row"><button class="main" data-a="newUnit" data-k="nu">Set up a unit</button><button class="ghost" data-a="sample" data-k="sm">Try the sample first</button></div></main>`,

  week: () => {
    const [h, p] = greet(), ds = S.wk.days, n = ds.find(d => d.status === 'attention') || ds.find(d => d.status === 'draft'), empties = ds.filter(d => d.school && d.status === 'empty'), left = setupLeft(), busy = jobs(['draft', 'revise', 'redo']).length;
    return `${header()}<div class="hello"><div class="wrap row"><div><div class="row"><button class="ghost small icon" data-a="shift" data-v="-7" data-k="wb" aria-label="Week before">‹</button><span>Week of ${day(S.week)}</span><button class="ghost small icon" data-a="shift" data-v="7" data-k="wf" aria-label="Week after">›</button></div><h1>${h}</h1><p>${p}</p></div><div class="push row">${n ? `<button class="main" data-a="day" data-v="${n.date}" data-k="next">Open ${n.day}</button>` : ''}${empties.length ? `<button class="${n ? 'ghost' : 'main'}" data-a="draftWeek" data-k="dw" ${busy ? 'disabled' : ''}>Draft ${empties.length === 1 ? empties[0].day : `${empties.length} open days`}</button>` : ''}${ds.some(d => d.plan) ? `<button class="${n || empties.length ? 'ghost' : 'main'}" data-a="exportWeek" data-k="ew">Export the week</button>` : ''}</div></div></div>
<main class="wrap"><div class="week ${anim === 'week' ? 'gather' : ''}">${ds.map((d, i) => { const j = drafting(d.date); return `<article class="day ${d.school ? '' : 'off'}" style="--i:${i}"><h2><small>${d.day}, ${day(d.date)}</small>${esc(d.plan?.title || (j ? 'Drafting…' : d.school ? d.row?.focus.split('\n')[0] || 'Open day' : d.reason))}</h2>${d.plan ? strip(d.plan.blocks, 0, anim === 'drop' + d.date) : '<div class="blank"></div>'}<p>${esc(d.plan ? mix(d.plan) : j ? j.progress : d.row?.pages ? `Pages ${d.row.pages}` : d.school ? 'Nothing on the roadmap yet.' : '')}${d.proposal ? '<br><b>A suggestion is waiting</b>' : ''}</p>${d.school || d.plan ? status(d.status) : ''}${d.plan ? `<button data-a="day" data-v="${d.date}" data-k="d${i}">${d.status === 'approved' ? 'View plan' : 'Review plan'}</button>` : d.school ? `<button data-a="draft" data-v="${d.date}" data-k="d${i}" ${busy ? 'disabled' : ''}>${j ? 'Drafting…' : 'Draft this day'}</button>` : ''}</article>`; }).join('')}</div>
<div class="key">${Object.entries(K).map(([k, t]) => `<span><i class="${k}"></i>${t}</span>`).join('')}</div>
${left.length ? `<section class="card" style="margin:0 0 28px"><h2>Still to set up</h2><div class="row" style="margin-top:10px">${left.map(([v, t]) => `<button data-a="go" data-v="${v}" data-k="su${esc(t)}">${t}</button>`).join('')}</div></section>` : ''}
<section class="skills"><div><h2>Skills in progress</h2><p>A step moves up only when you say the last one worked.</p></div><div>${S.o.skills.map(s => `<div class="lad"><b>${esc(s.name)}</b><div class="tabs" role="img" aria-label="Step ${s.step} of ${s.steps.length}">${s.steps.map((_, i) => `<i class="${i < s.step ? 'on' : ''} ${anim === 'skill' + s.id && i === s.step - 1 ? 'new' : ''}"></i>`).join('')}</div><span>${esc(s.step ? s.steps[s.step - 1] : 'Not started')}</span><div class="row"><button class="small icon" data-a="skill" data-v="${s.id}" data-n="${s.step - 1}" data-k="sd${s.id}" aria-label="${esc(s.name)}: back a step" ${s.step ? '' : 'disabled'}>−</button><button class="small" data-a="skill" data-v="${s.id}" data-n="${s.step + 1}" data-k="su${s.id}" ${s.step >= s.steps.length ? 'disabled' : ''}>${s.step ? 'It worked' : 'Start'}</button></div></div>`).join('')}</div></section></main>`;
  },

  day: () => {
    const v = S.view, p = v.plan;
    if (!p) return `${header()}<main class="wrap panel"><h1>${dow(v.date)}, ${day(v.date)}</h1><p>${esc(v.row ? v.row.focus : 'Nothing on the roadmap for this day.')}${v.row?.pages ? ` (pages ${esc(v.row.pages)})` : ''}</p>${v.proposal ? proposal(v) : `<div class="hint" style="margin-top:20px"><p>There’s no plan for this day yet.</p><br><label style="display:block;max-width:560px;margin:auto;text-align:left"><span>Anything you want in it? (optional)</span><input type="text" id="ask" placeholder="Keep it quiet, they had a pep rally" data-k="ask"></label><br><button class="main" data-a="draft" data-v="${v.date}" data-k="dr" ${jobs(['draft']).length ? 'disabled' : ''}>${drafting(v.date) ? 'Drafting…' : `Draft ${v.day}`}</button></div>`}</main>`;
    const bad = new Set(v.issues.filter(i => i.quote).map(i => i.quote)), redo = jobs(['redo'])[0], T = (f, t, ph, label) => `${label ? `<span class="lbl" id="l-${f}">${label}</span>` : ''}<div class="txt" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="${esc(label || ph)}" data-ph="${esc(ph)}" data-f="${f}" data-k="f${f}">${rich(t, p, bad)}</div>`;
    const st = Object.fromEntries(S.o.standards.map(s => [s.code, s.text]));
    return `${header()}<main class="wrap edit"><div>${v.proposal ? proposal(v) : ''}<div class="head"><div class="row"><small>${v.day}, ${day(v.date)}${v.day_number ? `, day ${v.day_number}` : ''}</small><span id="status">${status(v.status)}</span></div><h1 class="txt" contenteditable="plaintext-only" role="textbox" aria-label="Title" data-f="title" data-k="ftitle" data-ph="Title">${esc(p.title)}</h1><span id="stamp">${v.status === 'approved' ? stamp(v) : ''}</span>
<b>Objective</b>${T('objective', p.objective, 'What will students be able to do by the bell?')}<div class="issues" data-w="objective"></div></div>
${v.practice ? '<div class="note2"><b>Practice plan.</b> No AI wrote this. It’s here so you can try the buttons. Switch to Codex in Settings for real drafts.</div>' : ''}${v.changed_by_app.length ? `<div class="note2"><b>The checks changed a few things in this draft</b><br>${v.changed_by_app.map(esc).join('<br>')}</div>` : ''}${p.needs_teacher_input.length || p.outside_text_requests.length ? `<div class="note2"><div class="row"><b>Questions for you</b><button class="small push" data-a="clearQ" data-k="cq">Clear these</button></div>${[...p.needs_teacher_input, ...p.outside_text_requests.map(t => 'Outside text to consider: ' + t)].map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
<div class="total"><span>Drag an edge to change the timing</span><span id="tot">${sum(p.blocks)} of 45 min</span></div><div id="st">${strip(p.blocks, 1)}</div><div class="issues" data-w="blocks"></div><br>
${p.blocks.map((b, i) => { const F = [['teacher_does', 'Teacher'], ['students_do', 'Students'], ['prompt', 'Question or prompt'], ['if_behind', 'If class runs behind']], pages = [...new Set([...b.reading_pages, ...b.cites])]; return `<section class="sec"><div class="min"><input class="${b.kind}" id="m${i}" data-m="${i}" data-k="m${i}" type="number" min="1" max="44" value="${b.minutes}" aria-label="${K[b.kind]} minutes"><small>min</small></div><div class="${redo?.index === i && redo.date === v.date ? 'fade' : ''}"><div class="row"><h3>${K[b.kind]}</h3><button data-a="redo" data-v="${i}" data-k="r${i}" ${jobs(['redo', 'draft', 'revise']).length ? 'disabled' : ''}>${redo?.index === i && redo.date === v.date ? 'Redoing…' : 'Redo this section'}</button></div>
${F.filter(([k]) => b[k] || S.open === `${i}.${k}`).map(([k, l]) => T(`blocks.${i}.${k}`, b[k], 'Write here', l)).join('') || T(`blocks.${i}.students_do`, '', 'What happens here?')}
${pages.length ? `<div class="row">${pages.slice(0, 8).map(n => `<button class="cite" data-a="cite" data-v="${n}" data-k="c${i}-${n}">p. ${n}</button>`).join('')}</div>` : ''}<div class="issues" data-w="blocks.${i}"></div>
<details class="more" data-d="${i}" ${S.details === i ? 'open' : ''}><summary>Change this section</summary><div class="row">${F.filter(([k]) => !b[k]).map(([k, l]) => `<button data-a="field" data-v="${i}.${k}" data-k="af${i}${k}">Add “${l}”</button>`).join('')}</div><div class="grid"><label><span>Kind</span><select data-b="${i}.kind" data-k="bk${i}">${Object.entries(K).map(([k, t]) => `<option value="${k}" ${k === b.kind ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label><span>Pages to read</span><input type="text" data-b="${i}.reading_pages" data-k="bp${i}" value="${esc(pp(b.reading_pages))}" placeholder="210-212"></label><label><span>How they read</span><select data-b="${i}.reading_mode" data-k="bm${i}">${[['none', 'No timed reading'], ['silent', 'Silently'], ['aloud', 'Aloud']].map(([k, t]) => `<option value="${k}" ${k === b.reading_mode ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><div class="row" style="margin-top:10px"><button data-a="move" data-v="${i}" data-n="-1" data-k="mu${i}" ${i ? '' : 'disabled'}>Move earlier</button><button data-a="move" data-v="${i}" data-n="1" data-k="md${i}" ${i < p.blocks.length - 1 ? '' : 'disabled'}>Move later</button><button data-a="split" data-v="${i}" data-k="sp${i}">Add a section after</button><button class="danger" data-a="cut" data-v="${i}" data-k="ct${i}" ${p.blocks.length > 1 ? '' : 'disabled'}>Remove</button></div></details></div></section>`; }).join('')}
<section class="plain"><h3>Support for four groups</h3><div class="groups">${Object.entries(G).map(([k, t]) => `<button data-a="grp" data-v="${k}" data-k="gr${k}" aria-pressed="${S.grp === k}">${t}</button>`).join('')}</div>${T('differentiation.' + S.grp, p.differentiation[S.grp], `How will today’s task reach these students? (${G[S.grp]})`)}<div class="issues" data-w="differentiation"></div></section>
<section class="plain"><h3>If a student was absent</h3>${T('absent_catch_up', p.absent_catch_up, 'Ten minutes or less, during class')}<div class="issues" data-w="absent_catch_up"></div></section>
<section class="plain"><h3>Materials</h3>${T('materials', p.materials.join('\n'), 'One per line')}<div class="issues" data-w="materials"></div></section>
<section class="plain"><h3>Assessment</h3>${T('assessment', p.assessment, 'Quiz, short response, essay, presentation')}<div class="issues" data-w="assessment"></div></section>
<section class="plain"><h3>Standards</h3>${p.standards.map(c => `<div class="std"><b>${esc(c)}</b><span style="flex:1">${esc(st[c] || '')}</span><button class="small" data-a="dropStd" data-v="${esc(c)}" data-k="ds${esc(c)}" aria-label="Remove ${esc(c)}">Remove</button></div>`).join('')}${S.o.standards.length ? `<label style="display:block;margin-top:10px"><span class="lab">Add a standard</span><select data-c="addStd" data-k="as"><option value="">Choose…</option>${S.o.standards.filter(s => !p.standards.includes(s.code)).map(s => `<option value="${esc(s.code)}">${esc(s.code)}  ${esc(s.text.slice(0, 90))}</option>`).join('')}</select></label>` : ''}<div class="issues" data-w="standards"></div></section>
${p.skill_step.how ? `<section class="plain"><h3>Skill being built</h3><p>${esc(plain(p.skill_step.how, p))}</p>${p.skill_step.fallback ? `<p class="tip">If it stalls: ${esc(plain(p.skill_step.fallback, p))}</p>` : ''}</section>` : ''}</div>
<aside aria-label="Textbook page" id="book">${book()}</aside></main>
<div class="foot"><div class="wrap row"><span id="footnote"></span><button class="push" data-a="undo" data-k="un" ${S.undo.length ? '' : 'disabled'}>Undo</button><button data-a="freshDraft" data-k="fd" ${jobs(['draft']).length ? 'disabled' : ''}>New draft</button><span id="ap"></span></div></div>`;
  },

  revise: () => {
    const wait = S.wk.days.filter(d => d.proposal);
    return `${header()}<main class="wrap rev"><section><h1>What happened this week?</h1><p>Write it the way you’d tell a colleague. Leave out student names.</p><textarea id="notes" data-k="notes" aria-label="Notes about this week" placeholder="We ran out of time on Thursday, so nobody finished the exit ticket. The roles worked. A lot of people were out Wednesday.">${esc(S.notes)}</textarea><div id="names"></div>
<div class="row" style="margin-bottom:14px"><button class="small" data-a="edited" data-k="ed">${S.edited ? `Using ${esc(S.edited.name)}` : 'Add a plan you edited in Google Docs'}</button>${S.edited ? '<button class="small" data-a="unedit" data-k="ue">Take it out</button>' : ''}</div>
<label><span>Week to change</span><select data-c="week" data-k="rw">${weeks().map(m => `<option value="${m}" ${m === S.week ? 'selected' : ''}>Week of ${day(m)}</option>`).join('')}</select></label><br><button class="main" data-a="suggest" data-k="sg" ${jobs(['revise']).length ? 'disabled' : ''}>${jobs(['revise']).length ? 'Working on it…' : 'Suggest changes'}</button></section>
<section aria-live="polite">${wait.length ? wait.map(proposal).join('') : `<div class="hint">${S.wk.days.some(d => d.plan) ? 'Suggested changes will appear here, beside your current plans. Nothing changes until you say so.' : 'That week has no plans yet. Draft it first, then come back with your notes.'}</div>`}</section></main>`;
  },

  road: () => {
    const r = S.road, by = d => r.rows.filter(x => x.date === d), off = r.rows.filter(x => !r.days.includes(x.date)), C = (x, k, ph) => `<div class="cell" contenteditable="plaintext-only" role="textbox" aria-label="${ph}, ${day(x.date)}" data-r="${x.id || ''}" data-date="${x.date}" data-f="${k}" data-k="r${x.date}${x.id || ''}${k}" data-ph="${ph}">${esc(x[k])}</div>`;
    const row = x => (x.origin === 'suggested' ? `<div class="rrow sug"><b>${dow(x.date).slice(0, 3)}, ${day(x.date)}<small>Suggested</small></b><div class="ask"><p><b>${esc(x.focus)}</b>${x.pages ? ` (pages ${esc(x.pages)})` : ''}</p><p>${esc([x.activity, x.assessment, x.skill].filter(Boolean).join('. '))}</p><div class="row" style="margin-top:8px"><button class="small main" data-a="rowYes" data-v="${x.id}" data-k="ry${x.id}">Use it</button><button class="small" data-a="rowNo" data-v="${x.id}" data-k="rn${x.id}">No thanks</button></div></div></div>` : `<div class="rrow"><b>${dow(x.date).slice(0, 3)}, ${day(x.date)}${x.origin === 'accepted' ? '<small>From the app</small>' : ''}</b>${C(x, 'focus', 'Focus')}${C(x, 'pages', 'Pages')}${C(x, 'activity', 'Main activity')}${C(x, 'assessment', 'Assessment')}${x.id ? `<button class="small icon" data-a="rowDrop" data-v="${x.id}" data-k="rd${x.id}" aria-label="Remove ${day(x.date)} row">×</button>` : ''}</div>`);
    return `${header()}<main class="wrap panel"><h1>Roadmap</h1><p>Your outline, one row per class day. Your wording stays yours. Anything the app adds is marked until you say yes.</p>
<div class="row" style="margin-top:18px"><button class="${r.rows.length ? '' : 'main'}" data-a="outline" data-k="ol">${r.rows.length ? 'Import a new outline' : 'Import your outline'}</button><button data-a="gaps" data-k="gp" ${jobs(['roadmap']).length || !r.days.some(d => !by(d).length) ? 'disabled' : ''}>Suggest the open days</button></div>
${r.unplaced?.length ? `<div class="note2"><b>These lines from your outline still need a place</b>${r.unplaced.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}${r.questions?.length ? `<div class="note2"><b>Questions about your outline</b>${r.questions.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
<div class="road"><div class="rrow heads"><span>Day</span><span>Focus</span><span>Pages</span><span>Main activity</span><span>Assessment</span><span></span></div>${r.days.map(d => (by(d).length ? by(d).map(row).join('') : row({ date: d, focus: '', pages: '', activity: '', assessment: '' }))).join('')}${off.length ? `<h3 style="margin-top:20px">Not on a class day</h3>${off.map(row).join('')}` : ''}</div></main>`;
  },

  unit: () => {
    const u = unit();
    if (!u) return `${header()}<main class="wrap panel"><h1>Set up a unit</h1>${unitForm({ title: '', start: '', end: '', no_school: [] }, 'Create the unit')}</main>`;
    const books = u.sources.filter(s => s.type === 'textbook'), rest = u.sources.filter(s => s.type !== 'textbook'), R = S.o.resources, reading = jobs(['read'])[0];
    return `${header()}<main class="wrap panel"><h1>${esc(u.title)}</h1><p>${u.days} class days. The PDF stays where it is on your computer.</p>
<section class="card"><h2>Textbook pages</h2>${books.map(s => `<div class="file"><div style="flex:1"><b>${esc(s.name)}</b><br><small>${s.page_count} pages${s.scanned ? `, ${s.scanned} read from pictures` : ''}${s.unread ? `, ${s.unread} with no words found` : ''}</small></div><button class="small" data-a="check" data-v="${s.id}" data-k="ck${s.id}">${s.confirmed ? 'Check pages again' : 'Check page numbers'}</button><button class="small danger" data-a="dropSource" data-v="${s.id}" data-k="xs${s.id}">Remove</button></div>${S.samples.id === s.id ? samples(s) : ''}`).join('')}<div class="row" style="margin-top:14px"><button class="${books.length ? '' : 'main'}" data-a="addBook" data-k="ab" ${reading ? 'disabled' : ''}>${reading ? 'Reading…' : books.length ? 'Add another PDF' : 'Choose the unit PDF'}</button></div></section>
<section class="card"><h2>Other files</h2><p>All optional. Answer keys, pacing guides, and assessments are treated as teacher-only.</p>${rest.map(s => `<div class="file"><div style="flex:1"><b>${esc(s.name)}</b><br><small>${R[s.type]}${s.teacher_only ? ', teacher-only' : ''}, ${s.word_count} words</small></div><button class="small danger" data-a="dropSource" data-v="${s.id}" data-k="xs${s.id}">Remove</button></div>`).join('')}<div class="row" style="margin-top:14px"><select id="rtype" aria-label="Kind of file" style="width:auto">${Object.entries(R).filter(([k]) => k !== 'textbook').map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select><button data-a="addFile" data-k="af" ${reading ? 'disabled' : ''}>Add a file</button></div></section>
<section class="card"><h2>Dates</h2>${unitForm(u, 'Save the dates')}</section></main>`;
  },

  settings: () => {
    const s = S.o.settings, t = S.o.template, opt = (v, h, d) => `<label class="pick"><input type="radio" name="provider" value="${v}" ${s.provider === v ? 'checked' : ''} data-c="provider" data-k="pv${v}"><div><b>${h}</b><br>${d}</div></label>`, F = (k, l, d, type = 'text') => `<label><span>${l}</span><input type="${type}" data-s="${k}" data-k="s${k}" value="${esc(s[k])}">${d ? `<small>${d}</small>` : ''}</label>`;
    return `${header()}<main class="wrap panel"><h1>Settings</h1>
<section class="card"><h2>Who writes the drafts</h2>${opt('codex', 'Codex, with your ChatGPT plan', 'No extra charge. Shares your plan’s usage limits.')}${opt('openai', 'OpenAI API key', 'Pay per use. Useful if you keep hitting the plan’s limits.')}${opt('practice', 'Practice mode', 'No AI and nothing sent anywhere. Generic plans for trying the app.')}
${s.provider === 'codex' ? `<div class="row" style="margin-top:14px"><button data-a="codex" data-k="cx">Check Codex</button><span>${esc(S.codex || '')}</span></div><div class="grid">${F('codexModel', 'Model (optional)', 'Leave blank to use Codex’s own choice.')}</div>` : ''}${s.provider === 'openai' ? `<div class="grid"><label><span>API key</span><input type="password" id="key" data-k="key" placeholder="${S.o.hasKey ? 'Saved. Type a new one to replace it.' : 'sk-…'}" autocomplete="off"></label><label><span>Model</span><input type="text" data-s="openaiModel" data-k="som" list="models" value="${esc(s.openaiModel)}"><datalist id="models">${(S.models || []).map(m => `<option>${esc(m)}</option>`).join('')}</datalist></label></div><div class="row" style="margin-top:12px"><button data-a="key" data-k="kb">Save the key and list models</button><span>This month: ${S.o.usage.calls} requests, ${Math.round((S.o.usage.input + S.o.usage.output) / 1000)} thousand tokens</span></div>` : ''}
<p class="tip">With Codex or a key, the day’s textbook pages, your outline, and your notes go to OpenAI. Nothing else leaves this computer.</p></section>
<section class="card"><h2>Your classes</h2><div class="grid">${F('classSize', 'Students in a class', '', 'number')}${F('sections', 'Sections', 'How many periods get this plan')}${F('studentTech', 'What students have in class')}${F('allowedPrograms', 'Programs they may use', 'Leave blank and no program is ever named.')}${F('aloudWpm', 'Reading aloud, words a minute', 'Time one real page, then change this.', 'number')}${F('silentWpm', 'Reading silently, words a minute', 'Slower is safer for reluctant readers.', 'number')}</div></section>
<section class="card"><h2>Standards</h2>${S.newStd ? `<p>Found ${S.newStd.length}. Untick anything that isn’t a real standard, then save.</p><div class="scroll">${S.newStd.map((x, i) => `<label class="std"><input type="checkbox" data-std="${i}" checked><b style="min-width:92px">${esc(x.code)}</b><span>${esc(x.text)}</span></label>`).join('')}</div><div class="row" style="margin-top:12px"><button class="main" data-a="saveStd" data-k="ss">Save this list</button><button data-a="noStd" data-k="ns">Cancel</button></div>` : `<p>${S.o.standards.length ? `${S.o.standards.length} standards saved, from ${esc(S.o.standards[0].code)} to ${esc(S.o.standards[S.o.standards.length - 1].code)}.` : 'Download the English IV section (19 TAC §110.39) from the Texas Education Agency and add the file here. The app never fills in standards from memory.'}</p><div class="row" style="margin-top:12px"><button class="${S.o.standards.length ? '' : 'main'}" data-a="stdFile" data-k="sf">${S.o.standards.length ? 'Replace the list' : 'Add the standards file'}</button><button data-a="stdPaste" data-k="sp">Paste it instead</button></div>`}</section>
<section class="card"><h2>School template</h2>${t ? `<p><b>${esc(t.name)}</b> holds ${t.kind === 'week' ? 'a whole week' : 'one day'} per document. Check where each part goes.</p>${templateMap(t)}<div class="row" style="margin-top:14px"><button data-a="tmpl" data-k="tp">Use a different template</button><button class="danger" data-a="noTmpl" data-k="nt">Go back to the plain layout</button></div>` : '<p>Exports use a plain layout until you add your school’s template. In Google Docs: File, Download, Microsoft Word.</p><div class="row" style="margin-top:12px"><button class="main" data-a="tmpl" data-k="tp">Add the school template</button></div>'}</section>
<section class="card"><h2>Skill steps</h2><p>These steps are a starting point. Change the wording to match how you teach them, one step per line.</p>${S.o.skills.map(k => `<label style="display:block;margin-top:12px"><span>${esc(k.name)}</span><textarea data-steps="${k.id}" data-k="st${k.id}" style="min-height:120px;margin:0">${esc(k.steps.join('\n'))}</textarea></label>`).join('')}</section>
<section class="card"><h2>Files</h2><p>Plans are saved in <b>${esc(S.o.home)}</b>.${S.cloudHome ? ' iCloud appears to copy that folder. Your plans go there too, but keep the textbook PDFs somewhere iCloud doesn’t reach.' : ''}</p><div class="row" style="margin-top:12px"><button data-a="home" data-k="hm">Open the folder</button></div></section></main>`;
  },
};
const weeks = () => { const u = unit(), o = []; const mon = d => plus(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)); for (let m = mon(u.start); m <= u.end && o.length < 60; m = plus(m, 7)) o.push(m); if (!o.includes(S.week)) o.push(S.week); return o.sort(); };
const unitForm = (u, b) => `<div class="grid"><label><span>Unit name</span><input type="text" id="ut" data-k="ut" value="${esc(u.title)}" placeholder="Unit 3: Ambition"></label><label><span>First class day</span><input type="date" id="us" data-k="us" value="${u.start}"></label><label><span>Last class day</span><input type="date" id="ue" data-k="ue" value="${u.end}"></label></div><label style="display:block;margin-top:14px"><span>Days with no school</span><input type="text" id="un" data-k="un" value="${u.no_school.map(d => `${+d.slice(5, 7)}/${+d.slice(8)}`).join(', ')}" placeholder="1/18, 2/15, 3/15-3/19"><small>Weekends are already out.</small></label><div class="row" style="margin-top:16px"><button class="main" data-a="saveUnit" data-k="sv">${b}</button></div>`;
const samples = s => `<div class="note2"><b>Do these numbers match your book?</b> Open the printed book beside this and compare. Fix any that are off, and the pages around it move too.</div><div class="samples">${S.samples.list.map(x => `<figure>${x.img ? `<img src="${x.img}" alt="Page picture">` : '<div class="blank" style="height:240px"></div>'}<figcaption><label class="row"><span>Printed page</span><input type="number" min="1" data-pn="${x.pdf}" data-k="pn${x.pdf}" value="${x.printed ?? ''}"></label></figcaption></figure>`).join('')}</div><div class="row" style="margin-top:14px"><button class="main" data-a="pagesOk" data-v="${s.id}" data-k="po">These are right</button></div>`;
const templateMap = t => { const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], days = t.kind === 'week' ? names.map((n, i) => [i + '.', n]) : [['', '']]; return days.map(([pre, n]) => `${n ? `<h3>${n}</h3>` : ''}<div class="grid">${t.fields.map(f => `<label><span>${f.name}</span><select data-t="${pre}${f.id}" data-k="t${pre}${f.id}"><option value="">Nowhere (goes at the end)</option>${t.slots.map((x, i) => `<option value="${x.id}" ${t.map[pre + f.id]?.slot === x.id ? 'selected' : ''}>${x.text ? esc(x.text) : `Empty box after “${esc((t.slots.slice(0, i).reverse().find(y => y.text) || {}).text || 'the start')}”`}</option>`).join('')}</select></label>`).join('')}</div>`).join(''); };
const stamp = v => `<svg class="stamp ${anim === 'stamp' ? 'hit' : ''}" viewBox="0 0 120 120" role="img" aria-label="Approved"><circle cx="60" cy="60" r="55" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" stroke-width="2"/><text x="60" y="58" text-anchor="middle" font-family="Bricolage Grotesque" font-weight="700" font-size="17" fill="currentColor">Approved</text><text x="60" y="77" text-anchor="middle" font-size="13" fill="currentColor">${day(v.date)}</text></svg>`;
// The PDF's line breaks come from the printed column. Long lines are joined so the text reads normally here.
const flow = t => { const l = t.split('\n'), long = Math.max(...l.map(x => x.length)) * 0.72; return l.reduce((o, x, i) => { if (!i) return x; const p = l[i - 1]; return p.length < long || /^\s*(?:\d+\.|[•▪])/.test(x) ? o + '\n' + x : /\p{Ll}-$/u.test(p) && /^\p{Ll}/u.test(x) ? o.slice(0, -1) + x : o + ' ' + x; }, ''); };
const book = () => {
  const p = S.page; if (!p) return '<h2>Textbook</h2><p>Add the unit’s PDF to see its pages here.</p>';
  const mark = () => { const t = flow(p.text); if (!S.hl) return esc(t); const n = c => ({ '“': '"', '”': '"', '’': "'", '‘': "'", '–': '-', '—': '-' }[c] || c); const at = []; let s = ''; for (let i = 0; i < t.length; i++) if (!/[\s-]/.test(n(t[i]))) { s += n(t[i]); at.push(i); } const q = [...S.hl].map(n).join('').replace(/[\s-]/g, ''); let a = s.indexOf(q), len = q.length; if (a < 0) for (let k = q.length - 1; k > 8 && a < 0; k--) { if (s.endsWith(q.slice(0, k))) { a = s.length - k; len = k; } else if (s.startsWith(q.slice(-k))) { a = 0; len = k; } } return a < 0 ? esc(t) : esc(t.slice(0, at[a])) + '<mark>' + esc(t.slice(at[a], at[a + len - 1] + 1)) + '</mark>' + esc(t.slice(at[a + len - 1] + 1)); };
  return `<div class="tools"><button class="small" data-a="pic" data-k="pi" aria-pressed="${S.showPic}">${S.showPic ? 'Show the words' : 'Show the real page'}</button>${S.showPic ? '' : '<button class="small" data-a="addQuote" data-k="aq">Add selected words as a quote</button>'}</div>${p.ocr ? '<p class="tip" style="font-size:15px">Read from a picture. Compare quotes with your book.</p>' : ''}${S.showPic ? (S.pic?.key === p.source_id + p.pdf ? `<img src="${S.pic.src}" alt="Printed page ${p.page}">` : '<p>Loading the page…</p>') : `<div id="pg" tabindex="0">${mark()}</div>`}<div class="row"><button data-a="pg" data-v="${p.prev ?? ''}" data-k="pp" ${p.prev == null ? 'disabled' : ''}>Back</button><label class="row" style="border:0;margin:0;padding:0"><b>p.</b><input class="go" type="number" data-c="goPage" data-k="gopage" value="${p.page}" min="${p.first}" max="${p.last}" aria-label="Go to page"></label><button data-a="pg" data-v="${p.next ?? ''}" data-k="pn" ${p.next == null ? 'disabled' : ''}>Next</button></div>`;
};
// What a suggestion would change, side by side.
const diff = (a, b) => {
  const out = [], add = (l, x, y) => { if ((x || '') !== (y || '')) out.push([l, x, y]); }, f = (p, k) => plain(p[k], p), bl = (p, i) => { const x = p.blocks[i]; return x ? [`${K[x.kind]}, ${x.minutes} min`, plain(x.teacher_does, p), plain(x.students_do, p), plain(x.prompt, p), x.if_behind && 'If behind: ' + plain(x.if_behind, p)].filter(Boolean).join('\n') : ''; };
  add('Title', a.title, b.title); add('Objective', f(a, 'objective'), f(b, 'objective'));
  for (let i = 0; i < Math.max(a.blocks.length, b.blocks.length); i++) add(`Section ${i + 1}`, bl(a, i), bl(b, i));
  for (const k in G) add(G[k], plain(a.differentiation[k], a), plain(b.differentiation[k], b));
  add('If absent', f(a, 'absent_catch_up'), f(b, 'absent_catch_up')); add('Materials', a.materials.join('\n'), b.materials.join('\n')); add('Standards', a.standards.join(', '), b.standards.join(', '));
  return out;
};
const proposal = v => { const n = v.proposal.draft.plan, p = v.plan; return `<article class="chg"><h2>${v.day}, ${day(v.date)}</h2><small>${esc(v.proposal.reason)}${v.proposal.by === 'foxiper' ? ' Asked for through Foxiper.' : ''}</small>${p ? `<div class="two"><div><h3>Your plan now</h3>${strip(p.blocks)}</div><div><h3>Suggested</h3>${strip(n.blocks)}</div></div><details class="more"><summary>See every change</summary><div class="cmp">${diff(p, n).map(([l, x, y]) => `<h4>${l}</h4><p>${esc(x) || 'Nothing'}</p><p>${esc(y) || 'Nothing'}</p>`).join('') || '<p>The two plans are the same.</p>'}</div></details>` : `<br>${strip(n.blocks)}`}${v.status === 'approved' ? '<p class="tip">You approved the current plan. Using this turns the day back into a draft.</p>' : ''}<div class="row" style="margin-top:12px"><button class="main" data-a="yes" data-v="${v.date}" data-k="y${v.date}">Use this change</button><button data-a="no" data-v="${v.date}" data-k="n${v.date}">Keep mine</button></div></article>`; };

// ------------------------------------------------------------------ drawing
function render() {
  const was = document.activeElement, k = was?.dataset?.k, sel = was?.matches('textarea') ? [was.selectionStart, was.selectionEnd] : null, y = scrollY, pg = $('#pg')?.scrollTop;
  document.body.classList.toggle('editing', S.screen === 'day' && !!S.view?.plan);
  root.innerHTML = !S.o.units.length && !['unit', 'settings'].includes(S.screen) ? V.start() : V[S.screen]();
  if (S.screen === 'day' && S.view?.plan) paint();
  if (k) root.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
  if (sel && document.activeElement?.matches('textarea')) document.activeElement.setSelectionRange(...sel);
  scrollTo(0, y); const m = $('#pg mark'); if ($('#pg')) { $('#pg').scrollTop = pg || 0; m?.scrollIntoView({ block: 'nearest' }); }
  anim = ''; jobBar();
}
// Refreshes only the messages and buttons, so typing is never interrupted.
function paint() {
  const v = S.view, slots = $$('.issues');
  slots.forEach(e => { e.innerHTML = ''; });
  const spot = w => slots.filter(e => w === e.dataset.w || w.startsWith(e.dataset.w + '.')).sort((a, b) => b.dataset.w.length - a.dataset.w.length)[0] || slots.find(e => e.dataset.w === 'blocks');
  const seen = new Set();
  v.issues.forEach(i => {
    const e = spot(i.where), key = e.dataset.w + i.message; if (seen.has(key)) return; seen.add(key);
    const q = i.quote && v.plan.quotes.find(q => q.id === i.quote);
    e.insertAdjacentHTML('beforeend', i.level === 'error' ? `<div class="warn" role="alert"><b>${esc(i.message)}</b>${q ? `<div class="row">${i.found ? `<button class="main" data-a="fixQuote" data-v="${i.quote}" data-n="${i.found.join(',')}" data-k="fix">Use p. ${i.found.join('–')}</button><button data-a="cite" data-v="${i.found[0]}" data-q="${esc(q.text)}" data-k="see">Show me the page</button>` : ''}<button data-a="dropQuote" data-v="${i.quote}" data-k="dq${i.quote}">Remove the quote</button></div>` : ''}</div>` : `<p class="tip">${esc(i.message)}</p>`);
  });
  $('#status').innerHTML = status(v.status); if (v.status !== 'approved') $('#stamp').innerHTML = ''; else if (!$('.stamp')) $('#stamp').innerHTML = stamp(v);
  const bad = v.issues.filter(i => i.level === 'error'), un = $('[data-a=undo]'); if (un) un.disabled = !S.undo.length;
  const quoteBad = new Set(v.issues.filter(i => i.quote).map(i => i.quote)); $$('.txt .q').forEach(q => q.classList.toggle('bad', quoteBad.has(q.dataset.q)));
  $('#footnote').innerHTML = bad.length ? `${bad.length === 1 ? 'One thing' : bad.length + ' things'} to fix before you approve. <button class="link" data-a="showBad" data-k="sb">Show me</button>` : v.status === 'approved' ? 'Changing anything turns this back into a draft.' : 'Only you can approve a plan.';
  $('#ap').innerHTML = v.status === 'approved' ? '<button class="main" data-a="export" data-k="ap">Export to Word</button>' : `<button data-a="export" data-k="ex">Export a draft</button> <button class="main" data-a="approve" data-k="ap" ${bad.length ? 'disabled' : ''}>Approve ${v.day}</button>`;
}
function jobBar() { const j = jobs()[0]; $('#job').innerHTML = j ? `<div class="dots" aria-hidden="true"><i class="warm"></i><i class="direct"></i><i class="read"></i><i class="talk"></i></div><div><b>${esc(j.title)}</b><br><small>${esc(j.progress || 'Waiting its turn')}</small></div><button class="small" data-a="stop" data-v="${j.job_id}">Stop</button>` : ''; }
const refresh = async () => { S.o = await call('overview'); if (!S.o.units.some(u => u.id === S.unit)) S.unit = S.o.units[0]?.id || null; };
async function load() {
  K = S.o.kinds; G = S.o.groups;
  if (S.unit) {
    if (!S.week) { const u = unit(), t = S.o.today, d = t < u.start ? u.start : t > u.end ? u.end : t, wd = new Date(d + 'T00:00:00Z').getUTCDay(); S.week = plus(d, wd === 6 ? 2 : -((wd + 6) % 7)); }
    if (['week', 'revise'].includes(S.screen)) S.wk = await call('week', S.unit, S.week);
    if (['week', 'road'].includes(S.screen)) S.road = await call('roadmap', S.unit);
    if (S.screen === 'day') { if (!S.date) S.date = ((await call('week', S.unit, S.week)).days.find(d => d.school) || { date: S.week }).date; S.view = await call('view', S.unit, S.date); if (!S.page) await turn(S.view.plan?.quotes[0]?.pages[0] ?? S.view.plan?.blocks.flatMap(b => [...b.reading_pages, ...b.cites])[0] ?? 0); }
  } else if (S.screen !== 'settings') S.screen = S.screen === 'unit' ? 'unit' : 'week';
  render();
}
const go = async s => { await save(); if (s === 'revise' && S.screen !== 'revise' && S.week <= S.o.today && plus(S.week, 7) <= unit().end) S.week = plus(S.week, 7); S.screen = s; S.newStd = null; await refresh(); await load(); scrollTo(0, 0); };
async function turn(n, hl = '') { S.page = await call('page', S.unit, n); S.hl = hl; if (S.showPic) picture(); }
const picture = safely(async () => { const p = S.page, key = p.source_id + p.pdf; if (S.pic?.key === key) return; const src = await call('image', S.unit, p.source_id, p.pdf, 1000); if (S.page === p) { S.pic = { key, src }; if ($('#book')) $('#book').innerHTML = book(); } });
const drawBook = () => { if ($('#book')) { $('#book').innerHTML = book(); $('#pg mark')?.scrollIntoView({ block: 'nearest' }); } };

// ------------------------------------------------------------------ editing a plan
let typing = '', timer = null, dirty = null, caret = null;
const snap = () => { S.undo.push(JSON.stringify(S.view.plan)); if (S.undo.length > 80) S.undo.shift(); const u = $('[data-a=undo]'); if (u) u.disabled = false; };
const later = () => { dirty = { unit: S.unit, date: S.date }; clearTimeout(timer); timer = setTimeout(safely(save), 600); };
async function save() {
  clearTimeout(timer); if (!dirty) return; const d = dirty, sent = JSON.stringify(S.view.plan); dirty = null;
  const was = S.view.status; let v;
  try { v = await call('editPlan', d.unit, d.date, S.view.plan); } catch (e) { dirty = d; throw e; }
  if (S.date !== d.date || S.unit !== d.unit) return;
  const now = JSON.stringify(S.view.plan) === sent ? v.plan : S.view.plan; S.view = { ...v, plan: now };
  if (S.screen === 'day' && $('#ap')) paint(); if (was === 'approved' && v.status !== 'approved') toast('Back to draft, since the plan changed.');
}
const change = async fn => { snap(); fn(S.view.plan); later(); await save(); render(); };
const setField = (f, t) => { const p = S.view.plan, a = f.split('.'); if (f === 'materials') p.materials = t.split('\n').map(x => x.trim()).filter(Boolean); else if (a[0] === 'blocks') p.blocks[a[1]][a[2]] = t; else if (a[0] === 'differentiation') p.differentiation[a[1]] = t; else p[f] = t; };
const readField = e => { let s = ''; const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) s += c.data; else if (c.dataset?.q) s += `{{${c.dataset.q}}}`; else if (c.nodeName === 'BR') s += '\n'; else { if (s && c.nodeName === 'DIV') s += '\n'; walk(c); } } }; walk(e); return s.replace(/\u00a0/g, ' ').replace(/\n$/, ''); };
const setMin = (i, v) => { const b = S.view.plan.blocks; if (b.length < 2) return; const j = i < b.length - 1 ? i + 1 : i - 1, spare = 45 - sum(b), t = b[i].minutes + b[j].minutes + spare; v = Math.max(1, Math.min(t - 1, Math.round(v) || 1)); b[i].minutes = v; b[j].minutes = t - v; };
const patchStrip = () => { const bl = S.view.plan.blocks, all = sum(bl); let t = 0; $$('#st .b').forEach((e, i) => { const b = bl[i]; e.style.flexGrow = b.minutes; e.classList.toggle('tiny', b.minutes < 5); e.firstChild.textContent = b.minutes; e.lastChild.textContent = b.minutes > 4 ? K[b.kind].split(' or ')[0] : ''; $('#m' + i).value = b.minutes; }); $$('.grip').forEach((e, i) => { t += bl[i].minutes; e.style.left = t / all * 100 + '%'; e.ariaValueNow = bl[i].minutes; }); $('#tot').textContent = all + ' of 45 min'; };
const parsePages = t => { const o = []; for (const m of t.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)) for (let n = +m[1]; n <= Math.min(+(m[2] || m[1]), +m[1] + 60); n++) o.push(n); return o; };

function ask(html) { const d = $('#dlg'); d.innerHTML = html; d.returnValue = ''; d.showModal(); return new Promise(r => { d.onclose = () => r(d.returnValue || null); }); }
const buttons = (yes, no = 'Cancel') => `<div class="row"><button data-close="">${no}</button><button class="main" data-close="yes">${yes}</button></div>`;
// Shown once, before anything is ever sent to OpenAI.
async function mayAsk() {
  if (S.o.settings.provider === 'practice' || S.o.settings.trainingNoticeSeen) return true;
  const yes = await ask(`<h2>Before the first draft</h2><p>The app sends the textbook pages for that day, your outline, and your class facts to OpenAI to write a draft. The PDF itself stays here.</p><p>With a ChatGPT plan, OpenAI may use what you send to train its models unless you turn that off. In ChatGPT, open Settings, then Data controls, and switch off “Improve the model for everyone.”</p><p>Your district or Savvas may have rules about this. The app can’t check that for you.</p>${buttons('I’ve done that, go ahead')}`);
  if (yes) S.o.settings = await call('saveSettings', { trainingNoticeSeen: true }); return !!yes;
}
const run = async (m, ...a) => { await save(); if (!(await mayAsk())) return; const j = await call(m, ...a); if (!S.jobs.has(j.job_id)) S.jobs.set(j.job_id, j); render(); return j; };
const burst = () => { const c = ['#f6b73c', '#b4530f', '#0f6e6c', '#6b3f87', '#a9d3ee']; for (let i = 0; i < 36; i++) { const e = document.createElement('i'), a = i / 36 * 6.28, r = 140 + i % 5 * 50; e.className = 'pop'; e.style.cssText = `background:${c[i % 5]};--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r}px`; document.body.append(e); setTimeout(() => e.remove(), 950); } };
async function showSamples(id) { S.samples = { id, list: await call('samples', S.unit, id) }; render(); for (const x of S.samples.list) { x.img = await call('image', S.unit, id, x.pdf, 520).catch(() => null); if (S.samples.id === id && S.screen === 'unit') { const f = $(`[data-pn="${x.pdf}"]`)?.closest('figure')?.firstElementChild; if (f && x.img) f.outerHTML = `<img src="${x.img}" alt="Page picture">`; } } }
async function choose(kind) { const f = await call('pick', kind); if (f?.cloud && !(await ask(`<h2>This file is in iCloud</h2><p>${esc(f.name)} is in a folder that seems to be copied to Apple. Textbook files are meant to stay on your computer, so consider moving it first.</p>${buttons('Use it anyway')}`))) return null; return f; }
const exported = async files => { const n = files.filter(f => f.is_draft).length; if (await ask(`<h2>${files.length === 1 ? 'Saved' : files.length + ' files saved'}</h2>${files.map(f => `<p>${esc(f.path.split('/').pop())}</p>`).join('')}${n ? `<p class="tip">Unapproved plans say DRAFT in the name and at the top.</p>` : ''}<p>To use it in Google Docs, drag the file into Google Drive and open it there.</p>${buttons('Show in the folder', 'Done')}`)) await call('showFile', files[0].path); };

const A = {
  go, async shift(v) { S.week = plus(S.week, +v); await load(); },
  async day(v) { await save(); S.date = v; S.undo = []; S.page = null; S.details = null; S.screen = 'day'; await load(); scrollTo(0, 0); },
  async draft(v) { await run('draftDay', S.unit, v, { request: $('#ask')?.value || '' }); },
  draftWeek: () => run('draftWeek', S.unit, S.week, {}),
  async freshDraft() { const r = await ask(`<h2>Draft ${S.view.day} again?</h2><p>Your current plan stays. The new one appears beside it and you pick.</p><label style="display:block;margin-top:14px"><span>What should be different? (optional)</span><input type="text" id="dask" data-return></label>${buttons('Draft it')}`); if (r) await run('draftDay', S.unit, S.date, { request: r === 'yes' ? '' : r }); },
  redo: v => run('redoSection', S.unit, S.date, +v, '').then(j => { if (j) j.before = JSON.stringify(S.view.plan); }),
  async approve() { await save(); S.view = await call('approve', S.unit, S.date); anim = 'stamp'; render(); scrollTo({ top: 0, behavior: 'smooth' }); const w = await call('week', S.unit, S.date), ds = w.days.filter(d => d.school); if (ds.length > 1 && ds.every(d => d.status === 'approved')) setTimeout(safely(async () => { S.week = w.monday; anim = 'week'; S.screen = 'week'; await load(); burst(); }), 1000); },
  async undo() { if (!S.undo.length) return; S.view.plan = JSON.parse(S.undo.pop()); later(); await save(); render(); },
  async export() { await save(); await exported([await call('exportPlan', S.unit, S.date)]); }, async exportWeek() { await exported(await call('exportWeek', S.unit, S.week)); },
  showBad() { const w = $('.warn'); w?.scrollIntoView({ block: 'center', behavior: 'smooth' }); w?.querySelector('button')?.focus({ preventScroll: true }); },
  grp(v) { S.grp = v; render(); }, field(v) { S.open = v; S.details = +v.split('.')[0]; render(); $(`[data-f="blocks.${v}"]`)?.focus(); },
  move: (v, e) => change(p => { const i = +v, j = i + +e.dataset.n; [p.blocks[i], p.blocks[j]] = [p.blocks[j], p.blocks[i]]; S.details = j; }),
  split: v => change(p => { const b = p.blocks[v], n = Math.max(1, Math.floor(b.minutes / 2)); if (b.minutes > 1) b.minutes -= n; p.blocks.splice(+v + 1, 0, { kind: 'write', minutes: n, teacher_does: '', students_do: '', prompt: '', if_behind: '', uses_groups: false, reading_mode: 'none', reading_pages: [], cites: [] }); S.details = +v + 1; }),
  cut: v => change(p => { const [b] = p.blocks.splice(+v, 1); p.blocks[Math.min(+v, p.blocks.length - 1)].minutes += b.minutes; S.details = null; }),
  clearQ: () => change(p => { p.needs_teacher_input = []; p.outside_text_requests = []; }), dropStd: v => change(p => { p.standards = p.standards.filter(c => c !== v); }),
  async cite(v, e) { S.showPic = false; await turn(+v, e.dataset.q || ''); drawBook(); if (innerWidth <= 1000) $('#book').scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  async pg(v) { await turn(+v); drawBook(); }, pic() { S.showPic = !S.showPic; drawBook(); if (S.showPic) picture(); },
  fixQuote: (v, e) => change(p => { p.quotes.find(q => q.id === v).pages = e.dataset.n.split(',').map(Number); }).then(async () => { const q = S.view.plan.quotes.find(q => q.id === v); await turn(q.pages[0], q.text); drawBook(); toast(`Checked. The quote matches p. ${pp(q.pages)} word for word.`); }),
  dropQuote: v => change(p => { const re = new RegExp(`\\s?\\{\\{${v}\\}\\}`, 'g'); const w = o => { for (const k in o) if (typeof o[k] === 'string') o[k] = o[k].replace(re, ''); }; w(p); w(p.differentiation); p.blocks.forEach(w); p.materials = p.materials.map(m => m.replace(re, '')); p.quotes = p.quotes.filter(q => q.id !== v); }),
  async addQuote() {
    const t = S.picked; if (!t || t.trim().length < 2) return toast('Select some words on the page first.');
    const f = $(`.txt[data-f="${CSS.escape(caret?.f || '')}"]`); if (!f || ['title', 'materials'].includes(caret.f)) return toast('Click the spot in your plan where the quote should go, then select the words.');
    const r = await call('findQuote', S.unit, t, S.page.page); if (!r.ok) return toast(r.reason);
    snap(); const p = S.view.plan, id = 'Q' + (Math.max(0, ...p.quotes.map(q => +q.id.slice(1) || 0)) + 1); p.quotes.push({ id, text: r.text, pages: r.pages, chunk_id: '', source_id: S.page.source_id });
    const at = caret.range && f.contains(caret.range.startContainer) ? caret.range : (() => { const x = document.createRange(); x.selectNodeContents(f); x.collapse(false); return x; })();
    const h = document.createElement('template'); h.innerHTML = quoteChip(id, p); at.insertNode(h.content.firstChild); setField(caret.f, readField(f).replace(/(\S)(\{\{Q\d+\}\})/g, '$1 $2').replace(/(\{\{Q\d+\}\})(?=\w)/g, '$1 ')); later(); await save(); S.hl = r.text; render(); toast(`Added. The quote matches p. ${pp(r.pages)}.`);
  },
  async yes(v) { await save(); await call('answerProposal', S.unit, v, true); S.undo = []; await load(); toast('Changed. It’s a draft until you approve it.'); }, async no(v) { await call('answerProposal', S.unit, v, false); await load(); toast('Kept your plan.'); },
  async suggest() { const n = $('#notes').value; S.notes = n; const h = await call('nameHints', S.unit, n); if (h.length && !(await ask(`<h2>Is ${h.length > 1 ? 'one of these' : 'this'} a student’s name?</h2><p>${esc(list(h))}</p><p>Notes are sent to OpenAI, so names should come out first.</p>${buttons('No, go ahead', 'Go back')}`))) return; await run('reviseWeek', S.unit, S.week, n, 'app', S.edited?.text || ''); },
  async edited() { const f = await call('pick', 'edited'); if (f) { S.edited = await call('readEdited', f.file); render(); } }, unedit() { S.edited = null; render(); },
  async skill(v, e) { const n = +e.dataset.n; S.o.skills = await call('saveSkill', v, { step: n }); anim = 'skill' + v; render(); },
  async outline() {
    const r = await ask(`<h2>Your outline</h2><p>Paste it here, or choose the file. A new outline replaces rows on the same days.</p><textarea id="otext" placeholder="Mon 1/11: Meet the narrator. pp. 210-211&#10;Tue 1/12: Stations. pp. 212-214"></textarea><button data-pick="any">Choose a file</button><p class="tip">“Line by line” needs no AI. It puts each line on a day, using any dates you wrote. “Sort it for me” uses AI to split out pages, activities, and assessments.</p><div class="row"><button data-close="">Cancel</button><button data-close="simple">Line by line</button><button class="main" data-close="smart">Sort it for me</button></div>`), t = $('#otext').value;
    if (!r) return; if (r === 'simple') await call('importOutline', S.unit, { text: t, simple: true }); else await run('importOutline', S.unit, { text: t });
  },
  gaps: () => run('suggestRoadmap', S.unit), async rowYes(v) { S.road = await call('answerRow', S.unit, v, true); render(); }, async rowNo(v) { S.road = await call('answerRow', S.unit, v, false); render(); }, async rowDrop(v) { S.road = await call('dropRow', S.unit, v); render(); },
  async newUnit() { S.unit = null; S.screen = 'unit'; root.innerHTML = V.unit(); $('#ut').focus(); }, async sample() { const r = await call('sample'); S.o.settings = await call('saveSettings', { provider: 'practice' }); await refresh(); S.unit = r.unit.id; S.week = r.unit.start; S.screen = 'week'; await load(); toast('This sample uses practice mode, so nothing is sent anywhere.'); },
  async saveUnit() {
    const start = $('#us').value, end = $('#ue').value, no = [], yr = (m, d) => { for (const y of [start.slice(0, 4), end.slice(0, 4)]) { const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; if (s >= start && s <= end) return s; } return null; };
    for (const m of $('#un').value.matchAll(/(\d{1,2})\/(\d{1,2})(?:\s*[-–]\s*(?:(\d{1,2})\/)?(\d{1,2}))?/g)) { const a = yr(m[1], m[2]), b = m[4] ? yr(m[3] || m[1], m[4]) : a; if (a) for (let d = a; d <= (b || a); d = plus(d, 1)) no.push(d); }
    const o = { title: $('#ut').value, start, end, no_school: no }, isNew = !S.unit, u = isNew ? await call('createUnit', o) : await call('updateUnit', S.unit, o); S.unit = u.id; S.week = null; await refresh(); await load(); toast(isNew ? 'Now choose the unit’s PDF.' : 'Dates saved.');
  },
  async addBook() { const f = await choose('textbook'); if (f) { const j = await call('addSource', S.unit, { file: f.file, type: 'textbook' }); S.jobs.set(j.job_id, j); render(); } }, async addFile() { const type = $('#rtype').value, f = await choose('any'); if (f) { const j = await call('addSource', S.unit, { file: f.file, type }); S.jobs.set(j.job_id, j); render(); } },
  async dropSource(v) { if (!(await ask(`<h2>Take this file out of the unit?</h2><p>The file itself stays on your computer. Plans that quote it will need a look.</p>${buttons('Take it out')}`))) return; await call('removeSource', S.unit, v); S.page = null; await refresh(); await load(); },
  check: v => showSamples(v), async pagesOk(v) { await call('confirmPages', S.unit, v); S.samples = {}; S.page = null; await refresh(); await load(); toast('Page numbers confirmed.'); },
  async codex() { S.codex = 'Checking…'; render(); S.codex = (await call('checkCodex')).message; render(); }, async key() { const k = $('#key').value.trim(); await call('saveSettings', { openaiKey: k }); await refresh(); S.models = await call('openaiModels'); render(); toast('The key works. Choose a model.'); },
  async stdFile() { const f = await call('pick', 'any'); if (f) { S.newStd = await call('readStandards', { file: f.file }); render(); } }, async stdPaste() { if (await ask(`<h2>Paste the standards</h2><p>Paste the state’s section, or one standard per line as “code: wording”.</p><textarea id="stext"></textarea>${buttons('Read them')}`)) { S.newStd = await call('readStandards', { text: $('#stext').value }); render(); } },
  async saveStd() { const on = $$('[data-std]').filter(x => x.checked).map(x => S.newStd[x.dataset.std]); await call('saveStandards', on); S.newStd = null; await refresh(); render(); toast(`${on.length} standards saved.`); }, noStd() { S.newStd = null; render(); },
  async tmpl() { const f = await call('pick', 'template'); if (f) { S.o.template = await call('setTemplate', f.file); render(); toast('Template added. Check where each part goes, then export one day to see it.'); } }, async noTmpl() { await call('dropTemplate'); S.o.template = null; render(); }, home: () => call('openHome'), stop: v => call('cancel', v),
};

// ------------------------------------------------------------------ events
document.addEventListener('mousedown', e => { if (e.target.closest('[data-a=addQuote]')) e.preventDefault(); });      // keep the selection
document.addEventListener('selectionchange', () => { const s = getSelection(); if (!s.rangeCount) return; const n = s.anchorNode, el = n?.nodeType === 3 ? n.parentElement : n; if (el?.closest?.('#pg')) S.picked = s.toString(); else { const f = el?.closest?.('.txt[data-f]'); if (f) caret = { f: f.dataset.f, range: s.getRangeAt(0).cloneRange() }; } });
document.addEventListener('click', safely(async e => {
  const c = e.target.closest('[data-close]'); if (c) { const v = c.dataset.close, i = $('#dlg [data-return]'); $('#dlg').close(v && i?.value ? i.value : v); return; }
  const p = e.target.closest('[data-pick]'); if (p) { const f = await call('pick', p.dataset.pick); if (f) $('#otext').value = await call('outlineText', f.file); return; }
  const q = e.target.closest('.txt .q'); if (q) { const x = S.view.plan.quotes.find(y => y.id === q.dataset.q); if (x) await A.cite(x.pages[0], { dataset: { q: x.text } }); return; }
  const b = e.target.closest('[data-a]'); if (b && !b.disabled) await A[b.dataset.a](b.dataset.v, b);
}));
root.addEventListener('focusin', e => { typing = ''; const f = e.target.dataset?.f; if (f && S.screen === 'day' && caret?.f !== f) caret = { f, range: null }; });
root.addEventListener('beforeinput', e => { const f = e.target.dataset?.f; if (S.screen === 'day' && f && typing !== f) { typing = f; snap(); } });
root.addEventListener('input', e => { const t = e.target; if (t.id === 'notes') { S.notes = t.value; return; } if (S.screen === 'day' && t.dataset.f) { setField(t.dataset.f, readField(t)); later(); } });
root.addEventListener('focusout', safely(async e => {
  const t = e.target; if (S.screen !== 'road' || !t.dataset?.f) return;
  const old = S.road.rows.find(r => r.id === t.dataset.r) || S.road.rows.find(r => r.date === t.dataset.date && r.origin !== 'suggested'), v = readField(t).trim(); if ((old?.[t.dataset.f] || '') === v) return;
  S.road = await call('saveRow', S.unit, { ...(old || { date: t.dataset.date }), [t.dataset.f]: v }); $$(`[data-date="${t.dataset.date}"]`).forEach(x => { if (!x.dataset.r) x.dataset.r = S.road.rows.find(r => r.date === t.dataset.date)?.id || ''; });
}));
root.addEventListener('toggle', e => { const d = e.target.dataset?.d; if (d != null) S.details = e.target.open ? +d : S.details === +d ? null : S.details; }, true);
root.addEventListener('change', safely(async e => {
  const t = e.target, d = t.dataset;
  if (d.m != null) return change(() => setMin(+d.m, +t.value));
  if (d.b) { const [i, k] = d.b.split('.'); return change(p => { p.blocks[i][k] = k === 'reading_pages' ? parsePages(t.value) : t.value; }); }
  if (d.s) { S.o.settings = await call('saveSettings', { [d.s]: t.value }); t.value = S.o.settings[d.s]; return toast('Saved.', 1500); }
  if (d.steps) { S.o.skills = await call('saveSkill', d.steps, { steps: t.value.split('\n') }); return toast('Saved.', 1500); }
  if (d.pn) { S.samples.list = (await call('setPrinted', S.unit, S.samples.id, +d.pn, +t.value)).map(x => ({ ...x, img: S.samples.list.find(y => y.pdf === x.pdf)?.img })); S.page = null; render(); return toast('Fixed, along with the pages around it.'); }
  if (d.t) { const map = { ...S.o.template.map }; if (t.value) { const s = S.o.template.slots.find(x => x.id === t.value); map[d.t] = { slot: t.value, mode: /^\s*(\[|<|_{3}|click|type|enter)/i.test(s.text) ? 'replace' : 'add' }; } else delete map[d.t]; S.o.template = await call('mapTemplate', map); return toast('Saved.', 1500); }
  if (d.c === 'unit') { await save(); if (t.value === 'new') return A.newUnit(); S.unit = t.value; S.week = S.date = S.page = null; S.undo = []; return load(); }
  if (d.c === 'week') { S.week = t.value; return load(); }
  if (d.c === 'addStd' && t.value) return change(p => { p.standards.push(t.value); });
  if (d.c === 'goPage') { await turn(+t.value); return drawBook(); }
  if (d.c === 'provider') { S.o.settings = await call('saveSettings', { provider: t.value }); render(); }
}));
root.addEventListener('keydown', e => { const g = e.target.dataset?.g, s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (g == null || !s) return; e.preventDefault(); safely(change)(() => setMin(+g, S.view.plan.blocks[g].minutes + s)); });
let drag = null;
root.addEventListener('pointerdown', e => { const g = e.target.closest('.grip'); if (!g) return; e.preventDefault(); g.focus(); const i = +g.dataset.g; drag = { i, x: e.clientX, m: S.view.plan.blocks[i].minutes, before: JSON.stringify(S.view.plan), w: $('#st .strip').clientWidth }; });
addEventListener('pointermove', e => { if (!drag) return; setMin(drag.i, drag.m + (e.clientX - drag.x) / drag.w * 45); patchStrip(); });
const drop = safely(async () => { if (!drag) return; const d = drag; drag = null; if (d.before === JSON.stringify(S.view.plan)) return; S.undo.push(d.before); later(); await save(); });
addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey && S.screen === 'day' && !e.target.matches('input,textarea,.txt')) { e.preventDefault(); safely(A.undo)(); } });

// ------------------------------------------------------------------ news from the app
const calm = () => !document.activeElement?.matches('.txt,.cell,textarea,input') && !drag && !$('#dlg').open;
lp.on(safely(async (name, d) => {
  if (!S.o) return;
  if (name === 'open') { S.unit = d.unit_id; await refresh(); await A.day(d.date); return; }
  if (name === 'job') {
    const old = S.jobs.get(d.job_id); S.jobs.set(d.job_id, { ...old, ...d }); jobBar();
    if (d.kind === 'draft' && d.state === 'running' && S.screen === 'week' && calm()) { S.wk = await call('week', S.unit, S.week); render(); }
    if (!['done', 'failed'].includes(d.state)) return;
    if (d.state === 'failed') toast(d.error.message, 9000); else if (d.result?.say) toast(d.result.say);
    if (d.kind === 'redo' && d.state === 'done' && old?.before && d.date === S.date) S.undo.push(old.before);
    await refresh();
    if (d.kind === 'read' && d.state === 'done') { S.page = null; if (S.screen === 'unit') { const s = unit()?.sources.find(x => x.id === d.result.source_id); if (s?.type === 'textbook' && !s.confirmed) return showSamples(s.id); } }
    if (d.kind === 'draft' && d.state === 'done') anim = 'drop' + (d.result.date || '');
    if (dirty) await save();
    if (!calm() && ((S.screen === 'day' && d.date !== S.date) || S.screen === 'road')) return;                // she's typing: don't redraw under her hands
    await load();
  }
  if (name === 'changed' && d.unit_id === S.unit && S.screen === 'week' && calm()) { const s = S.wk.days.find(x => x.date === d.date); if (s) { S.wk = await call('week', S.unit, S.week); anim = s.plan ? '' : 'drop' + d.date; render(); } }
}));
addEventListener('beforeunload', () => { if (dirty) lp.call('editPlan', dirty.unit, dirty.date, S.view.plan); });
safely(async () => { await refresh(); S.jobs = new Map(S.o.jobs.map(j => [j.job_id, j])); K = S.o.kinds; G = S.o.groups; S.cloudHome = await call('homeCloud'); const w = await call('takeOpen'); if (w) { S.unit = w.unit_id; S.date = w.date; S.screen = 'day'; } await load(); })();
