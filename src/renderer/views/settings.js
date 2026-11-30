// Settings, laid out like Margin's: sections as tabs, each setting a name and a note beside its control.
import { h, api, toast, ask } from '../ui.js';
import { t } from '../i18n.js';
import { planCard } from '../plan.js';

// The open section, kept so leaving Settings and coming back lands in the same place.
let tab = 'account';

export default function settings(root, S, ctx) {
  // Result of the last "Check for updates", shown under the button.
  let updateNote = null;
  const set = async (patch) => {
    try {
      ctx.applySettings(await api(window.indent.setSettings(patch)));
      draw();
    } catch (e) {
      toast(e.message);
    }
  };
  const seg = (key, options) =>
    h('div.seg', { role: 'group' }, options.map(([value, label]) => h('button', { type: 'button', 'aria-pressed': String(S.settings[key] === value), onclick: () => set({ [key]: value }) }, label)));
  const onOff = (key) => seg(key, [[true, t('On')], [false, t('Off')]]);
  const row = (title, hint, control) => h('section.setting', {}, h('div.stack', {}, h('h3', {}, title), hint ? h('p.small', {}, hint) : null), h('div', {}, control));
  const button = (label, onclick) => h('button.btn.sm.secondary', { type: 'button', onclick }, label);

  const page = h('div.page.prefs');
  root.append(page);

  // Made once each time Settings opens, so changing a setting doesn't ask the server again.
  const plan = planCard({
    sync: S.account ? ctx.account : null,
    gives: t('Every lesson in all Indent courses.'),
    free: t('The first unit of every course is free. The other lessons are part of Pro, and stay open to everyone until Pro goes on sale.'),
    upgrade: () => window.indent.openPricing(),
  });

  // Who is signed in, with the name set on the website. Kept current while Settings is open.
  const who = h('p.small.ink');
  const stopWho = ctx.account.subscribe(() => {
    if (!S.account) return;
    const signedIn = t('Signed in as {email}.', { email: S.account.email });
    who.textContent = S.account.name ? `${S.account.name}. ${signedIn}` : signedIn;
  });

  const toAccount = () => {
    S.guest = false;
    ctx.go({ name: 'onboarding', stage: 'account' });
  };

  async function signOut() {
    try {
      await api(window.indent.signOut());
      S.account = null;
      toAccount();
    } catch (e) {
      toast(e.message);
    }
  }

  async function deleteAccount() {
    if (!(await ask(t('Delete your account?'), t('Your Steelfable account is deleted for good, also for Margin and Fluent. This cannot be undone.'), { ok: t('Delete account'), danger: true }))) return;
    try {
      await api(window.indent.deleteAccount());
      S.account = null;
      toast(t('Your account is deleted.'));
      toAccount();
    } catch (e) {
      toast(e.message);
    }
  }

  const accountRows = () => [
    row(t('Your plan'), t('Plans belong to your Steelfable account.'), plan),
    row(
      t('Steelfable account'),
      t('Your progress stays on this computer.'),
      h(
        'div.stack',
        { style: '--gap: var(--s3)' },
        S.account ? who : h('p.small.ink', {}, t('Not signed in. An account is optional.')),
        S.account
          ? h('div.row', {}, button(t('Sign out'), signOut), h('button.link.quiet', { type: 'button', onclick: deleteAccount }, t('Delete account')))
          : h('div', {}, button(t('Sign in'), toAccount)),
        h('div.row', {}, h('button.link.quiet', { type: 'button', onclick: () => window.indent.openPrivacy() }, t('Privacy policy')), h('button.link.quiet', { type: 'button', onclick: () => window.indent.openTerms() }, t('Terms'))),
      ),
    ),
  ];

  const learningRows = () => [
    row(t('Daily goal'), t('XP to earn each day. A lesson is usually 50 to 150 XP.'), seg('dailyGoal', [[20, '20'], [40, '40'], [60, '60'], [100, '100'], [160, '160']])),
  ];

  const lookRows = () => [
    row(t('Theme'), null, seg('theme', [['system', t('Follow Windows')], ['light', t('Light')], ['dark', t('Dark')]])),
    row(t('Code size'), t('Text size in the editor and output.'), seg('editorSize', [['s', 'S'], ['m', 'M'], ['l', 'L']])),
    row(t('Wrap long lines'), t('Long lines in the editor continue on the next line.'), onOff('wrap')),
    row(t('Motion'), t('Full gives smooth transitions between screens. Reduced keeps everything still.'), seg('motion', [['full', t('Full')], ['reduced', t('Reduced')], ['system', t('Follow Windows')]])),
    row(t('Sounds'), t('Quiet tones for right answers and finished lessons.'), onOff('sound')),
    row(t('Full screen'), t('Fill the whole screen. Press F11 at any time to switch.'), button(t('Switch full screen'), () => window.indent.toggleFullScreen())),
  ];

  const dataRows = () => [
    row(t('Compilers'), t('Used to run your C# and C++ code on this computer.'), h('p.small.ink', {}, `C#: ${S.toolchains.csharp ? t('ready') : t('not found')} · C++: ${S.toolchains.cpp ? t('ready') : t('not found')}`)),
    row(t('Your data'), t('Progress, drafts and playground files are stored on this computer only.'), button(t('Open data folder'), () => window.indent.openData())),
    row(t('Start over'), t('Erases all progress, XP and drafts on this computer, and shows onboarding again.'), button(t('Erase progress'), async () => {
      if (!(await ask(t('Erase all your progress?'), t('All progress, XP and drafts in Indent are erased. This cannot be undone.'), { ok: t('Erase progress'), danger: true }))) return;
      await api(window.indent.resetProgress());
      window.indent.reload();
    })),
  ];

  async function checkUpdates() {
    updateNote = t('Checking…');
    draw();
    try {
      const r = await api(window.indent.checkUpdate());
      updateNote =
        r.status === 'current' ? t('Indent is up to date.') : r.status === 'dev' ? t('Updates only work in the installed app.') : r.status === 'ready' ? t('An update is ready.') : t('Downloading version {v}…', { v: r.version });
    } catch (e) {
      updateNote = e.message;
    }
    if (page.isConnected) draw();
  }

  const aboutRows = () => [
    row(t('Updates'), t('Indent updates itself when a new version is out. You have version {v}.', { v: S.version }), h('div.stack', { style: '--gap: var(--s3)' }, h('div', {}, button(t('Check for updates'), checkUpdates)), h('p.small.ink', { role: 'status' }, updateNote))),
    row(t('Help and feedback'), t('Questions, bugs or ideas: we read everything.'), button(t('Contact us'), () => window.indent.openSupport())),
    row(t('Website'), t('News and downloads on steelfable.com.'), button(t('Open website'), () => window.indent.openWebsite())),
    h('p.small.num.muted', {}, `Indent ${S.version}`),
  ];

  const SECTIONS = [
    ['account', t('Account'), accountRows],
    ['learning', t('Learning'), learningRows],
    ['look', t('Look and feel'), lookRows],
    ['data', t('Your data'), dataRows],
    ['about', t('About'), aboutRows],
  ];

  function openTab(id) {
    tab = id;
    draw();
    page.querySelector(`#tab-${id}`).focus();
  }

  // Standard tab keys: arrows move between sections, Home and End jump to the ends.
  function tabKeys(e) {
    const i = SECTIONS.findIndex(([id]) => id === tab);
    const last = SECTIONS.length - 1;
    const next = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    openTab(SECTIONS[next][0]);
  }

  function draw() {
    const [, , rows] = SECTIONS.find(([id]) => id === tab);
    page.replaceChildren(
      h('header.pagehead', {}, h('p.label', {}, t('Settings')), h('h1.h1', {}, t('Preferences'))),
      h(
        'div.tabs',
        { role: 'tablist', 'aria-label': t('Settings'), onkeydown: tabKeys },
        SECTIONS.map(([id, label]) =>
          h('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(id === tab), 'aria-controls': 'tabpanel', tabindex: id === tab ? '0' : '-1', onclick: () => id !== tab && openTab(id) }, label),
        ),
      ),
      h('div.prefs-list', { id: 'tabpanel', role: 'tabpanel', 'aria-labelledby': `tab-${tab}` }, rows()),
    );
  }

  draw();
  return () => {
    stopWho();
    plan.stop();
  };
}
