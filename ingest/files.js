// Plain text from the files she might add: Word, PDF, text.
const fs = require('fs');
const path = require('path');
const { readPdf } = require('./pdf');

async function textOf(file, opts) {
  const ext = path.extname(file).toLowerCase();
  if (fs.statSync(file).size > 300 * 1024 * 1024) throw new Error(`${path.basename(file)} is over 300 MB, which is too big to read.`);
  if (ext === '.pdf') return (await readPdf(file, opts)).map(p => p.lines.map(l => l.text).join('\n')).join('\n\n');
  if (ext === '.docx') return docxText(file);
  if (['.txt', '.md', '.csv', '.tsv'].includes(ext)) return fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '');
  if (ext === '.pptx') return pptxText(file);
  throw new Error(`I can't read ${ext || 'that kind of'} files. Save it as PDF, Word (.docx), or plain text and add it again.`);
}
// Word text with table rows kept on one line, so a roadmap table still reads as days.
async function docxText(file) {
  const mammoth = require('mammoth');
  const { value } = await mammoth.convertToHtml({ path: file }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) });
  const ent = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
  return value.replace(/<img[^>]*>/g, '').replace(/<\/p>\s*(?=<\/t[dh]>)/g, '').replace(/<tr[^>]*>([\s\S]*?)<\/tr>/g, (_, r) => r.replace(/<\/(p|li)>/g, '; ').replace(/<\/t[dh]>/g, ' | ') + '\n')
    .replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|li|h\d)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ent[e])
    .replace(/[ \t]*\|[ \t]*\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function pptxText(file) {
  const PizZip = require('pizzip'), zip = new PizZip(fs.readFileSync(file));
  const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
  const { DOMParser } = require('@xmldom/xmldom');
  return slides.map((f, i) => { const d = new DOMParser().parseFromString(zip.file(f).asText(), 'text/xml'); return `Slide ${i + 1}\n` + [...Array.from(d.getElementsByTagName('a:p'))].map(p => Array.from(p.getElementsByTagName('a:t')).map(t => t.textContent).join('')).filter(Boolean).join('\n'); }).join('\n\n');
}
module.exports = { textOf };
