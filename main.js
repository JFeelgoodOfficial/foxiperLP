const { app, BrowserWindow, ipcMain, dialog, shell, Notification, safeStorage, Menu } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Service } = require('./core/service');
const { startApi } = require('./api/server');
const { isDate } = require('./core/dates');

app.setName('Lesson Planner');
const DATA = process.env.LP_DATA || path.join(app.getPath('appData'), 'Lesson Planner');       // LP_DATA and LP_HOME are for tests
app.setPath('userData', DATA);
let win, service, api, waiting = null;

// The OpenAI key sits in a file encrypted with a key that lives in the Mac Keychain.
const keyFile = path.join(DATA, 'openai.key');
const canLock = () => safeStorage.isEncryptionAvailable();
const secrets = {
  get() { if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY; try { return safeStorage.decryptString(fs.readFileSync(keyFile)); } catch { return ''; } },
  set(k) { if (!canLock()) throw new Error('This computer can’t store the key safely, so it wasn’t saved.'); fs.writeFileSync(keyFile, safeStorage.encryptString(k), { mode: 0o600 }); },
};
const send = (name, data) => { if (win && !win.isDestroyed()) win.webContents.send('event', name, data); };
function show() { if (!win || win.isDestroyed()) return createWindow(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function openPlan(unit_id, date) { waiting = { unit_id, date }; show(); send('open', waiting); }

function createWindow() {
  win = new BrowserWindow({ width: 1360, height: 900, minWidth: 720, minHeight: 560, title: 'Lesson Planner', backgroundColor: '#0f6e6c', icon: path.join(__dirname, 'assets/icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  // Right-click spelling fixes, the way other Mac apps do it.
  win.webContents.on('context-menu', (_, p) => { const m = p.dictionarySuggestions.map(s => ({ label: s, click: () => win.webContents.replaceMisspelling(s) })); if (m.length) m.push({ type: 'separator' }); if (p.isEditable) m.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }); else if (p.selectionText) m.push({ role: 'copy' }); if (m.length) Menu.buildFromTemplate(m).popup(); });
  return win.loadFile(path.join(__dirname, 'ui/index.html'));
}
// Is macOS copying this folder to iCloud? Checked by looking for the folders iCloud creates.
function cloud(file) {
  const base = path.join(os.homedir(), 'Library/Mobile Documents'), real = p => { try { return fs.realpathSync(p); } catch { return p; } }, f = real(file);
  if (f.startsWith(base) || /\/Library\/CloudStorage\//.test(f)) return true;
  return ['Documents', 'Desktop'].some(d => f.startsWith(path.join(os.homedir(), d) + path.sep) && fs.existsSync(path.join(base, 'com~apple~CloudDocs', d)));
}
const FILTERS = { textbook: ['pdf'], template: ['docx'], edited: ['docx', 'pdf', 'txt'], any: ['pdf', 'docx', 'pptx', 'txt', 'md', 'csv'] };
// Only files she picked in a dialog can be read, whatever the window asks for.
const picked = new Set();
const mine = f => { if (!picked.has(f)) throw new Error('Choose the file again.'); return f; };
const insideHome = f => { const r = path.resolve(f); if (r !== service.home && !r.startsWith(service.home + path.sep)) throw new Error('That isn’t a Lesson Planner file.'); return r; };

const PLAIN = ['overview', 'createUnit', 'updateUnit', 'removeSource', 'samples', 'setPrinted', 'confirmPages', 'image', 'page', 'findQuote', 'roadmap', 'saveRow', 'dropRow', 'answerRow', 'importOutline', 'suggestRoadmap', 'week', 'view', 'editPlan', 'approve', 'answerProposal', 'draftDay', 'draftWeek', 'redoSection', 'reviseWeek', 'nameHints', 'saveSettings', 'saveSkill', 'saveStandards', 'mapTemplate', 'dropTemplate', 'exportPlan', 'exportWeek', 'cancel', 'getJob'];
const METHODS = {
  ...Object.fromEntries(PLAIN.map(m => [m, (...a) => service[m](...a)])),
  async pick(kind) {
    const file = process.env.LP_PICK ? JSON.parse(process.env.LP_PICK)[kind] : (await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Files', extensions: FILTERS[kind] || FILTERS.any }] })).filePaths[0];
    if (!file) return null; picked.add(file); return { file, name: path.basename(file), cloud: cloud(file) };
  },
  addSource: (id, o) => service.addSource(id, { ...o, file: mine(o.file) }),
  readStandards: o => service.readStandards(o.file ? { ...o, file: mine(o.file) } : { text: o.text, prefix: o.prefix }),
  outlineText: f => service.outlineText(mine(f)),
  readEdited: f => service.readEdited(mine(f)),
  setTemplate: f => service.setTemplate(mine(f)),
  showFile: f => shell.showItemInFolder(insideHome(f)),
  openFile: async f => { const e = await shell.openPath(insideHome(f)); if (e) throw new Error(e); },
  openHome: () => shell.openPath(service.home),
  checkCodex: () => require('./model/codex').check(),
  openaiModels: () => require('./model/openai').listModels({ key: secrets.get() }),
  homeCloud: () => cloud(service.home),
  takeOpen: () => { const w = waiting; waiting = null; return w; },
  async sample() {
    const { monday, today, add, label } = require('./core/dates');
    const mon = monday(add(today(), 7)), u = service.createUnit({ title: 'Sample unit', start: mon, end: add(mon, 11) }), file = path.join(__dirname, 'samples/Sample unit.pdf');
    const lines = fs.readFileSync(path.join(__dirname, 'samples/Sample outline.txt'), 'utf8').trim().split('\n').map(l => l.replace(/^[^:]*:\s*/, ''));
    const j = service.addSource(u.id, { file });
    j.done.then(() => { if (j.state !== 'done') return; service.confirmPages(u.id, j.result.source_id); service.importOutline(u.id, { text: lines.join('\n'), simple: true }); });
    return { unit: u, job: j, first: label(mon) };
  },
};

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.whenReady().then(async () => {
    service = new Service({ home: process.env.LP_HOME || path.join(app.getPath('documents'), 'Lesson Planner'), data: DATA, secrets });
    ipcMain.handle('call', async (e, method, args) => {
      if (e.senderFrame !== win?.webContents.mainFrame || !Object.hasOwn(METHODS, method)) return { ok: false, error: 'Not allowed.' };
      try { const v = await METHODS[method](...args); return { ok: true, value: v === undefined ? null : JSON.parse(JSON.stringify(v)) }; } catch (x) { if (!x.code) console.error(x); return { ok: false, code: x.code || 'error', error: x.message }; }
    });
    service.on('job', j => {
      send('job', j);
      if (['done', 'failed'].includes(j.state) && ['draft', 'revise'].includes(j.kind) && j.error?.code !== 'cancelled' && !win?.isFocused() && Notification.isSupported()) {
        const n = new Notification({ title: j.state === 'done' ? 'Lesson Planner' : 'Lesson Planner needs a hand', body: j.state === 'done' ? j.result.say : j.error.message });
        n.on('click', () => { show(); const d = j.date || j.result?.dates?.[0]; if (d && isDate(d)) openPlan(j.unit_id, d); }); n.show();
      }
    });
    service.on('changed', c => send('changed', c));
    api = await startApi(service.forFoxiper(), { file: path.join(DATA, 'connection.json'), hooks: { open: openPlan, ready: () => { const s = service.settings(); return s.provider === 'practice' || s.trainingNoticeSeen ? '' : 'Open the Lesson Planner and draft one day there first. It needs to show you what gets sent to OpenAI.'; } } }).catch(e => { console.error('Foxiper can’t connect:', e.message); return null; });
    await createWindow();
    app.on('activate', show);
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  let flushed = false;
  app.on('before-quit', e => { if (flushed || !service) return; e.preventDefault(); flushed = true; for (const j of service.activeJobs()) service.cancel(j.job_id); api?.stop(); Promise.race([Promise.all([service.flush(), require('./ingest/ocr').stopOcr()]), new Promise(r => setTimeout(r, 5000))]).finally(() => app.quit()); });
}
