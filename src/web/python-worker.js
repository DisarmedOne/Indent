// Runs Python with Pyodide (CPython compiled to WebAssembly) in a worker, one run at a time, as main/run/python-host.js
// does on the desktop. The page ends the worker when a run takes too long and starts a new one.
const LIMIT = 200_000;

let ready;
async function load() {
  const { loadPyodide } = await import('./pyodide/pyodide.mjs');
  const py = await loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href, stdout: () => {}, stderr: () => {} });
  // Loaded: from here the learner's code has no way out to the network or this site's storage.
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'indexedDB', 'caches', 'importScripts']) {
    try {
      Object.defineProperty(self, k, { value: undefined, configurable: true });
    } catch {
      /* already gone */
    }
  }
  return py;
}

function tidy(message) {
  const lines = message.split('\n');
  const start = lines.findIndex((l) => l.includes('File "main.py"'));
  if (start < 0) return lines.filter((l) => !/_pyodide|pyodide\/|<exec>|File "\/lib/.test(l)).join('\n').trim();
  return ['Traceback (most recent call last):', ...lines.slice(start)].join('\n').trim();
}

self.onmessage = async ({ data: { id, code, stdin } }) => {
  let py;
  try {
    ready ??= load();
    py = await ready;
  } catch (e) {
    ready = null;
    self.postMessage({ id, stdout: '', error: { kind: 'setup', message: 'Python could not load. Check your connection and try again.' } });
    return;
  }
  let out = '';
  let cut = false;
  const write = (s) => {
    if (out.length < LIMIT) out += s;
    else cut = true;
  };
  const decoder = new TextDecoder();
  py.setStdout({ write: (buf) => (write(decoder.decode(buf, { stream: true })), buf.length) });
  py.setStderr({ write: (buf) => (write(decoder.decode(buf, { stream: true })), buf.length) });
  let input = String(stdin ?? '');
  py.setStdin({ stdin: () => {
    if (input === null) return null;
    const all = input;
    input = null;
    return all;
  } });
  const started = Date.now();
  let error = null;
  const globals = py.globals.get('dict')();
  try {
    await py.runPythonAsync(code, { globals, filename: 'main.py' });
  } catch (e) {
    error = { kind: 'runtime', message: tidy(String(e.message ?? e)) };
    const lines = [...error.message.matchAll(/File "main\.py", line (\d+)/g)];
    if (lines.length) error.line = Number(lines.at(-1)[1]);
    if (/^(SyntaxError|IndentationError|TabError)/m.test(error.message.split('\n').at(-1) || '')) error.kind = 'syntax';
  } finally {
    globals.destroy();
    py.runPython('import sys; sys.stdout.flush(); sys.stderr.flush()');
  }
  self.postMessage({ id, stdout: out, cut, error, ms: Date.now() - started });
};
