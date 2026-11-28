// All five courses, with how far you are in each.
import { h, iconEl } from '../ui.js';
import { t, tn } from '../i18n.js';

const GLYPH = { python: 'py', javascript: 'js', web: '</>', csharp: 'C#', cpp: 'C++' };

export default function courses(root, S, ctx) {
  const missing = (id) => (id === 'cpp' && !S.toolchains.cpp) || (id === 'csharp' && !S.toolchains.csharp);
  root.append(
    h(
      'div.page',
      {},
      h('div.page-head', {}, h('p.label', {}, t('Courses')), h('h1.h1', {}, t('Pick a language.')), h('p.lede', {}, t('Every course starts from zero. The first unit of each is free; the rest is Pro, and open to everyone while Pro is not for sale.'))),
      h(
        'div.course-cards',
        {},
        S.courses.map((c) =>
          h(
            `button.course-card.lang-${c.id}`,
            { onclick: () => ctx.go({ name: 'course', id: c.id }) },
            h('span.glyph', {}, GLYPH[c.id]),
            h('h2.h2', {}, c.name),
            h('p.small', {}, c.about),
            h('div.track', {}, h('i', { style: `width:${Math.round((c.done / c.lessons) * 100)}%; background: var(--lang)` })),
            h(
              'div.foot',
              {},
              h('span.small', {}, c.done ? t('{done} of {all} lessons', { done: c.done, all: c.lessons }) : tn(c.lessons, '{n} lesson|{n} lessons')),
              missing(c.id) ? h('span.pill', {}, t('Compiler missing')) : c.id === S.course ? h('span.pill.good', {}, t('Current')) : h('span.small', {}, iconEl('arrow')),
            ),
          ),
        ),
      ),
    ),
  );
}
