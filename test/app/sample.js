// The first minutes: try the sample, then see the notice that comes before anything is sent to OpenAI.
const { _electron } = require('playwright-core');
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '../..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-sample-'));
(async () => {
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'codex'), '#!/bin/sh\necho "Error: Not logged in. Run codex login" >&2\nexit 1\n', { mode: 0o755 });
  const app = await _electron.launch({ args: [root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH, LP_HOME: path.join(tmp, 'home'), LP_DATA: path.join(tmp, 'data'), LP_PRACTICE_MS: '50' } });
  const p = await app.firstWindow(), errors = []; p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message));
  const click = k => p.click(`[data-k="${k}"]`), has = t => p.getByText(t).first().waitFor();
  try {
    await click('sm'); await has('Meet Ilse and her father'); await click('dw'); await has('5 days are drafted'); console.log('  ok the sample unit fills itself in');
    await click('nsettings'); await click('pvcodex'); await p.waitForTimeout(200); await click('nweek'); await click('wf'); await has('Start the paragraph');
    await click('d0'); await has('Before the first draft'); await p.click('dialog [data-close=""]'); assert.equal(await p.evaluate(() => jobs().length), 0);
    await click('d0'); await p.click('dialog [data-close=yes]'); if (process.platform !== 'darwin') { await has(/isn’t signed in/); assert.equal(await p.evaluate(() => S.wk.days[0].status), 'empty'); }
    assert.deepEqual(errors, []); console.log('  ok nothing is sent before the notice, and a signed-out Codex says so\nSample test passed.');
    await app.close(); fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) { console.error(e, errors, await p.evaluate(() => document.querySelector('#toast').textContent).catch(() => '')); await app.close().catch(() => {}); process.exitCode = 1; }
})();
