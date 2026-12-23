// Files on disk. Writes go to a temporary file first, so a crash can't leave half a plan.
const fs = require('fs');
const path = require('path');

function readJson(file, fallback) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  try { return JSON.parse(raw); } catch { throw new Error(`${path.basename(file)} is damaged and can't be read. It is at ${file}`); }
}
function writeFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
const writeJson = (file, data) => writeFile(file, JSON.stringify(data, null, 2));
const safeName = s => String(s || '').normalize('NFC').replace(/[\/\\:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^\.+/, '').trim().slice(0, 80) || 'Untitled';
const newId = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
module.exports = { readJson, writeFile, writeJson, safeName, newId };
