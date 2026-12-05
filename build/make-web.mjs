// Builds the web version of Indent into D:\Steelfable\website\app\indent (steelfable.com/app/indent/).
// Run from D:\Indent:  node build/make-web.mjs      Needs the Margin repo beside it (D:\Margin) for the shared sign-in.
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const OUT = 'D:/Steelfable/website/app/indent/';
const R = 'src/renderer/';
const SHARED = 'D:/Margin/src/web/';
for (const n of existsSync(OUT) ? readdirSync(OUT) : []) rmSync(OUT + n, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(R).filter((n) => n.endsWith('.js') && n !== 'app.js')) cpSync(R + f, OUT + f);
cpSync(R + 'styles.css', OUT + 'styles.css');
// The learner's page is shown in a sandboxed frame. Here its script is a file (the site's headers allow it) rather than inline.
writeFileSync(OUT + 'preview.html', '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <script src="preview.js"></script>\n  </head>\n  <body></body>\n</html>\n');
cpSync(R + 'views', OUT + 'views', { recursive: true });
cpSync(R + 'vendor', OUT + 'vendor', { recursive: true });
for (const f of ['auth.js', 'session.js', 'apps.js', 'apps.css', 'appsync.js', 'shared.js', 'syncrow.js']) cpSync(SHARED + f, OUT + f);
for (const f of ['shim.js', 'web.css', 'python-worker.js', 'js-worker.js', 'inspect.js']) cpSync('src/web/' + f, OUT + f);
// Python itself (Pyodide), served from this site so no other host is needed.
mkdirSync(OUT + 'pyodide', { recursive: true });
const PY = 'node_modules/pyodide/';
for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'pyodide-lock.json', 'python_stdlib.zip']) cpSync(PY + f, OUT + 'pyodide/' + f);

const patch = (text, edits) => edits.reduce((out, [from, to]) => {
  if (!out.includes(from)) throw new Error('make-web: no longer found: ' + from.slice(0, 60));
  return out.replace(from, to);
}, text);
writeFileSync(
  OUT + 'app.js',
  patch(readFileSync(R + 'app.js', 'utf8'), [
    ["import { t, tn, setLang } from './i18n.js';", "import { t, tn, setLang } from './i18n.js';\nimport { appSwitcher } from './apps.js';"],
    ["h('span.ver', {}, 'v' + S.version)", "h('span.ver', {}, 'web')"],
  ]).replace(/(\n  \);\n}\n\nfunction showUpdate)/, "\n    appSwitcher('Indent'),$1"),
);
// C# and C++ need compilers, which a browser does not have; the desktop app runs them.
writeFileSync(OUT + 'views/courses.js', patch(readFileSync(R + 'views/courses.js', 'utf8'), [["t('Compiler missing')", "t('Desktop app only')"]]));
const settings = readFileSync(R + 'views/settings.js', 'utf8');
writeFileSync(
  OUT + 'views/settings.js',
  patch(settings, [
    ['Progress, drafts and playground files are stored on this computer only.', 'Progress, drafts and playground files are saved in this browser.'],
    ["import { h", "import { syncControl } from '../syncrow.js';\nimport { h"],
    [
      "row(t('Your data'),",
      "row(t('Sync across devices'), t('Keep your progress, drafts and playground files on your account so they follow you to other browsers. Off until you turn it on, on each device.'), syncControl(h, t, window.indent)),\n    row(t('Your data'),",
    ],
    ["button(t('Open data folder'), () => window.indent.openData())", "h('span')"],
    [/row\(t\('Compilers'\),.*\),\n/.exec(settings)[0], ''],
  ]),
);

const wrap = (src, out, { head = '', uses = {} } = {}) => {
  let code = readFileSync(src, 'utf8');
  for (const [from, to] of Object.entries(uses)) {
    if (!code.includes(from)) throw new Error('make-web: no longer found in ' + src + ': ' + from);
    code = code.replaceAll(from, to);
  }
  writeFileSync(OUT + out, `${head}\nconst module = { exports: {} };\n${code}\nexport default module.exports;\n`);
};
const M = 'src/main/';
wrap(M + 'errors.js', 'errors-core.js');
wrap(M + 'srs.js', 'srs-core.js');
wrap(M + 'plan.js', 'plan-core.js');
wrap(M + 'learn.js', 'learn-core.js');
wrap(M + 'explain.js', 'explain-core.js');
wrap(M + 'paywall.js', 'paywall-core.js', { uses: { 'https://steelfable.com/paywall.json': '/paywall.json' } });
wrap('src/courses/parse.js', 'parse-core.js');
wrap('src/courses/concepts.js', 'concepts-core.js');
const files = {};
for (const f of readdirSync('src/courses').filter((n) => n.endsWith('.course'))) files[f] = readFileSync('src/courses/' + f, 'utf8');
writeFileSync(OUT + 'courses-data.js', 'export default ' + JSON.stringify(files) + ';\n');
wrap('src/courses/index.js', 'courses-core.js', {
  head: `import FILES from './courses-data.js'; import parseDep from './parse-core.js'; import conceptsDep from './concepts-core.js';
const fsFake = { readFileSync: (p) => FILES[p] };
const pathFake = { join: (...a) => a.filter(Boolean).join('/') };
const __dirname = '';`,
  uses: { "require('node:fs')": 'fsFake', "require('node:path')": 'pathFake', "require('./parse')": 'parseDep', "require('./concepts')": 'conceptsDep' },
});

const face = (family, file, weight, style = 'normal') => `@font-face { font-family: '${family}'; src: url('/assets/fonts/${file}.woff2') format('woff2'); font-weight: ${weight}; font-style: ${style}; font-display: swap; }`;
writeFileSync(
  OUT + 'fonts.css',
  [
    face('Source Serif 4', 'source-serif-4-latin-400-normal', 400),
    face('Source Serif 4', 'source-serif-4-latin-400-italic', 400, 'italic'),
    face('Source Serif 4', 'source-serif-4-latin-700-normal', '600 700'),
    face('IBM Plex Sans', 'ibm-plex-sans-latin-400-normal', '400 500'),
    face('IBM Plex Sans', 'ibm-plex-sans-latin-600-normal', 600),
    face('IBM Plex Mono', 'ibm-plex-mono-latin-400-normal', '400 500'),
    face('IBM Plex Mono', 'ibm-plex-mono-latin-600-normal', 600),
  ].join('\n') + '\n',
);

writeFileSync(
  OUT + 'index.html',
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Indent</title>
    <meta name="description" content="Indent in your browser: learn to code by writing it, with Python and JavaScript running right here." />
    <link rel="icon" href="/assets/favicon-indent.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="fonts.css" />
    <link rel="stylesheet" href="styles.css" />
    <link rel="stylesheet" href="apps.css" />
    <link rel="stylesheet" href="web.css" />
  </head>
  <body>
    <header class="titlebar" id="topbar"></header>
    <div class="shell" id="shell">
      <aside class="sidebar" id="sidebar"></aside>
      <main class="view" id="view"></main>
    </div>
    <button type="button" class="exit-full" id="exit-full">Exit full screen · F11</button>
    <div class="toast" id="toast" role="status"></div>
    <script type="module" src="shim.js"></script>
    <script type="module" src="app.js"></script>
  </body>
</html>
`,
);
console.log('built', readdirSync(OUT).length, 'entries');
