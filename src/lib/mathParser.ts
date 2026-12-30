/**
 * Safe recursive-descent math expression parser for f(x).
 * Never uses eval() or new Function().
 */

export interface CompiledMathExpr {
  normalized: string;
  evaluate: (x: number) => number;
  error?: string;
}

type TokenType = 'num' | 'ident' | 'op' | 'lparen' | 'rparen' | 'pipe' | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

const FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'abs',
  'sqrt',
  'ln',
  'log',
  'exp',
  'floor',
  'ceil',
]);

function preprocessExpression(raw: string): string {
  let s = (raw || '').trim();
  // Strip optional "f(x) =" or "y =" prefix
  s = s.replace(/^\s*(?:f\s*\(\s*x\s*\)|y)\s*=\s*/i, '');
  // Replace common Unicode math symbols
  s = s
    .replace(/−|–/g, '-')
    .replace(/×|·/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\s+/g, '');

  // Convert simple LaTeX fragments if coming from lab.equationLatex
  s = s.replace(/\\left|\\right/g, '');
  s = s.replace(/\\sin/g, 'sin').replace(/\\cos/g, 'cos').replace(/\\tan/g, 'tan');
  s = s.replace(/\\ln/g, 'ln').replace(/\\log/g, 'log').replace(/\\exp/g, 'exp');
  s = s.replace(/\\pi/g, 'pi').replace(/\\cdot/g, '*').replace(/\\times/g, '*');
  // Simple \frac{a}{b} -> ((a)/(b))
  for (let i = 0; i < 4; i++) {
    const next = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '(($1)/($2))');
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, 'sqrt($1)');

  // Convert simple |expr| to abs(expr)
  while (/\|[^|]+\|/.test(s)) {
    s = s.replace(/\|([^|]+)\|/g, 'abs($1)');
  }

  return s;
}

function tokenize(expr: string): {tokens: Token[]; error?: string} {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount++;
        numStr += expr[i++];
      }
      if (dotCount > 1 || numStr === '.') {
        return {tokens: [], error: `Invalid number "${numStr}"`};
      }
      tokens.push({type: 'num', value: numStr});
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z]/.test(expr[i])) {
        id += expr[i++];
      }
      const lower = id.toLowerCase();
      if (FUNCTIONS.has(lower) || lower === 'pi' || lower === 'x' || lower === 'e') {
        tokens.push({type: 'ident', value: lower});
      } else {
        // Split implicit single-letter sequences like "xsin" or "ex"
        let pos = 0;
        while (pos < lower.length) {
          let matchedFunc = '';
          for (const fn of FUNCTIONS) {
            if (lower.startsWith(fn, pos)) {
              matchedFunc = fn;
              break;
            }
          }
          if (matchedFunc) {
            tokens.push({type: 'ident', value: matchedFunc});
            pos += matchedFunc.length;
          } else if (lower.startsWith('pi', pos)) {
            tokens.push({type: 'ident', value: 'pi'});
            pos += 2;
          } else if (lower[pos] === 'x' || lower[pos] === 'e') {
            tokens.push({type: 'ident', value: lower[pos]});
            pos += 1;
          } else {
            return {tokens: [], error: `Unknown symbol "${id}"`};
          }
        }
      }
      continue;
    }

    if ('+-*/^'.includes(ch)) {
      tokens.push({type: 'op', value: ch});
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({type: 'lparen', value: '('});
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({type: 'rparen', value: ')'});
      i++;
      continue;
    }

    return {tokens: [], error: `Unsupported character "${ch}"`};
  }

  // Insert implicit '*' tokens where needed (e.g., 2x, x(x+1), )(, 2sin(x))
  const expanded: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx];
    const prev = expanded[expanded.length - 1];

    if (prev) {
      const prevEndsValue =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !FUNCTIONS.has(prev.value));
      const currStartsValue =
        curr.type === 'num' || curr.type === 'lparen' || curr.type === 'ident';
      if (prevEndsValue && currStartsValue) {
        expanded.push({type: 'op', value: '*'});
      }
    }
    expanded.push(curr);
  }

  expanded.push({type: 'eof', value: ''});
  return {tokens: expanded};
}

type AstNode =
  | {kind: 'num'; val: number}
  | {kind: 'var'}
  | {kind: 'const'; val: number}
  | {kind: 'neg'; arg: AstNode}
  | {kind: 'bin'; op: string; left: AstNode; right: AstNode}
  | {kind: 'call'; fn: string; arg: AstNode};

function parseAst(tokens: Token[]): {node?: AstNode; error?: string} {
  let pos = 0;
  const peek = () => tokens[pos] || {type: 'eof', value: ''};
  const consume = () => tokens[pos++];

  const parseExpression = (): AstNode => {
    let left = parseTerm();
    while (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = {kind: 'bin', op, left, right};
    }
    return left;
  };

  const parseTerm = (): AstNode => {
    let left = parsePower();
    while (peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parsePower();
      left = {kind: 'bin', op, left, right};
    }
    return left;
  };

  const parsePower = (): AstNode => {
    const base = parseUnary();
    if (peek().type === 'op' && peek().value === '^') {
      consume();
      const exp = parsePower(); // right-associative
      return {kind: 'bin', op: '^', left: base, right: exp};
    }
    return base;
  };

  const parseUnary = (): AstNode => {
    if (peek().type === 'op' && peek().value === '+') {
      consume();
      return parseUnary();
    }
    if (peek().type === 'op' && peek().value === '-') {
      consume();
      return {kind: 'neg', arg: parseUnary()};
    }
    return parsePrimary();
  };

  const parsePrimary = (): AstNode => {
    const tok = peek();
    if (tok.type === 'num') {
      consume();
      return {kind: 'num', val: Number(tok.value)};
    }
    if (tok.type === 'ident') {
      consume();
      if (tok.value === 'x') return {kind: 'var'};
      if (tok.value === 'pi') return {kind: 'const', val: Math.PI};
      if (tok.value === 'e') return {kind: 'const', val: Math.E};
      if (FUNCTIONS.has(tok.value)) {
        if (peek().type !== 'lparen') {
          throw new Error(`Expected "(" after ${tok.value}`);
        }
        consume();
        const arg = parseExpression();
        if (peek().type !== 'rparen') {
          throw new Error(`Missing closing ")" for ${tok.value}(...)`);
        }
        consume();
        return {kind: 'call', fn: tok.value, arg};
      }
    }
    if (tok.type === 'lparen') {
      consume();
      const expr = parseExpression();
      if (peek().type !== 'rparen') {
        throw new Error('Missing closing ")"');
      }
      consume();
      return expr;
    }
    throw new Error('Unexpected end of expression');
  };

  try {
    const node = parseExpression();
    if (peek().type !== 'eof') {
      return {error: `Unexpected token "${peek().value}"`};
    }
    return {node};
  } catch (err) {
    return {error: err instanceof Error ? err.message : 'Invalid equation syntax'};
  }
}

function evalAst(node: AstNode, x: number): number {
  switch (node.kind) {
    case 'num':
    case 'const':
      return node.val;
    case 'var':
      return x;
    case 'neg':
      return -evalAst(node.arg, x);
    case 'bin': {
      const l = evalAst(node.left, x);
      const r = evalAst(node.right, x);
      if (node.op === '+') return l + r;
      if (node.op === '-') return l - r;
      if (node.op === '*') return l * r;
      if (node.op === '/') {
        if (Math.abs(r) < 1e-12) return Number.NaN;
        return l / r;
      }
      if (node.op === '^') return Math.pow(l, r);
      return Number.NaN;
    }
    case 'call': {
      const a = evalAst(node.arg, x);
      if (!Number.isFinite(a)) return Number.NaN;
      switch (node.fn) {
        case 'sin':
          return Math.sin(a);
        case 'cos':
          return Math.cos(a);
        case 'tan':
          return Math.abs(Math.cos(a)) < 1e-10 ? Number.NaN : Math.tan(a);
        case 'abs':
          return Math.abs(a);
        case 'sqrt':
          return a < 0 ? Number.NaN : Math.sqrt(a);
        case 'ln':
          return a <= 0 ? Number.NaN : Math.log(a);
        case 'log':
          return a <= 0 ? Number.NaN : Math.log10(a);
        case 'exp':
          return Math.exp(a);
        case 'floor':
          return Math.floor(a);
        case 'ceil':
          return Math.ceil(a);
        default:
          return Number.NaN;
      }
    }
  }
}

export function compileMathExpression(raw: string): CompiledMathExpr {
  const normalized = preprocessExpression(raw);
  if (!normalized) {
    return {
      normalized: '',
      evaluate: () => Number.NaN,
      error: 'Enter an equation in terms of x',
    };
  }

  const tok = tokenize(normalized);
  if (tok.error) {
    return {normalized, evaluate: () => Number.NaN, error: tok.error};
  }

  const parsed = parseAst(tok.tokens);
  if (parsed.error || !parsed.node) {
    return {normalized, evaluate: () => Number.NaN, error: parsed.error || 'Invalid equation'};
  }

  const ast = parsed.node;
  return {
    normalized,
    evaluate: (x: number) => {
      const y = evalAst(ast, x);
      return Number.isFinite(y) ? y : Number.NaN;
    },
  };
}

/**
 * Estimates one-sided limits around `a` numerically using shrinking offsets.
 */
export function analyzeLimitAtPoint(
  evaluate: (x: number) => number,
  a: number,
): {
  leftLimit: number | null;
  rightLimit: number | null;
  twoSidedLimit: number | null;
  fAtA: number | null;
  isDefined: boolean;
  limitExists: boolean;
  isContinuous: boolean;
} {
  const sampleSide = (dir: -1 | 1): number | null => {
    const offsets = [1e-3, 1e-4, 1e-5, 1e-6];
    const vals: number[] = [];
    for (const h of offsets) {
      const y = evaluate(a + dir * h);
      if (!Number.isFinite(y) || Math.abs(y) > 1e5) return null;
      vals.push(y);
    }
    const last = vals[vals.length - 1];
    const prev = vals[vals.length - 2];
    if (Math.abs(last - prev) > 0.08 * Math.max(1, Math.abs(last))) {
      return null;
    }
    return last;
  };

  const leftLimit = sampleSide(-1);
  const rightLimit = sampleSide(1);

  const rawFA = evaluate(a);
  const fAtA = Number.isFinite(rawFA) && Math.abs(rawFA) <= 1e5 ? rawFA : null;
  const isDefined = fAtA !== null;

  const limitExists =
    leftLimit !== null &&
    rightLimit !== null &&
    Math.abs(leftLimit - rightLimit) <= 0.01 * Math.max(1, Math.abs(leftLimit));

  const twoSidedLimit = limitExists && leftLimit !== null && rightLimit !== null
    ? (leftLimit + rightLimit) / 2
    : null;

  const isContinuous =
    isDefined &&
    limitExists &&
    fAtA !== null &&
    twoSidedLimit !== null &&
    Math.abs(fAtA - twoSidedLimit) <= 0.015 * Math.max(1, Math.abs(fAtA));

  return {
    leftLimit,
    rightLimit,
    twoSidedLimit,
    fAtA,
    isDefined,
    limitExists,
    isContinuous,
  };
}

export interface DerivativeAnalysis {
  fAtA: number | null;
  fAtAPlusH: number | null;
  mTan: number | null;
  mSec: number | null;
  slopeDiff: number | null;
  isDifferentiable: boolean;
}

export function analyzeDerivativeAtPoint(
  evaluate: (x: number) => number,
  a: number,
  h: number,
): DerivativeAnalysis {
  const safeH = Math.abs(h) < 1e-4 ? (h < 0 ? -1e-4 : 1e-4) : h;
  const fA = evaluate(a);
  const fAH = evaluate(a + safeH);
  const fAtA = Number.isFinite(fA) && Math.abs(fA) <= 1e6 ? fA : null;
  const fAtAPlusH = Number.isFinite(fAH) && Math.abs(fAH) <= 1e6 ? fAH : null;

  const eps = 1e-5;
  const leftVal = evaluate(a - eps);
  const rightVal = evaluate(a + eps);
  let mTan: number | null = null;
  let isDifferentiable = false;

  if (fAtA !== null && Number.isFinite(leftVal) && Number.isFinite(rightVal)) {
    const leftSlope = (fAtA - leftVal) / eps;
    const rightSlope = (rightVal - fAtA) / eps;
    if (
      Number.isFinite(leftSlope) &&
      Number.isFinite(rightSlope) &&
      Math.abs(leftSlope) < 1e5 &&
      Math.abs(rightSlope) < 1e5 &&
      Math.abs(leftSlope - rightSlope) <= 0.1 * Math.max(1, Math.abs(leftSlope))
    ) {
      mTan = (rightVal - leftVal) / (2 * eps);
      isDifferentiable = true;
    }
  }

  let mSec: number | null = null;
  if (fAtA !== null && fAtAPlusH !== null) {
    const s = (fAtAPlusH - fAtA) / safeH;
    if (Number.isFinite(s) && Math.abs(s) < 1e6) {
      mSec = s;
    }
  }

  const slopeDiff =
    mTan !== null && mSec !== null ? Math.abs(mSec - mTan) : null;

  return {fAtA, fAtAPlusH, mTan, mSec, slopeDiff, isDifferentiable};
}

export function findRootsInRange(
  evaluate: (x: number) => number,
  xMin: number,
  xMax: number,
  steps = 240,
): number[] {
  const roots: number[] = [];
  const dx = (xMax - xMin) / steps;
  let prevX = xMin;
  let prevY = evaluate(prevX);

  for (let i = 1; i <= steps; i++) {
    const currX = xMin + i * dx;
    const currY = evaluate(currX);

    if (Number.isFinite(prevY) && Number.isFinite(currY)) {
      if (Math.abs(currY) < 1e-4) {
        roots.push(currX);
      } else if (prevY * currY < 0 && Math.abs(currY - prevY) < 50) {
        // Bisection refinement
        let lo = prevX;
        let hi = currX;
        let fLo = prevY;
        for (let iter = 0; iter < 18; iter++) {
          const mid = (lo + hi) / 2;
          const fMid = evaluate(mid);
          if (!Number.isFinite(fMid)) break;
          if (fLo * fMid <= 0) {
            hi = mid;
          } else {
            lo = mid;
            fLo = fMid;
          }
        }
        const root = (lo + hi) / 2;
        if (Math.abs(evaluate(root)) < 0.05) {
          roots.push(root);
        }
      }
    }
    prevX = currX;
    prevY = currY;
  }

  // Dedupe nearby roots
  const unique: number[] = [];
  for (const r of roots) {
    if (!unique.some((u) => Math.abs(u - r) < 0.08)) {
      unique.push(Number(r.toFixed(3)));
    }
  }
  return unique.slice(0, 6);
}

export function detectFunctionCategory(expr: string): string {
  const s = (expr || '').toLowerCase();
  if (/sin|cos|tan/.test(s)) return 'Trigonometric';
  if (/exp|e\^|\^x/.test(s)) return 'Exponential';
  if (/ln|log/.test(s)) return 'Logarithmic';
  if (/sqrt/.test(s)) return 'Radical';
  if (/abs|\|/.test(s)) return 'Absolute Value';
  if (/\//.test(s) && s.split('/')[1]?.includes('x')) return 'Rational';
  if (/x\^2/.test(s)) return 'Quadratic';
  if (/x\^3|x\^[4-9]/.test(s)) return 'Polynomial';
  if (s.includes('x')) return 'Linear';
  return 'Constant';
}

