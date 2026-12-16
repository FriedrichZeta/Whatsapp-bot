// A small, safe calculator: parses the expression itself (no eval), so only maths can run.
//   + - * / ^ % ( )   ×  ÷  x  :  as multiply/divide too,  n!  factorial
//   sqrt cbrt sin cos tan asin acos atan log (base 10) ln abs round floor ceil   pi  e
// Trig functions work in degrees, like a pocket calculator.

export class CalcError extends Error {}

const DEG = Math.PI / 180;
const clean = (x) => (Math.abs(x) < 1e-12 ? 0 : x);
const FUNCS = {
  sqrt: (x) => {
    if (x < 0) throw new CalcError("Can't take the square root of a negative number.");
    return Math.sqrt(x);
  },
  cbrt: Math.cbrt,
  sin: (x) => clean(Math.sin(x * DEG)),
  cos: (x) => clean(Math.cos(x * DEG)),
  tan: (x) => {
    if (Math.abs(((x % 180) + 180) % 180 - 90) < 1e-9) throw new CalcError(`tan(${x}) is undefined.`);
    return clean(Math.tan(x * DEG));
  },
  asin: (x) => Math.asin(x) / DEG,
  acos: (x) => Math.acos(x) / DEG,
  atan: (x) => Math.atan(x) / DEG,
  log: (x) => {
    if (x <= 0) throw new CalcError('log only works on numbers above 0.');
    return Math.log10(x);
  },
  ln: (x) => {
    if (x <= 0) throw new CalcError('ln only works on numbers above 0.');
    return Math.log(x);
  },
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
};
const CONSTS = { pi: Math.PI, 'π': Math.PI, e: Math.E };
const OPS = { '+': '+', '-': '-', '−': '-', '*': '*', '×': '*', x: '*', '·': '*', '/': '/', '÷': '/', ':': '/', '^': '^', '%': '%', '!': '!', '(': '(', ')': ')' };

export const MAX_LENGTH = 200;

/** Splits the text into numbers, names and operators. */
export function tokenize(text) {
  const out = [];
  let i = 0;
  const s = text.toLowerCase().replace(/\*\*/g, '^');
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i += 1;
      continue;
    }
    const num = s.slice(i).match(/^(\d+(\.\d+)?|\.\d+)/);
    if (num) {
      out.push({ t: 'num', v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const word = s.slice(i).match(/^[a-zπ]+/);
    if (word) {
      const w = word[0];
      if (w === 'x') out.push({ t: 'op', v: '*' });
      else if (FUNCS[w]) out.push({ t: 'fn', v: w });
      else if (CONSTS[w] !== undefined) out.push({ t: 'num', v: CONSTS[w], c: true });
      else throw new CalcError(`I don't know "${w}".`);
      i += w.length;
      continue;
    }
    if (OPS[c]) {
      out.push({ t: 'op', v: OPS[c] });
      i += 1;
      continue;
    }
    throw new CalcError(`I don't understand "${c}".`);
  }
  return out;
}

function factorial(n) {
  if (n < 0 || !Number.isInteger(n)) throw new CalcError('Factorial (!) only works on whole numbers from 0.');
  if (n > 170) throw new CalcError('That factorial is too big.');
  let r = 1;
  for (let k = 2; k <= n; k += 1) r *= k;
  return r;
}

/** Works out a maths expression. Throws CalcError with a friendly message on bad input. */
export function calculate(text) {
  const src = String(text || '').trim();
  if (!src) throw new CalcError('Type a sum to work out.');
  if (src.length > MAX_LENGTH) throw new CalcError(`That's too long (max ${MAX_LENGTH} characters).`);
  const tokens = tokenize(src);
  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos];
  const isOp = (v) => peek()?.t === 'op' && peek().v === v;
  const eat = (v) => {
    if (!isOp(v)) throw new CalcError(v === ')' ? 'A bracket is missing: `)`.' : `Expected "${v}".`);
    pos += 1;
  };

  function expr() {
    let left = term();
    while (isOp('+') || isOp('-')) {
      const op = tokens[pos++].v;
      const right = term();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }
  function term() {
    let left = unary();
    // 2pi, 3(4+1) and 2sqrt(9) multiply without a sign
    const implicit = () => peek() && (peek().t === 'fn' || peek().c || isOp('('));
    while (isOp('*') || isOp('/') || isOp('%') || implicit()) {
      const op = implicit() ? '*' : tokens[pos++].v;
      const right = unary();
      if (op === '*') left *= right;
      else if (right === 0) throw new CalcError(op === '/' ? "Can't divide by zero." : "Can't take % of zero.");
      else left = op === '/' ? left / right : left % right;
    }
    return left;
  }
  function unary() {
    if (isOp('-')) {
      pos += 1;
      return -unary();
    }
    if (isOp('+')) {
      pos += 1;
      return unary();
    }
    return power();
  }
  function power() {
    const base = postfix();
    if (isOp('^')) {
      pos += 1;
      const exp = unary(); // right-associative: 2^3^2 = 2^9
      const r = base ** exp;
      if (Number.isNaN(r)) throw new CalcError("That power isn't a real number.");
      return r;
    }
    return base;
  }
  function postfix() {
    let v = primary();
    while (isOp('!')) {
      pos += 1;
      v = factorial(v);
    }
    return v;
  }
  function primary() {
    const tok = peek();
    if (!tok) throw new CalcError('The sum ends too early.');
    if (tok.t === 'num') {
      pos += 1;
      return tok.v;
    }
    if (tok.t === 'fn') {
      pos += 1;
      const arg = isOp('(') ? primary() : unary();
      const r = FUNCS[tok.v](arg);
      if (Number.isNaN(r)) throw new CalcError(`${tok.v} can't take that number.`);
      return r;
    }
    if (isOp('(')) {
      depth += 1;
      if (depth > 40) throw new CalcError('Too many brackets.');
      pos += 1;
      const v = expr();
      eat(')');
      depth -= 1;
      return v;
    }
    throw new CalcError(`Unexpected "${tok.v}".`);
  }

  const result = expr();
  if (pos < tokens.length) {
    const t = tokens[pos];
    throw new CalcError(t.v === ')' ? 'There is an extra `)`.' : `Unexpected "${t.v}".`);
  }
  if (!Number.isFinite(result)) throw new CalcError('The answer is too big.');
  return result;
}

/** Shows a result without floating point noise (0.1+0.2 → 0.3). */
export function formatNumber(n) {
  if (Object.is(n, -0)) return '0';
  const r = Number(n.toPrecision(12));
  if (Math.abs(r) >= 1e15 || (r !== 0 && Math.abs(r) < 1e-9)) return r.toExponential(8).replace(/\.?0+e/, 'e');
  return String(r);
}
