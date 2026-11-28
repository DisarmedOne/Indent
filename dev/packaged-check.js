// Starts the packaged app (dist/win-unpacked) with a throwaway data folder and runs code in every language through
// the real app, over the DevTools protocol. Usage: node dev/packaged-check.js [out.png]
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const exe = path.join(__dirname, '../dist/win-unpacked/Indent.exe');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'indent-packaged-'));
const port = 9333;
const app = spawn(exe, [`--user-data-dir=${data}`, `--remote-debugging-port=${port}`], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await wait(500);
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('The app did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    pending.get(m.id)?.(m);
  };
  const send = (method, params) => new Promise((r) => {
    const n = ++id;
    pending.set(n, r);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const run = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await wait(1500);
  const tests = {
    python: ['print(sum(range(5)), input())', 'hi\n', '10 hi'],
    javascript: ['console.log([1,2].map(x => x * 3).join(","), prompt())', 'js\n', '3,6 js'],
    csharp: ['using System; class P { static void Main() { Console.WriteLine(2.5 + " " + Console.ReadLine()); } }', 'cs\n', '2.5 cs'],
    cpp: ['#include <iostream>\n#include <string>\nint main() { std::string s; std::cin >> s; std::cout << 6 * 7 << " " << s << "\\n"; }', 'cpp\n', '42 cpp'],
  };
  let failed = 0;
  console.log('version', await run('window.indent.boot().then(r => r.data.version + " toolchains " + JSON.stringify(r.data.toolchains))'));
  for (const [lang, [code, stdin, want]] of Object.entries(tests)) {
    const r = await run(`window.indent.run(${JSON.stringify(lang)}, ${JSON.stringify(code)}, ${JSON.stringify(stdin)}).then(r => JSON.stringify(r))`);
    const out = JSON.parse(r);
    const got = out.ok ? out.data.stdout.trim() : `ERROR ${JSON.stringify(out.error)}`;
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${lang}: ${got}${out.data?.error ? ' / ' + out.data.error.message : ''}`);
  }
  const shot = process.argv[2];
  if (shot) fs.writeFileSync(shot, Buffer.from((await send('Page.captureScreenshot', {})).result.data, 'base64'));
  ws.close();
  app.kill();
  setTimeout(() => fs.rmSync(data, { recursive: true, force: true }), 1500);
  process.exitCode = failed ? 1 : 0;
})().catch((e) => {
  console.error(e.message);
  app.kill();
  process.exit(1);
});
