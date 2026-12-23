// Dates are plain "YYYY-MM-DD" strings. All math is done in UTC so a time zone can't shift a school day.
const D = s => new Date(s + 'T00:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(D(s)) && iso(D(s)) === s;
const add = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const weekday = s => D(s).getUTCDay();                       // 0 = Sunday
const monday = s => add(s, -((weekday(s) + 6) % 7));
const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const label = s => D(s).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
const dayName = s => D(s).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
const weekDays = mon => [0, 1, 2, 3, 4].map(i => add(mon, i));

// Every teaching day of a unit: weekdays from start to end, minus no-school days.
function classDays({ start, end, no_school = [] }) {
  const out = [];
  if (!isDate(start) || !isDate(end)) return out;
  for (let d = start, n = 0; d <= end && n < 400; d = add(d, 1), n++) {
    if (weekday(d) % 6 !== 0 && !no_school.includes(d)) out.push(d);
  }
  return out;
}
module.exports = { isDate, add, weekday, monday, today, label, dayName, weekDays, classDays };
