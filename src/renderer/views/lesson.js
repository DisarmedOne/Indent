// The lesson player. One step at a time: read, predict the output, write or fix code, put lines in order, or
// fill in gaps. Code is checked against the lesson's tests on this computer, and every answer is explained.
import { h, iconEl, api, toast, sound, prose, inline, later, shuffle, ask } from '../ui.js';
import { t, tn } from '../i18n.js';
import { codePane } from '../codepane.js';
import { highlight } from '../vendor/editor.js';

const EDITOR = { python: 'python', javascript: 'javascript', web: 'html', csharp: 'csharp', cpp: 'cpp' };
const KIND = { read: 'Read', predict: 'Predict the output', code: 'Write code', fix: 'Fix the bug', order: 'Put in order', blank: 'Fill the gap' };

export default function lesson(root, S, ctx) {
  const id = S.route.id;
  let L = null;
  let index = 0;
  let earned = 0;
  const started = Date.now();
  const tally = { steps: 0, firstTry: 0, hints: 0 };
  let teardown = null;

  const shell = h('div.lesson');
  root.append(shell);

  api(window.indent.lesson(id))
    .then((data) => {
      L = data;
      index = Math.min(L.position, L.steps.length - 1);
      shell.classList.add(`lang-${L.course.id}`);
      show();
    })
    .catch((e) => {
      toast(e.message);
      ctx.go({ name: 'courses' });
    });

  const xpChip = h('span.xp-chip', {}, '0 XP');
  const gain = (xp) => {
    if (!xp) return;
    earned += xp;
    xpChip.textContent = `+${earned} XP`;
    xpChip.classList.remove('bump');
    void xpChip.offsetWidth;
    xpChip.classList.add('bump');
  };

  const leave = () => ctx.go({ name: 'course', id: L?.course.id ?? 'python' });

  function topBar() {
    const segs = h('div.segments', { 'aria-hidden': 'true' }, L.steps.map((s, i) => h(`i${i < index || s.state?.right ? '.done' : i === index ? '.now' : ''}`)));
    return h(
      'header.lesson-top',
      {},
      h('button.btn.ghost.sm', { onclick: leave, title: t('Leave the lesson. Your place is saved.') }, iconEl('back')),
      h('div.title', {}, h('span.dot'), h('b', {}, L.title), h('span.small', {}, t('Lesson {n} of {of}', { n: L.number, of: L.of })), segs),
      xpChip,
    );
  }

  async function record(outcome) {
    try {
      const r = await api(window.indent.stepDone(id, index, outcome));
      gain(r.xp);
      ctx.setProfile(r.profile);
      L.steps[index].state = { right: outcome.right !== false };
    } catch (e) {
      toast(e.message);
    }
  }

  function advance() {
    if (index + 1 >= L.steps.length) return finish();
    index++;
    window.indent.savePosition(id, index);
    show();
  }

  function show() {
    teardown?.();
    teardown = null;
    const step = L.steps[index];
    const body = h('div.lesson-body');
    shell.replaceChildren(topBar(), body);
    const render = { read, predict, code: write, fix: write, order, blank }[step.kind];
    teardown = render(body, step) || null;
  }

  const kicker = (step) =>
    h('div.kicker', {}, h('span.label', {}, t(KIND[step.kind])), index === 0 && L.pro ? h('span.pill.pro', { title: t('Pro is not for sale yet, so this lesson is free for now.') }, 'Pro') : null);

  // Code blocks in lesson text get the course's highlighting.
  const snippet = (code, lang) => {
    const box = h('div.snippet');
    highlight(box, code, lang === 'text' || lang === '' ? 'text' : EDITOR[L.course.id] === 'html' && lang === 'css' ? 'css' : EDITOR[L.course.id]);
    return box;
  };

  // A bar fixed to the bottom with the verdict and the way forward.
  function footer(state, title, text, label = t('Continue')) {
    const btn = h('button.btn.lg', { onclick: advance, autofocus: true }, label, iconEl('arrow'));
    const bar = h(`div.step-foot${state ? '.' + state : ''}`, {}, h('div.inner', {}, h('div.msg', {}, title ? h('b', {}, title) : null, text ? h('span', {}, typeof text === 'string' ? inline(text) : text) : null), btn));
    setTimeout(() => btn.focus(), 30);
    return bar;
  }

  // ---------- read ----------
  function read(body, step) {
    body.append(
      h('div.step-single', {}, h('div.inner', {}, kicker(step), step.title ? h('h1.h2', {}, step.title) : null, prose(step.body, { code: snippet }))),
      footer(null, null, null),
    );
    if (!step.state) record({ right: true });
  }

  // ---------- predict ----------
  function predict(body, step) {
    const why = h('div');
    const foot = h('div');
    const options = h(
      'div.options',
      {},
      step.options.map((o, i) =>
        h('button.option', {
          type: 'button',
          onclick: (e) => {
            const right = i === step.answer;
            for (const b of options.children) b.disabled = true;
            e.currentTarget.classList.add(right ? 'right' : 'wrong');
            options.children[step.answer].classList.add('right');
            (right ? sound.right : sound.wrong)();
            if (right) tally.firstTry++;
            tally.steps++;
            record({ right, firstTry: right });
            why.replaceChildren(h(`div.callout${right ? '.good' : '.bad'}`, {}, h('b', {}, right ? t('Right.') : t('Not quite.')), inline(step.why)));
            foot.replaceChildren(footer(right ? 'good' : 'bad', right ? t('Nicely predicted.') : t('Now you know.'), right ? null : t('Reading code before running it is a skill. It gets easier fast.')));
          },
        }, h('b', {}, String.fromCharCode(65 + i)), h('pre', {}, o)),
      ),
    );
    body.append(h('div.step-single', {}, h('div.inner', {}, kicker(step), h('h1.h2', {}, inline(step.question)), snippet(step.code), options, why)), foot);
  }

  // ---------- write or fix code ----------
  function write(body, step) {
    const key = `${id}:${index}`;
    const st = { tries: 0, hints: 0, solution: false, passed: !!step.state?.right };
    const save = later((code) => window.indent.saveDraft(key, code), 600);
    const results = h('div.stack', { style: '--gap: var(--s2)' });
    const hintsBox = h('div.stack', { style: '--gap: var(--s2)' });
    const isWeb = L.course.id === 'web';

    const pane = codePane(S, {
      course: L.course.id,
      file: isWeb ? (step.html != null ? 'style.css' : 'index.html') : L.course.file,
      doc: step.draft ?? step.starter,
      html: step.html,
      stdin: step.tests?.[0]?.stdin ?? '',
      onChange: (v) => save(v),
      tools: [
        h('button.btn.ghost.sm', {
          title: t('Start this exercise again'),
          onclick: async () => {
            if (pane.value !== step.starter && !(await ask(t('Start again?'), t('Your code for this exercise will be replaced.'), { ok: t('Start again'), danger: true }))) return;
            pane.value = step.starter;
            save.flush(step.starter);
          },
        }, iconEl('reset'), t('Reset')),
      ],
    });

    const hintBtn = h('button.btn.secondary', { onclick: hint }, iconEl('bulb'), t('Hint'));
    const solutionBtn = h('button.btn.ghost', { onclick: solution, hidden: true }, iconEl('eye'), t('Show solution'));
    const checkBtn = h('button.btn.accent', { onclick: check }, iconEl('check'), t('Check'));
    const nextBtn = h('button.btn', { onclick: advance, hidden: !st.passed }, index + 1 >= L.steps.length ? t('Finish lesson') : t('Continue'), iconEl('arrow'));
    const allowSolution = () => (solutionBtn.hidden = !(st.tries >= 2 || st.hints >= step.hints.length));

    function hint() {
      if (st.hints >= step.hints.length) return;
      const text = step.hints[st.hints++];
      tally.hints++;
      hintsBox.append(h('div.hintbox', {}, iconEl('bulb'), h('span', {}, h('b', {}, t('Hint {n}', { n: st.hints }) + ': '), inline(text))));
      if (st.hints >= step.hints.length) hintBtn.disabled = true;
      allowSolution();
    }

    async function solution() {
      if (!(await ask(t('Show the solution?'), t('You still get a little XP, and you can study it and run it.'), { ok: t('Show solution') }))) return;
      st.solution = true;
      pane.value = step.solution;
      save.flush(step.solution);
      solutionBtn.hidden = true;
      results.replaceChildren(h('div.callout', {}, h('b', {}, t('Here is one way to solve it.')), t('Read it line by line, run it, then press Check to move on. Try changing it to see what happens.')));
    }

    const testList = () => {
      if (!step.tests) return h('ul.results', {}, step.checks.map((c) => h('li.result', {}, iconEl('target'), h('span', {}, c.message))));
      const shown = step.tests.filter((x) => !x.hidden);
      const hidden = step.tests.length - shown.length;
      return h(
        'div.stack',
        { style: '--gap: 6px' },
        shown.map((x) =>
          h('div.compare', {}, x.stdin ? h('div', {}, h('span.label', {}, t('Input')), h('pre', {}, x.stdin.replace(/\n$/, ''))) : null, h('div', {}, h('span.label', {}, t('Expected output')), h('pre', {}, x.out ?? (x.contains ? x.contains.join('\n') : x.pattern)))),
        ),
        hidden ? h('p.small', {}, tn(hidden, 'Plus {n} hidden test that checks other inputs.|Plus {n} hidden tests that check other inputs.')) : null,
      );
    };

    async function check() {
      checkBtn.disabled = true;
      checkBtn.textContent = isWeb ? t('Checking…') : L.course.id === 'csharp' || L.course.id === 'cpp' ? t('Compiling…') : t('Checking…');
      try {
        let passed;
        let view;
        if (isWeb) {
          const r = await pane.check(step.checks);
          passed = r.every((x) => x.ok);
          view = h('div.results', {}, r.map((x) => h(`div.result.${x.ok ? 'ok' : 'no'}`, {}, iconEl(x.ok ? 'check' : 'cross'), h('span', {}, x.message))));
        } else {
          const code = pane.value;
          const r = await api(window.indent.check(id, index, code));
          passed = r.passed;
          view = verdict(r);
          const failed = r.results.find((x) => !x.ok);
          if (failed?.error) {
            pane.print({ stdout: failed.got, error: failed.error, help: r.help });
          } else if (failed) pane.print({ stdout: failed.got, error: null });
        }
        st.tries++;
        if (passed) {
          sound.right();
          const firstTry = st.tries === 1 && !st.hints && !st.solution;
          if (firstTry) tally.firstTry++;
          tally.steps++;
          if (!st.passed) await record({ right: true, firstTry, hints: st.hints, solution: st.solution });
          st.passed = true;
          results.replaceChildren(h('div.callout.good', {}, h('b', {}, firstTry ? t('Perfect, first try.') : t('All checks pass.')), st.solution ? t('Next time, try it yourself first.') : t('Well done.')), view);
          nextBtn.hidden = false;
          nextBtn.focus();
        } else {
          sound.wrong();
          results.replaceChildren(view);
          allowSolution();
        }
      } catch (e) {
        toast(e.message);
      } finally {
        checkBtn.disabled = false;
        checkBtn.replaceChildren(iconEl('check'), t('Check'));
      }
    }

    function verdict(r) {
      if (r.rule) return h('div.callout.bad', {}, h('b', {}, t('Almost: one more requirement.')), inline(r.rule));
      const failed = r.results.find((x) => !x.ok);
      const passedCount = r.results.filter((x) => x.ok).length;
      const head = h('p.small', {}, t('{n} of {all} tests pass.', { n: passedCount, all: step.tests.length }));
      if (!failed) return head;
      if (failed.error) {
        const title = failed.error.kind === 'compile' ? t('It does not compile yet.') : failed.error.kind === 'timeout' ? t('It ran for too long.') : t('It stopped with an error.');
        return h('div.stack', { style: '--gap: 8px' }, h('div.callout.bad', {}, h('b', {}, r.help?.title ?? title), r.help ? inline(r.help.text) : h('span', {}, failed.error.line ? t('Look at line {n}. The full message is in the output.', { n: failed.error.line }) : t('The full message is in the output.'))), head);
      }
      const d = r.diff;
      let what = t('The output is different from what was expected.');
      if (d?.kind === 'empty') what = t('Your program printed nothing. Did you forget to print the result?');
      else if (d?.kind === 'missing') what = t('Your output stops early: line {n} is missing. Expected "{text}".', { n: d.line, text: d.expected });
      else if (d?.kind === 'extra') what = t('Your output has an extra line {n}: "{text}".', { n: d.line, text: d.got });
      else if (d?.caseOnly) what = t('Line {n} only differs in capital letters.', { n: d.line });
      else if (d?.spaceOnly) what = t('Line {n} only differs in spaces.', { n: d.line });
      else if (d?.kind === 'line') what = t('Line {n} is different, from character {col}.', { n: d.line, col: d.col });
      return h(
        'div.stack',
        { style: '--gap: 8px' },
        h('div.callout.bad', {}, h('b', {}, failed.hidden ? t('A hidden test fails.') : t('Not yet.')), what),
        h('div.compare', {}, failed.stdin ? h('div', {}, h('span.label', {}, t('Input')), h('pre', {}, failed.stdin.replace(/\n$/, ''))) : null, h('div', {}, h('span.label', {}, t('Expected')), h('pre', {}, failed.expected ?? '')), h('div', {}, h('span.label', {}, t('Your output')), h('pre', {}, failed.got || ' '))),
        head,
      );
    }

    if (st.passed) results.append(h('div.callout.good', {}, h('b', {}, t('Done before.')), t('Your solution is saved. Change it, check again, or continue.')));

    body.append(
      h(
        'div.step-split',
        {},
        h(
          'div.step-brief',
          {},
          kicker(step),
          h('h1.h2', {}, step.title ?? t(KIND[step.kind])),
          prose(step.task, { code: snippet }),
          h('div.stack', { style: '--gap: 8px' }, h('p.label', {}, isWeb ? t('Checks') : t('Tests')), testList()),
          hintsBox,
          results,
          h('div.step-actions', {}, checkBtn, hintBtn, solutionBtn, h('span.grow'), nextBtn),
        ),
        pane.el,
      ),
    );
    if (!step.hints.length) hintBtn.hidden = true;
    setTimeout(() => pane.editor.focus(), 60);
    return () => {
      save.flush(pane.value);
      pane.destroy();
    };
  }

  // ---------- order ----------
  function order(body, step) {
    let lines = shuffle(step.lines.map((text, i) => ({ text, i })));
    // Never start in the right order.
    if (lines.every((l, i) => l.text === step.lines[i])) lines = [...lines.slice(1), lines[0]];
    let tries = 0;
    const list = h('ol.order-list');
    const feedback = h('div');
    const foot = h('div');
    let dragFrom = null;
    const move = (from, to) => {
      if (to < 0 || to >= lines.length) return;
      const [item] = lines.splice(from, 1);
      lines.splice(to, 0, item);
      draw();
    };
    const draw = () => {
      list.replaceChildren(
        ...lines.map((l, i) =>
          h(
            'li',
            {
              draggable: 'true',
              ondragstart: (e) => {
                dragFrom = i;
                e.currentTarget.classList.add('dragging');
              },
              ondragend: (e) => e.currentTarget.classList.remove('dragging'),
              ondragover: (e) => {
                e.preventDefault();
                e.currentTarget.classList.add('over');
              },
              ondragleave: (e) => e.currentTarget.classList.remove('over'),
              ondrop: (e) => {
                e.preventDefault();
                if (dragFrom != null) move(dragFrom, i);
                dragFrom = null;
              },
            },
            h('span.grip', {}, '::'),
            h('span', {}, l.text || ' '),
            h('span.moves', {}, h('button', { type: 'button', 'aria-label': t('Move up'), onclick: () => move(i, i - 1) }, '↑'), h('button', { type: 'button', 'aria-label': t('Move down'), onclick: () => move(i, i + 1) }, '↓')),
          ),
        ),
      );
    };
    draw();
    const checkBtn = h('button.btn.accent', {
      onclick: () => {
        tries++;
        const wrongAt = lines.findIndex((l, i) => l.text !== step.lines[i]);
        if (wrongAt < 0) {
          sound.right();
          list.classList.add('right');
          tally.steps++;
          if (tries === 1) tally.firstTry++;
          record({ right: true, firstTry: tries === 1 });
          checkBtn.hidden = true;
          feedback.replaceChildren();
          foot.replaceChildren(footer('good', tries === 1 ? t('Perfect order.') : t('That is the order.'), step.out ? t('It prints:') + ' `' + step.out.split('\n').join(' / ') + '`' : null));
        } else {
          sound.wrong();
          feedback.replaceChildren(h('div.callout.bad', {}, h('b', {}, t('Not yet.')), t('The first {n} lines are right. Think about what has to happen before line {m}.', { n: wrongAt, m: wrongAt + 1 })));
        }
      },
    }, iconEl('check'), t('Check'));
    body.append(
      h('div.step-single', {}, h('div.inner', {}, kicker(step), h('h1.h2', {}, inline(step.task || t('Put the lines in the right order.'))), h('p.small', {}, t('Drag the lines, or use the arrows. Indentation is part of each line.')), list, feedback, h('div.row', {}, checkBtn))),
      foot,
    );
  }

  // ---------- blank ----------
  function blank(body, step) {
    const parts = step.code.split('___');
    const inputs = step.answers.map(() => h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', size: 6, oninput: (e) => (e.target.size = Math.max(4, e.target.value.length + 1)) }));
    const code = h('pre.blank-code', {}, parts.flatMap((p, i) => (i < inputs.length ? [p, inputs[i]] : [p])));
    let tries = 0;
    const feedback = h('div');
    const foot = h('div');
    const norm = (s) => s.trim().replace(/\s+/g, ' ');
    const checkBtn = h('button.btn.accent', {
      onclick: () => {
        tries++;
        const ok = inputs.map((inp, i) => step.answers[i].some((a) => norm(a) === norm(inp.value)));
        inputs.forEach((inp, i) => (inp.className = ok[i] ? 'right' : 'wrong'));
        if (ok.every(Boolean)) {
          sound.right();
          tally.steps++;
          if (tries === 1) tally.firstTry++;
          record({ right: true, firstTry: tries === 1 });
          checkBtn.hidden = true;
          inputs.forEach((inp) => (inp.disabled = true));
          feedback.replaceChildren();
          foot.replaceChildren(footer('good', t('Exactly.'), step.out ? t('It prints:') + ' `' + step.out + '`' : null));
        } else {
          sound.wrong();
          feedback.replaceChildren(h('div.callout.bad', {}, h('b', {}, t('Not quite.')), tries >= 2 ? h('span', {}, t('One answer: '), h('code', {}, step.answers.map((a) => a[0]).join('  ,  '))) : t('Check the marked gap. Spelling and symbols matter.')));
        }
      },
    }, iconEl('check'), t('Check'));
    body.append(h('div.step-single', {}, h('div.inner', {}, kicker(step), h('h1.h2', {}, inline(step.task || t('Fill in the gap.'))), code, feedback, h('div.row', {}, checkBtn))), foot);
    setTimeout(() => inputs[0]?.focus(), 50);
    code.addEventListener('keydown', (e) => e.key === 'Enter' && checkBtn.click());
  }

  // ---------- finish ----------
  async function finish() {
    teardown?.();
    teardown = null;
    let r;
    try {
      r = await api(window.indent.lessonDone(id));
    } catch (e) {
      return toast(e.message);
    }
    gain(r.xp);
    ctx.setProfile(r.profile);
    sound.done();
    const mins = Math.max(1, Math.round((Date.now() - started) / 60000));
    S.courses = S.courses.map((c) => (c.id === r.course.id ? r.course : c));
    shell.replaceChildren(
      h(
        'div.finish',
        {},
        h(
          'div.inner',
          {},
          h('p.label', {}, t('Lesson complete')),
          h('h1.h1', {}, L.title),
          h('p.big', {}, `+${earned} XP`),
          h('div.tally', {}, h('div', {}, h('span.label', {}, t('Steps')), h('b', {}, String(L.steps.length))), h('div', {}, h('span.label', {}, t('First try')), h('b', {}, String(tally.firstTry))), h('div', {}, h('span.label', {}, t('Time')), h('b', {}, t('{n} min', { n: mins })))),
          L.done ? null : h('p.body', {}, t('The key ideas of this lesson join your practice deck. They come back tomorrow, then less and less often as you remember them.')),
          h(
            'div.row',
            {},
            r.next ? h('button.btn.lg.accent', { onclick: () => ctx.go({ name: 'lesson', id: r.next }), autofocus: true }, t('Next lesson'), iconEl('arrow')) : null,
            h('button.btn.lg.secondary', { onclick: () => ctx.go({ name: 'home' }) }, t('Back to Today')),
          ),
        ),
      ),
    );
  }

  return () => teardown?.();
}
