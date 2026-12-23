// The rule: a quotation must appear word for word on the page it cites. Only spacing, line-break hyphens and the
// style of quote marks and dashes may differ. What gets printed is the textbook's text, never the model's copy.
const FOLD = { '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'", '‚': "'", '—': '-', '–': '-', '‐': '-', '‑': '-', '−': '-', '\u00ad': '', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl', '…': '...' };

// Letters without spaces or hyphens, plus where each one sat in the original.
function squash(text) {
  let s = ''; const at = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i], f = FOLD[c] ?? c.normalize('NFKC');
    for (const k of f) if (!/[\s-]/.test(k)) { s += k; at.push(i); }
  }
  return { s, at };
}
const isWord = c => !!c && /[\p{L}\p{N}]/u.test(c);
const clean = q => String(q).trim().replace(/^["“”]+|["“”]+$/g, '').trim();

// Finds the quote in text; returns the original wording, or null.
function findIn(text, quote) {
  const q = squash(clean(quote)), t = squash(text);
  if (q.s.length < 2) return null;
  for (let i = t.s.indexOf(q.s); i >= 0; i = t.s.indexOf(q.s, i + 1)) {
    const a = t.at[i], b = t.at[i + q.s.length - 1];
    if ((isWord(text[a - 1]) && isWord(text[a])) || (isWord(text[b + 1]) && isWord(text[b]))) continue;     // cut a word in half
    const plain = clean(quote).replace(/\s+/g, ' ');
    return text.slice(a, b + 1)
      .replace(/([\p{L}]+)[-\u00ad‐]\n\s*([\p{L}]+)/gu, (_, x, y) => (plain.includes(`${x}-${y}`) ? `${x}-${y}` : x + y))
      .replace(/\s+/g, ' ');
  }
  return null;
}

// pages: [{source_id, page, text}]. Returns { ok, text } or { ok:false, reason, found }.
function checkQuote(quote, pages) {
  const want = [...new Set((quote.pages || []).map(Number))].sort((a, b) => a - b);
  const mine = pages.filter(p => p.page != null && (!quote.source_id || p.source_id === quote.source_id));
  const text = clean(quote.text || '');
  if (!text) return { ok: false, reason: 'The quote is empty.' };
  if (/\.\.\.|…|\[[^\]]*\]/.test(text) && !findIn(mine.filter(p => want.includes(p.page)).map(p => p.text).join('\n'), text)) return { ok: false, reason: 'Quotes can’t use ellipses or brackets. Use two shorter quotes.' };
  if (!want.length || want.length > 2 || (want.length === 2 && want[1] !== want[0] + 1)) return { ok: false, reason: 'A quote needs one page, or two pages in a row.' };
  const cited = want.map(n => mine.find(p => p.page === n));
  if (cited.every(Boolean)) {
    const hit = findIn(cited.map(p => p.text).join('\n'), text);
    if (hit) {
      if (want.length === 2) for (const p of cited) if (findIn(p.text, text)) return { ok: false, reason: `This quote is only on p. ${p.page}.`, found: [p.page] };
      return { ok: true, text: hit };
    }
  }
  const real = mine.filter(p => findIn(p.text, text)).map(p => p.page);
  if (real.length) return { ok: false, reason: `This quote is on p. ${real[0]}, not p. ${want.join('–')}.`, found: [real[0]] };
  const near = mine.filter(p => p.page != null).sort((a, b) => a.page - b.page);
  for (let i = 0; i < near.length - 1; i++) if (near[i + 1].page === near[i].page + 1 && findIn(near[i].text + '\n' + near[i + 1].text, text)) return { ok: false, reason: `This quote runs across pp. ${near[i].page}–${near[i + 1].page}.`, found: [near[i].page, near[i + 1].page] };
  return { ok: false, reason: cited.every(Boolean) ? `These words aren’t on p. ${want.join('–')}, or anywhere in this unit.` : `There is no p. ${want.join('–')} in this unit, and these words aren’t in it.` };
}
module.exports = { checkQuote, findIn, clean };
