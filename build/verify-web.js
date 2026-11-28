// Checks every HTML & CSS exercise in the real preview: each solution passes all its checks, each starter does not.
// Run with: npx electron build/verify-web.js
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { byId } = require('../src/courses');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await win.loadFile(path.join(__dirname, '../src/renderer/preview.html'));
  let seq = 0;
  const check = (source, checks, id = ++seq) =>
    win.webContents.executeJavaScript(`new Promise((r) => {
      addEventListener('message', function on(e) { if (e.data && e.data.id === ${id} && e.data.results) { removeEventListener('message', on); r(e.data.results); } });
      postMessage({ id: ${id}, source: ${JSON.stringify(source)}, checks: ${JSON.stringify(checks)} }, '*');
    })`);
  const page = (code, html) => (html != null ? `<style>\n${code}\n</style>\n${html}` : code);
  let failures = 0;
  let count = 0;
  for (const unit of byId.web.units) {
    for (const lesson of unit.lessons) {
      for (const step of lesson.steps.filter((s) => s.checks)) {
        count++;
        const good = await check(page(step.solution, step.html), step.checks);
        const bad = await check(page(step.starter, step.html), step.checks);
        const failed = good.filter((r) => !r.ok).map((r) => r.message);
        if (failed.length) (failures++, console.log(`FAIL ${lesson.id} "${step.title}": solution fails: ${failed.join(' | ')}`));
        if (bad.every((r) => r.ok)) (failures++, console.log(`FAIL ${lesson.id} "${step.title}": the starter already passes`));
      }
    }
  }
  console.log(failures ? `${failures} problem(s) in ${count} web exercises` : `All ${count} web exercises check out.`);
  app.exit(failures ? 1 : 0);
});
