// Runs JavaScript in a fresh, empty context: no Node, no files, no network. console.log goes to the output
// and prompt() reads the next line of input, as in a browser. The main process kills this process on a timeout.
const vm = require('node:vm');
const util = require('node:util');
const port = require('./port');

const LIMIT = 200_000;

port.on(async ({ id, code, stdin }) => {
  let out = '';
  let cut = false;
  const write = (s) => {
    if (out.length < LIMIT) out += s + '\n';
    else cut = true;
  };
  const show = (args) => args.map((a) => (typeof a === 'string' ? a : util.inspect(a, { depth: 4, breakLength: 80 }))).join(' ');
  const lines = String(stdin ?? '').replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();

  let pending = 0;
  let settle;
  const idle = new Promise((r) => (settle = r));
  const timers = new Set();
  const done = () => pending === 0 && settle();
  const later = (fn, ms, ...args) => {
    pending++;
    const t = setTimeout(() => {
      timers.delete(t);
      try {
        fn(...args);
      } catch (e) {
        failure ??= e;
      }
      pending--;
      done();
    }, Math.min(Number(ms) || 0, 5000));
    timers.add(t);
    return t;
  };

  const console = {};
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) console[name] = (...a) => write(show(a));
  console.table = (data) => write(util.inspect(data));
  const sandbox = vm.createContext({
    console,
    prompt: () => (lines.length ? lines.shift() : null),
    setTimeout: later,
    clearTimeout: (t) => {
      if (timers.delete(t)) {
        clearTimeout(t);
        pending--;
        done();
      }
    },
  });

  let failure = null;
  const started = Date.now();
  try {
    const script = new vm.Script(code, { filename: 'main.js' });
    const result = script.runInContext(sandbox, { timeout: 4000 });
    if (result && typeof result.then === 'function') await result.catch((e) => (failure ??= e));
    // Let promise callbacks and timers finish.
    await new Promise((r) => setImmediate(r));
    done();
    await idle;
  } catch (e) {
    failure ??= e;
  }

  let error = null;
  if (failure) {
    const name = failure?.name ?? 'Error';
    const kind = failure?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'timeout' : name === 'SyntaxError' ? 'syntax' : 'runtime';
    const message = kind === 'timeout' ? 'Your program ran for too long. Is there a loop that never ends?' : `${name}: ${failure?.message ?? failure}`;
    const at = String(failure?.stack ?? '').match(/main\.js:(\d+)/);
    error = { kind, message, ...(at && { line: Number(at[1]) }) };
  }
  port.send({ id, stdout: out, cut, error, ms: Date.now() - started });
});
