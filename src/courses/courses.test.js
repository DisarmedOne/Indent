// Checks every lesson by running it. Needs toolchain/gcc for C++ (npm run toolchain).
// For each code step: the solution passes and the starter fails. For each predict step: the code really
// prints the marked answer. Web (HTML/CSS) checks run in Electron: npm run verify-web.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { fork } = require('node:child_process');
const runner = require('../main/run/runner');
const { courses, concepts } = require('./index');

const gcc = path.join(__dirname, '../../toolchain/gcc');
runner.configure({ fork: (file) => fork(file, { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }), workDir: fs.mkdtempSync(path.join(os.tmpdir(), 'indent-courses-')), gcc });
test.after(() => runner.stopAll());

const runnable = { python: 'python', javascript: 'javascript', csharp: 'csharp', cpp: 'cpp' };
const hasGcc = fs.existsSync(path.join(gcc, 'bin', 'g++.exe'));
const fill = (code, answers) => {
  let i = 0;
  return code.replace(/___/g, () => answers[i++][0]);
};

for (const course of courses) {
  test(`${course.id}: structure`, () => {
    assert.ok(course.units.length >= 3, 'at least three units');
    for (const u of course.units) {
      assert.ok(u.lessons.length, `${u.id} has lessons`);
      for (const l of u.lessons) {
        assert.ok(l.steps.some((s) => ['code', 'fix'].includes(s.kind)), `${l.id} has something to write`);
        for (const c of l.concepts) assert.ok(concepts[c], `${l.id}: concept "${c}" needs a name in concepts.js`);
        for (const s of l.steps) {
          if (['code', 'fix'].includes(s.kind)) assert.ok(s.hints.length, `${l.id}: "${s.title}" needs a hint`);
          if (s.kind === 'predict') assert.ok(s.why, `${l.id}: a predict step needs a "?" explanation`);
        }
      }
    }
    if (course.placement.length) for (const p of course.placement) assert.ok(course.units.some((u) => u.id === p.unit), `placement unit ${p.unit}`);
  });

  const lang = runnable[course.id];
  if (!lang) continue;
  const skip = lang === 'cpp' && !hasGcc;
  const all = [...course.placement.map((s) => ({ id: 'placement', s })), ...course.units.flatMap((u) => u.lessons.flatMap((l) => l.steps.map((s) => ({ id: l.id, s }))))];
  test(`${course.id}: every lesson runs as written`, { skip }, async () => {
    for (const { id, s } of all) {
      const where = `${id} / ${s.kind} ${s.title ?? ''}`;
      if (s.kind === 'predict') {
        const r = await runner.run(lang, s.code, s.stdin ?? '');
        assert.equal(r.error, null, `${where}: ${r.error?.message}`);
        assert.equal(runner.normal(r.stdout), runner.normal(s.options[s.answer]), `${where}: predicted output`);
        const others = s.options.filter((o, i) => i !== s.answer).map(runner.normal);
        assert.ok(!others.includes(runner.normal(r.stdout)), `${where}: two options are the same output`);
      } else if (s.kind === 'code' || s.kind === 'fix') {
        const good = await runner.check(lang, s.solution, s);
        assert.ok(good.passed, `${where}: solution fails ${good.rule ?? JSON.stringify(good.results.find((r) => !r.ok))}`);
        const bad = await runner.check(lang, s.starter, s);
        assert.ok(!bad.passed, `${where}: the starter already passes`);
      } else if (s.kind === 'order' && s.out != null) {
        const r = await runner.run(lang, s.lines.join('\n'), s.stdin ?? '');
        assert.equal(runner.normal(r.stdout), runner.normal(s.out), `${where}: ordered lines`);
      } else if (s.kind === 'blank' && s.out != null) {
        const r = await runner.run(lang, fill(s.code, s.answers), '');
        assert.equal(runner.normal(r.stdout), runner.normal(s.out), `${where}: filled blanks ${r.error?.message ?? ''}`);
      }
    }
  });
}
