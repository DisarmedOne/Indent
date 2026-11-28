// Today: the next lesson, reviews that are due, today's challenge, and the ideas that need practice.
import { h, iconEl, api, toast } from '../ui.js';
import { t, tn } from '../i18n.js';

export default function home(root, S, ctx) {
  const page = h('div.page', {}, h('p.small', {}, t('Loading…')));
  root.append(page);

  api(window.indent.home())
    .then((d) => {
      const c = d.course;
      const hour = new Date().getHours();
      const hello = hour < 12 ? t('Good morning.') : hour < 18 ? t('Good afternoon.') : t('Good evening.');
      const pct = Math.round((c.done / c.lessons) * 100);

      const next = d.next
        ? h(
            `section.hero-next.lang-${c.id}`,
            {},
            h(
              'div.stack',
              { style: '--gap: 10px' },
              h('div.kicker', {}, h('span.dot'), h('span.label', {}, `${c.name} · ${d.next.unit}`), d.next.pro ? h('span.pill.pro', {}, 'Pro') : null),
              h('h1.h1', {}, d.next.title),
              h('div.meta', {}, h('span.small', {}, t('About {n} minutes', { n: d.next.minutes })), h('span.small', {}, tn(d.next.steps, '{n} step|{n} steps')), d.next.position ? h('span.pill', {}, t('In progress')) : null),
            ),
            h('button.btn.lg.accent', { onclick: () => ctx.go({ name: 'lesson', id: d.next.id }), autofocus: true }, d.next.position ? t('Continue') : t('Start lesson'), iconEl('arrow')),
          )
        : h(
            `section.hero-next.lang-${c.id}`,
            {},
            h('div.stack', { style: '--gap: 10px' }, h('span.label', {}, c.name), h('h1.h1', {}, t('Course complete.')), h('p.body', {}, t('Every lesson in {name} is done. Keep it fresh with practice, or start another language.', { name: c.name }))),
            h('button.btn.lg', { onclick: () => ctx.go({ name: 'courses' }) }, t('Choose a course')),
          );

      const task = (ic, title, note, done, onclick) =>
        h(`button.task${done ? '.done' : ''}`, { onclick, disabled: done }, h('span.ic', {}, iconEl(done ? 'check' : ic)), h('span.txt', {}, h('b', {}, title), h('span.small', {}, note)), done ? null : iconEl('arrow'));

      const tasks = h(
        'div.stack',
        { style: '--gap: var(--s2)' },
        h('p.label', {}, t("Today's practice")),
        task('review', d.due ? tn(d.due, '{n} card to review|{n} cards to review') : t('No cards due'), d.due ? t('Short questions about what you learned, timed so you remember it.') : t('Cards come back here when it is time to see them again.'), !d.due, () => ctx.go({ name: 'review' })),
        d.challenge
          ? task('bolt', t('Daily challenge: {title}', { title: d.challenge.step.title ?? d.challenge.title }), d.challenge.done ? t('Done for today. A new one tomorrow.') : t('One exercise from a lesson you finished, picked for your weakest ideas. +40 XP.'), d.challenge.done, () => ctx.go({ name: 'review', challenge: true }))
          : task('bolt', t('Daily challenge'), t('Finish your first lesson to unlock daily challenges.'), true),
      );

      const weak = d.weak.length
        ? h(
            'div.panel',
            {},
            h('p.label', {}, t('Needs practice')),
            h('div.weak', {}, d.weak.map((w) => h(`div.weak-row.lang-${w.course}`, {}, h('span.dot'), h('span', {}, t(w.name)), h('div.track', {}, h('i', { style: `width:${Math.round(w.strength * 100)}%` }))))),
            h('p.small', {}, t('Strength fades over time unless you practise. Reviews bring it back up.')),
          )
        : h('div.panel', {}, h('p.label', {}, t('Needs practice')), h('p.small', {}, t('Nothing yet. As you learn, the ideas that are fading show up here.')));

      const p = S.profile;
      page.replaceChildren(
        ...[h('div.page-head', {}, h('p.label', {}, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })), h('h1.h1', {}, hello)),
        next,
        h('div.grid2', {}, tasks, weak),
        h(
          'div.grid3',
          {},
          h('div.panel', {}, h('div.stat', {}, h('span.label', {}, t('Course progress')), h('b', {}, `${pct}%`), h('span.small', {}, t('{done} of {all} lessons in {name}', { done: c.done, all: c.lessons, name: c.name })))),
          h('div.panel', {}, h('div.stat', {}, h('span.label', {}, t('Streak')), h('b', {}, tn(p.streak, '{n} day|{n} days')), h('span.small', {}, p.streak ? t('Keep it going: one step a day counts.') : t('Finish one step today to start one.')))),
          h('div.panel', {}, h('div.stat', {}, h('span.label', {}, t('Solved')), h('b', {}, String(p.solved)), h('span.small', {}, t('{n} on the first try', { n: p.firstTry })))),
        ),
        d.others.length
          ? h(
              'div.stack',
              { style: '--gap: var(--s2)' },
              h('p.label', {}, t('Your other courses')),
              h('div.row', {}, d.others.map((o) => h(`button.btn.secondary.lang-${o.id}`, { onclick: async () => { await api(window.indent.setCourse(o.id)); ctx.go({ name: 'home' }); } }, h('span.dot'), `${o.name} · ${o.done}/${o.lessons}`))),
            )
          : null,
        ].filter(Boolean),
      );
    })
    .catch((e) => toast(e.message));
}
