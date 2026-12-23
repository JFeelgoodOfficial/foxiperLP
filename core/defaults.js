const KINDS = {
  warm: 'Warm-up', direct: 'Direct instruction', read: 'Reading', talk: 'Discussion or groups',
  write: 'Writing or vocabulary', exit: 'Exit ticket', move: 'Transition',
};
const GROUPS = { iep: 'IEP or 504', ell: 'English learners', advanced: 'Advanced', struggling: 'Struggling readers' };
const PERIOD = 45;

// Each skill's steps, in order. "step" is the one students are working on now; 0 = not started.
const SKILLS = [
  { id: 'socratic', name: 'Socratic seminar', step: 0, steps: ['Answer with a cited line, in pairs', 'Respond to a partner using sentence starters', 'Five-minute group discussion with roles', 'Fishbowl: a small group talks, others track evidence', 'Two half-class circles, 12 minutes', 'Full seminar with student questions'] },
  { id: 'jigsaw', name: 'Jigsaw', step: 0, steps: ['Pairs split one page and teach each other', 'Expert groups with a teacher-made note sheet', 'Full jigsaw on short sections', 'Students write the note sheet'] },
  { id: 'workshop', name: 'Writing workshop', step: 0, steps: ['Revise one shared paragraph together', 'Peer feedback on one named trait', 'Ten-minute writing block with one goal', 'Stations for draft, conference, and revise'] },
  { id: 'reading', name: 'Independent reading', step: 0, steps: ['Four minutes silent with one question', 'Seven minutes with a stopping point', 'Twelve minutes with notes', 'A full selection section'] },
  { id: 'projects', name: 'Projects', step: 0, steps: ['One-day product from a model', 'Two-day product with a checkpoint', 'Week-long group project with roles and daily goals'] },
  { id: 'presentations', name: 'Presentations', step: 0, steps: ['Share from a seat', 'Group explains one slide or poster', 'Two-minute individual talk with a rubric', 'Full presentation with questions'] },
  { id: 'wordwall', name: 'Word wall', step: 0, steps: ['Teacher posts unit words', 'Students add examples from the text', 'Words required in discussion and writing', 'Students choose and defend new words'] },
];

const SETTINGS = {
  provider: 'codex',                 // codex | openai | practice
  codexModel: '',                    // blank = whatever Codex uses by default
  openaiModel: '',
  classSize: 30,
  sections: '',
  studentTech: '1:1 laptops or tablets',
  allowedPrograms: '',
  aloudWpm: 130,                     // words per minute; placeholders until she times a real class
  silentWpm: 180,
  trainingNoticeSeen: false,
};
module.exports = { KINDS, GROUPS, PERIOD, SKILLS, SETTINGS };
