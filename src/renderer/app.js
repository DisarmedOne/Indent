import { proName } from './plan.js';
import { makeAccountSync } from './account-sync.js';
import { proWall } from './pro-wall.js';
import { askName } from './name-step.js';
import { makeTopbar } from './topbar.js';
import { h, iconEl, api, toast, setSound, sound, tooltips } from './ui.js';
import { t, tn, setLang } from './i18n.js';
import onboarding from './views/onboarding.js';
import home from './views/home.js';
import courses from './views/courses.js';
import course from './views/course.js';
import lesson from './views/lesson.js';
import review from './views/review.js';
import playground from './views/playground.js';
import progress from './views/progress.js';
import settings from './views/settings.js';

const views = { onboarding, home, courses, course, lesson, review, playground, progress, settings };
const FOCUS = new Set(['onboarding', 'lesson']);

const S = { settings: null, profile: null, courses: [], route: { name: 'home' } };
let cleanup = null;

// Screens that may be part of Pro.
const PRO_SCREENS = ['lesson', 'playground'];

const ctx = {
  go(route) {
    const show = () => {
      S.route = route;
      render();
    };
    if (!PRO_SCREENS.includes(route.name)) return show();
    // if the check itself fails, the screen opens; the main process still guards what matters
    window.indent
      .proCheck(route)
      .then((r) => (r.ok && r.data ? proWall(() => window.indent.openPricing()) : show()))
      .catch(show);
  },
  enter() {
    ctx.go({ name: 'home' });
  },
  async refreshProfile() {
    ctx.setProfile(await api(window.indent.profile()));
  },
  setProfile(p) {
    const goal = S.settings.dailyGoal;
    const before = S.profile?.today ?? 0;
    const rankBefore = S.profile?.rank?.index ?? 0;
    S.profile = p;
    renderSidebar();
    if (before < goal && p.today >= goal) {
      sound.bonus();
      toast(t('Daily goal reached: {goal} XP. Nice work.', { goal }));
    } else if (p.rank.index > rankBefore) {
      sound.bonus();
      toast(t('New rank: {rank}', { rank: t(p.rank.name) }));
    }
  },
  async refreshCourses() {
    S.courses = await api(window.indent.courses());
    renderSidebar();
  },
  applySettings(s) {
    S.settings = s;
    const root = document.documentElement;
    if (s.theme === 'system') root.removeAttribute('data-theme');
    else root.dataset.theme = s.theme;
    root.classList.toggle('reduce-motion', s.motion === 'reduced' || (s.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches));
    root.dataset.code = s.editorSize || 'm';
    setSound(s.sound);
    if (S.profile) renderSidebar();
  },
};

const PAGES = { home: 'Today', courses: 'Courses', review: 'Practice', playground: 'Playground', progress: 'Progress', settings: 'Settings' };
const updateTopbar = makeTopbar({
  el: document.getElementById('topbar'),
  go: (route) => ctx.go(route),
  title: (route) => (route.name === 'course' ? S.courses.find((c) => c.id === route.id)?.name ?? t('Courses') : t(PAGES[route.name] ?? '')),
  focus: FOCUS,
});

// The signed-in account, kept in step with the website and the other apps.
// S.planName is for the sidebar: undefined while unknown (it then says nothing), null on the free plan.
// The first-name question, put once per run, and never over a lesson.
const nameAsked = new Set();
let nameDialog = null;
function maybeAskName(state) {
  if (state.status === 'none') nameDialog?.close();
  if (state.status !== 'ok' || !state.data.needsName || nameAsked.has(state.who) || ['lesson'].includes(S.route.name)) return;
  nameAsked.add(state.who);
  nameDialog = askName(async (value) => {
    await api(window.indent.saveName(value));
    accountSync.run({ force: true });
  });
}
const accountSync = makeAccountSync({
  who: () => S.account?.email ?? '',
  fetch: () => api(window.indent.sync()),
  onChange(state) {
    if (state.status === 'ok') {
      S.account = { email: state.who, name: state.data.name };
      S.planName = proName(state.data.plans);
    } else S.planName = state.status === 'none' ? null : undefined;
    if (S.profile) renderSidebar();
    maybeAskName(state);
  },
  // Signed out elsewhere, suspended or deleted. A lesson in progress is left alone until it ends.
  onEnded() {
    S.account = null;
    S.guest = false;
    toast(t('You have been signed out. Sign in again.'));
    if (!FOCUS.has(S.route.name)) ctx.go({ name: 'onboarding', stage: 'account' });
  },
});
ctx.account = accountSync;
accountSync.watch();

function render() {
  // Nothing opens until onboarding is done, and someone has signed in or chosen "Not now".
  if (!S.onboarding.done) S.route = { name: 'onboarding' };
  else if (!S.account && !S.guest) S.route = { name: 'onboarding', stage: 'account' };
  const swap = () => {
    cleanup?.();
    cleanup = null;
    const view = document.getElementById('view');
    view.replaceChildren();
    view.scrollTop = 0;
    document.getElementById('shell').classList.toggle('focus', FOCUS.has(S.route.name));
    renderSidebar();
    accountSync.run();
    updateTopbar(S.route);
    cleanup = views[S.route.name](view, S, ctx) || null;
  };
  // A hidden window (minimised, or still opening) cannot animate, so it swaps straight away.
  if (document.startViewTransition && document.visibilityState === 'visible' && !document.documentElement.classList.contains('reduce-motion')) {
    const tr = document.startViewTransition(swap);
    for (const p of [tr.ready, tr.finished]) p.catch(() => {});
  } else swap();
}

function renderSidebar() {
  const side = document.getElementById('sidebar');
  if (!S.profile || FOCUS.has(S.route.name)) return;
  const p = S.profile;
  const current = S.route.name === 'course' ? 'courses' : S.route.name;
  const item = (name, label, ic, count) =>
    h('button', { 'aria-current': current === name ? 'page' : null, onclick: () => ctx.go({ name }) }, iconEl(ic), label, count ? h('span.count', {}, count > 99 ? '99+' : count) : null);
  const goal = S.settings.dailyGoal;
  const met = p.today >= goal;
  const span = p.rank.next ? p.rank.next.xp - p.rank.floor : 1;
  const into = p.rank.next ? (p.xp - p.rank.floor) / span : 1;

  side.replaceChildren(
    h('div.wordmark', {}, h('b', {}, 'Indent'), h('i'), h('span.ver', {}, 'v' + S.version)),
    h(
      'nav.nav',
      { 'aria-label': t('Main') },
      item('home', t('Today'), 'today'),
      item('courses', t('Courses'), 'courses'),
      item('review', t('Practice'), 'review', p.due),
      item('playground', t('Playground'), 'playground'),
      item('progress', t('Progress'), 'progress'),
      item('settings', t('Settings'), 'settings'),
    ),
    h(
      'div.sidecard',
      {},
      S.planName === undefined
        ? null
        : h('div.plan', {}, h('span.label', {}, S.planName ?? t('Free plan')), S.planName ? null : h('button.btn.sm', { type: 'button', onclick: () => window.indent.openPricing() }, t('Upgrade'))),
      h(
        `div.goal${met ? '.met' : ''}`,
        {},
        h('div.row', {}, h('span.label', {}, t('Today')), h('span.num.small', {}, met ? t('{n} XP · goal met', { n: p.today }) : `${p.today} / ${goal} XP`)),
        h('div.track', {}, h('i', { style: `width:${Math.min(100, Math.round((p.today / goal) * 100))}%` })),
      ),
      h('p.label', { style: 'margin-top: var(--s3)' }, t('Rank')),
      h('p.rank', {}, t(p.rank.name)),
      h('div.track', { title: p.rank.next ? t('{n} XP to {rank}', { n: p.rank.next.xp - p.xp, rank: t(p.rank.next.name) }) : t('Top rank') }, h('i', { style: `width:${Math.round(into * 100)}%` })),
      h(
        'div.row',
        {},
        h('span.num.small', {}, `${p.xp.toLocaleString()} XP`),
        h(`span.streak${p.streak ? '' : '.cold'}`, { title: p.streak ? '' : t('Finish a step today to start a streak') }, iconEl('flame'), p.streak ? tn(p.streak, '{n} day|{n} days') : t('No streak')),
      ),
    ),
  );
}

function showUpdate({ version, current }) {
  if (document.querySelector('.update')) return;
  const dialog = h(
    'dialog.update',
    { 'aria-labelledby': 'update-title', onkeydown: (e) => e.stopPropagation(), onclose: () => dialog.remove() },
    h('p.label', {}, t('Update ready')),
    h('h2.h2', { id: 'update-title' }, t('Indent {version} is ready', { version })),
    h('p.body', {}, t('Restart now to update, or choose Later and it installs when you close Indent. Your progress stays as it is.')),
    h('p.update-ver', {}, h('span', {}, 'v' + current), h('i'), h('b', {}, 'v' + version)),
    h(
      'div.row',
      {},
      h('button.btn', { onclick: () => api(window.indent.installUpdate()).catch((e) => toast(e.message)) }, t('Restart now')),
      h('button.btn.ghost', { autofocus: true, onclick: () => dialog.close() }, t('Later')),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
}

tooltips();

// Registered before the app starts, so a reload in full screen still shows the way out.
document.getElementById('exit-full').onclick = () => window.indent.toggleFullScreen();
window.indent.onFullScreen((on) => document.body.classList.toggle('fullscreen', on));

async function boot() {
  const data = await api(window.indent.boot());
  Object.assign(S, data);
  await setLang('en');
  ctx.applySettings(data.settings);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => ctx.applySettings(S.settings));
  ctx.enter();
  window.indent.onUpdate(showUpdate);
}

boot().catch((e) => {
  document.getElementById('view').replaceChildren(h('div.page', {}, h('p.label', {}, t('Startup error')), h('h1.h1', {}, t('Indent could not start.')), h('p.body', {}, e.message)));
});
