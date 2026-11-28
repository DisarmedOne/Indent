// C# and C++: compile with a real compiler, then run the program. Each compiled program is kept by a hash of
// its code, so checking several test cases compiles only once.
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const CSC = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const LIMIT = 200_000;

let base = null; // folder for compiled programs, set by configure()
let gccDir = null;

function configure({ workDir, gcc }) {
  base = workDir;
  gccDir = gcc;
}

// Runs a program and collects its output. Kills it (and anything it started) when it runs too long.
function exec(file, args, { stdin = '', timeout = 5000, cwd } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(file, args, { cwd, windowsHide: true });
    let out = '';
    let err = '';
    let cut = false;
    let timedOut = false;
    const take = (which) => (d) => {
      const s = d.toString('utf8');
      if (out.length + err.length > LIMIT) return (cut = true);
      if (which === 'out') out += s;
      else err += s;
    };
    child.stdout.on('data', take('out'));
    child.stderr.on('data', take('err'));
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
      else child.kill('SIGKILL');
    }, timeout);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, out, err: err + e.message, timedOut, cut, ms: Date.now() - started, failed: e });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err, timedOut, cut, ms: Date.now() - started });
    });
    child.stdin.on('error', () => {}); // the program may exit before reading all its input
    child.stdin.end(String(stdin));
  });
}

const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

// Turns compiler messages into a short list a learner can read, with paths reduced to the file name.
function compileErrors(text, file) {
  const errors = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const cs = line.match(/^.*?main\.cs\((\d+),(\d+)\): error (CS\d+): (.*)$/);
    const cpp = line.match(/^.*?main\.cpp:(\d+):(\d+): (?:fatal )?error: (.*)$/);
    if (cs) errors.push({ line: +cs[1], col: +cs[2], code: cs[3], text: cs[4] });
    else if (cpp) errors.push({ line: +cpp[1], col: +cpp[2], text: cpp[3] });
  }
  const shown = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() && !/^Microsoft|^Copyright|^This compiler/.test(l))
    .map((l) => l.replace(/^.*?(main\.(cs|cpp))/, '$1')).join('\n');
  return { errors, text: shown.trim() || `Could not compile ${file}.` };
}

// A small launcher, compiled once, that runs C# programs with UTF-8 input and output and reports crashes plainly.
const LAUNCHER = `using System; using System.Reflection; using System.Text;
static class IndentRun {
  static int Main(string[] args) {
    Console.OutputEncoding = new UTF8Encoding(false);
    Console.InputEncoding = new UTF8Encoding(false);
    // Lessons expect 2.5, not 2,5, whatever language Windows uses.
    System.Threading.Thread.CurrentThread.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture;
    Assembly a = Assembly.LoadFrom(args[0]);
    MethodInfo m = a.EntryPoint;
    try {
      object r = m.Invoke(null, m.GetParameters().Length == 0 ? null : new object[] { new string[0] });
      Console.Out.Flush();
      return r is int ? (int)r : 0;
    } catch (TargetInvocationException e) {
      Console.Out.Flush();
      Exception x = e.InnerException;
      Console.Error.WriteLine("Unhandled exception: " + x.GetType().FullName + ": " + x.Message);
      foreach (string line in (x.StackTrace ?? "").Split('\\n')) {
        int at = line.IndexOf("main.cs:line ");
        if (at >= 0) Console.Error.WriteLine("  at line " + line.Substring(at + 13).Trim());
      }
      return 1;
    }
  }
}`;

let launcher = null;
async function csLauncher() {
  const dir = path.join(base, 'csharp');
  const exe = path.join(dir, 'indent-run-2.exe');
  launcher ??= (async () => {
    await fs.mkdir(dir, { recursive: true });
    try {
      await fs.access(exe);
      return exe;
    } catch {}
    await fs.writeFile(path.join(dir, 'launcher.cs'), LAUNCHER);
    const r = await exec(CSC, ['/nologo', '/utf8output', '/out:indent-run-2.exe', 'launcher.cs'], { cwd: dir, timeout: 30000 });
    if (r.code !== 0) throw new Error(`Could not prepare C#: ${r.out}${r.err}`);
    return exe;
  })();
  launcher.catch(() => (launcher = null));
  return launcher;
}

const building = new Map();
async function compile(lang, code) {
  const key = `${lang}-${hash(code)}`;
  const dir = path.join(base, lang, key);
  const exe = path.join(dir, 'main.exe');
  if (building.has(key)) return building.get(key);
  const job = (async () => {
    try {
      await fs.access(exe);
      return { exe, dir, ms: 0 };
    } catch {}
    await fs.mkdir(dir, { recursive: true });
    let r;
    if (lang === 'csharp') {
      await fs.writeFile(path.join(dir, 'main.cs'), code);
      r = await exec(CSC, ['/nologo', '/utf8output', '/debug:full', '/optimize-', '/out:main.exe', 'main.cs'], { cwd: dir, timeout: 30000 });
    } else {
      await fs.writeFile(path.join(dir, 'main.cpp'), code);
      r = await exec(path.join(gccDir, 'bin', 'g++.exe'), ['-std=c++20', '-O0', '-fdiagnostics-color=never', '-o', 'main.exe', 'main.cpp'], { cwd: dir, timeout: 30000 });
    }
    if (r.code !== 0 || r.failed) {
      await fs.rm(dir, { recursive: true, force: true });
      if (r.failed) return { setup: `The ${lang === 'csharp' ? 'C#' : 'C++'} compiler could not start: ${r.failed.message}` };
      return { compile: compileErrors(r.out + r.err, lang === 'csharp' ? 'main.cs' : 'main.cpp'), ms: r.ms };
    }
    return { exe, dir, ms: r.ms, warnings: (r.out + r.err).trim() };
  })();
  building.set(key, job);
  job.finally(() => building.delete(key));
  return job;
}

// Windows exit codes for crashes, in words.
const CRASH = {
  3221225477: 'Your program crashed: it used memory it does not own (an access violation). Check array indexes and pointers.',
  3221225620: 'Your program crashed: it divided a whole number by zero.',
  3221225725: 'Your program crashed: too many nested calls (a stack overflow). Does a function call itself forever?',
  3221226505: 'Your program crashed: something went badly wrong, often reading past the end of an array or string.',
  3: 'Your program stopped early (abort). This often means an unhandled exception, such as std::out_of_range.',
};

async function run(lang, code, stdin, timeout = 5000) {
  const built = await compile(lang, code);
  if (built.setup) return { stdout: '', error: { kind: 'setup', message: built.setup } };
  if (built.compile) {
    const first = built.compile.errors[0];
    return { stdout: '', error: { kind: 'compile', message: built.compile.text, errors: built.compile.errors, ...(first && { line: first.line }) }, ms: built.ms };
  }
  const r = lang === 'csharp'
    ? await exec(await csLauncher(), [built.exe], { stdin, timeout, cwd: built.dir })
    : await exec(built.exe, [], { stdin, timeout, cwd: built.dir });
  let error = null;
  if (r.timedOut) error = { kind: 'timeout', message: 'Your program ran for too long. Is there a loop that never ends, or is it waiting for input that was not given?' };
  else if (r.code !== 0) {
    const message = r.err.trim() || CRASH[r.code >>> 0] || CRASH[r.code] || `Your program stopped with exit code ${r.code}.`;
    const at = message.match(/at line (\d+)/);
    error = { kind: 'runtime', message, ...(at && { line: Number(at[1]) }) };
  }
  // Windows programs end lines with CR LF; learners and test cases expect LF.
  const stdout = (r.err && !error ? r.out + r.err : r.out).replace(/\r\n/g, '\n');
  return { stdout, cut: r.cut, error, ms: r.ms, compileMs: built.ms };
}

// Removes compiled programs not used for a while, so the folder never grows without end.
async function tidy(keep = 40) {
  for (const lang of ['csharp', 'cpp']) {
    const dir = path.join(base, lang);
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const builds = [];
    for (const e of entries) if (e.isDirectory()) builds.push({ p: path.join(dir, e.name), t: (await fs.stat(path.join(dir, e.name))).mtimeMs });
    builds.sort((a, b) => b.t - a.t);
    for (const b of builds.slice(keep)) await fs.rm(b.p, { recursive: true, force: true }).catch(() => {});
  }
}

const available = async () => ({
  csharp: await fs.access(CSC).then(() => true, () => false),
  cpp: gccDir ? await fs.access(path.join(gccDir, 'bin', 'g++.exe')).then(() => true, () => false) : false,
});

module.exports = { configure, run, tidy, available, compileErrors, exec };
