// Runs inside the sandboxed preview frame. The window sends a page; this shows it and answers the lesson's checks.
let styles = [];

function show(source) {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  for (const s of styles) s.remove();
  styles = [];
  // Styles from the page, both in <head> and in <body>, apply to the page.
  for (const s of doc.querySelectorAll('style')) {
    const el = document.createElement('style');
    el.textContent = s.textContent;
    document.head.append(el);
    styles.push(el);
    s.remove();
  }
  for (const n of doc.querySelectorAll('script')) n.remove();
  document.title = doc.title;
  document.body.replaceChildren(...[...doc.body.childNodes].map((n) => document.importNode(n, true)));
  for (const [k, v] of [...doc.body.attributes].map((a) => [a.name, a.value])) document.body.setAttribute(k, v);
}

function check(c) {
  let found;
  try {
    found = [...document.querySelectorAll(c.selector)];
  } catch {
    return false;
  }
  if (c.exists === true) return found.length > 0;
  if (c.exists === false) return found.length === 0;
  if (c.count != null) return found.length === c.count;
  if (c.min != null) return found.length >= c.min;
  if (!found.length) return false;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  if (c.text != null) return found.some((el) => norm(el.textContent) === c.text);
  if (c.contains != null) return found.some((el) => norm(el.textContent).includes(c.contains));
  if (c.attr) return found.some((el) => el.getAttribute(c.attr.name) === c.attr.value);
  if (c.style) return found.every((el) => getComputedStyle(el).getPropertyValue(c.style.name).replace(/"/g, '').trim() === c.style.value);
  return false;
}

addEventListener('message', (e) => {
  if (e.source !== parent || typeof e.data?.source !== 'string') return;
  const { id, source, checks } = e.data ?? {};
  show(String(source ?? ''));
  const results = (checks ?? []).map((c) => ({ ok: check(c), message: c.message }));
  parent.postMessage({ id, results }, '*');
});
parent.postMessage({ ready: true }, '*');
