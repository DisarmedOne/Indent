// The algorithms behind Indent, with no AI: which course to suggest, where placement puts you, how much XP a step
// earns, how well you know each idea (and how that fades), and what to practise today. Pure functions; no Electron.
const DAY = 864e5;

// ---------- which language to start with ----------
const GOALS = {
  web: { javascript: 3, web: 3, python: 0, csharp: 0, cpp: 0 },
  games: { csharp: 3, cpp: 3, javascript: 1, python: 0, web: 0 },
  apps: { csharp: 2, javascript: 2, python: 1, cpp: 1, web: 0 },
  data: { python: 4, javascript: 0, csharp: 0, cpp: 0, web: 0 },
  school: { python: 3, cpp: 1, javascript: 1, csharp: 1, web: 0 },
  job: { javascript: 3, python: 3, csharp: 2, cpp: 1, web: 1 },
  curious: { python: 3, web: 2, javascript: 1, csharp: 0, cpp: 0 },
};
const REASONS = {
  python: 'Python reads almost like English, so you spend your time on ideas instead of symbols. It is used for data, AI, science and automation.',
  javascript: 'JavaScript runs in every browser. Learn it and you can make anything on the web interactive.',
  web: 'HTML and CSS give quick, visible results: you see your page change as you type.',
  csharp: 'C# powers games made with Unity and lots of Windows and business software. Its strict types catch mistakes early.',
  cpp: 'C++ is fast and close to the machine: the language behind game engines and browsers. It asks more of you, and teaches you a lot.',
};

function recommend(goals = [], experience = 'none') {
  const score = { python: 0, javascript: 0, web: 0, csharp: 0, cpp: 0 };
  for (const g of goals) for (const [c, w] of Object.entries(GOALS[g] ?? {})) score[c] += w;
  if (!goals.length) score.python += 2;
  // Beginners do better starting somewhere forgiving; C++ is better as a second language.
  if (experience === 'none') {
    score.python += 2;
    score.web += 1;
    score.cpp -= 2;
  }
  if (experience === 'comfortable') score.cpp += 1;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1] || Object.keys(score).indexOf(a[0]) - Object.keys(score).indexOf(b[0]));
  return ranked.map(([id, s]) => ({ id, score: s, reason: REASONS[id] }));
}

// ---------- placement ----------
// Questions are asked from easy to hard, each tagged with the unit it proves. You start in the first unit
// whose question you missed; two misses in a row end the quiz early, because the rest would only be harder.
function placementNext(questions, answers) {
  const misses = answers.filter((a) => !a.right).length;
  const lastTwo = answers.slice(-2);
  if (answers.length >= questions.length) return null;
  if (lastTwo.length === 2 && lastTwo.every((a) => !a.right)) return null;
  if (misses >= 2) return null;
  return answers.length;
}

function placementResult(questions, answers, unitIds) {
  const firstMiss = answers.findIndex((a) => !a.right);
  if (firstMiss < 0) {
    // Everything right: start at the unit after the hardest one proved, but never past the last unit.
    const last = questions[answers.length - 1]?.unit;
    const i = unitIds.indexOf(last);
    return Math.min(unitIds.length - 1, Math.max(0, i));
  }
  const unit = unitIds.indexOf(questions[firstMiss].unit);
  return Math.max(0, unit);
}

// ---------- XP ----------
const BASE = { read: 0, predict: 10, code: 30, fix: 30, order: 15, blank: 15 };
function stepXp(kind, { firstTry = false, hints = 0, solution = false, right = true } = {}) {
  if (!BASE[kind]) return 0;
  if (solution) return 5;
  if (!right) return kind === 'predict' ? 2 : 0;
  let xp = BASE[kind];
  if (firstTry) xp += Math.round(BASE[kind] / 3);
  xp -= hints * Math.round(BASE[kind] / 6);
  return Math.max(Math.round(BASE[kind] / 3), xp);
}
const LESSON_BONUS = 25;

const RANKS = [
  { name: 'Blank Page', xp: 0 },
  { name: 'Hello World', xp: 150 },
  { name: 'Tinkerer', xp: 600 },
  { name: 'Builder', xp: 1500 },
  { name: 'Debugger', xp: 3000 },
  { name: 'Engineer', xp: 5500 },
  { name: 'Architect', xp: 9000 },
  { name: 'Polyglot', xp: 14000 },
];
function rankFor(xp) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const next = RANKS[i + 1] ?? null;
  return { index: i, name: RANKS[i].name, floor: RANKS[i].xp, next: next && { name: next.name, xp: next.xp } };
}

// ---------- mastery ----------
// Each concept has a strength between 0 and 1 and a stability in days. Success raises both; a miss lowers the
// strength. Between practice it fades like a forgetting curve, more slowly the more stable it is.
function practise(state = { m: 0, s: 1, n: 0, last: 0 }, right, now = Date.now()) {
  const m = current(state, now);
  const next = right ? m + (1 - m) * 0.35 : m * 0.6;
  const s = right ? Math.min(120, state.s * (m > 0.5 ? 2.2 : 1.4)) : Math.max(1, state.s * 0.5);
  return { m: Math.round(next * 1000) / 1000, s: Math.round(s * 10) / 10, n: state.n + 1, last: now };
}
function current(state, now = Date.now()) {
  if (!state || !state.last) return state?.m ?? 0;
  const days = (now - state.last) / DAY;
  return state.m * Math.exp(-days / (state.s * 2));
}
const level = (m) => (m >= 0.8 ? 'strong' : m >= 0.5 ? 'good' : m > 0 ? 'shaky' : 'new');

// ---------- what to practise ----------
// A stable number from a string, so "today's challenge" is the same all day and changes tomorrow.
function seed(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Picks today's challenge: a code exercise from a finished lesson, preferring the weakest concepts.
function dailyChallenge(day, candidates, strength) {
  if (!candidates.length) return null;
  const scored = candidates.map((c) => {
    const weakest = Math.min(...c.concepts.map((k) => strength(k)), 1);
    return { c, w: 1 - weakest + 0.15 };
  });
  const total = scored.reduce((s, x) => s + x.w, 0);
  let r = (seed(day) / 2 ** 32) * total;
  for (const x of scored) {
    r -= x.w;
    if (r <= 0) return x.c;
  }
  return scored.at(-1).c;
}

// Review drills: predict-the-output questions from finished lessons, weakest concepts first, a little shuffled.
function pickDrills(candidates, strength, count, rand = Math.random) {
  return candidates
    .map((c) => ({ c, k: Math.min(...c.concepts.map((x) => strength(x)), 1) + rand() * 0.35 }))
    .sort((a, b) => a.k - b.k)
    .slice(0, count)
    .map((x) => x.c);
}

// ---------- days and streaks ----------
function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function touchStreak(streak, now = Date.now()) {
  const today = dayKey(now);
  if (streak.last === today) return streak;
  return { count: streak.last === dayKey(now - DAY) ? streak.count + 1 : 1, last: today };
}
const liveStreak = (streak, now = Date.now()) => (streak.last === dayKey(now) || streak.last === dayKey(now - DAY) ? streak.count : 0);

// Where the learner sees a difference between their output and the expected output, in words.
function firstDifference(expected, got) {
  const e = String(expected ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  const g = String(got ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (!String(got ?? '').trim()) return { kind: 'empty' };
  for (let i = 0; i < Math.max(e.length, g.length); i++) {
    const a = (e[i] ?? '').replace(/\s+$/, '');
    const b = (g[i] ?? '').replace(/\s+$/, '');
    if (a === b) continue;
    if (i >= g.length) return { kind: 'missing', line: i + 1, expected: a };
    if (i >= e.length) return { kind: 'extra', line: i + 1, got: b };
    let col = 0;
    while (col < a.length && a[col] === b[col]) col++;
    const caseOnly = a.toLowerCase() === b.toLowerCase();
    const spaceOnly = a.replace(/\s/g, '') === b.replace(/\s/g, '');
    return { kind: 'line', line: i + 1, col: col + 1, expected: a, got: b, caseOnly, spaceOnly };
  }
  return null;
}

module.exports = {
  recommend, placementNext, placementResult, stepXp, LESSON_BONUS, RANKS, rankFor,
  practise, current, level, seed, dailyChallenge, pickDrills, dayKey, touchStreak, liveStreak, firstDifference, DAY,
};
