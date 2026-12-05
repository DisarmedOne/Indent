// console.log's formatting for values that are not strings: the same layout Node prints (util.inspect), for the
// shapes a lesson uses. Short values sit on one line; anything past 72 characters breaks one item per line.
const quote = (s) => {
  const q = !s.includes("'") ? "'" : !s.includes('"') ? '"' : !s.includes('`') ? '`' : "'";
  return q + s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t').split(q).join('\\' + q) + q;
};
const key = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k));

// Containers nested inside v, itself included: Node keeps a value on one line only while this is 3 or fewer.
const height = (v, seen = []) => {
  if (v === null || typeof v !== 'object' || v instanceof Date || v instanceof RegExp || v instanceof Error || seen.includes(v)) return 0;
  const kids = v instanceof Map ? [...v.keys(), ...v.values()] : v instanceof Set ? [...v] : Object.values(v);
  if (!kids.length) return 0;
  return 1 + Math.max(0, ...kids.map((k) => height(k, [...seen, v])));
};

export function inspect(v, depth = 0, seen = []) {
  switch (typeof v) {
    case 'string': return depth ? quote(v) : v;
    case 'bigint': return `${v}n`;
    case 'symbol': return v.toString();
    case 'function': return v.name ? `[Function: ${v.name}]` : '[Function (anonymous)]';
    case 'undefined': return 'undefined';
    case 'number': return Object.is(v, -0) ? '-0' : String(v);
    case 'boolean': return String(v);
  }
  if (v === null) return 'null';
  if (seen.includes(v)) return '[Circular *1]';
  if (v instanceof Error) return v.stack?.split('\n').filter((l) => !/^\s+at /.test(l)).join('\n') || String(v);
  if (v instanceof Date) return v.toISOString();
  if (v instanceof RegExp) return String(v);
  const kind = Array.isArray(v) ? 'array' : v instanceof Map ? 'map' : v instanceof Set ? 'set' : 'object';
  if (depth > 4) return kind === 'array' ? '[Array]' : '[Object]';
  const next = [...seen, v];
  const sub = (x) => inspect(x, depth + 1, next).split('\n').join('\n  ');
  let items;
  let open = '{';
  let close = '}';
  let prefix = '';
  if (kind === 'array') {
    open = '[';
    close = ']';
    items = [];
    let holes = 0;
    const empty = (n) => `<${n} empty item${n > 1 ? 's' : ''}>`;
    for (let i = 0; i < v.length; i++) {
      if (!(i in v)) { holes++; continue; }
      if (holes) { items.push(empty(holes)); holes = 0; }
      items.push(sub(v[i]));
    }
    if (holes) items.push(empty(holes));
    if (items.length > 100) items = [...items.slice(0, 100), `... ${items.length - 100} more item${items.length - 100 > 1 ? 's' : ''}`];
    for (const k of Object.keys(v).filter((k) => !/^\d+$/.test(k))) items.push(`${key(k)}: ${sub(v[k])}`);
  } else if (kind === 'map') {
    prefix = `Map(${v.size}) `;
    items = [...v].map(([k, x]) => `${sub(k)} => ${sub(x)}`);
  } else if (kind === 'set') {
    prefix = `Set(${v.size}) `;
    items = [...v].map((x) => sub(x));
  } else {
    const ctor = Object.getPrototypeOf(v)?.constructor?.name;
    if (Object.getPrototypeOf(v) === null) prefix = '[Object: null prototype] ';
    else if (ctor && ctor !== 'Object') prefix = `${ctor} `;
    items = Reflect.ownKeys(v).filter((k) => Object.prototype.propertyIsEnumerable.call(v, k)).map((k) => `${typeof k === 'symbol' ? `[${k.toString()}]` : key(k)}: ${sub(v[k])}`);
  }
  if (!items.length) return `${prefix}${open}${close}`;
  const one = `${prefix}${open} ${items.join(', ')} ${close}`;
  const total = items.reduce((n, s) => n + s.length + 2, prefix.length + 2);
  if (total + items.length <= 72 && height(v) <= 3 && !items.some((s) => s.includes('\n'))) return one;
  return `${prefix}${open}\n  ${items.join(',\n  ')}\n${close}`;
}
