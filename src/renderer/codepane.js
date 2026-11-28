// An editor with its run controls: input and output for programs, or a live preview for web pages.
import { h, iconEl, api, toast, sound, later } from './ui.js';
import { t } from './i18n.js';
import { createEditor } from './vendor/editor.js';

// ---------- web preview ----------
// One sandboxed frame per pane. Pages are sent in by message, and checks come back the same way.
function webPreview() {
  const frame = h('iframe.preview', { sandbox: 'allow-scripts', src: 'preview.html', 'aria-label': t('Preview of your page') });
  let ready = false;
  let queued = null;
  let seq = 0;
  const waiting = new Map();
  const onMessage = (e) => {
    if (e.source !== frame.contentWindow) return;
    if (e.data?.ready) {
      ready = true;
      if (queued) frame.contentWindow.postMessage(queued, '*');
      queued = null;
      return;
    }
    waiting.get(e.data?.id)?.(e.data.results);
    waiting.delete(e.data?.id);
  };
  window.addEventListener('message', onMessage);
  const send = (msg) => (ready ? frame.contentWindow.postMessage(msg, '*') : (queued = msg));
  return {
    el: frame,
    show: (source) => send({ id: 0, source, checks: [] }),
    check: (source, checks) =>
      new Promise((resolve) => {
        const id = ++seq;
        waiting.set(id, resolve);
        send({ id, source, checks });
        setTimeout(() => waiting.has(id) && (waiting.delete(id), resolve(checks.map((c) => ({ ok: false, message: c.message })))), 4000);
      }),
    destroy: () => window.removeEventListener('message', onMessage),
  };
}

// Joins the page and the learner's CSS when the exercise is about styling a given page.
export const webSource = (code, html) => (html != null ? `<style>\n${code}\n</style>\n${html}` : code);

// options: { course, file, doc, stdin, html (for CSS exercises), onChange, onRun(result), wrap, compact }
export function codePane(S, options) {
  const { course } = options;
  const isWeb = course === 'web';
  const editorLang = isWeb ? (options.html != null ? 'css' : 'html') : { python: 'python', javascript: 'javascript', csharp: 'csharp', cpp: 'cpp' }[course];
  const runLang = isWeb ? null : editorLang;
  const missing = (course === 'cpp' && !S.toolchains?.cpp) || (course === 'csharp' && !S.toolchains?.csharp);

  const host = h('div.editor-host');
  const output = h('pre.console', { 'aria-live': 'polite', tabindex: '0' });
  const status = h('span.console-status', {}, '');
  const input = h('textarea.stdin', { spellcheck: 'false', placeholder: t('Input: one line for each time your program reads'), 'aria-label': t('Program input') });
  input.value = options.stdin ?? '';
  let preview = null;
  let running = false;

  const runBtn = h('button.btn.sm.run', { type: 'button', onclick: () => run(), title: t('Run (Ctrl+Enter)') }, iconEl('play'), isWeb ? t('Refresh') : t('Run'));

  const refreshPreview = later(() => preview?.show(webSource(editor.value, options.html)), 350);
  const editor = createEditor(host, {
    lang: editorLang,
    doc: options.doc ?? '',
    wrap: S.settings.wrap,
    onChange: (v) => {
      editor?.mark(null);
      options.onChange?.(v);
      if (isWeb) refreshPreview();
    },
    onRun: () => run(),
  });

  function print(result) {
    output.replaceChildren();
    output.classList.remove('err');
    if (result.stdout) output.append(h('span', {}, result.stdout));
    if (result.cut) output.append(h('span.note', {}, `\n${t('Output was cut off here.')}`));
    if (result.error) {
      output.append(h('span.error', {}, (result.stdout ? '\n' : '') + result.error.message));
      if (result.help) output.append(h('span.help', {}, h('b', {}, result.help.title), '\n', result.help.text));
      editor.mark(result.error.line ?? null);
    } else if (!result.stdout) output.append(h('span.note', {}, t('The program finished without printing anything.')));
    const ms = (result.ms ?? 0) + (result.compileMs ?? 0);
    status.textContent = result.error ? (result.error.kind === 'compile' ? t('Did not compile') : t('Stopped with an error')) : ms ? t('Finished in {ms} ms', { ms }) : t('Finished');
    status.className = `console-status ${result.error ? 'bad' : 'good'}`;
  }

  async function run() {
    if (isWeb) {
      preview.show(webSource(editor.value, options.html));
      return null;
    }
    if (missing) return toast(t('The {lang} compiler is not available on this computer.', { lang: course === 'cpp' ? 'C++' : 'C#' }));
    if (running) return null;
    running = true;
    sound.run();
    runBtn.disabled = true;
    status.textContent = runLang === 'csharp' || runLang === 'cpp' ? t('Compiling…') : t('Running…');
    status.className = 'console-status busy';
    try {
      const result = await api(window.indent.run(runLang, editor.value, input.value));
      print(result);
      options.onRun?.(result);
      return result;
    } catch (e) {
      toast(e.message);
      return null;
    } finally {
      running = false;
      runBtn.disabled = false;
    }
  }

  const fileTab = h('span.filetab', {}, iconEl('file'), options.file ?? 'main');
  const toolbar = h('div.pane-bar', {}, fileTab, h('span.grow'), ...(options.tools ?? []), runBtn);

  let lower;
  if (isWeb) {
    preview = webPreview();
    lower = h('div.pane-preview', {}, h('div.pane-label', {}, h('span.label', {}, t('Preview'))), preview.el);
    preview.show(webSource(options.doc ?? '', options.html));
  } else {
    lower = h(
      'div.pane-io',
      {},
      options.noInput ? null : h('div.io-in', {}, h('div.pane-label', {}, h('span.label', {}, t('Input'))), input),
      h('div.io-out', {}, h('div.pane-label', {}, h('span.label', {}, t('Output')), status), output),
    );
  }

  const el = h(`div.codepane${isWeb ? '.web' : ''}${options.compact ? '.compact' : ''}`, {}, toolbar, host, lower);
  el.editor = editor; // lets the screenshot script in dev/ type into it
  if (runLang) window.indent.warm(runLang);
  if (missing) output.append(h('span.error', {}, t('The {lang} compiler is missing, so programs cannot run. Reinstall Indent to fix this.', { lang: course === 'cpp' ? 'C++' : 'C#' })));

  return {
    el,
    editor,
    run,
    print,
    get value() {
      return editor.value;
    },
    set value(v) {
      editor.set(v);
    },
    get stdin() {
      return input.value;
    },
    set stdin(v) {
      input.value = v;
    },
    check: (checks) => preview.check(webSource(editor.value, options.html), checks),
    destroy() {
      preview?.destroy();
      editor.destroy();
    },
  };
}
