// Settings: look and sound, the editor, the daily goal, the account, updates and your data.
import { h, api, toast, ask } from '../ui.js';
import { t } from '../i18n.js';
import { planCard } from '../plan.js';

export default function settings(root, S, ctx) {
  const set = async (patch) => {
    try {
      ctx.applySettings(await api(window.indent.setSettings(patch)));
      draw();
    } catch (e) {
      toast(e.message);
    }
  };
  const seg = (key, options) =>
    h('div.seg', {}, options.map(([value, label]) => h('button', { 'aria-pressed': String(S.settings[key] === value), onclick: () => set({ [key]: value }) }, label)));
  const toggle = (key) => h('button.toggle', { role: 'switch', 'aria-checked': String(!!S.settings[key]), onclick: () => set({ [key]: !S.settings[key] }) });
  const row = (title, note, control) => h('div.setting', {}, h('div.stack', {}, h('b', {}, title), note ? h('p.small', {}, note) : null), control);

  const page = h('div.page');
  root.append(page);

  // Made once each time Settings opens, so changing a setting doesn't ask the server again.
  const plan = planCard({
    title: t('Your plan'),
    load: S.account ? () => api(window.indent.plan()) : null,
    gives: t('Every lesson in all Indent courses.'),
    free: t('The first unit of every course is free; Pro lessons are open to everyone while Pro is not for sale.'),
    upgrade: () => window.indent.openPricing(),
  });

  function draw() {
    const update = h('button.btn.sm.secondary', {
      onclick: async () => {
        try {
          const r = await api(window.indent.checkUpdate());
          toast(r.status === 'current' ? t('Indent is up to date.') : r.status === 'dev' ? t('Updates only work in the installed app.') : r.status === 'ready' ? t('An update is ready.') : t('Downloading version {v}…', { v: r.version }));
        } catch (e) {
          toast(e.message);
        }
      },
    }, t('Check for updates'));

    page.replaceChildren(
      h('div.page-head', {}, h('p.label', {}, t('Settings')), h('h1.h1', {}, t('Settings'))),
      h(
        'section.stack',
        {},
        h('p.label', {}, t('Look and feel')),
        h(
          'div.settings-list',
          {},
          row(t('Theme'), null, seg('theme', [['system', t('System')], ['light', t('Light')], ['dark', t('Dark')]])),
          row(t('Full screen'), t('Fill the whole screen. Press F11 at any time to switch.'), h('button.btn.sm.secondary', { onclick: () => window.indent.toggleFullScreen() }, t('Switch full screen'))),
          row(t('Code size'), t('Text size in the editor and output.'), seg('editorSize', [['s', 'S'], ['m', 'M'], ['l', 'L']])),
          row(t('Wrap long lines'), t('Long lines in the editor continue on the next line.'), toggle('wrap')),
          row(t('Sounds'), t('Quiet tones for right answers and finished lessons.'), toggle('sound')),
          row(t('Motion'), null, seg('motion', [['full', t('Full')], ['system', t('System')], ['reduced', t('Reduced')]])),
          row(t('Daily goal'), t('XP to earn each day. A lesson is usually 50 to 150 XP.'), seg('dailyGoal', [[20, '20'], [40, '40'], [60, '60'], [100, '100'], [160, '160']])),
        ),
      ),
      h(
        'section.stack',
        {},
        h('p.label', {}, t('Account and plan')),
        h(
          'div.settings-list',
          {},
          S.account
            ? row(t('Signed in'), S.account.email, h('div.row', {}, h('button.btn.sm.secondary', { onclick: async () => { await api(window.indent.signOut()); S.account = null; S.guest = false; ctx.go({ name: 'onboarding', stage: 'account' }); } }, t('Sign out'))))
            : row(t('Not signed in'), t('An account is optional. It is the same free Steelfable account as Margin.'), h('button.btn.sm.secondary', { onclick: () => { S.guest = false; ctx.go({ name: 'onboarding', stage: 'account' }); } }, t('Sign in'))),
          plan,
          S.account
            ? row(t('Delete account'), t('Deletes your Steelfable account, also for Margin. Your progress on this computer stays.'), h('button.btn.sm.secondary', {
                onclick: async () => {
                  if (!(await ask(t('Delete your account?'), t('Your Steelfable account is deleted for good, also for Margin. This cannot be undone.'), { ok: t('Delete account'), danger: true }))) return;
                  try {
                    await api(window.indent.deleteAccount());
                    S.account = null;
                    S.guest = false;
                    toast(t('Your account is deleted.'));
                    ctx.go({ name: 'onboarding', stage: 'account' });
                  } catch (e) {
                    toast(e.message);
                  }
                },
              }, t('Delete')))
            : null,
        ),
      ),
      h(
        'section.stack',
        {},
        h('p.label', {}, t('Indent')),
        h(
          'div.settings-list',
          {},
          row(t('Version {v}', { v: S.version }), t('Indent updates itself when a new version is out.'), update),
          row(t('Compilers'), `C#: ${S.toolchains.csharp ? t('ready') : t('not found')} · C++: ${S.toolchains.cpp ? t('ready') : t('not found')}`, null),
          row(t('Your data'), t('Progress, drafts and playground files are stored on this computer only.'), h('button.btn.sm.secondary', { onclick: () => window.indent.openData() }, t('Open folder'))),
          row(t('Start over'), t('Erases all progress, XP and drafts on this computer, and shows onboarding again.'), h('button.btn.sm.secondary', {
            onclick: async () => {
              if (!(await ask(t('Erase all your progress?'), t('All progress, XP and drafts in Indent are erased. This cannot be undone.'), { ok: t('Erase progress'), danger: true }))) return;
              await api(window.indent.resetProgress());
              window.indent.reload();
            },
          }, t('Erase progress'))),
          row(t('Help and feedback'), t('Questions, bugs or ideas: we read everything.'), h('div.row', {}, h('button.btn.sm.secondary', { onclick: () => window.indent.openSupport() }, t('Contact us')), h('button.btn.sm.ghost', { onclick: () => window.indent.openWebsite() }, t('Website')))),
          row(t('Legal'), null, h('div.row', {}, h('button.link.quiet', { onclick: () => window.indent.openPrivacy() }, t('Privacy policy')), h('button.link.quiet', { onclick: () => window.indent.openTerms() }, t('Terms')))),
        ),
      ),
    );
  }
  draw();
}
