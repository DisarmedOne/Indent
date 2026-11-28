// Errors meant for the learner. The English template travels with its values, so the window can translate it.
const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);

class IndentError extends Error {
  constructor(code, tkey, vars) {
    super(fill(tkey, vars));
    this.code = code;
    this.tkey = tkey;
    this.vars = vars;
  }
}

function friendly(e) {
  if (e instanceof IndentError) return { code: e.code, message: e.message, tkey: e.tkey, vars: e.vars };
  console.error(e);
  return { code: 'UNKNOWN', message: 'Something went wrong: {detail}'.replace('{detail}', e?.message ?? String(e)), tkey: 'Something went wrong: {detail}', vars: { detail: e?.message ?? String(e) } };
}

module.exports = { IndentError, friendly };
