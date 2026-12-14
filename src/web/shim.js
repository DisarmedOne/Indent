// window.indent for the browser: the calls the desktop window makes over IPC (src/main/preload.js), answered here.
// The lesson logic is main.js's; code runs in workers (Python and JavaScript). Progress is saved in this browser;
// the sign-in is shared with Margin and Fluent.
import catalog from './courses-core.js';
import srs from './srs-core.js';
import L from './learn-core.js';
import explainCore from './explain-core.js';
import errors from './errors-core.js';
import paywall from './paywall-core.js';
import plan from './plan-core.js';
import { makeAccount } from './auth.js';
import { syncControl } from './appsync.js';

const { IndentError, friendly } = errors;
const { explain } = explainCore;
const KEY = 'indent.state';
const RUNNABLE = { python: 'python', javascript: 'javascript' };

const fresh = () => ({
  version: 1,
  settings: { sound: true, motion: 'full', theme: 'system', dailyGoal: 60, editorSize: 'm', wrap: false },
  onboarding: { done: false, goals: [], experience: null, course: null, minutes: 15 },
  profile: { xp: 0, streak: { count: 0, last: null }, daily: {}, solved: 0, firstTry: 0, attempts: 0, runs: 0, lessonsDone: 0, reviewsDone: 0, challenges: {} },
  course: null,
  started: {},
  progress: {},
  position: {},
  concepts: {},
  cards: [],
  drafts: {},
  playground: {},
});
function load() {
  const base = fresh();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (!saved) return base;
    return { ...base, ...saved, settings: { ...base.settings, ...saved.settings }, onboarding: { ...base.onboarding, ...saved.onboarding }, profile: { ...base.profile, ...saved.profile } };
  } catch {
    return base;
  }
}
let state = load();
const S = () => state;
let sync = null; // the switch in Settings (appsync.js), set up below
const write = () => localStorage.setItem(KEY, JSON.stringify(state));
const save = async () => {
  try {
    write();
    sync?.touch();
  } catch {
    throw new IndentError('STORAGE', 'This browser has no room left to save your progress.');
  }
};

// ---------- running code ----------
const TIMEOUT = 6000;
class Host {
  constructor(file) {
    this.url = new URL(file, import.meta.url);
    this.worker = null;
    this.waiting = new Map();
    this.queue = Promise.resolve();
    this.seq = 0;
  }
  start() {
    if (this.worker) return;
    const worker = new Worker(this.url, { type: 'module' });
    this.worker = worker;
    worker.onmessage = ({ data }) => {
      const w = this.waiting.get(data.id);
      if (w) {
        this.waiting.delete(data.id);
        w(data);
      }
    };
    worker.onerror = () => {
      if (this.worker === worker) this.worker = null;
      for (const [id, w] of this.waiting) {
        this.waiting.delete(id);
        w({ stdout: '', error: { kind: 'crash', message: 'The runner stopped unexpectedly. Try again.' } });
      }
    };
  }
  run(code, stdin, timeout) {
    const job = this.queue.then(() => new Promise((resolve) => {
      this.start();
      const id = ++this.seq;
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        this.worker?.terminate();
        this.worker = null;
        resolve({ stdout: '', error: { kind: 'timeout', message: 'Your program ran for too long. Is there a loop that never ends, or is it waiting for input that was not given?' } });
      }, timeout);
      this.waiting.set(id, (m) => (clearTimeout(timer), resolve(m)));
      this.worker.postMessage({ id, code, stdin });
    }));
    this.queue = job.catch(() => {});
    return job;
  }
}
const hosts = { python: new Host('python-worker.js'), javascript: new Host('js-worker.js') };
const runCode = async (lang, code, stdin = '') => {
  code = String(code ?? '').slice(0, 100_000);
  stdin = String(stdin ?? '').slice(0, 100_000);
  const h = hosts[lang];
  // The first Python run also loads Python itself, so it gets longer.
  return h.run(code, stdin, TIMEOUT + (lang === 'python' && !h.worker ? 40000 : 0));
};

const normal = (s) => String(s ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');
function matches(test, stdout) {
  const got = normal(stdout);
  if (test.contains != null) return [].concat(test.contains).every((c) => got.includes(normal(c)));
  if (test.pattern != null) return new RegExp(test.pattern, 'm').test(got);
  return got === normal(test.out);
}
const stripComments = (lang, code) => (lang === 'python' ? code.replace(/#.*$/gm, '') : code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''));
async function runChecks(lang, code, exercise) {
  const results = [];
  const source = stripComments(lang, String(code ?? ''));
  for (const rule of exercise.require ?? []) if (!new RegExp(rule.pattern, rule.flags ?? 'm').test(source)) return { passed: false, rule: rule.message, results };
  for (const rule of exercise.forbid ?? []) if (new RegExp(rule.pattern, rule.flags ?? 'm').test(source)) return { passed: false, rule: rule.message, results };
  for (const [i, test] of exercise.tests.entries()) {
    const r = await runCode(lang, code, test.stdin ?? '');
    const ok = !r.error && matches(test, r.stdout);
    results.push({ i, ok, stdin: test.stdin ?? '', expected: test.out ?? null, hidden: !!test.hidden, got: r.stdout, error: r.error, note: test.note ?? null });
    if (r.error && ['compile', 'syntax', 'setup', 'crash'].includes(r.error.kind)) break;
  }
  return { passed: results.length === exercise.tests.length && results.every((r) => r.ok), results };
}

// ---------- courses and lessons (as main.js) ----------
const findLesson = (id) => {
  const entry = catalog.lessons.get(id);
  if (!entry) throw new IndentError('NOT_FOUND', 'That lesson does not exist.');
  return entry;
};
const isDone = (id) => !!S().progress[id]?.done;
const isPlaced = (id) => !!S().progress[id]?.placed;
function unlocked(courseId, id) {
  const order = catalog.order(courseId);
  const i = order.indexOf(id);
  return i <= 0 || isDone(order[i - 1]) || isPlaced(order[i - 1]) || isDone(id);
}
const nextLesson = (courseId) => catalog.order(courseId).find((id) => !isDone(id) && !isPlaced(id)) ?? null;

function courseSummary(c) {
  const order = catalog.order(c.id);
  const done = order.filter((id) => isDone(id) || isPlaced(id)).length;
  return {
    id: c.id, name: c.name, about: c.about, file: c.file, lessons: order.length, done, next: nextLesson(c.id), started: !!S().started[c.id], placement: c.placement.length,
    units: c.units.map((u, ui) => ({
      id: u.id, title: u.title, summary: u.summary, pro: ui >= catalog.FREE_UNITS,
      lessons: u.lessons.map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, concepts: l.concepts, steps: l.steps.length, done: isDone(l.id), placed: isPlaced(l.id), open: unlocked(c.id, l.id), xp: S().progress[l.id]?.xp ?? 0 })),
    })),
  };
}

function lessonView(id) {
  const { lesson, course, unit, pro } = findLesson(id);
  const c = catalog.byId[course];
  const steps = lesson.steps.map((s, i) => ({ ...s, draft: S().drafts[`${id}:${i}`] ?? null, state: S().progress[id]?.steps?.[i] ?? null }));
  const order = catalog.order(course);
  return {
    id, title: lesson.title, minutes: lesson.minutes, concepts: lesson.concepts.map((k) => ({ id: k, name: catalog.concepts[k] })),
    course: { id: c.id, name: c.name, file: c.file }, unit: { index: unit, title: c.units[unit].title }, number: order.indexOf(id) + 1, of: order.length,
    pro, steps, position: S().position[id] ?? 0, done: isDone(id), next: order[order.indexOf(id) + 1] ?? null,
  };
}

function award(xp) {
  const p = S().profile;
  p.xp += xp;
  const today = L.dayKey();
  p.daily[today] = (p.daily[today] || 0) + xp;
  p.streak = L.touchStreak(p.streak);
}
const conceptKey = (course, k) => `${course}:${k}`;
function practiseConcepts(course, concepts, right) {
  for (const k of concepts) S().concepts[conceptKey(course, k)] = L.practise(S().concepts[conceptKey(course, k)], right);
}
const dueCount = (now = Date.now()) => S().cards.filter((c) => c.due <= now).length;

function profileView() {
  const p = S().profile;
  const today = L.dayKey();
  return {
    xp: p.xp, rank: L.rankFor(p.xp), streak: L.liveStreak(p.streak), today: p.daily[today] || 0, todayKey: today, daily: p.daily, solved: p.solved, firstTry: p.firstTry,
    attempts: p.attempts, runs: p.runs, lessonsDone: p.lessonsDone, reviewsDone: p.reviewsDone, due: dueCount(), challengeDone: !!p.challenges[today],
  };
}

async function stepDone(lessonId, index, outcome = {}) {
  const { lesson, course } = findLesson(lessonId);
  const step = lesson.steps[index];
  if (!step) throw new IndentError('NOT_FOUND', 'That step does not exist.');
  const prog = (S().progress[lessonId] ??= { steps: {}, xp: 0 });
  prog.steps ??= {};
  const before = prog.steps[index];
  let xp = 0;
  const right = outcome.right !== false;
  if (!before?.right) {
    xp = L.stepXp(step.kind, { firstTry: !!outcome.firstTry, hints: outcome.hints | 0, solution: !!outcome.solution, right });
    prog.steps[index] = { right, first: !!outcome.firstTry, hints: outcome.hints | 0, solution: !!outcome.solution };
    prog.xp += xp;
    if (step.kind !== 'read') practiseConcepts(course, lesson.concepts, right && !outcome.solution);
    if (['code', 'fix'].includes(step.kind) && right) {
      S().profile.solved++;
      if (outcome.firstTry) S().profile.firstTry++;
    }
    award(xp);
  }
  S().position[lessonId] = index + 1;
  await save();
  return { xp, profile: profileView() };
}

async function lessonDone(lessonId) {
  const { lesson, course } = findLesson(lessonId);
  const prog = (S().progress[lessonId] ??= { steps: {}, xp: 0 });
  let xp = 0;
  if (!prog.done) {
    prog.done = Date.now();
    xp = L.LESSON_BONUS;
    prog.xp += xp;
    S().profile.lessonsDone++;
    award(xp);
    lesson.cards.forEach((card, i) => {
      const id = `${lessonId}#${i}`;
      if (!S().cards.some((c) => c.id === id)) S().cards.push({ id, course, lesson: lessonId, front: card.front, back: card.back, due: Date.now() + L.DAY - 36e5 });
    });
  }
  delete S().position[lessonId];
  S().course = course;
  await save();
  return { xp, profile: profileView(), next: catalog.order(course)[catalog.order(course).indexOf(lessonId) + 1] ?? null, course: courseSummary(catalog.byId[course]) };
}

const withHelp = (lang, r) => (r.error ? { ...r, help: explain(lang, r.error) } : r);
async function run(lang, code, stdin) {
  if (!RUNNABLE[lang]) throw new IndentError('LANG', 'This language cannot run here.');
  S().profile.runs++;
  save();
  return withHelp(lang, await runCode(lang, code, stdin));
}
async function check(lessonId, index, code) {
  const { lesson, course } = findLesson(lessonId);
  const step = lesson.steps[index];
  if (!step?.tests) throw new IndentError('NOT_FOUND', 'That step has nothing to check.');
  if (!RUNNABLE[course]) throw new IndentError('LANG', 'This language cannot run here.');
  S().profile.attempts++;
  const r = await runChecks(RUNNABLE[course], code, step);
  const failed = r.results.find((x) => !x.ok);
  return { ...r, help: failed?.error ? explain(RUNNABLE[course], failed.error) : null, diff: failed && !failed.error && failed.expected != null ? L.firstDifference(failed.expected, failed.got) : null };
}

async function placementFinish(courseId, answers) {
  const c = catalog.byId[courseId];
  const start = L.placementResult(c.placement, answers, c.units.map((u) => u.id));
  for (const u of c.units.slice(0, start)) {
    for (const l of u.lessons) {
      if (!isDone(l.id)) S().progress[l.id] = { ...(S().progress[l.id] ?? { steps: {}, xp: 0 }), placed: true };
      practiseConcepts(courseId, l.concepts, true);
    }
  }
  award(answers.filter((a) => a.right).length * 5);
  S().course = courseId;
  S().started[courseId] ??= Date.now();
  await save();
  return { unit: start, unitTitle: c.units[start].title, next: nextLesson(courseId), profile: profileView() };
}

function finishedSteps(kinds) {
  const out = [];
  for (const [id, entry] of catalog.lessons) {
    if (!isDone(id)) continue;
    entry.lesson.steps.forEach((s, i) => {
      if (kinds.includes(s.kind)) out.push({ lesson: id, index: i, course: entry.course, concepts: entry.lesson.concepts, step: s, title: entry.lesson.title });
    });
  }
  return out;
}
function reviewSet() {
  const now = Date.now();
  const cards = S().cards.filter((c) => c.due <= now).sort((a, b) => a.due - b.due).slice(0, 20).map((c) => ({ id: c.id, course: c.course, front: c.front, back: c.back, preview: srs.preview(c, now) }));
  const pool = finishedSteps(['predict']);
  const picked = L.pickDrills(pool.map((p) => ({ ...p, concepts: p.concepts.map((k) => conceptKey(p.course, k)) })), (k) => L.current(S().concepts[k]), 6);
  return { cards, drills: picked.map((d) => ({ lesson: d.lesson, index: d.index, course: d.course, title: d.title, step: d.step })), total: S().cards.length };
}
async function rateCard(id, rating) {
  const card = S().cards.find((c) => c.id === id);
  if (!card) throw new IndentError('NOT_FOUND', 'That card is no longer in your deck.');
  Object.assign(card, srs.schedule(card, rating));
  const entry = catalog.lessons.get(card.lesson);
  if (entry) practiseConcepts(entry.course, entry.lesson.concepts, rating > 0);
  S().profile.reviewsDone++;
  award(rating > 0 ? 4 : 1);
  await save();
  return profileView();
}
async function drillDone(lessonId, index, right) {
  const { lesson, course } = findLesson(lessonId);
  practiseConcepts(course, lesson.concepts, !!right);
  award(right ? 6 : 1);
  await save();
  return profileView();
}

function challengeToday() {
  const today = L.dayKey();
  const pool = finishedSteps(['code', 'fix']).filter((c) => RUNNABLE[c.course] || c.course === 'web');
  const c = L.dailyChallenge(today, pool.map((p) => ({ ...p, concepts: p.concepts.map((k) => conceptKey(p.course, k)) })), (k) => L.current(S().concepts[k]));
  if (!c) return null;
  return { lesson: c.lesson, index: c.index, course: c.course, title: c.title, step: c.step, done: !!S().profile.challenges[today] };
}
async function challengeDone() {
  const today = L.dayKey();
  if (S().profile.challenges[today]) return { xp: 0, profile: profileView() };
  S().profile.challenges[today] = true;
  award(40);
  await save();
  return { xp: 40, profile: profileView() };
}
function weakest(limit = 4) {
  return Object.entries(S().concepts)
    .map(([key, st]) => {
      const [course, concept] = key.split(':');
      return { course, concept, name: catalog.concepts[concept] ?? concept, strength: L.current(st), level: L.level(L.current(st)) };
    })
    .filter((x) => x.strength < 0.6)
    .sort((a, b) => a.strength - b.strength)
    .slice(0, limit);
}
function home() {
  const courseId = S().course ?? S().onboarding.course ?? 'python';
  const c = catalog.byId[courseId];
  const next = nextLesson(courseId);
  const entry = next && catalog.lessons.get(next);
  return {
    course: courseSummary(c),
    next: entry ? { id: next, title: entry.lesson.title, minutes: entry.lesson.minutes, unit: c.units[entry.unit].title, position: S().position[next] ?? 0, steps: entry.lesson.steps.length, pro: entry.pro } : null,
    due: dueCount(), challenge: challengeToday(), weak: weakest(),
    others: catalog.courses.filter((x) => x.id !== courseId && S().started[x.id]).map(courseSummary),
  };
}
function progressView() {
  const byCourse = catalog.courses.map((c) => {
    const s = courseSummary(c);
    const concepts = [...new Set(c.units.flatMap((u) => u.lessons.flatMap((l) => l.concepts)))].map((k) => {
      const st = S().concepts[conceptKey(c.id, k)];
      const m = L.current(st);
      return { id: k, name: catalog.concepts[k], strength: m, level: L.level(m), practised: st?.n ?? 0 };
    });
    return { id: c.id, name: c.name, done: s.done, lessons: s.lessons, started: s.started, xp: c.units.flatMap((u) => u.lessons).reduce((sum, l) => sum + (S().progress[l.id]?.xp ?? 0), 0), concepts };
  });
  return { profile: profileView(), ranks: L.RANKS, courses: byCourse, cards: S().cards.length };
}

// ---------- account ----------
const acct = makeAccount({ Err: IndentError, state: S, save, describe: plan.describe });
sync = syncControl({
  app: 'indent',
  local: S,
  apply: async (merged) => {
    Object.assign(state, merged);
    write();
  },
  token: acct.accessToken,
});
sync.now();
const publicAccount = () => {
  const a = acct.current();
  return a ? { email: a.email, name: S().account?.name ?? '' } : null;
};
const syncAccount = async () => {
  const result = await acct.handlers.sync();
  if (result.state === 'ok') {
    S().pro = result.plans;
    await save();
  }
  return result;
};
async function proLocked() {
  if (!paywall.locked(S(), 'indent')) return false;
  if (acct.current()) await syncAccount().catch(() => {});
  return paywall.locked(S(), 'indent');
}
const lockedLesson = async (view) => view.pro && !view.done && (await proLocked());

// A link from the home page can open a course: /app/indent/?course=python
{
  const want = new URLSearchParams(location.search).get('course');
  if (want && catalog.byId[want] && S().onboarding.done) {
    S().course = want;
    S().started[want] ??= Date.now();
    save().catch(() => {});
  }
  if (want) history.replaceState(null, '', location.pathname);
}

const handlers = {
  boot: () => ({ settings: { ...S().settings }, onboarding: S().onboarding, profile: profileView(), courses: catalog.courses.map(courseSummary), course: S().course, version: 'web', account: publicAccount(), toolchains: { python: true, javascript: true, csharp: false, cpp: false } }),
  sendCode: acct.handlers.sendCode,
  verifyCode: acct.handlers.verifyCode,
  signInWithGoogle: acct.handlers.signInWithGoogle,
  signOut: acct.handlers.signOut,
  sync: syncAccount,
  saveName: acct.handlers.saveName,
  deleteAccount: acct.handlers.deleteAccount,

  recommend: (goals, experience) => L.recommend(goals, experience),
  saveOnboarding: async (patch = {}) => {
    const o = S().onboarding;
    if (Array.isArray(patch.goals)) o.goals = patch.goals.filter((g) => typeof g === 'string').slice(0, 7);
    if (typeof patch.experience === 'string') o.experience = patch.experience;
    if (catalog.byId[patch.course]) {
      o.course = patch.course;
      S().course = patch.course;
      S().started[patch.course] ??= Date.now();
    }
    if (typeof patch.minutes === 'number') {
      o.minutes = patch.minutes;
      S().settings.dailyGoal = Math.max(20, Math.round(patch.minutes * 4));
    }
    if (patch.done) o.done = true;
    await save();
    return { onboarding: o, settings: { ...S().settings } };
  },
  firstWin: async () => {
    if (!S().onboarding.firstWin) {
      S().onboarding.firstWin = true;
      award(10);
      await save();
    }
    return profileView();
  },

  courses: () => catalog.courses.map(courseSummary),
  setCourse: async (id) => {
    if (!catalog.byId[id]) throw new IndentError('NOT_FOUND', 'That course does not exist.');
    S().course = id;
    S().started[id] ??= Date.now();
    await save();
    return courseSummary(catalog.byId[id]);
  },
  lesson: async (id) => {
    const { course } = findLesson(id);
    if (!unlocked(course, id)) throw new IndentError('LOCKED', 'Finish the lesson before this one first.');
    const view = lessonView(id);
    if (await lockedLesson(view)) throw new IndentError('PRO', 'This lesson is part of Steelfable Pro.');
    return view;
  },
  stepDone,
  lessonDone,
  savePosition: async (id, index) => {
    findLesson(id);
    S().position[id] = Math.max(0, index | 0);
    await save();
    return true;
  },
  saveDraft: async (key, code) => {
    if (typeof key !== 'string' || key.length > 200) return false;
    if (code == null) delete S().drafts[key];
    else S().drafts[key] = String(code).slice(0, 100_000);
    await save();
    return true;
  },
  run,
  check,
  warm: (lang) => {
    hosts[lang]?.start();
  },

  placement: (id) => {
    const c = catalog.byId[id];
    if (!c) throw new IndentError('NOT_FOUND', 'That course does not exist.');
    return { questions: c.placement, units: c.units.map((u) => ({ id: u.id, title: u.title })) };
  },
  placementNext: (id, answers) => L.placementNext(catalog.byId[id].placement, answers),
  placementFinish,

  home,
  review: reviewSet,
  rateCard,
  drillDone,
  challengeDone,
  progress: progressView,
  profile: profileView,

  playground: async (id) => {
    if (await proLocked()) throw new IndentError('PRO', 'The Playground is part of Steelfable Pro.');
    return S().playground[id] ?? null;
  },
  savePlayground: async (id, data) => {
    if (!catalog.byId[id]) return false;
    const files = (data?.files ?? []).slice(0, 20).map((f) => ({ name: String(f.name).slice(0, 60), code: String(f.code ?? '').slice(0, 100_000) }));
    S().playground[id] = { files, current: Math.min(files.length - 1, data?.current | 0), stdin: String(data?.stdin ?? '').slice(0, 10_000) };
    await save();
    return true;
  },

  setSettings: async (patch = {}) => {
    const allowed = { sound: 'boolean', motion: 'string', theme: 'string', dailyGoal: 'number', editorSize: 'string', wrap: 'boolean' };
    for (const [k, v] of Object.entries(patch)) if (typeof v === allowed[k]) S().settings[k] = v;
    S().settings.dailyGoal = Math.min(500, Math.max(20, Math.round(S().settings.dailyGoal) || 60));
    await save();
    return { ...S().settings };
  },
  syncStatus: () => sync.status(),
  setSync: (on) => sync.set(!!on),
  syncNow: () => sync.now().then(() => sync.status()),
  resetProgress: async () => {
    const keep = { settings: S().settings, account: S().account };
    state = { ...fresh(), ...keep };
    await sync.set(false); // otherwise the saved copy would bring the progress straight back
    await save();
    return true;
  },
  reload: () => location.reload(),
  checkUpdate: () => ({ state: 'none' }),
  installUpdate: () => null,
  openData: () => null,
  openPricing: () => window.open('/pricing/', '_blank', 'noopener'),
  proCheck: async (route) => {
    if (route.name === 'playground') return proLocked();
    if (route?.name !== 'lesson') return false;
    try {
      return await lockedLesson(lessonView(route.id));
    } catch {
      return false;
    }
  },
  openWebsite: () => window.open('/indent/', '_blank', 'noopener'),
  openSupport: () => window.open('/contact/', '_blank', 'noopener'),
  openTerms: () => window.open('/terms/', '_blank', 'noopener'),
  openPrivacy: () => window.open('/privacy/', '_blank', 'noopener'),
};

const api = {};
for (const [name, fn] of Object.entries(handlers)) {
  api[name] = async (...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (e) {
      return { ok: false, error: friendly(e) };
    }
  };
}
Object.assign(api, {
  cancelGoogle: () => {},
  onGoogleReturn: () => {},
  toggleFullScreen: () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  },
  onFullScreen: (cb) => document.addEventListener('fullscreenchange', () => cb(!!document.fullscreenElement)),
  onUpdate: () => {},
});

paywall.refresh(S(), save).catch(() => {});
window.indent = api;
