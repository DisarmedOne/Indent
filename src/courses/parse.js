// Reads a course written in Indent's plain-text lesson format (see schema.md and any *.course file).
// Line based: markers start units, lessons and steps; fenced blocks hold code; short directives hold the rest.
// Fenced blocks with these names hold a step's parts. Any other fence (```python, ```css, or in a read step,
// any fence at all) is an example that stays in the text.
const BLOCKS = new Set(['starter', 'solution', 'test', 'check', 'code', 'lines', 'out', 'in', 'html']);

function parse(text, file = 'course') {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const course = { units: [], placement: [] };
  let unit = null;
  let lesson = null;
  let step = null;
  let inPlacement = false;
  const fail = (n, msg) => {
    throw new Error(`${file}:${n + 1}: ${msg}`);
  };
  const flush = () => {
    if (!step) return;
    step.text = step.text.join('\n').replace(/^\n+|\n+$/g, '');
    const s = finish(step, (m) => fail(step.at, m));
    if (inPlacement) course.placement.push(s);
    else lesson.steps.push(s);
    step = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if ((m = line.match(/^course (\S+) \| (.+?) \| (\S+)$/))) {
      Object.assign(course, { id: m[1], name: m[2], file: m[3] });
    } else if ((m = line.match(/^about: (.+)$/)) && !step) {
      course.about = m[1];
    } else if ((m = line.match(/^=== placement$/))) {
      flush();
      inPlacement = true;
      lesson = null;
    } else if ((m = line.match(/^=== unit (\S+) \| (.+)$/))) {
      flush();
      inPlacement = false;
      unit = { id: m[1], title: m[2], summary: '', lessons: [] };
      course.units.push(unit);
      lesson = null;
    } else if ((m = line.match(/^--- lesson (\S+) \| (.+?) \| (\d+) \| (.+)$/))) {
      flush();
      if (!unit) fail(i, 'lesson outside a unit');
      lesson = { id: m[1], title: m[2], minutes: Number(m[3]), concepts: m[4].trim().split(/\s+/), steps: [], cards: [] };
      unit.lessons.push(lesson);
    } else if ((m = line.match(/^>>> (\w+)(?: \| (.+))?$/))) {
      flush();
      if (!lesson && !inPlacement) fail(i, 'step outside a lesson');
      step = { kind: m[1], title: m[2] ?? null, text: [], blocks: {}, options: [], hints: [], require: [], forbid: [], answers: [], tests: [], checks: [], at: i };
    } else if ((m = line.match(/^```(\w+)((?: \w+)*)\s*$/)) && step && step.kind !== 'read' && BLOCKS.has(m[1])) {
      const body = [];
      let j = i + 1;
      while (j < lines.length && lines[j] !== '```') body.push(lines[j++]);
      if (j >= lines.length) fail(i, 'code block is never closed');
      if (!step) fail(i, 'code block outside a step');
      const flags = m[2].trim().split(/\s+/).filter(Boolean);
      const content = body.join('\n');
      if (m[1] === 'test') step.tests.push(testBlock(content, flags, () => fail(i, 'a test needs "out:"')));
      else if (m[1] === 'check') for (const c of body.filter((l) => l.trim())) step.checks.push(checkLine(c, () => fail(i, `bad check: ${c}`)));
      else step.blocks[m[1]] = content;
      i = j;
    } else if (step && (m = line.match(/^([*-]) (.*)$/)) && ['predict'].includes(step.kind)) {
      if (m[1] === '*') step.answer = step.options.length;
      step.options.push(m[2].replace(/\\n/g, '\n'));
    } else if (step && (m = line.match(/^\? (.*)$/))) {
      step.why = m[1];
    } else if (step && (m = line.match(/^hint: (.*)$/))) {
      step.hints.push(m[1]);
    } else if (step && (m = line.match(/^(require|forbid): (.+?) :: (.+)$/))) {
      step[m[1]].push({ pattern: m[2], message: m[3] });
    } else if (step && (m = line.match(/^answer: (.*)$/))) {
      step.answers.push(m[1].split(' | '));
    } else if ((m = line.match(/^card: (.+?) :: (.+)$/))) {
      if (!lesson) fail(i, 'card outside a lesson');
      lesson.cards.push({ front: m[1], back: m[2].replace(/\\n/g, '\n') });
    } else if ((m = line.match(/^unit: (\S+)$/)) && inPlacement && step) {
      step.unit = m[1];
    } else if (step) {
      step.text.push(line);
    } else if (unit && !lesson && line.trim()) {
      unit.summary = (unit.summary ? unit.summary + ' ' : '') + line.trim();
    } else if (line.trim() && !line.startsWith('#')) {
      fail(i, `unexpected line: ${line}`);
    }
  }
  flush();
  if (!course.id) throw new Error(`${file}: missing "course" line`);
  return course;
}

function testBlock(content, flags, bad) {
  const at = content.search(/^out:$/m);
  if (at < 0) bad();
  const head = content.slice(0, at);
  const stdin = head.replace(/^in:\n?/, '');
  const out = content.slice(at + 5).replace(/^\n/, '');
  const test = { stdin: head.startsWith('in:') ? stdin : '' };
  if (flags.includes('contains')) test.contains = out.split('\n').filter((l) => l.trim());
  else if (flags.includes('pattern')) test.pattern = out.trim();
  else test.out = out;
  if (flags.includes('hidden')) test.hidden = true;
  return test;
}

// "selector :: kind=value :: message", for example "h1 :: text=My page :: Give the page a heading".
function checkLine(line, bad) {
  const [selector, rule, message] = line.split(' :: ');
  if (!selector || !rule || !message) bad();
  const eq = rule.indexOf('=');
  const kind = eq < 0 ? rule : rule.slice(0, eq);
  const value = eq < 0 ? null : rule.slice(eq + 1);
  const check = { selector: selector.trim(), message: message.trim() };
  if (kind === 'exists') check.exists = true;
  else if (kind === 'missing') check.exists = false;
  else if (kind === 'count') check.count = Number(value);
  else if (kind === 'mincount') check.min = Number(value);
  else if (kind === 'text') check.text = value;
  else if (kind === 'contains') check.contains = value;
  else if (kind.startsWith('attr:')) check.attr = { name: kind.slice(5), value };
  else if (kind.startsWith('style:')) check.style = { name: kind.slice(6), value };
  else bad();
  return check;
}

function finish(s, fail) {
  const base = { kind: s.kind };
  if (s.title) base.title = s.title;
  switch (s.kind) {
    case 'read':
      return { ...base, body: s.text };
    case 'predict':
      if (!s.blocks.code) fail('predict needs a ```code block');
      if (s.answer == null || s.options.length < 2) fail('predict needs options with one "*" answer');
      return { ...base, question: s.text || 'What does this print?', code: s.blocks.code, options: s.options, answer: s.answer, why: s.why ?? '', ...(s.unit && { unit: s.unit }), ...(s.blocks.in != null && { stdin: s.blocks.in }) };
    case 'code':
    case 'fix': {
      if (s.blocks.starter == null || s.blocks.solution == null) fail(`${s.kind} needs starter and solution blocks`);
      if (!s.tests.length && !s.checks.length) fail(`${s.kind} needs at least one test or check`);
      const step = { ...base, task: s.text, starter: s.blocks.starter, solution: s.blocks.solution, hints: s.hints };
      if (s.tests.length) step.tests = s.tests;
      if (s.checks.length) step.checks = s.checks;
      if (s.blocks.html != null) step.html = s.blocks.html; // the page a CSS exercise styles
      if (s.require.length) step.require = s.require;
      if (s.forbid.length) step.forbid = s.forbid;
      return step;
    }
    case 'order':
      if (!s.blocks.lines) fail('order needs a ```lines block');
      return { ...base, task: s.text, lines: s.blocks.lines.split('\n'), ...(s.blocks.out != null && { out: s.blocks.out }), ...(s.blocks.in != null && { stdin: s.blocks.in }) };
    case 'blank': {
      if (!s.blocks.code) fail('blank needs a ```code block');
      const holes = (s.blocks.code.match(/___/g) || []).length;
      if (!holes || holes !== s.answers.length) fail(`blank has ${holes} gaps but ${s.answers.length} answer lines`);
      return { ...base, task: s.text, code: s.blocks.code, answers: s.answers, ...(s.blocks.out != null && { out: s.blocks.out }) };
    }
    default:
      fail(`unknown step kind "${s.kind}"`);
  }
}

module.exports = { parse };
