const { app, BrowserWindow, ipcMain, shell, safeStorage, nativeTheme, Menu, utilityProcess } = require('electron');
const path = require('node:path');
const store = require('./store');
const srs = require('./srs');
const L = require('./learn');
const { explain } = require('./explain');
const { IndentError, friendly } = require('./errors');
const updater = require('./updater');
const account = require('./account');
const accountCheck = require('./sync');
const paywall = require('./paywall');
const runner = require('./run/runner');
const catalog = require('../courses');

const BAR = { light: { color: '#EDF1EE', symbolColor: '#404B45' }, dark: { color: '#121614', symbolColor: '#B2BFB8' } };
const RUNNABLE = { python: 'python', javascript: 'javascript', csharp: 'csharp', cpp: 'cpp' };

let win;
const S = () => store.state;

function isDark() {
  const t = S().settings.theme;
  return t === 'dark' || (t === 'system' && nativeTheme.shouldUseDarkColors);
}

function paintTitleBar() {
  if (!win) return;
  const c = BAR[isDark() ? 'dark' : 'light'];
  win.setTitleBarOverlay({ ...c, height: 39 });
  win.setBackgroundColor(c.color);
}

const toggleFullScreen = () => win?.setFullScreen(!win.isFullScreen());

function createWindow() {
  const c = BAR[isDark() ? 'dark' : 'light'];
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    backgroundColor: c.color,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...c, height: 39 },
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win.show());
  // There is no menu, so F11 is wired up here.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F11') return;
    e.preventDefault();
    if (!input.isAutoRepeat) toggleFullScreen();
  });
  win.on('enter-full-screen', () => emit('fullscreen', true));
  win.on('leave-full-screen', () => emit('fullscreen', false));
  win.webContents.on('did-finish-load', () => emit('fullscreen', win.isFullScreen()));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

const emit = (channel, payload) => win?.webContents.send(channel, payload);

// ---------- runners ----------
function startRunners() {
  runner.configure({
    // Python and JavaScript run in their own processes, so a stuck program can be stopped without touching the app.
    fork: (file) => {
      const child = utilityProcess.fork(file, [], { serviceName: 'Indent runner', stdio: 'ignore' });
      return { send: (m) => child.postMessage(m), on: (ev, fn) => child.on(ev, fn), kill: () => child.kill() };
    },
    workDir: path.join(app.getPath('userData'), 'run'),
    gcc: app.isPackaged ? path.join(process.resourcesPath, 'gcc') : path.join(__dirname, '../../toolchain/gcc'),
  });
}

// ---------- courses and lessons ----------
const findLesson = (id) => {
  const entry = catalog.lessons.get(id);
  if (!entry) throw new IndentError('NOT_FOUND', 'That lesson does not exist.');
  return entry;
};

const isDone = (id) => !!S().progress[id]?.done;
const isPlaced = (id) => !!S().progress[id]?.placed;

// A lesson is open once the lesson before it in the course is done or placed out of.
function unlocked(courseId, id) {
  const order = catalog.order(courseId);
  const i = order.indexOf(id);
  return i <= 0 || isDone(order[i - 1]) || isPlaced(order[i - 1]) || isDone(id);
}

function nextLesson(courseId) {
  return catalog.order(courseId).find((id) => !isDone(id) && !isPlaced(id)) ?? null;
}

function courseSummary(c) {
  const order = catalog.order(c.id);
  const done = order.filter((id) => isDone(id) || isPlaced(id)).length;
  return {
    id: c.id,
    name: c.name,
    about: c.about,
    file: c.file,
    lessons: order.length,
    done,
    next: nextLesson(c.id),
    started: !!S().started[c.id],
    placement: c.placement.length,
    units: c.units.map((u, ui) => ({
      id: u.id,
      title: u.title,
      summary: u.summary,
      pro: ui >= catalog.FREE_UNITS,
      lessons: u.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        minutes: l.minutes,
        concepts: l.concepts,
        steps: l.steps.length,
        done: isDone(l.id),
        placed: isPlaced(l.id),
        open: unlocked(c.id, l.id),
        xp: S().progress[l.id]?.xp ?? 0,
      })),
    })),
  };
}

function lessonView(id) {
  const { lesson, course, unit, index, pro } = findLesson(id);
  const c = catalog.byId[course];
  const steps = lesson.steps.map((s, i) => ({ ...s, draft: S().drafts[`${id}:${i}`] ?? null, state: S().progress[id]?.steps?.[i] ?? null }));
  const order = catalog.order(course);
  return {
    id,
    title: lesson.title,
    minutes: lesson.minutes,
    concepts: lesson.concepts.map((k) => ({ id: k, name: catalog.concepts[k] })),
    course: { id: c.id, name: c.name, file: c.file },
    unit: { index: unit, title: c.units[unit].title },
    number: order.indexOf(id) + 1,
    of: order.length,
    pro,
    steps,
    position: S().position[id] ?? 0,
    done: isDone(id),
    next: order[order.indexOf(id) + 1] ?? null,
  };
}

// ---------- XP, mastery and the profile ----------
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
const strengthOf = (course) => (k) => L.current(S().concepts[conceptKey(course, k)]);

function dueCount(now = Date.now()) {
  return S().cards.filter((c) => c.due <= now).length;
}

function profileView() {
  const p = S().profile;
  const today = L.dayKey();
  return {
    xp: p.xp,
    rank: L.rankFor(p.xp),
    streak: L.liveStreak(p.streak),
    today: p.daily[today] || 0,
    todayKey: today,
    daily: p.daily,
    solved: p.solved,
    firstTry: p.firstTry,
    attempts: p.attempts,
    runs: p.runs,
    lessonsDone: p.lessonsDone,
    reviewsDone: p.reviewsDone,
    due: dueCount(),
    challengeDone: !!p.challenges[today],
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
  // XP for a step is earned once; going through a finished lesson again is practice.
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
  await store.save();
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
    // The lesson's key facts join the review deck, first due tomorrow.
    lesson.cards.forEach((card, i) => {
      const id = `${lessonId}#${i}`;
      if (!S().cards.some((c) => c.id === id)) S().cards.push({ id, course, lesson: lessonId, front: card.front, back: card.back, due: Date.now() + L.DAY - 36e5 });
    });
  }
  delete S().position[lessonId];
  S().course = course;
  await store.save();
  return { xp, profile: profileView(), next: catalog.order(course)[catalog.order(course).indexOf(lessonId) + 1] ?? null, course: courseSummary(catalog.byId[course]) };
}

// ---------- running and checking ----------
function withHelp(lang, r) {
  return r.error ? { ...r, help: explain(lang, r.error) } : r;
}

async function run(lang, code, stdin) {
  if (!RUNNABLE[lang]) throw new IndentError('LANG', 'This language cannot run here.');
  S().profile.runs++;
  store.save();
  return withHelp(lang, await runner.run(lang, code, stdin));
}

async function check(lessonId, index, code) {
  const { lesson, course } = findLesson(lessonId);
  const step = lesson.steps[index];
  if (!step?.tests) throw new IndentError('NOT_FOUND', 'That step has nothing to check.');
  S().profile.attempts++;
  const r = await runner.check(RUNNABLE[course], code, step);
  const failed = r.results.find((x) => !x.ok);
  return {
    ...r,
    help: failed?.error ? explain(RUNNABLE[course], failed.error) : null,
    diff: failed && !failed.error && failed.expected != null ? L.firstDifference(failed.expected, failed.got) : null,
  };
}

// ---------- placement ----------
async function placementFinish(courseId, answers) {
  const c = catalog.byId[courseId];
  const start = L.placementResult(c.placement, answers, c.units.map((u) => u.id));
  for (const u of c.units.slice(0, start)) {
    for (const l of u.lessons) {
      if (!isDone(l.id)) S().progress[l.id] = { ...(S().progress[l.id] ?? { steps: {}, xp: 0 }), placed: true };
      practiseConcepts(courseId, l.concepts, true);
    }
  }
  const right = answers.filter((a) => a.right).length;
  award(right * 5);
  S().course = courseId;
  S().started[courseId] ??= Date.now();
  await store.save();
  return { unit: start, unitTitle: c.units[start].title, next: nextLesson(courseId), profile: profileView() };
}

// ---------- review ----------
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
  const cards = S().cards.filter((c) => c.due <= now).sort((a, b) => a.due - b.due).slice(0, 20)
    .map((c) => ({ id: c.id, course: c.course, front: c.front, back: c.back, preview: srs.preview(c, now) }));
  const pool = finishedSteps(['predict']);
  const picked = L.pickDrills(pool.map((p) => ({ ...p, concepts: p.concepts.map((k) => conceptKey(p.course, k)) })), (k) => L.current(S().concepts[k]), 6);
  return {
    cards,
    drills: picked.map((d) => ({ lesson: d.lesson, index: d.index, course: d.course, title: d.title, step: d.step })),
    total: S().cards.length,
  };
}

async function rateCard(id, rating) {
  const card = S().cards.find((c) => c.id === id);
  if (!card) throw new IndentError('NOT_FOUND', 'That card is no longer in your deck.');
  Object.assign(card, srs.schedule(card, rating));
  const entry = catalog.lessons.get(card.lesson);
  if (entry) practiseConcepts(entry.course, entry.lesson.concepts, rating > 0);
  S().profile.reviewsDone++;
  award(rating > 0 ? 4 : 1);
  await store.save();
  return profileView();
}

async function drillDone(lessonId, index, right) {
  const { lesson, course } = findLesson(lessonId);
  practiseConcepts(course, lesson.concepts, !!right);
  award(right ? 6 : 1);
  await store.save();
  return profileView();
}

// ---------- today ----------
function challengeToday() {
  const today = L.dayKey();
  const pool = finishedSteps(['code', 'fix']).filter((c) => RUNNABLE[c.course] || c.course === 'web');
  // Weakest ideas are the likeliest pick, but it stays the same all day.
  const c = L.dailyChallenge(today, pool.map((p) => ({ ...p, concepts: p.concepts.map((k) => conceptKey(p.course, k)) })), (k) => L.current(S().concepts[k]));
  if (!c) return null;
  return { lesson: c.lesson, index: c.index, course: c.course, title: c.title, step: c.step, done: !!S().profile.challenges[today] };
}

async function challengeDone() {
  const today = L.dayKey();
  if (S().profile.challenges[today]) return { xp: 0, profile: profileView() };
  S().profile.challenges[today] = true;
  award(40);
  await store.save();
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
    due: dueCount(),
    challenge: challengeToday(),
    weak: weakest(),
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

// ---------- account (the shared Steelfable account; optional) ----------
const publicAccount = () => (S().account ? { email: S().account.email, name: S().account.name ?? '' } : null);
async function saveAccount(r) {
  delete S().pro;
  S().account = { email: r.email, session: safeStorage.encryptString(JSON.stringify(r.session)).toString('base64') };
  await store.save();
  return publicAccount();
}
const readSession = (saved) => JSON.parse(safeStorage.decryptString(Buffer.from(saved.session, 'base64')));

// Renewing replaces the saved sign-in, so only one renewal may run at a time.
let renewing = null;
async function accessToken() {
  const expired = () => new IndentError('SIGNIN', 'Your sign-in has expired. Sign out, then sign in again.');
  const saved = S().account;
  if (!saved) throw expired();
  let session;
  try {
    session = readSession(saved);
  } catch {
    throw expired();
  }
  if (session.expires_at * 1000 > Date.now() + 60e3) return session.access_token;
  renewing ??= (async () => {
    try {
      const fresh = await account.refresh(session);
      saved.session = safeStorage.encryptString(JSON.stringify(fresh)).toString('base64');
      await store.save();
      return fresh.access_token;
    } catch (e) {
      if (e.code === 'OFFLINE' || e.code === 'SERVER' || e.code === 'RATE') throw e;
      throw Object.assign(expired(), { ended: !!e.ended });
    } finally {
      renewing = null;
    }
  })();
  return renewing;
}

const checkAccount = () =>
  accountCheck.check({
    current: () => S().account ?? null,
    token: accessToken,
    user: account.me,
    plans: account.myPlans,
    save: () => store.save(),
    forget: async () => {
      delete S().pro;
      delete S().account;
      S().guest = false;
      await store.save();
    },
  });

async function accountGoogle() {
  const r = await account.signInWithGoogle((url) => shell.openExternal(url), {
    onReturn: () => {
      emit('google-return');
      win?.focus();
    },
  });
  return saveAccount(r);
}

async function accountDelete() {
  const saved = S().account;
  if (!saved) return null;
  let session;
  try {
    session = readSession(saved);
  } catch {
    throw new IndentError('SIGNIN', 'Sign out, sign in again, then delete your account.');
  }
  await account.deleteAccount(session, async (renewed) => {
    saved.session = safeStorage.encryptString(JSON.stringify(renewed)).toString('base64');
    await store.save();
  });
  delete S().account;
  S().guest = false;
  await store.save();
  return null;
}

// Plans are saved on every look, so Pro works offline until it ends.
async function syncAccount() {
  const result = await checkAccount();
  if (result.state === 'ok') {
    S().pro = result.plans;
    await store.save();
  }
  return result;
}

// Asks the server once more before saying no, so a plan bought a minute ago opens straight away.
async function proLocked() {
  if (!paywall.locked(S(), 'indent')) return false;
  if (S().account) await syncAccount().catch(() => {});
  return paywall.locked(S(), 'indent');
}
// A lesson after the first unit that has not been finished. Finished lessons stay open.
const lockedLesson = async (view) => view.pro && !view.done && (await proLocked());

async function accountSignOut() {
  const saved = S().account;
  delete S().pro;
  delete S().account;
  S().guest = false;
  await store.save();
  try {
    await account.signOut(readSession(saved));
  } catch {
    /* nothing saved, or it can no longer be read */
  }
  return null;
}

// ---------- IPC ----------
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (e) {
      return { ok: false, error: friendly(e) };
    }
  });
}

const publicSettings = () => ({ ...S().settings });

function registerIpc() {
  handle('boot', async () => ({
    settings: publicSettings(),
    onboarding: S().onboarding,
    profile: profileView(),
    courses: catalog.courses.map(courseSummary),
    course: S().course,
    version: app.getVersion(),
    account: publicAccount(),
    guest: S().guest,
    toolchains: await runner.available(),
  }));
  handle('account:skip', async () => {
    S().guest = true;
    await store.save();
    return true;
  });
  handle('account:send', account.sendCode);
  handle('account:verify', async (email, code) => saveAccount(await account.verifyCode(email, code)));
  handle('account:google', accountGoogle);
  handle('account:google-cancel', () => account.cancelGoogle());
  handle('account:signout', accountSignOut);
  handle('account:sync', syncAccount);
  // null means skipped.
  handle('account:name', async (value) => {
    const first = value === null ? null : accountCheck.cleanName(value);
    if (first === '') throw new IndentError('NAME', 'Type your first name using letters only.');
    await account.saveName(await accessToken(), first);
    return true;
  });
  handle('window:fullscreen', () => {
    toggleFullScreen();
  });
  handle('account:delete', accountDelete);

  handle('onboarding:recommend', (goals, experience) => L.recommend(goals, experience));
  handle('onboarding:save', async (patch) => {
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
    await store.save();
    return { onboarding: o, settings: publicSettings() };
  });
  // The first program written during onboarding earns a little XP, once.
  handle('onboarding:first-win', async () => {
    if (!S().onboarding.firstWin) {
      S().onboarding.firstWin = true;
      award(10);
      await store.save();
    }
    return profileView();
  });

  handle('courses:list', () => catalog.courses.map(courseSummary));
  handle('course:set', async (id) => {
    if (!catalog.byId[id]) throw new IndentError('NOT_FOUND', 'That course does not exist.');
    S().course = id;
    S().started[id] ??= Date.now();
    await store.save();
    return courseSummary(catalog.byId[id]);
  });
  handle('lesson:get', async (id) => {
    const { course } = findLesson(id);
    if (!unlocked(course, id)) throw new IndentError('LOCKED', 'Finish the lesson before this one first.');
    const view = lessonView(id);
    if (await lockedLesson(view)) throw new IndentError('PRO', 'This lesson is part of Indent Pro.');
    return view;
  });
  handle('step:done', stepDone);
  handle('lesson:done', lessonDone);
  handle('lesson:position', async (id, index) => {
    findLesson(id);
    S().position[id] = Math.max(0, index | 0);
    await store.save();
    return true;
  });
  handle('draft:save', async (key, code) => {
    if (typeof key !== 'string' || key.length > 200) return false;
    if (code == null) delete S().drafts[key];
    else S().drafts[key] = String(code).slice(0, 100_000);
    await store.save();
    return true;
  });
  handle('code:run', run);
  handle('code:check', check);
  handle('code:warm', (lang) => runner.warm(lang));

  handle('placement:get', (id) => {
    const c = catalog.byId[id];
    if (!c) throw new IndentError('NOT_FOUND', 'That course does not exist.');
    return { questions: c.placement, units: c.units.map((u) => ({ id: u.id, title: u.title })) };
  });
  handle('placement:next', (id, answers) => L.placementNext(catalog.byId[id].placement, answers));
  handle('placement:finish', placementFinish);

  handle('home:get', home);
  handle('review:get', reviewSet);
  handle('review:rate', rateCard);
  handle('review:drill', drillDone);
  handle('challenge:done', challengeDone);
  handle('progress:get', progressView);
  handle('profile:get', profileView);

  handle('playground:get', async (id) => {
    if (await proLocked()) throw new IndentError('PRO', 'The Playground is part of Indent Pro.');
    return S().playground[id] ?? null;
  });
  handle('playground:save', async (id, data) => {
    if (!catalog.byId[id]) return false;
    const files = (data?.files ?? []).slice(0, 20).map((f) => ({ name: String(f.name).slice(0, 60), code: String(f.code ?? '').slice(0, 100_000) }));
    S().playground[id] = { files, current: Math.min(files.length - 1, data?.current | 0), stdin: String(data?.stdin ?? '').slice(0, 10_000) };
    await store.save();
    return true;
  });

  handle('settings:set', async (patch) => {
    const allowed = { sound: 'boolean', motion: 'string', theme: 'string', dailyGoal: 'number', editorSize: 'string', wrap: 'boolean' };
    for (const [k, v] of Object.entries(patch)) if (typeof v === allowed[k]) S().settings[k] = v;
    S().settings.dailyGoal = Math.min(500, Math.max(20, Math.round(S().settings.dailyGoal) || 60));
    await store.save();
    paintTitleBar();
    return publicSettings();
  });
  handle('data:reset-progress', async () => {
    const keep = { settings: S().settings, account: S().account, guest: S().guest };
    store.state = { ...store.fresh(), ...keep };
    await store.save();
    return true;
  });

  // The window cannot reload itself: will-navigate blocks it, on purpose.
  handle('app:reload', () => win?.webContents.reload());
  handle('update:check', () => updater.check());
  handle('update:pending', () => updater.pending());
  handle('update:install', () => updater.install());
  handle('open:data', () => shell.openPath(store.root()));
  handle('pro:check', async (route) => {
    if (route.name === 'playground') return proLocked();
    if (route?.name !== 'lesson') return false;
    try {
      return await lockedLesson(lessonView(route.id));
    } catch {
      return false; // the lesson screen itself says what is wrong
    }
  });
  handle('open:pricing', () => shell.openExternal('https://steelfable.com/pricing/'));
  handle('open:website', () => shell.openExternal('https://steelfable.com/indent/'));
  handle('open:support', () => shell.openExternal('https://steelfable.com/contact/'));
  handle('open:terms', () => shell.openExternal('https://steelfable.com/terms/'));
  handle('open:privacy', () => shell.openExternal('https://steelfable.com/privacy/'));
}

// One copy at a time: a second start brings the first window forward.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    app.setAppUserModelId(app.isPackaged ? 'app.indent.code' : process.execPath);
    await store.load();
    startRunners();
    registerIpc();
    const askSale = () => paywall.refresh(S(), () => store.save());
    askSale();
    setInterval(askSale, 3 * 3600e3).unref();
    nativeTheme.on('updated', paintTitleBar);
    createWindow();
    updater.start();
    // Python takes a moment to load, so it starts in the background while the window opens.
    setTimeout(() => runner.warm('python'), 1500);
    setTimeout(() => runner.tidy().catch(() => {}), 30e3);
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => runner.stopAll());
}
