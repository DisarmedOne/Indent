// First run: what Indent is, the age check and account, goals, experience, a recommended language,
// a placement quiz for people who have coded before, a daily goal, and a first program written by hand.
import { h, iconEl, api, toast, sound, prose } from '../ui.js';
import { t } from '../i18n.js';
import { codePane } from '../codepane.js';
import { highlight } from '../vendor/editor.js';

const STAGES = ['intro', 'account', 'goals', 'experience', 'pick', 'placement', 'minutes', 'firstrun', 'ready'];

const GOALS = [
  { id: 'web', glyph: '</>', name: 'Websites', note: 'Pages and web apps' },
  { id: 'games', glyph: '[*]', name: 'Games', note: 'With Unity, or engines in C++' },
  { id: 'apps', glyph: '[=]', name: 'Apps and tools', note: 'Programs for your computer' },
  { id: 'data', glyph: '{ }', name: 'Data and AI', note: 'Analyse, automate, predict' },
  { id: 'school', glyph: '(+)', name: 'School or exams', note: 'A course or a test to pass' },
  { id: 'job', glyph: '$_', name: 'A job in tech', note: 'Skills employers look for' },
  { id: 'curious', glyph: '?!', name: 'Just curious', note: 'See what coding is like' },
];
const EXPERIENCE = [
  { id: 'none', name: 'Never', note: 'Start from the very first line.' },
  { id: 'little', name: 'A little', note: 'I have tried a tutorial or a class.' },
  { id: 'comfortable', name: 'Comfortable', note: 'I can write small programs.' },
];
const MINUTES = [
  { id: 5, name: '5 minutes', note: 'A step or two a day' },
  { id: 10, name: '10 minutes', note: 'About a lesson every other day' },
  { id: 15, name: '15 minutes', note: 'About a lesson a day' },
  { id: 25, name: '25 minutes', note: 'Serious about it' },
];
const GLYPH = { python: 'py', javascript: 'js', web: '<>', csharp: 'C#', cpp: 'C++' };

const FIRST = {
  python: { starter: '# Type this below, then press Run:\n# print("Hello, world!")\n\n', want: 'print("Hello, world!")' },
  javascript: { starter: '// Type this below, then press Run:\n// console.log("Hello, world!");\n\n', want: 'console.log("Hello, world!");' },
  web: { starter: '<!-- Type this below and watch the preview: -->\n<!-- <h1>Hello, world!</h1> -->\n\n', want: '<h1>Hello, world!</h1>' },
  csharp: { starter: 'using System;\n\nclass Program {\n    static void Main() {\n        // Type Console.WriteLine("Hello, world!"); here, then press Run\n        \n    }\n}\n', want: 'Console.WriteLine("Hello, world!");' },
  cpp: { starter: '#include <iostream>\n\nint main() {\n    // Type std::cout << "Hello, world!\\n"; here, then press Run\n    \n}\n', want: 'std::cout << "Hello, world!\\n";' },
};

// Kept outside the view, so a redraw (or a trip to the browser for Google) keeps the answers.
const ob = { stage: 'intro', goals: new Set(), experience: null, course: null, ranked: null, minutes: 15, adult: false, codeSentTo: null, google: null, quiz: null, placed: null, wrote: false };

export default function onboarding(root, S, ctx) {
  // From a course page: only the quick check for that course.
  const only = S.route.stage === 'placement-only';
  if (only) {
    ob.course = S.route.course;
    ob.quiz = null;
    ob.stage = 'placement';
  } else if (S.route.stage) ob.stage = S.route.stage;
  if (ob.stage === 'account' && (S.account || S.guest)) ob.stage = S.onboarding.done ? 'done' : 'goals';
  if (ob.stage === 'done') return ctx.enter();
  let stop = null;

  const go = (stage) => {
    stop?.();
    stop = null;
    ob.stage = stage;
    draw();
  };
  const at = () => STAGES.indexOf(ob.stage);

  const top = () =>
    h(
      'div.ob-top',
      {},
      h('div.wordmark', { style: 'padding:0' }, h('b', {}, 'Indent'), h('i')),
      ob.stage === 'intro' ? null : h('div.ob-steps', { 'aria-hidden': 'true' }, STAGES.slice(1).map((s, i) => h(`i${i < at() ? '.done' : ''}`))),
    );

  function draw() {
    const main = h('div.ob-main', {}, stages[ob.stage]());
    root.replaceChildren(h('div.ob', {}, top(), main));
  }

  // ---------- intro: code typing itself in each language ----------
  function intro() {
    const screen = h('div.typing', { 'aria-hidden': 'true' });
    const snippets = [
      ['PYTHON', 'print("Hello, world!")'],
      ['JAVASCRIPT', 'console.log("Hello, world!");'],
      ['HTML', '<h1>Hello, world!</h1>'],
      ['C#', 'Console.WriteLine("Hello, world!");'],
      ['C++', 'std::cout << "Hello, world!";'],
    ];
    const reduce = document.documentElement.classList.contains('reduce-motion');
    let alive = true;
    const paint = (tag, code, out) => {
      screen.replaceChildren(...[h('span.tag', {}, tag), code, out ? null : h('span.caret'), out ? h('span.out', {}, `\n> ${out}`) : null].filter(Boolean));
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      if (reduce) return paint('PYTHON', snippets[0][1], 'Hello, world!');
      for (let i = 0; alive; i = (i + 1) % snippets.length) {
        const [tag, code] = snippets[i];
        for (let n = 0; n <= code.length && alive; n++) {
          paint(tag, code.slice(0, n));
          await wait(38 + Math.random() * 40);
        }
        await wait(260);
        if (!alive) break;
        paint(tag, code, 'Hello, world!');
        await wait(1500);
        for (let n = code.length; n >= 0 && alive; n -= 3) {
          paint(tag, code.slice(0, n));
          await wait(14);
        }
      }
    })();
    stop = () => (alive = false);
    return h(
      'div.ob-card',
      {},
      h(
        'div.splash',
        {},
        h(
          'div.stack',
          { style: '--gap: var(--s4)' },
          h('p.label', {}, t('A Steelfable app')),
          h('h1.h1', {}, t('Learn to code by '), h('em', {}, t('writing')), t(' it.')),
          h('p.lede', {}, t('Short lessons, real code, instant checks. Python, JavaScript, HTML and CSS, C# and C++, all running on your own computer. No AI, no ads, nothing to pay for the first unit of every course.')),
          h('div.row', {}, h('button.btn.lg.accent', { onclick: () => go(S.account || S.guest ? 'goals' : 'account'), autofocus: true }, t('Get started'), iconEl('arrow'))),
        ),
        screen,
      ),
    );
  }

  // ---------- account and age ----------
  function account() {
    const holder = h('div');
    const ageBox = h('input', { type: 'checkbox', onchange: (e) => { ob.adult = e.target.checked; if (ob.adult) calm(); lock(); } });
    ageBox.checked = ob.adult;
    const ageRow = h('label.agecheck', {}, ageBox, h('span', {}, t('I am 18 or older.')));
    const ageNote = h('p.error-text', { role: 'alert' });
    const calm = () => {
      ageRow.classList.remove('missing', 'shake');
      ageNote.textContent = '';
    };
    const nudge = () => {
      ageRow.classList.remove('shake');
      void ageRow.offsetWidth;
      ageRow.classList.add('missing', 'shake');
      ageNote.textContent = t('Tick this box to continue.');
      ageBox.focus();
    };
    const skip = h('button.link.quiet', {
      type: 'button',
      onclick: async () => {
        if (!ob.adult) return nudge();
        try {
          S.guest = await api(window.indent.skipSignIn());
          next();
        } catch (e) {
          toast(e.message);
        }
      },
    }, t('Not now: use Indent without an account'));
    const lock = () => {
      for (const b of [...holder.querySelectorAll('[data-adult]'), skip]) b.setAttribute('aria-disabled', String(!ob.adult));
    };
    const next = () => (S.onboarding.done ? ctx.enter() : go('goals'));

    const form = () => {
      if (S.account) return next();
      if (ob.google === 'connecting') return holder.replaceChildren(h('p.small', { role: 'status' }, t('Connecting…')));
      if (ob.google === 'browser') {
        return holder.replaceChildren(
          h('div.stack', {}, h('p.small', { style: 'color: var(--ink)', role: 'status' }, t('Finish signing in with Google in your browser.')), h('div', {}, h('button.btn.sm.secondary', { onclick: () => window.indent.cancelGoogle() }, t('Cancel')))),
        );
      }
      const asking = !ob.codeSentTo;
      const input = h('input.input', asking ? { type: 'email', autocomplete: 'email', placeholder: 'name@example.com', 'aria-label': t('Email address') } : { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12', 'aria-label': t('Sign-in code') });
      const err = h('p.error-text', { role: 'alert' });
      const idle = asking ? t('Email me a code') : t('Sign in');
      const btn = h('button.btn.sm', { type: 'submit', 'data-adult': '' }, idle);
      const runIt = async (busy, work) => {
        btn.disabled = true;
        btn.textContent = busy;
        err.textContent = '';
        try {
          await work();
        } catch (e) {
          err.textContent = e.message;
          btn.disabled = false;
          btn.textContent = idle;
        }
      };
      const google = async () => {
        if (!ob.adult) return nudge();
        ob.google = 'browser';
        form();
        window.indent.onGoogleReturn(() => {
          ob.google = 'connecting';
          if (holder.isConnected) form();
        });
        try {
          S.account = await api(window.indent.signInWithGoogle());
        } catch (e) {
          if (e.code !== 'CANCELLED') toast(e.message);
        }
        ob.google = null;
        if (holder.isConnected) form();
      };
      holder.replaceChildren(
        h(
          'form.stack',
          {
            novalidate: true,
            style: '--gap: var(--s2); max-width: 400px',
            onsubmit: (e) => {
              e.preventDefault();
              if (!ob.adult) return nudge();
              if (asking) runIt(t('Sending…'), async () => { ob.codeSentTo = await api(window.indent.sendCode(input.value)); form(); holder.querySelector('input')?.focus(); });
              else runIt(t('Checking…'), async () => { S.account = await api(window.indent.verifyCode(ob.codeSentTo, input.value)); ob.codeSentTo = null; form(); });
            },
          },
          asking ? h('div', {}, h('button.btn.secondary', { type: 'button', onclick: google, 'data-adult': '' }, t('Continue with Google'))) : null,
          asking ? h('p.small', {}, t('Or use your email')) : h('p.small', { style: 'color: var(--ink)' }, t('Enter the code we sent to {email}.', { email: ob.codeSentTo })),
          input,
          err,
          h('div.row', {}, btn, asking ? null : h('button.link.quiet', { type: 'button', onclick: () => { ob.codeSentTo = null; form(); } }, t('Use a different email'))),
        ),
      );
      lock();
    };
    form();
    return h(
      'div.ob-card',
      { style: 'max-width: 620px' },
      h('p.label', {}, t('Before you start')),
      h('h1.h1', {}, t('Your Steelfable account')),
      h('p.lede', {}, t('An account is optional. It is the same free account as Margin. Your lessons and progress stay on this computer either way.')),
      ageRow,
      ageNote,
      h('p.hint', {}, `${t('By continuing, you agree to the terms.')} `, h('button.link.quiet', { type: 'button', onclick: () => window.indent.openTerms() }, t('Terms')), ' · ', h('button.link.quiet', { type: 'button', onclick: () => window.indent.openPrivacy() }, t('Privacy policy'))),
      holder,
      h('div', {}, skip),
    );
  }

  // ---------- goals ----------
  function goals() {
    const cont = h('button.btn.lg', { disabled: !ob.goals.size, onclick: async () => go('experience') }, t('Continue'), iconEl('arrow'));
    return h(
      'div.ob-card',
      {},
      h('p.label', {}, t('Step 1 of 5')),
      h('h1.h1', {}, t('What would you like to make?')),
      h('p.lede', {}, t('Pick as many as you like. This decides which language we suggest.')),
      h(
        'div.choices',
        {},
        GOALS.map((g) =>
          h('button.choice', {
            type: 'button',
            'aria-pressed': String(ob.goals.has(g.id)),
            onclick: (e) => {
              if (ob.goals.has(g.id)) ob.goals.delete(g.id);
              else ob.goals.add(g.id);
              e.currentTarget.setAttribute('aria-pressed', String(ob.goals.has(g.id)));
              cont.disabled = !ob.goals.size;
              sound.flip();
            },
          }, h('span.glyph', {}, g.glyph), h('b', {}, t(g.name)), h('span', {}, t(g.note))),
        ),
      ),
      h('div.row', {}, cont),
    );
  }

  // ---------- experience ----------
  function experience() {
    return h(
      'div.ob-card',
      {},
      h('p.label', {}, t('Step 2 of 5')),
      h('h1.h1', {}, t('Have you written code before?')),
      h(
        'div.choices',
        {},
        EXPERIENCE.map((x) =>
          h('button.choice', {
            type: 'button',
            'aria-pressed': String(ob.experience === x.id),
            onclick: async () => {
              ob.experience = x.id;
              ob.ranked = await api(window.indent.recommend([...ob.goals], x.id));
              ob.course = ob.ranked[0].id;
              go('pick');
            },
          }, h('b', {}, t(x.name)), h('span', {}, t(x.note))),
        ),
      ),
      h('div.row', {}, h('button.btn.ghost', { onclick: () => go('goals') }, iconEl('back'), t('Back'))),
    );
  }

  // ---------- the recommended language ----------
  function pick() {
    const course = (id) => S.courses.find((c) => c.id === id);
    const best = ob.ranked[0];
    const choose = async (id) => {
      ob.course = id;
      await api(window.indent.saveOnboarding({ goals: [...ob.goals], experience: ob.experience, course: id }));
      const c = course(id);
      if (ob.experience !== 'none' && c.placement) {
        ob.quiz = null;
        go('placement');
      } else go('minutes');
    };
    const missing = (id) => (id === 'cpp' && !S.toolchains.cpp) || (id === 'csharp' && !S.toolchains.csharp);
    return h(
      'div.ob-card',
      {},
      h('p.label', {}, t('Step 3 of 5')),
      h('h2.h2', {}, t('We suggest starting with')),
      h(
        'div.reco',
        {},
        h(
          `div.top.lang-${best.id}`,
          {},
          h('span.label', { style: 'color: var(--lang)' }, GLYPH[best.id]),
          h('h1.h1', {}, course(best.id).name),
          h('p.body', {}, t(best.reason)),
          h('p.small', {}, t('{n} lessons', { n: course(best.id).lessons }), ' · ', t('The first unit is free')),
          h('div.row', {}, h('button.btn.lg.accent', { onclick: () => choose(best.id), autofocus: true, disabled: missing(best.id) }, t('Start with {name}', { name: course(best.id).name }), iconEl('arrow'))),
        ),
        h(
          'div.others',
          {},
          h('p.label', {}, t('Or choose another')),
          ob.ranked.slice(1).map((r) => h(`button.lang-${r.id}`, { onclick: () => choose(r.id), disabled: missing(r.id) }, h('span.dot'), course(r.id).name, h('span.grow'), h('span.small', {}, GLYPH[r.id]))),
          h('p.small', {}, t('You can switch, or learn several at once, any time.')),
        ),
      ),
      h('div.row', {}, h('button.btn.ghost', { onclick: () => go('experience') }, iconEl('back'), t('Back'))),
    );
  }

  // ---------- placement ----------
  function placement() {
    const card = h('div.ob-card', {}, h('p.small', {}, t('Loading…')));
    (async () => {
      ob.quiz ??= { data: await api(window.indent.placement(ob.course)), answers: [] };
      ask();
    })().catch((e) => toast(e.message));

    const ask = async () => {
      const q = ob.quiz;
      const index = await api(window.indent.placementNext(ob.course, q.answers));
      if (index == null) return finish();
      const item = q.data.questions[index];
      const code = h('div.quiz-code');
      const feedback = h('div');
      const options = h(
        'div.options',
        {},
        item.options.map((o, i) =>
          h('button.option', {
            type: 'button',
            onclick: (e) => {
              const right = i === item.answer;
              for (const b of options.children) b.disabled = true;
              e.currentTarget.classList.add(right ? 'right' : 'wrong');
              options.children[item.answer].classList.add('right');
              (right ? sound.right : sound.wrong)();
              q.answers.push({ right });
              feedback.replaceChildren(h(`div.callout${right ? '.good' : ''}`, {}, h('b', {}, right ? t('Right.') : t('Not quite.')), item.why), h('div.row', { style: 'margin-top: var(--s3)' }, h('button.btn', { onclick: ask, autofocus: true }, t('Next'), iconEl('arrow'))));
              feedback.querySelector('button').focus();
            },
          }, h('b', {}, String.fromCharCode(65 + i)), h('pre', {}, o)),
        ),
      );
      card.replaceChildren(
        h('p.label', {}, t('Quick check · question {n}', { n: q.answers.length + 1 })),
        h('h2.h2', {}, item.question),
        h('p.small', {}, t('No pressure: this only decides where you start. Guess if you are not sure.')),
        code,
        options,
        feedback,
      );
      highlight(code, item.code, { python: 'python', javascript: 'javascript', csharp: 'csharp', cpp: 'cpp' }[ob.course] ?? 'python');
    };
    const finish = async () => {
      ob.placed = await api(window.indent.placementFinish(ob.course, ob.quiz.answers));
      ctx.setProfile(ob.placed.profile);
      const right = ob.quiz.answers.filter((a) => a.right).length;
      card.replaceChildren(
        h('p.label', {}, t('Your starting point')),
        h('h1.h1', {}, ob.placed.unit === 0 ? t('Start at the beginning.') : t('Skip ahead to unit {n}.', { n: ob.placed.unit + 1 })),
        h('p.lede', {}, t('You answered {right} of {total} correctly.', { right, total: ob.quiz.answers.length }), ' ', ob.placed.unit === 0 ? t('The first unit moves quickly when you already know it.') : t('You start in "{unit}". Earlier lessons stay open if you want a refresher.', { unit: ob.placed.unitTitle })),
        h('div.row', {}, h('button.btn.lg', { onclick: async () => {
          if (!only) return go('minutes');
          await ctx.refreshCourses();
          ob.stage = 'intro';
          ctx.go({ name: 'course', id: ob.course });
        }, autofocus: true }, t('Continue'), iconEl('arrow'))),
      );
    };
    return card;
  }

  // ---------- daily goal ----------
  function minutes() {
    return h(
      'div.ob-card',
      {},
      h('p.label', {}, t('Step 4 of 5')),
      h('h1.h1', {}, t('How much time a day?')),
      h('p.lede', {}, t('Small and steady beats long and rare. You can change this in Settings.')),
      h(
        'div.choices',
        {},
        MINUTES.map((m) =>
          h('button.choice', {
            type: 'button',
            'aria-pressed': String(ob.minutes === m.id),
            onclick: async () => {
              ob.minutes = m.id;
              const r = await api(window.indent.saveOnboarding({ minutes: m.id }));
              ctx.applySettings(r.settings);
              go('firstrun');
            },
          }, h('b', {}, t(m.name)), h('span', {}, t(m.note))),
        ),
      ),
    );
  }

  // ---------- first program ----------
  function firstrun() {
    const course = S.courses.find((c) => c.id === ob.course);
    const first = FIRST[ob.course];
    const status = h('div');
    const card = h('div.ob-card', { style: 'max-width: 1080px' });
    const success = () => {
      if (ob.wrote) return;
      ob.wrote = true;
      sound.done();
      api(window.indent.firstWin()).then(ctx.setProfile, () => {});
      status.replaceChildren(
        h('div.celebrate', {}, h('p.big', {}, '+10 XP'), h('p.lede', {}, t('That is your first program. Everything from here builds on this.')), h('button.btn.lg.accent', { onclick: () => go('ready'), autofocus: true }, t('Continue'), iconEl('arrow'))),
      );
    };
    const pane = codePane(S, {
      course: ob.course,
      file: course.file,
      doc: first.starter,
      compact: true,
      noInput: true,
      onRun: (r) => {
        if (!r.error && r.stdout.trim()) {
          success();
        } else if (r.error) status.replaceChildren(h('div.callout.bad', {}, h('b', {}, t('Almost.')), t('Compare your line with the example, character by character. Quotes and brackets matter.')));
      },
      onChange: (v) => {
        if (ob.course === 'web' && /<h1>[^<]+<\/h1>/i.test(v.replace(/<!--[\s\S]*?-->/g, ''))) success();
      },
    });
    stop = () => pane.destroy();
    card.append(
      h('p.label', {}, t('Step 5 of 5')),
      h(
        'div.first-run',
        {},
        h(
          'div.stack',
          { style: '--gap: var(--s3)' },
          h('h1.h1', {}, t('Write your first line.')),
          prose(t('Type this into the editor exactly as shown:') + `\n\n\`\`\`\n${first.want}\n\`\`\``),
          h('p.body', {}, ob.course === 'web' ? t('The preview below the editor updates as you type.') : t('Then press Run, or Ctrl+Enter.')),
          status,
          h('button.link.quiet', { onclick: () => go('ready') }, t('Skip this')),
        ),
        pane.el,
      ),
    );
    setTimeout(() => {
      pane.editor.view.dispatch({ selection: { anchor: pane.editor.value.length - (ob.course === 'csharp' ? 15 : ob.course === 'cpp' ? 3 : 0) } });
      pane.editor.focus();
    }, 50);
    return card;
  }

  // ---------- ready ----------
  function ready() {
    const course = S.courses.find((c) => c.id === ob.course);
    const finish = async (toLesson) => {
      await api(window.indent.saveOnboarding({ done: true, course: ob.course }));
      S.onboarding.done = true;
      await ctx.refreshCourses();
      await ctx.refreshProfile();
      const c = S.courses.find((x) => x.id === ob.course);
      ob.stage = 'intro';
      if (toLesson && c.next) ctx.go({ name: 'lesson', id: c.next });
      else ctx.enter();
    };
    return h(
      'div.ob-card',
      {},
      h('p.label', {}, t('All set')),
      h('h1.h1', {}, t('Your route is ready.')),
      h(
        'div.grid3',
        {},
        h('div.panel', {}, h('p.label', {}, t('Course')), h('p.h3', {}, course.name), h('p.small', {}, t('{n} lessons in {u} units', { n: course.lessons, u: course.units.length }))),
        h('div.panel', {}, h('p.label', {}, t('Daily goal')), h('p.h3', {}, t('{n} minutes', { n: ob.minutes })), h('p.small', {}, t('{xp} XP a day', { xp: Math.max(20, ob.minutes * 4) }))),
        h('div.panel', {}, h('p.label', {}, t('How it works')), h('p.small', {}, t('Read a little, predict what code does, then write it. Every answer is checked instantly. Ideas come back for review before you forget them.'))),
      ),
      h('div.row', {}, h('button.btn.lg.accent', { onclick: () => finish(true), autofocus: true }, t('Start the first lesson'), iconEl('arrow')), h('button.btn.lg.secondary', { onclick: () => finish(false) }, t('Look around first'))),
    );
  }

  const stages = { intro, account, goals, experience, pick, placement, minutes, firstrun, ready };
  draw();
  return () => stop?.();
}
