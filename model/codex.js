// Asks Codex, signed in with her ChatGPT plan. It runs in an empty folder, read-only, with web search and shell off.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const viaShell = args => ['/bin/zsh', ['-lic', 'exec codex "$@"', 'codex', ...args]];     // finds node and codex the way Terminal does
const direct = args => ['codex', args];
const launcher = () => (process.platform === 'darwin' ? viaShell : direct);

const buildArgs = ({ schemaFile, dir, model }) => ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'read-only', '--ephemeral', '--ignore-user-config',
  '--output-schema', schemaFile, '-C', dir, '-c', 'web_search="disabled"', '-c', 'features.shell_tool=false', '-c', 'features.unified_exec=false', ...(model ? ['-m', model] : []), '-'];

class ModelError extends Error { constructor(code, message) { super(message); this.code = code; } }
function explain(text) {
  const t = String(text || '').trim();
  if (/command not found|ENOENT|not found: codex/i.test(t)) return new ModelError('model_unavailable', 'Codex isn’t installed on this Mac. In Terminal, run: npm install -g @openai/codex  and then: codex login');
  if (/not logged in|login|unauthor|401|sign.?in/i.test(t)) return new ModelError('model_unavailable', 'Codex isn’t signed in. In Terminal, run: codex login');
  if (/usage limit|rate.?limit|quota|429|too many requests/i.test(t)) return new ModelError('limit_reached', `Your ChatGPT plan has reached its Codex limit for now. Finished drafts are saved. ${(t.match(/(?:try again|resets?)[^.\n"]*/i) || [''])[0]}`.trim());
  if (/unexpected argument|unrecognized|invalid value/i.test(t)) return new ModelError('model_unavailable', `Codex has changed one of the options this app uses, so model/codex.js needs an update. Codex said: ${t.slice(0, 200)}`);
  return new ModelError('model_unavailable', `Codex stopped with a problem: ${t.split('\n').filter(Boolean).pop()?.slice(0, 300) || 'no details given'}`);
}

function ask({ prompt, schema, model, onProgress = () => {}, onStart = () => {}, timeoutMs = 10 * 60 * 1000, spawnFn = spawn, launch = launcher() }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lesson-planner-'));
  const work = path.join(dir, 'empty'), schemaFile = path.join(dir, 'schema.json');
  fs.mkdirSync(work); fs.writeFileSync(schemaFile, JSON.stringify(schema));
  return new Promise((resolve, reject) => {
    const [cmd, args] = launch(buildArgs({ schemaFile, dir: work, model }));
    let out = '', err = '', last = '', failed = '', why = '';
    const p = spawnFn(cmd, args, { cwd: work, stdio: ['pipe', 'pipe', 'pipe'] });
    const stop = r => { why = why || r; p.kill('SIGTERM'); };
    onStart(() => stop('cancelled'));
    const timer = setTimeout(() => stop('timeout'), timeoutMs);
    const line = l => {
      let e; try { e = JSON.parse(l); } catch { return; }
      const it = e.item || {};
      if (e.type === 'item.completed' && it.type === 'agent_message' && it.text) last = it.text;
      else if (e.type === 'item.started' && it.type === 'reasoning') onProgress('Thinking it through');
      else if (e.type === 'turn.failed' || e.type === 'error') failed = e.message || e.error?.message || JSON.stringify(e);
    };
    p.stdout.on('data', d => { out += d; let i; while ((i = out.indexOf('\n')) >= 0) { line(out.slice(0, i)); out = out.slice(i + 1); } });
    p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    p.on('error', e => { clearTimeout(timer); reject(explain(e.code || e.message)); });
    p.stdin.on('error', () => {});                                   // Codex may quit before reading; close reports why
    p.stdin.end(prompt);
    p.on('close', code => {
      clearTimeout(timer); if (out.trim()) line(out);
      if (why === 'cancelled') return reject(new ModelError('cancelled', 'Stopped.'));
      if (why === 'timeout') return reject(new ModelError('model_unavailable', 'Codex took longer than 10 minutes, so I stopped it. Try again.'));
      if (!last || (code !== 0 && failed)) return reject(explain(failed || err || `exit ${code}`));
      try { resolve(JSON.parse(last.replace(/^```(?:json)?\s*|\s*```$/g, ''))); } catch { reject(new ModelError('model_unavailable', 'Codex answered in a form the app couldn’t read. Try again.')); }
    });
  }).finally(() => fs.rm(dir, { recursive: true, force: true }, () => {}));
}

// { installed, signedIn, message }
function check({ spawnFn = spawn, launch = launcher() } = {}) {
  const run = a => new Promise(res => {
    const [c, args] = launch(a); let t = '', p;
    try { p = spawnFn(c, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return res({ code: 127, t: e.message }); }
    const k = setTimeout(() => p.kill(), 15000);
    p.stdout.on('data', d => { t += d; }); p.stderr.on('data', d => { t += d; });
    p.on('error', () => { clearTimeout(k); res({ code: 127, t }); }); p.on('close', code => { clearTimeout(k); res({ code, t }); });
  });
  return run(['--version']).then(async v => {
    if (v.code !== 0) return { installed: false, signedIn: false, message: 'Codex isn’t installed on this Mac.' };
    const s = await run(['login', 'status']);
    return { installed: true, signedIn: s.code === 0, message: s.code === 0 ? 'Codex is installed and signed in.' : 'Codex is installed but not signed in. In Terminal, run: codex login' };
  });
}
module.exports = { ask, check, buildArgs, explain, ModelError };
