// The fallback: OpenAI's API with her own key. Same prompt, same schema.
const { ModelError } = require('./codex');
const BASE = 'https://api.openai.com/v1';

async function call(path, { key, body, signal, base = BASE }) {
  if (!key) throw new ModelError('needs_setup', 'Add an OpenAI API key in Settings first.');
  let r;
  try { r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal }); }
  catch (e) { throw e.name === 'AbortError' ? new ModelError('cancelled', 'Stopped.') : new ModelError('model_unavailable', 'OpenAI couldn’t be reached. Check the internet connection.'); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const m = j.error?.message || `error ${r.status}`;
  if (r.status === 401) throw new ModelError('needs_setup', 'OpenAI didn’t accept the API key. Check it in Settings.');
  if (r.status === 429) throw new ModelError('limit_reached', `OpenAI says a limit was reached: ${m}`);
  throw new ModelError('model_unavailable', `OpenAI said: ${m}`);
}
async function ask({ prompt, schema, model, key, base, onStart = () => {}, onUsage = () => {}, timeoutMs = 10 * 60 * 1000 }) {
  if (!model) throw new ModelError('needs_setup', 'Choose an OpenAI model in Settings first.');
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
  onStart(() => ctl.abort());
  try {
    const j = await call('/responses', { key, base, signal: ctl.signal, body: { model, input: prompt, store: false, text: { format: { type: 'json_schema', name: 'lesson_planner', strict: true, schema } } } });
    if (j.usage) onUsage(j.usage);
    const parts = (j.output || []).flatMap(o => o.content || []);
    const no = parts.find(p => p.type === 'refusal'); if (no) throw new ModelError('model_unavailable', `The model declined: ${no.refusal}`);
    const text = parts.filter(p => p.type === 'output_text').map(p => p.text).join('');
    try { return JSON.parse(text); } catch { throw new ModelError('model_unavailable', j.status === 'incomplete' ? 'The answer was cut off before it finished. Try again.' : 'OpenAI answered in a form the app couldn’t read. Try again.'); }
  } finally { clearTimeout(timer); }
}
const listModels = async ({ key, base }) => (await call('/models', { key, base })).data.map(m => m.id).filter(id => /^gpt/i.test(id)).sort();
module.exports = { ask, listModels };
