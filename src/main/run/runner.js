// One place to run code in any of Indent's languages and to check it against an exercise's test cases.
// Python and JavaScript run in their own processes, kept warm between runs and replaced when a run hangs.
const path = require('node:path');
const compiled = require('./compiled');

const TIMEOUT = { python: 6000, javascript: 6000, csharp: 6000, cpp: 6000 };

let fork = null; // (file) => child with send/on/kill; set by configure()

function configure(options) {
  fork = options.fork;
  compiled.configure(options);
}

class Host {
  constructor(file) {
    this.file = path.join(__dirname, file);
    this.child = null;
    this.waiting = new Map();
    this.queue = Promise.resolve();
    this.seq = 0;
  }
  start() {
    if (this.child) return;
    const child = fork(this.file);
    this.child = child;
    child.on('message', (m) => {
      const w = this.waiting.get(m.id);
      if (w) {
        this.waiting.delete(m.id);
        w.resolve(m);
      }
    });
    child.on('exit', () => {
      if (this.child === child) this.child = null;
      // Only runs sent to this process; a replacement may already be working on the next one.
      for (const [id, w] of this.waiting) {
        if (w.child !== child) continue;
        this.waiting.delete(id);
        w.resolve({ stdout: '', error: { kind: 'crash', message: 'The runner stopped unexpectedly. Try again.' } });
      }
    });
  }
  // Starts the host ahead of time, so the first real run is quick.
  warm() {
    this.start();
  }
  run(code, stdin, timeout) {
    const job = this.queue.then(() => new Promise((resolve) => {
      this.start();
      const id = ++this.seq;
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        const child = this.child;
        this.child = null;
        child?.kill();
        resolve({ stdout: '', error: { kind: 'timeout', message: 'Your program ran for too long. Is there a loop that never ends, or is it waiting for input that was not given?' } });
      }, timeout);
      this.waiting.set(id, { child: this.child, resolve: (m) => (clearTimeout(timer), resolve(m)) });
      this.child.send({ id, code, stdin });
    }));
    this.queue = job.catch(() => {});
    return job;
  }
  stop() {
    this.child?.kill();
    this.child = null;
  }
}

const hosts = { python: new Host('python-host.js'), javascript: new Host('js-host.js') };

async function run(lang, code, stdin = '') {
  code = String(code ?? '').slice(0, 100_000);
  stdin = String(stdin ?? '').slice(0, 100_000);
  // The first Python run also loads Python itself, so it gets longer.
  if (hosts[lang]) {
    const first = !hosts[lang].child;
    return hosts[lang].run(code, stdin, TIMEOUT[lang] + (first && lang === 'python' ? 20000 : 0));
  }
  if (lang === 'csharp' || lang === 'cpp') return compiled.run(lang, code, stdin, TIMEOUT[lang]);
  throw new Error(`Unknown language: ${lang}`);
}

// Output compared line by line, ignoring trailing spaces and blank lines at the end, and Windows line endings.
const normal = (s) => String(s ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');

function matches(test, stdout) {
  const got = normal(stdout);
  if (test.contains != null) return [].concat(test.contains).every((c) => got.includes(normal(c)));
  if (test.pattern != null) return new RegExp(test.pattern, 'm').test(got);
  return got === normal(test.out);
}

// Static rules on the code itself, such as "use a for loop". Comments are ignored.
function stripComments(lang, code) {
  if (lang === 'python') return code.replace(/#.*$/gm, '');
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

async function check(lang, code, exercise) {
  const results = [];
  const source = stripComments(lang, String(code ?? ''));
  for (const rule of exercise.require ?? []) {
    if (!new RegExp(rule.pattern, rule.flags ?? 'm').test(source)) return { passed: false, rule: rule.message, results };
  }
  for (const rule of exercise.forbid ?? []) {
    if (new RegExp(rule.pattern, rule.flags ?? 'm').test(source)) return { passed: false, rule: rule.message, results };
  }
  for (const [i, test] of exercise.tests.entries()) {
    const r = await run(lang, code, test.stdin ?? '');
    const ok = !r.error && matches(test, r.stdout);
    results.push({ i, ok, stdin: test.stdin ?? '', expected: test.out ?? null, hidden: !!test.hidden, got: r.stdout, error: r.error, note: test.note ?? null });
    // A compile error or crash will repeat on every case, so stop at the first.
    if (r.error && ['compile', 'syntax', 'setup', 'crash'].includes(r.error.kind)) break;
  }
  const passed = results.length === exercise.tests.length && results.every((r) => r.ok);
  return { passed, results };
}

function warm(lang) {
  hosts[lang]?.warm();
}

function stopAll() {
  for (const h of Object.values(hosts)) h.stop();
}

module.exports = { configure, run, check, warm, stopAll, normal, matches, available: () => compiled.available(), tidy: () => compiled.tidy() };
