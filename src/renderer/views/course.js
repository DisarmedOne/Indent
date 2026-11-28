// One course as a route: units in order, each lesson a stop. Finished stops are filled in; the next one is marked.
import { h, iconEl, api, toast } from '../ui.js';
import { t, tn } from '../i18n.js';

export default function course(root, S, ctx) {
  const c = S.courses.find((x) => x.id === S.route.id);
  if (!c) return ctx.go({ name: 'courses' });
  const page = h(`div.page.lang-${c.id}`);
  root.append(page);

  const open = async (lessonId) => {
    if (S.course !== c.id) {
      await api(window.indent.setCourse(c.id)).catch((e) => toast(e.message));
      S.course = c.id;
    }
    ctx.go({ name: 'lesson', id: lessonId });
  };

  const placementBtn = c.placement && !c.done
    ? h('button.btn.secondary', { onclick: () => ctx.go({ name: 'onboarding', stage: 'placement-only', course: c.id }) }, t('Already know some {name}? Take the quick check', { name: c.name }))
    : null;

  page.append(
    h('div', {}, h('button.btn.ghost.sm', { onclick: () => ctx.go({ name: 'courses' }) }, iconEl('back'), t('All courses'))),
    h(
      'div.page-head',
      {},
      h('div.kicker', {}, h('span.dot'), h('span.label', {}, t('{done} of {all} lessons done', { done: c.done, all: c.lessons }))),
      h('h1.h1', {}, c.name),
      h('p.lede', {}, c.about),
      h(
        'div.row',
        { style: 'margin-top: var(--s2)' },
        c.next ? h('button.btn.accent', { onclick: () => open(c.next) }, c.done ? t('Continue') : t('Start the course'), iconEl('arrow')) : h('span.pill.good', {}, t('Complete')),
        h('button.btn.secondary', { onclick: () => ctx.go({ name: 'playground', course: c.id }) }, iconEl('playground'), t('Open in playground')),
      ),
    ),
    h(
      'div.units',
      {},
      c.units.map((u, ui) =>
        h(
          'section',
          {},
          h(
            'div.unit-head',
            {},
            h('span.num', {}, String(ui + 1).padStart(2, '0')),
            h('div.stack', { style: '--gap: 2px' }, h('h2.h3', {}, u.title), h('p.small', {}, u.summary)),
            u.pro ? h('span.pill.pro', { title: t('Pro is not for sale yet, so these lessons are open to everyone for now.') }, 'Pro') : h('span.pill', {}, t('Free')),
          ),
          h(
            'ol.route',
            {},
            u.lessons.map((l) => {
              const isNext = l.id === c.next;
              const state = l.done ? 'done' : l.placed ? 'done' : isNext ? 'next' : '';
              return h(
                `li.stop${state ? '.' + state : ''}`,
                {},
                h(
                  'button',
                  { disabled: !l.open && !l.placed, onclick: () => open(l.id) },
                  h('b', {}, l.title),
                  h('span.small', {}, l.done ? t('{xp} XP', { xp: l.xp }) : l.placed ? t('Skipped by quick check') : l.open ? t('{n} min', { n: l.minutes }) : iconEl('lock')),
                  h('span.small', { style: 'grid-column: 1 / -1' }, tn(l.steps, '{n} step|{n} steps')),
                ),
              );
            }),
          ),
        ),
      ),
    ),
    placementBtn ? h('div', {}, placementBtn) : null,
  );
}
