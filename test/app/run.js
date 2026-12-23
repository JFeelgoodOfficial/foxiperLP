// Drives the real app from a blank start: unit, page numbers, standards, outline, drafts, edits, approval, export, revise, template.
// Set LP_APP to a built app's executable to test that instead of the source.
// Uses practice mode and temporary folders, so it needs no account and never touches her plans. Pictures go to LP_SHOTS if set.
const { _electron } = require('playwright-core');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '../..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-app-')), shots = process.env.LP_SHOTS;

(async () => {
  const std = path.join(tmp, 'standards.txt');
  fs.writeFileSync(std, 'T4.1A: Made-up standard one for testing\nT4.1B: Made-up standard two for testing\nT4.2A: Made-up standard three for testing\nT4.2B: Made-up standard four for testing\nT4.3A: Made-up standard five for testing\n');
  const tpl = path.join(tmp, 'School template.docx'); fs.writeFileSync(tpl, await require('../make-template').daily());
  const app = await _electron.launch({ ...(process.env.LP_APP ? { executablePath: process.env.LP_APP } : {}), args: [...(process.env.LP_APP ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env: { ...process.env, LP_HOME: path.join(tmp, 'home'), LP_DATA: path.join(tmp, 'data'), LP_PRACTICE_MS: '150', LP_PICK: JSON.stringify({ textbook: path.join(root, 'samples/Sample unit.pdf'), any: std, template: tpl }) } });
  const p = await app.firstWindow(), errors = [];
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 900));
  const click = k => p.click(`[data-k="${k}"]`), has = t => p.getByText(t, { exact: false }).first().waitFor(), shot = async n => { if (shots) { await p.waitForTimeout(700); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
  const idle = () => p.waitForFunction(() => !document.querySelector('#job').textContent), step = t => console.log('  ok', t);
  const plan = d => JSON.parse(fs.readFileSync(path.join(tmp, 'home/Unit 3 Ambition/_app data/plans', d + '.json')));
  try {
    await has('Forty-five minutes'); await shot('01-start');
    await click('nu'); await p.fill('#ut', 'Unit 3: Ambition'); await p.fill('#us', '2027-01-11'); await p.fill('#ue', '2027-01-29'); await p.fill('#un', '1/18'); await click('sv');
    await has('14 class days'); await click('ab'); await has('Do these numbers match your book?'); await p.waitForFunction(() => document.querySelectorAll('.samples img').length >= 3); await shot('02-pages');
    await click('po'); await has('Check pages again'); step('unit set up and page numbers confirmed');

    await click('nsettings'); await click('pvpractice'); await click('sf'); await has('Found 5'); await click('ss'); await has('5 standards saved');
    await click('tp'); await has('holds one day'); await shot('03-settings'); step('standards and template added');

    await click('nroad'); await click('ol'); await p.fill('#otext', fs.readFileSync(path.join(root, 'samples/Sample outline.txt'), 'utf8')); await p.click('[data-close=simple]'); await has('Your outline is in'); await has('Tomas comes home');
    await click('gp'); await has('suggested days are waiting'); await p.locator('[data-a=rowYes]').first().click(); await p.locator('[data-a=rowNo]').first().click(); await shot('04-roadmap');
    const cell = p.locator('.cell[data-f=activity]').first(); await cell.click(); await p.keyboard.type('Partner reading'); await p.keyboard.press('Tab'); await p.waitForTimeout(300); step('outline imported and edited');

    await click('nweek'); await p.evaluate(() => { S.week = '2027-01-11'; return load(); }); await click('dw'); await has('5 days are drafted'); await idle(); await shot('05-week'); step('week drafted');
    await click('d3'); await p.waitForSelector('.q'); await shot('06-day');
    // A wrong page number blocks approval, and the fix finds the right page.
    await p.evaluate(() => change(x => { x.quotes[0].pages = [212]; })); await has('This quote is on p. 214, not p. 212.'); assert(await p.isDisabled('[data-k=ap]')); await shot('07-wrong-page');
    await p.click('[data-k=fix]'); await has('word for word'); assert(!(await p.isDisabled('[data-k=ap]'))); assert((await p.textContent('mark')).length > 10); step('wrong page caught and fixed');
    // Typing keeps the caret and saves; minutes keep adding up to 45.
    const f = p.locator('[data-f="blocks.0.prompt"]'); await f.click(); await p.keyboard.press('End'); await p.keyboard.type(' Name one cost.', { delay: 30 }); await p.waitForTimeout(900); assert(plan('2027-01-14').draft.plan.blocks[0].prompt.endsWith(' Name one cost.'), plan('2027-01-14').draft.plan.blocks[0].prompt);
    await p.fill('#m0', '9'); await p.press('#m0', 'Tab'); await p.waitForTimeout(300); let q = plan('2027-01-14').draft.plan; assert.equal(q.blocks[0].minutes, 9); assert.equal(q.blocks.reduce((a, b) => a + b.minutes, 0), 45);
    await p.locator('#st').scrollIntoViewIfNeeded(); const g = await p.locator('.grip').nth(1).boundingBox(); await p.mouse.move(g.x + g.width / 2, g.y + 20); await p.mouse.down(); await p.mouse.move(g.x + 90, g.y + 20, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400); const q2 = plan('2027-01-14').draft.plan; assert.notEqual(q2.blocks[1].minutes, q.blocks[1].minutes); assert.equal(q2.blocks.reduce((a, b) => a + b.minutes, 0), 45);
    await click('un'); await p.waitForTimeout(300); assert.equal(plan('2027-01-14').draft.plan.blocks[1].minutes, q.blocks[1].minutes); step('typing, minutes, dragging, undo');
    // Homework gets flagged in her own words but doesn't lock her out.
    await p.locator('[data-f="absent_catch_up"]').click(); await p.keyboard.press('Control+A'); await p.keyboard.type('Read p. 214 at home tonight.'); await has('sounds like homework'); await p.waitForTimeout(700); await click('un'); await p.waitForTimeout(300);
    // Select words on the page and add them as a quote.
    await p.locator('[data-f="blocks.4.students_do"]').click(); await p.keyboard.press('End'); await p.evaluate(() => { const n = document.querySelector('#pg'), w = document.createTreeWalker(n, 4); let t; while ((t = w.nextNode())) { const i = t.data.indexOf('until her arms'); if (i >= 0) { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 20); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } } throw new Error('words not on page'); }); await p.waitForTimeout(100); await click('aq'); await has('Added. The quote matches p. 214'); assert(/\{\{Q2\}\}/.test(plan('2027-01-14').draft.plan.blocks[4].students_do)); step('homework flagged, quote added from the page');
    await click('pi'); await p.waitForSelector('#book img'); await shot('08-real-page'); await click('pi');
    await p.locator('[data-a=redo]').first().click(); await has('Only that section changed'); await idle();
    await p.selectOption('[data-k=as]', 'T4.1B'); await has('Made-up standard two');
    await click('ap'); await p.waitForSelector('.stamp'); await shot('09-approved'); assert(plan('2027-01-14').approved); step('redo and approve');
    await p.click('[data-a=export]'); await has('Saved'); await p.click('[data-close=""]');
    const out = fs.readdirSync(path.join(tmp, 'home/Unit 3 Ambition/Exports')); assert.equal(out.length, 1); assert(!out[0].startsWith('DRAFT')); step('exported in the school template');
    await click('fd'); await p.click('[data-close=yes]'); await has('waiting beside your current plan'); await has('Your plan now'); assert(plan('2027-01-14').approved); await p.locator('.chg summary').click(); await shot('10-suggestion'); await p.click('[data-a=no]'); await has('Kept your plan'); step('a new draft never replaces hers');
    for (const d of ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-15']) { await p.evaluate(d => A.day(d), d); await p.waitForFunction(d => S.view?.date === d && document.querySelector('[data-k=ap]'), d); await click('ap'); await p.waitForSelector('.stamp'); }
    await has('The whole week is approved'); await shot('11-week-approved'); step('whole week approved');
    await p.evaluate(() => { S.week = '2027-01-18'; return load(); }); await has('No school'); await click('dw'); await has('days are drafted'); await idle();
    await click('nrevise'); await p.fill('#notes', 'We ran out of time and Marcus was out.'); await click('sg'); await has('student’s name'); await p.click('[data-close=""]'); await p.fill('#notes', 'We ran out of time on Thursday.'); await click('sg'); await has('Your plan now'); await idle(); await shot('12-revise'); await p.click('[data-a=yes]'); await has('It’s a draft until you approve it'); step('next week revised');
    await p.emulateMedia({ colorScheme: 'dark' }); await click('nday'); await shot('13-dark');
    await p.emulateMedia({ colorScheme: 'light' }); for (const k of ['week', 'day', 'revise', 'road', 'unit', 'settings']) { await click('n' + k); await p.waitForTimeout(150); for (const w of [720, 1360]) { await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 900), w); await p.waitForTimeout(120); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(o <= 0, `${k} overflows by ${o}px at ${w}`); } } step('nothing runs off the side');
    // The door for Foxiper, from outside.
    const c = JSON.parse(fs.readFileSync(path.join(tmp, 'data/connection.json'))), r = await fetch(`http://127.0.0.1:${c.port}/v1/units`, { headers: { authorization: 'Bearer ' + c.token } }).then(x => x.json()); assert(r.ok && r.units.length === 1); if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(tmp, 'data/connection.json')).mode & 0o777, 0o600);
    assert.deepEqual(errors, []);
    await app.close(); assert(!fs.existsSync(path.join(tmp, 'data/connection.json'))); step('Foxiper’s door opens and closes');
    console.log('App test passed.'); fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) { console.error(e, errors, await p.evaluate(() => document.querySelector('#toast').textContent).catch(() => '')); if (shots) await p.screenshot({ path: path.join(shots, 'fail.png') }).catch(() => {}); await app.close().catch(() => {}); process.exitCode = 1; }
})();
