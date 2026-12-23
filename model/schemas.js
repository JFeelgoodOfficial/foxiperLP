// What the model must return. Strict JSON Schema: every property is required and nothing extra is allowed.
const { KINDS, GROUPS } = require('../core/defaults');
const str = { type: 'string' }, int = { type: 'integer' }, bool = { type: 'boolean' };
const arr = items => ({ type: 'array', items });
const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const block = obj({
  kind: { type: 'string', enum: Object.keys(KINDS) }, minutes: int, teacher_does: str, students_do: str, prompt: str, if_behind: str,
  uses_groups: bool, reading_mode: { type: 'string', enum: ['none', 'silent', 'aloud'] }, reading_pages: arr(int), cites: arr(int),
});
const quote = obj({ id: str, text: str, chunk_id: str, pages: arr(int) });
const plan = obj({
  title: str, objective: str, standards: arr(str), materials: arr(str), blocks: arr(block),
  differentiation: obj(Object.fromEntries(Object.keys(GROUPS).map(k => [k, str]))),
  absent_catch_up: str, assessment: str,
  skill_step: obj({ skill_id: str, step: int, how: str, fallback: str }),
  quotes: arr(quote), outside_text_requests: arr(str), needs_teacher_input: arr(str),
});
const row = obj({ date: str, focus: str, pages: str, standards: arr(str), activity: str, assessment: str, skill: str, origin: { type: 'string', enum: ['hers', 'suggested'] } });
const roadmap = obj({ rows: arr(row), needs_teacher_input: arr(str) });
const section = obj({ block, quotes: arr(quote), needs_teacher_input: arr(str) });
const week = obj({ changes: arr(obj({ date: str, reason: str, instruction: str })), needs_teacher_input: arr(str) });
module.exports = { SCHEMAS: { IMPORT_OUTLINE: roadmap, ROADMAP: roadmap, DAILY_PLAN: plan, REVISE_DAY: plan, REDO_SECTION: section, REVISE_WEEK: week }, plan };
