// Runs JavaScript in a worker: no page, no DOM, no network. console.log goes to the output and prompt() reads the
// next line of input, as in js-host.js on the desktop. The page ends the worker on a timeout.
import { inspect } from './inspect.js';

const LIMIT = 200_000;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'indexedDB', 'caches', 'importScripts', 'postMessage']) {
  if (k === 'postMessage') continue; // kept for the reply below; the code gets its own scope
  try {
    Object.defineProperty(self, k, { value: undefined, configurable: true });
  } catch {
    /* already gone */
  }
}
const reply = self.postMessage.bind(self);


self.onmessage = async ({ data: { id, code, stdin } }) => {
  let out = '';
  let cut = false;
  const write = (s) => {
    if (out.length < LIMIT) out += s + '\n';
    else cut = true;
  };
  const lines = String(stdin ?? '').replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();

  let pending = 0;
  let settle;
  const idle = new Promise((r) => (settle = r));
  const timers = new Set();
  let failure = null;
  const done = () => pending === 0 && settle();
  const later = (fn, ms, ...args) => {
    pending++;
    const t = setTimeout(async () => {
      timers.delete(t);
      try {
        await fn(...args);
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
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) console[name] = (...a) => write(a.map((x) => inspect(x)).join(' '));
  console.table = (data) => write(inspect(data));
  const clear = (t) => {
    if (timers.delete(t)) {
      clearTimeout(t);
      pending--;
      done();
    }
  };

  const started = Date.now();
  try {
    const fn = new AsyncFunction('console', 'prompt', 'setTimeout', 'clearTimeout', 'self', 'globalThis', `"use strict";\n${code}`);
    await fn(console, () => (lines.length ? lines.shift() : null), later, clear, undefined, undefined);
    done();
    await idle;
  } catch (e) {
    failure ??= e;
  }

  let error = null;
  if (failure) {
    const name = failure?.name ?? 'Error';
    const kind = name === 'SyntaxError' ? 'syntax' : 'runtime';
    const at = String(failure?.stack ?? '').match(/<anonymous>:(\d+):/);
    error = { kind, message: `${name}: ${failure?.message ?? failure}`, ...(at && Number(at[1]) > 2 && { line: Number(at[1]) - 2 }) };
  }
  reply({ id, stdout: out, cut, error, ms: Date.now() - started });
};
