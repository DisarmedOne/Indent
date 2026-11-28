// Practice: flashcards on a spaced schedule, quick "what does this print?" drills aimed at your weakest ideas,
// and the daily challenge. Everything here is picked by Indent's own scheduling, with no AI.
import { h, iconEl, api, toast, sound, inline } from '../ui.js';
import { t, tn } from '../i18n.js';
import { codePane } from '../codepane.js';
import { highlight } from '../vendor/editor.js';

const EDITOR = { python: 'python', javascript: 'javascript', web: 'html', csharp: 'csharp', cpp: 'cpp' };
const NAMES = { python: 'Python', javascript: 'JavaScript', web: 'HTML & CSS', csharp: 'C#', cpp: 'C++' };

export default function review(root, S, ctx) {
  const page = h('div.page');
  root.append(page);
  let data = null;
  let cleanup = null;

  const load = async () => {
    const [set, today] = await Promise.all([api(window.indent.review()), api(window.indent.home())]);
    data = { ...set, challenge: today.challenge };
    if (S.route.challenge && data.challenge && !data.challenge.done) return challenge();
    overview();
  };
  load().catch((e) => toast(e.message));

  function overview() {
    cleanup?.();
    cleanup = null;
    const tile = (ic, title, note, action, label, off) =>
      h('div.panel.accent', {}, h('span.label', {}, title), h('p.body', {}, note), h('div', {}, h('button.btn', { onclick: action, disabled: off }, iconEl(ic), label)));
    page.replaceChildren(
      h('div.page-head', {}, h('p.label', {}, t('Practice')), h('h1.h1', {}, t('Keep it fresh.')), h('p.lede', {}, t('Indent tracks how well you know each idea and how fast you forget it. This page brings back the right ones at the right time.'))),
      h(
        'div.grid3',
        {},
        tile('review', data.cards.length ? tn(data.cards.length, '{n} card due|{n} cards due') : t('Cards'), data.cards.length ? t('Recall the answer, turn the card, and say how it went. The schedule adapts to you.') : data.total ? t('Nothing due. Cards come back when you are about to forget them.') : t('Finish a lesson and its key facts become cards here.'), cards, t('Review cards'), !data.cards.length),
        tile('target', t('Quick drills'), data.drills.length ? t('Six "what does this print?" questions, picked from your weakest ideas.') : t('Drills unlock once you finish lessons.'), drills, t('Start drills'), !data.drills.length),
        tile('bolt', t('Daily challenge'), data.challenge ? (data.challenge.done ? t('Done for today. A new one appears tomorrow.') : t('{title}: one exercise from a finished lesson, picked for today. +40 XP.', { title: data.challenge.step.title ?? data.challenge.title })) : t('Finish a lesson to unlock it.'), challenge, t('Start challenge'), !data.challenge || data.challenge.done),
      ),
    );
  }

  // ---------- cards ----------
  function cards() {
    const queue = [...data.cards];
    let done = 0;
    const box = h('div.stack', { style: '--gap: var(--s3); max-width: 720px' });
    page.replaceChildren(h('div', {}, h('button.btn.ghost.sm', { onclick: () => load() }, iconEl('back'), t('Practice'))), box);
    const next = () => {
      const card = queue.shift();
      if (!card) {
        sound.done();
        return box.replaceChildren(h('p.label', {}, t('Done')), h('h1.h1', {}, tn(done, '{n} card reviewed.|{n} cards reviewed.')), h('p.body', {}, t('Each one now comes back on its own schedule.')), h('div', {}, h('button.btn', { onclick: () => load() }, t('Back to practice'))));
      }
      const flash = h('div.flash');
      const ratings = h('div.ratings');
      const turn = (back) => {
        flash.classList.toggle('flipped', back);
        for (const b of ratings.children) b.disabled = !back;
        if (back) sound.flip();
      };
      flash.append(
        h(
          'button.face-wrap',
          { onclick: () => turn(!flash.classList.contains('flipped')) },
          h('span.face', {}, h('span.label', {}, `${NAMES[card.course]} · ${t('Question')}`), h('strong', {}, card.front), h('span.small', {}, t('Think of the answer, then click to turn.'))),
          h('span.face.back', {}, h('span.label', {}, t('Answer')), h('strong', {}, card.back), h('span.small', {}, t('How well did you know it?'))),
        ),
      );
      [t('Again'), t('Hard'), t('Good'), t('Easy')].forEach((label, r) =>
        ratings.append(
          h('button', {
            disabled: true,
            onclick: async () => {
              try {
                ctx.setProfile(await api(window.indent.rateCard(card.id, r)));
              } catch (e) {
                toast(e.message);
              }
              if (r === 0) queue.push(card);
              else done++;
              next();
            },
          }, label, h('span', {}, card.preview[r])),
        ),
      );
      box.replaceChildren(h('p.label', {}, tn(queue.length + 1, '{n} card left|{n} cards left')), flash, ratings);
      flash.querySelector('button').focus();
    };
    next();
  }

  // ---------- drills ----------
  function drills() {
    const list = [...data.drills];
    let right = 0;
    let i = 0;
    const box = h('div.stack', { style: '--gap: var(--s3); max-width: 760px' });
    page.replaceChildren(h('div', {}, h('button.btn.ghost.sm', { onclick: () => load() }, iconEl('back'), t('Practice'))), box);
    const next = () => {
      if (i >= list.length) {
        sound.done();
        return box.replaceChildren(h('p.label', {}, t('Drills done')), h('h1.h1', {}, t('{right} of {all} right.', { right, all: list.length })), h('p.body', {}, t('Your answers update how strong each idea is, which decides what comes back next.')), h('div', {}, h('button.btn', { onclick: () => load() }, t('Back to practice'))));
      }
      const d = list[i++];
      const s = d.step;
      const code = h('div.snippet');
      const why = h('div');
      const nextBtn = h('button.btn', { onclick: next, hidden: true }, t('Next'), iconEl('arrow'));
      const options = h(
        'div.options',
        {},
        s.options.map((o, oi) =>
          h('button.option', {
            onclick: async (e) => {
              const ok = oi === s.answer;
              for (const b of options.children) b.disabled = true;
              e.currentTarget.classList.add(ok ? 'right' : 'wrong');
              options.children[s.answer].classList.add('right');
              (ok ? sound.right : sound.wrong)();
              if (ok) right++;
              why.replaceChildren(h(`div.callout${ok ? '.good' : '.bad'}`, {}, h('b', {}, ok ? t('Right.') : t('Not quite.')), inline(s.why)));
              nextBtn.hidden = false;
              nextBtn.focus();
              api(window.indent.drillDone(d.lesson, d.index, ok)).then(ctx.setProfile, () => {});
            },
          }, h('b', {}, String.fromCharCode(65 + oi)), h('pre', {}, o)),
        ),
      );
      box.replaceChildren(h('div.kicker', {}, h(`span.dot.lang-${d.course}`), h('span.label', {}, `${t('Drill {n} of {all}', { n: i, all: list.length })} · ${d.title}`)), h('h2.h2', {}, s.question), code, options, why, h('div', {}, nextBtn));
      highlight(code, s.code, EDITOR[d.course]);
    };
    next();
  }

  // ---------- daily challenge ----------
  function challenge() {
    const c = data.challenge;
    const s = c.step;
    const result = h('div');
    const course = S.courses.find((x) => x.id === c.course);
    const pane = codePane(S, { course: c.course, file: c.course === 'web' ? (s.html != null ? 'style.css' : 'index.html') : course.file, doc: s.starter, html: s.html, stdin: s.tests?.[0]?.stdin ?? '' });
    cleanup = () => pane.destroy();
    const checkBtn = h('button.btn.accent', {
      onclick: async () => {
        checkBtn.disabled = true;
        try {
          const passed = c.course === 'web' ? (await pane.check(s.checks)).every((x) => x.ok) : (await api(window.indent.check(c.lesson, c.index, pane.value))).passed;
          if (passed) {
            sound.bonus();
            const r = await api(window.indent.challengeDone());
            ctx.setProfile(r.profile);
            result.replaceChildren(h('div.callout.good', {}, h('b', {}, t('Challenge complete. +{xp} XP', { xp: r.xp })), t('See you tomorrow for the next one.')), h('div', { style: 'margin-top: var(--s2)' }, h('button.btn', { onclick: () => load() }, t('Back to practice'))));
          } else {
            sound.wrong();
            result.replaceChildren(h('div.callout.bad', {}, h('b', {}, t('Not yet.')), t('Run your code and compare the output with the tests. The lesson "{title}" covers this.', { title: c.title })));
          }
        } catch (e) {
          toast(e.message);
        } finally {
          checkBtn.disabled = false;
        }
      },
    }, iconEl('check'), t('Check'));
    root.replaceChildren(
      h(
        'div.lesson',
        { class: `lang-${c.course}` },
        h('header.lesson-top', {}, h('button.btn.ghost.sm', { onclick: () => { root.replaceChildren(page); cleanup?.(); load(); } }, iconEl('back')), h('div.title', {}, h('span.dot'), h('b', {}, t('Daily challenge')), h('span.small', {}, c.title)), h('span.xp-chip', {}, '+40 XP')),
        h(
          'div.lesson-body',
          {},
          h(
            'div.step-split',
            {},
            h('div.step-brief', {}, h('span.label', {}, t('From your lesson "{title}"', { title: c.title })), h('h1.h2', {}, s.title ?? t('Challenge')), h('div.prose', {}, ...s.task.split(/\n{2,}/).map((p) => h('p', {}, inline(p)))), result, h('div.step-actions', {}, checkBtn)),
            pane.el,
          ),
        ),
      ),
    );
  }

  return () => cleanup?.();
}
