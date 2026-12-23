const fs = require('fs');
const path = require('path');
const FIELDS = ['STANDARDS', 'SKILL_LADDERS', 'READING_SPEEDS', 'CALENDAR', 'ROADMAP', 'RECENT_DAYS', 'OUTLINE', 'PLAN', 'NOTES', 'RESOURCES', 'SOURCE_CHUNKS', 'TEACHER_REQUEST'];
const TAG = { SOURCE_CHUNKS: 'SOURCE', RESOURCES: 'RESOURCE' };
const NAMES = /<\/?\s*(SOURCE|RESOURCE|OUTLINE|PLAN|NOTES|TEACHER_REQUEST|STANDARDS|ROADMAP|CALENDAR|RECENT_DAYS|SKILL_LADDERS|READING_SPEEDS)\b[^>]*>/gi;

// data: { MODE, CLASS_SIZE, STUDENT_TECH, ALLOWED_PROGRAMS, ...FIELDS }. Material can't close its own tag.
function buildPrompt(data) {
  const tpl = fs.readFileSync(path.join(__dirname, 'prompt.md'), 'utf8');
  return tpl.replace(/\[\[([A-Z_]+)\]\]/g, (_, k) => {
    const v = data[k];
    if (!FIELDS.includes(k)) return String(v ?? 'not stated').replace(/\s+/g, ' ').slice(0, 300);
    const t = TAG[k] || k, body = (typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v, null, 1)).replace(NAMES, ' ');
    return `<${t}>\n${body.trim() || '(none)'}\n</${t}>`;
  });
}
const sourceText = chunks => chunks.map(c => `[chunk_id ${c.chunk_id} | p. ${c.page ?? 'unknown'} | section: ${c.section || 'none'} | ${c.text.split(/\s+/).length} words${c.teacher_only ? ' | TEACHER-ONLY, never show to students' : ''}]\n${c.text}`).join('\n\n');
module.exports = { buildPrompt, sourceText };
