// Starts the real app with a throwaway data folder, runs a script of steps in the window, and saves screenshots.
// Usage: npx electron dev/shoot.js <script.json> <out-folder>
// A script is a list of { js?: "code run in the window", wait?: ms, shot?: "name", size?: [w, h] }.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const [script, out] = process.argv.slice(-2);
const steps = JSON.parse(fs.readFileSync(script, 'utf8'));
const data = process.env.INDENT_DATA || fs.mkdtempSync(path.join(os.tmpdir(), 'indent-shoot-'));
app.setPath('userData', data);
fs.mkdirSync(out, { recursive: true });

require('../src/main/main.js');

app.whenReady().then(async () => {
  let win;
  while (!(win = BrowserWindow.getAllWindows()[0])) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  const errors = [];
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 3) errors.push(e.message);
  });
  await new Promise((r) => setTimeout(r, 800));
  const log = [];
  for (const s of steps) {
    if (s.size) win.setContentSize(s.size[0], s.size[1]);
    if (s.js) {
      try {
        const v = await win.webContents.executeJavaScript(`(async () => { ${s.js} })()`);
        if (v !== undefined) log.push(`${s.js.slice(0, 60)} => ${JSON.stringify(v)}`);
      } catch (e) {
        log.push(`ERROR in ${s.js.slice(0, 80)}: ${e.message}`);
      }
    }
    await new Promise((r) => setTimeout(r, s.wait ?? 400));
    if (s.shot) fs.writeFileSync(path.join(out, `${s.shot}.png`), (await win.webContents.capturePage()).toPNG());
  }
  fs.writeFileSync(path.join(out, 'log.txt'), [...log, '--- console errors ---', ...errors].join('\n'));
  app.exit(0);
});
