// Runs real code in every language (needs toolchain/gcc for C++). Run with: node --test src/main/run/
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { fork } = require('node:child_process');
const runner = require('./runner');

const gcc = path.join(__dirname, '../../../toolchain/gcc');
runner.configure({ fork: (file) => fork(file, { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }), workDir: fs.mkdtempSync(path.join(os.tmpdir(), 'indent-run-')), gcc });
test.after(() => runner.stopAll());

const hasGcc = fs.existsSync(path.join(gcc, 'bin', 'g++.exe'));

test('python runs, reads input and reports errors with a line', async () => {
  const r = await runner.run('python', 'name = input()\nprint("Hi", name)\nprint(sum(range(4)))', 'Ann\n');
  assert.equal(r.error, null);
  assert.equal(r.stdout, 'Hi Ann\n6\n');
  const bad = await runner.run('python', 'x = 1\nprint(y)');
  assert.equal(bad.error.kind, 'runtime');
  assert.equal(bad.error.line, 2);
  assert.match(bad.error.message, /NameError: name 'y' is not defined/);
  const syntax = await runner.run('python', 'if True\n  print(1)');
  assert.equal(syntax.error.kind, 'syntax');
});

test('python globals do not leak between runs', async () => {
  await runner.run('python', 'secret = 5');
  const r = await runner.run('python', 'print(secret)');
  assert.match(r.error.message, /NameError/);
});

test('python and javascript endless loops time out and the runner recovers', async () => {
  const r = await runner.run('javascript', 'while (true) {}');
  assert.equal(r.error.kind, 'timeout');
  const py = await runner.run('python', 'while True: pass');
  assert.equal(py.error.kind, 'timeout');
  const after = await runner.run('python', 'print("back")');
  assert.equal(after.stdout, 'back\n');
});

test('javascript: console, prompt, objects, timers and errors', async () => {
  const r = await runner.run('javascript', 'const n = Number(prompt());\nconsole.log(n * 2, [1, 2], { a: 1 });\nsetTimeout(() => console.log("later"), 10);', '21\n');
  assert.equal(r.error, null);
  assert.equal(r.stdout, '42 [ 1, 2 ] { a: 1 }\nlater\n');
  const bad = await runner.run('javascript', 'let a = 1;\nconsole.log(b);');
  assert.equal(bad.error.line, 2);
  assert.match(bad.error.message, /ReferenceError: b is not defined/);
  const isolated = await runner.run('javascript', 'console.log(typeof require, typeof process)');
  assert.equal(isolated.stdout, 'undefined undefined\n');
});

test('check compares output and applies code rules', async () => {
  const ex = { tests: [{ stdin: '2\n', out: '4' }, { stdin: '5\n', out: '25' }], require: [{ pattern: '\\bprint\\(', message: 'Print it' }] };
  const good = await runner.check('python', 'n = int(input())\nprint(n * n)', ex);
  assert.equal(good.passed, true, JSON.stringify(good));
  const wrong = await runner.check('python', 'n = int(input())\nprint(n + n)', ex);
  assert.equal(wrong.passed, false);
  assert.equal(wrong.results[0].ok, true);
  assert.equal(wrong.results[1].ok, false);
  const rule = await runner.check('python', 'n = int(input())\nn * n', ex);
  assert.equal(rule.rule, 'Print it');
});

test('C# compiles, runs with input and explains crashes', { skip: process.platform !== 'win32' }, async () => {
  const code = 'using System;\nclass Program {\n  static void Main() {\n    string name = Console.ReadLine();\n    Console.WriteLine("Hi " + name + " é");\n  }\n}';
  const r = await runner.run('csharp', code, 'Ann\n');
  assert.equal(r.error, null, r.error?.message);
  assert.equal(r.stdout.replace(/\r/g, ''), 'Hi Ann é\n');
  const bad = await runner.run('csharp', 'class Program {\n  static void Main() {\n    int x = 1\n  }\n}');
  assert.equal(bad.error.kind, 'compile');
  assert.equal(bad.error.line, 3);
  const crash = await runner.run('csharp', 'class Program {\n  static void Main() {\n    int z = 0;\n    System.Console.WriteLine(1 / z);\n  }\n}');
  assert.equal(crash.error.kind, 'runtime');
  assert.match(crash.error.message, /DivideByZeroException/);
  assert.equal(crash.error.line, 4);
});

test('C++ compiles, runs with input and reports errors', { skip: !hasGcc }, async () => {
  const code = '#include <iostream>\n#include <string>\nint main() {\n  std::string name;\n  std::getline(std::cin, name);\n  std::cout << "Hi " << name << "\\n";\n}';
  const r = await runner.run('cpp', code, 'Ann\n');
  assert.equal(r.error, null, r.error?.message);
  assert.equal(r.stdout, 'Hi Ann\n');
  const bad = await runner.run('cpp', '#include <iostream>\nint main() {\n  std::cout << x;\n}');
  assert.equal(bad.error.kind, 'compile');
  assert.equal(bad.error.line, 3);
  assert.match(bad.error.message, /'x' was not declared/);
  const loop = await runner.run('cpp', 'int main() { while (true) {} }');
  assert.equal(loop.error.kind, 'timeout');
});
