// Small DOM, text, icon and sound helpers shared by every view.
import { t, tn, getLang } from './i18n.js';

export function h(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'html') el.innerHTML = v; // only ever used with the static icon strings below
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const svg = (body) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${body}</svg>`;

export const icon = {
  today: svg('<path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5"/><path d="M8 14.5h3v3H8z"/>'),
  courses: svg('<path d="M4 4h4v16H4zM10 4h4v16h-4zM16.5 4.5l3.5 1-4 15-3.5-1"/>'),
  review: svg('<rect x="3" y="7" width="14" height="13"/><path d="M7 4h14v13"/>'),
  playground: svg('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'),
  progress: svg('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  settings: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><rect x="14" y="5" width="4" height="4"/><rect x="8" y="15" width="4" height="4"/>'),
  play: svg('<path d="M7 5l12 7-12 7z"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>'),
  cross: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  flame: svg('<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-3.2 2.3-5 3.5-7.5.6 1.6 1.5 2.5 2.5 3 0-3 1-5.5 3.5-7.5-.3 3 3.5 5.8 3.5 11 0 4-2.5 7-6.5 7z"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  bulb: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
  reset: svg('<path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.6M4 4v4.6h4.6"/>'),
  eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  bolt: svg('<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>'),
  target: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  file: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
  trash: svg('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'),
  stop: svg('<rect x="6" y="6" width="12" height="12"/>'),
};

export function iconEl(name, cls = '') {
  const el = h('span', { html: icon[name] }).firstElementChild;
  if (cls) el.setAttribute('class', cls);
  return el;
}

// Lesson text: paragraphs, `code`, **bold**, - lists and ``` blocks. Built with DOM nodes, never as HTML.
export function prose(text = '', { code } = {}) {
  const box = h('div.prose');
  const blocks = String(text).split(/\n```(\w*)\n([\s\S]*?)\n```/);
  for (let i = 0; i < blocks.length; i++) {
    if (i % 3 === 1) {
      const lang = blocks[i];
      const body = blocks[++i];
      box.append(code ? code(body, lang) : h('pre.codeblock', {}, body));
      continue;
    }
    for (const para of blocks[i].split(/\n{2,}/)) {
      const lines = para.split('\n').filter((l) => l.trim());
      if (!lines.length) continue;
      if (lines.every((l) => /^- /.test(l))) box.append(h('ul', {}, lines.map((l) => h('li', {}, inline(l.slice(2))))));
      else if (lines[0].startsWith('```')) box.append(h('pre.codeblock', {}, lines.filter((l) => !l.startsWith('```')).join('\n')));
      else box.append(h('p', {}, inline(lines.join(' '))));
    }
  }
  return box;
}

export function inline(text) {
  const frag = document.createDocumentFragment();
  for (const part of String(text).split(/(`[^`]+`|\*\*[^*]+\*\*)/g)) {
    if (!part) continue;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) frag.append(h('code', {}, part.slice(1, -1)));
    else if (part.startsWith('**') && part.endsWith('**')) frag.append(h('strong', {}, part.slice(2, -2)));
    else frag.append(part);
  }
  return frag;
}

export function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return t('just now');
  const m = Math.round(s / 60);
  if (m < 60) return tn(m, '{n} min ago|{n} min ago');
  const hr = Math.round(m / 60);
  if (hr < 24) return tn(hr, '{n} hour ago|{n} hours ago');
  const d = Math.round(hr / 24);
  if (d === 1) return t('yesterday');
  if (d < 7) return tn(d, '{n} day ago|{n} days ago');
  return new Date(ts).toLocaleDateString(getLang(), { day: 'numeric', month: 'short' });
}

// The app's own version of confirm(). Resolves true only when the main button is chosen; Esc means no.
export function ask(title, text, { ok = t('OK'), cancel = t('Cancel'), danger = false } = {}) {
  return new Promise((resolve) => {
    const dialog = h(
      'dialog.ask',
      {
        'aria-labelledby': 'ask-title',
        onkeydown: (e) => e.stopPropagation(),
        onclose: () => {
          dialog.remove();
          resolve(dialog.returnValue === 'yes');
        },
      },
      h('h2.h2', { id: 'ask-title' }, title),
      h('p.body', {}, text),
      h(
        'div.row',
        {},
        h('button.btn', { type: 'button', autofocus: !danger, onclick: () => dialog.close('yes') }, ok),
        h('button.btn.ghost', { type: 'button', autofocus: danger, onclick: () => dialog.close('no') }, cancel),
      ),
    );
    document.body.append(dialog);
    dialog.showModal();
  });
}

// Shows every title="..." as the app's own tooltip instead of the Windows one.
export function tooltips() {
  const tip = h('div.tip', { role: 'tooltip' });
  tip.hidden = true;
  let target = null;
  let timer;
  const hide = () => {
    clearTimeout(timer);
    tip.hidden = true;
  };
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest?.('[title], [data-tip]') ?? null;
    if (el?.hasAttribute('title')) {
      const text = el.getAttribute('title');
      el.removeAttribute('title');
      el.dataset.tip = text;
      if (text && !el.textContent.trim() && !el.hasAttribute('aria-label')) el.setAttribute('aria-label', text);
    }
    if (el === target) return;
    hide();
    target = el;
    if (!el?.dataset.tip) return;
    timer = setTimeout(() => {
      if (!el.isConnected) return;
      tip.textContent = el.dataset.tip;
      tip.hidden = false;
      document.body.append(tip);
      const r = el.getBoundingClientRect();
      const below = r.bottom + 8;
      tip.style.left = Math.min(Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = (below + tip.offsetHeight > innerHeight - 8 ? r.top - tip.offsetHeight - 8 : below) + 'px';
    }, 450);
  });
  for (const type of ['mousedown', 'keydown', 'wheel']) document.addEventListener(type, hide, true);
  document.documentElement.addEventListener('mouseleave', hide);
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
}

// Quiet synthesized cues. No audio files to ship.
let ctx;
let soundOn = true;
export function setSound(on) {
  soundOn = on;
}
function tone(freq, start, dur, type = 'sine', gain = 0.06) {
  ctx ??= new AudioContext();
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  const at = ctx.currentTime + start;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}
export const sound = {
  right: () => soundOn && (tone(660, 0, 0.12), tone(990, 0.07, 0.18)),
  wrong: () => soundOn && tone(196, 0, 0.22, 'triangle', 0.07),
  run: () => soundOn && tone(520, 0, 0.05, 'sine', 0.03),
  bonus: () => soundOn && [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.05, 0.16, 'sine', 0.045)),
  done: () => soundOn && [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.32, 'sine', 0.05)),
  flip: () => soundOn && tone(440, 0, 0.06, 'sine', 0.03),
};

// Unwraps { ok, data } from the main process; throws a plain Error with a readable message.
export async function api(promise) {
  const r = await promise;
  if (!r.ok) {
    const e = new Error(r.error.tkey ? t(r.error.tkey, r.error.vars) : r.error.message);
    e.code = r.error.code;
    throw e;
  }
  return r.data;
}

// Debounce helper for saving drafts while typing.
export function later(fn, ms) {
  let timer;
  const run = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  run.flush = (...args) => {
    clearTimeout(timer);
    fn(...args);
  };
  return run;
}

export const shuffle = (list, rand = Math.random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Editor language per course.
export const EDITOR_LANG = { python: 'python', javascript: 'javascript', web: 'html', csharp: 'csharp', cpp: 'cpp' };
export const RUN_LANG = { python: 'python', javascript: 'javascript', csharp: 'csharp', cpp: 'cpp' };
