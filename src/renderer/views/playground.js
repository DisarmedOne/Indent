// The playground: write anything in any of the five languages, with several files per language, saved as you type.
import { h, iconEl, api, toast, later, ask } from '../ui.js';
import { t } from '../i18n.js';
import { codePane } from '../codepane.js';

const STARTERS = {
  python: '# Anything goes here. Press Run, or Ctrl+Enter.\nname = input()\nprint(f"Hello, {name}!")\n',
  javascript: '// Anything goes here. Press Run, or Ctrl+Enter.\nconst name = prompt();\nconsole.log(`Hello, ${name}!`);\n',
  web: '<style>\n  body { font-family: Georgia, serif; margin: 40px; }\n  h1 { color: #2e6a55; }\n</style>\n<h1>Hello!</h1>\n<p>Edit this page and watch it change.</p>\n',
  csharp: 'using System;\n\nclass Program {\n    static void Main() {\n        string name = Console.ReadLine();\n        Console.WriteLine("Hello, " + name + "!");\n    }\n}\n',
  cpp: '#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string name;\n    getline(cin, name);\n    cout << "Hello, " << name << "!\\n";\n}\n',
};
const EXT = { python: 'py', javascript: 'js', web: 'html', csharp: 'cs', cpp: 'cpp' };

let last = null;

export default function playground(root, S, ctx) {
  let course = S.route.course ?? last ?? S.course ?? 'python';
  let pane = null;
  let data = null;
  const body = h('div.pg-body');
  const files = h('div.files');
  const langs = h('div.langs', { role: 'group', 'aria-label': t('Language') });
  const save = later(() => data && window.indent.savePlayground(course, data), 500);

  async function open(id) {
    save.flush();
    course = id;
    last = id;
    data = (await api(window.indent.playground(id))) ?? { files: [{ name: `main.${EXT[id]}`, code: STARTERS[id] }], current: 0, stdin: id === 'web' ? '' : 'World' };
    drawLangs();
    drawFile();
  }

  function drawLangs() {
    langs.replaceChildren(...S.courses.map((c) => h(`button.lang-${c.id}`, { 'aria-pressed': String(c.id === course), onclick: () => open(c.id) }, h('span.dot'), c.name)));
  }

  function drawFile() {
    pane?.destroy();
    const f = data.files[data.current];
    files.replaceChildren(...[
      ...data.files.map((x, i) => h('button.file', { 'aria-pressed': String(i === data.current), onclick: () => { data.current = i; save(); drawFile(); } }, x.name)),
      h('button.btn.ghost.sm', { title: t('New file'), onclick: () => {
        // Electron has no prompt(), so new files get a numbered name.
        let n = data.files.length + 1;
        while (data.files.some((x) => x.name === `sketch${n}.${EXT[course]}`)) n++;
        data.files.push({ name: `sketch${n}.${EXT[course]}`, code: STARTERS[course] });
        data.current = data.files.length - 1;
        save();
        drawFile();
      } }, iconEl('plus')),
      data.files.length > 1
        ? h('button.btn.ghost.sm', { title: t('Delete this file'), onclick: async () => {
            if (!(await ask(t('Delete {name}?', { name: f.name }), t('This cannot be undone.'), { ok: t('Delete'), danger: true }))) return;
            data.files.splice(data.current, 1);
            data.current = Math.max(0, data.current - 1);
            save();
            drawFile();
          } }, iconEl('trash'))
        : null,
    ].filter(Boolean));
    const missing = (course === 'cpp' && !S.toolchains.cpp) || (course === 'csharp' && !S.toolchains.csharp);
    pane = codePane(S, {
      course,
      file: f.name,
      doc: f.code,
      stdin: data.stdin,
      onChange: (v) => {
        f.code = v;
        save();
      },
    });
    pane.el.querySelector('.stdin')?.addEventListener('input', (e) => {
      data.stdin = e.target.value;
      save();
    });
    body.replaceChildren(pane.el);
    if (missing) toast(t('The {lang} compiler is not available on this computer.', { lang: course === 'cpp' ? 'C++' : 'C#' }));
    setTimeout(() => pane.editor.focus(), 50);
  }

  root.append(h('div.playground', {}, h('div.pg-top', {}, h('h1.h3', {}, t('Playground')), langs, h('span.grow'), files), body));
  open(course).catch((e) => toast(e.message));
  return () => {
    save.flush();
    pane?.destroy();
  };
}
