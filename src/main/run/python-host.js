// Runs Python with Pyodide (CPython compiled to WebAssembly), so no Python install is needed.
// One run at a time. The main process kills this process when a run takes too long, and starts a fresh one.
const path = require('node:path');
const port = require('./port');

const LIMIT = 200_000; // characters of output kept, so a runaway print loop cannot flood the window

let ready;
async function load() {
  const { loadPyodide } = require('pyodide');
  // Packaged builds keep Pyodide outside the archive, because it reads its files from disk.
  const indexURL = path.dirname(require.resolve('pyodide/package.json')).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1') + path.sep;
  const py = await loadPyodide({ indexURL, stdout: () => {}, stderr: () => {} });
  return py;
}

port.on(async ({ id, code, stdin }) => {
  ready ??= load();
  const py = await ready;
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
  port.send({ id, stdout: out, cut, error, ms: Date.now() - started });
});

// Pyodide's tracebacks include its own internals; learners only need the lines about their code.
function tidy(message) {
  const lines = message.split('\n');
  const start = lines.findIndex((l) => l.includes('File "main.py"'));
  if (start < 0) return lines.filter((l) => !/_pyodide|pyodide\/|<exec>|File "\/lib/.test(l)).join('\n').trim();
  return ['Traceback (most recent call last):', ...lines.slice(start)].join('\n').trim();
}
