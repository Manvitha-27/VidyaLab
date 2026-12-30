import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import type {LabData, ThemeMode} from '../types/app';
import {
  analyzeDerivativeAtPoint,
  analyzeLimitAtPoint,
  compileMathExpression,
  detectFunctionCategory,
  findRootsInRange,
} from '../lib/mathParser';
import {KaTeXFormula} from './MathText';

interface InteractiveLabViewProps {
  lab: LabData;
  theme: ThemeMode;
  onClose: () => void;
  embedded?: boolean;
  backLabel?: string;
}

type MathWorkspaceMode = 'equation' | 'derivatives' | 'limits' | 'coefficients';

const EQUATION_EXAMPLES = [
  {label: '2x+1', expr: '2x+1'},
  {label: 'x^2-2x-3', expr: 'x^2-2x-3'},
  {label: 'x^3-3x', expr: 'x^3-3x'},
  {label: 'sin(x)', expr: 'sin(x)'},
  {label: '|x|', expr: '|x|'},
  {label: 'exp(x)', expr: 'exp(x)'},
];

const DERIVATIVE_EXAMPLES = [
  {label: 'x^2', expr: 'x^2'},
  {label: 'x^3-3x', expr: 'x^3-3x'},
  {label: 'sin(x)', expr: 'sin(x)'},
  {label: 'exp(x)', expr: 'exp(x)'},
  {label: 'sqrt(x)', expr: 'sqrt(x)'},
  {label: '1/x', expr: '1/x'},
];

const LIMIT_EXAMPLES = [
  {label: 'sin(x)/x', expr: 'sin(x)/x'},
  {label: '1/x', expr: '1/x'},
  {label: '(x^2-1)/(x-1)', expr: '(x^2-1)/(x-1)'},
  {label: 'sqrt(x)', expr: 'sqrt(x)'},
  {label: '|x|', expr: '|x|'},
  {label: '1/(x^2+1)', expr: '1/(x^2+1)'},
];

function detectMathMode(lab: LabData): MathWorkspaceMode {
  if (
    lab.mathMode === 'derivatives' ||
    lab.mathMode === 'limits' ||
    lab.mathMode === 'equation' ||
    lab.mathMode === 'coefficients'
  ) {
    return lab.mathMode;
  }
  const haystack = `${lab.title} ${lab.topic} ${lab.summary} ${lab.equationLatex}`.toLowerCase();
  if (
    /\b(derivative|differentiate|differentiation|tangent|secant|dy\/dx|d\/dx|chain rule|power rule|product rule|quotient rule|rate of change)\b/.test(
      haystack,
    ) ||
    /f'\s*\(/.test(haystack)
  ) {
    return 'derivatives';
  }
  if (
    /\b(limit|lim\b|continuity|continuous|discontinu|asymptote|l'?h[oô]pital|epsilon|delta)\b/.test(
      haystack,
    ) ||
    /sin\(x\)\/x|\(x\^2-1\)\/\(x-1\)/.test(haystack.replace(/\s+/g, ''))
  ) {
    return 'limits';
  }
  return 'equation';
}

function formatCoeffEquation(
  curveType: LabData['curveType'],
  p0: number,
  p1: number,
  p2: number,
): string {
  const fmt = (n: number) => Number(n.toFixed(2)).toString();
  const term = (coef: number, suffix: string, first = false) => {
    if (Math.abs(coef) < 1e-6) return '';
    const abs = Math.abs(coef);
    const sign = coef < 0 ? (first ? '-' : ' - ') : first ? '' : ' + ';
    const mag = suffix && Math.abs(abs - 1) < 1e-6 ? '' : fmt(abs);
    return `${sign}${mag}${suffix}`;
  };

  if (curveType === 'linear') {
    return `${term(p0, 'x', true)}${term(p1, '', Math.abs(p0) < 1e-6)}` || '0';
  }
  if (curveType === 'sine') {
    const inner = `${term(p1, 'x', true)}${term(p2, '', Math.abs(p1) < 1e-6)}` || 'x';
    return `${fmt(p0)}*sin(${inner})`;
  }
  if (curveType === 'exponential') {
    return `${fmt(p0)}*exp(${fmt(Number((p1 * 0.25).toFixed(2)))}*x)${term(p2, '', false)}`;
  }
  const t0 = term(p0, 'x^2', true);
  const t1 = term(p1, 'x', !t0);
  const t2 = term(p2, '', !t0 && !t1);
  return `${t0}${t1}${t2}` || '0';
}

function deriveInitialEquation(lab: LabData, mode: MathWorkspaceMode): string {
  const raw = (lab.equationLatex || '').trim();
  if (raw) {
    const cleaned = raw
      .replace(/^\s*(?:f\s*\(\s*x\s*\)|f'\s*\(\s*x\s*\)|y)\s*=\s*/i, '')
      .replace(/^\s*\\frac\{d\}\{dx\}\s*(?:\\left)?\(?([^()]+)\)?(?:\\right)?/i, '$1')
      .replace(/\\left|\\right/g, '');
    const test = compileMathExpression(cleaned);
    if (!test.error && cleaned.includes('x')) {
      return test.normalized;
    }
  }
  const p0 = lab.parameters[0]?.defaultValue ?? 1;
  const p1 = lab.parameters[1]?.defaultValue ?? 0;
  const p2 = lab.parameters[2]?.defaultValue ?? 0;
  const fromParams = formatCoeffEquation(lab.curveType || 'quadratic', p0, p1, p2);
  if (fromParams && fromParams !== '0') return fromParams;
  if (mode === 'derivatives') return 'x^2';
  if (mode === 'limits') return 'sin(x)/x';
  return '2x+1';
}

function fmtNum(val: number | null, digits = 4): string {
  if (val === null || !Number.isFinite(val)) return 'Undefined';
  return val.toFixed(digits);
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  dotColor: string;
}> = ({checked, onChange, label, dotColor}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer"
  >
    <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{backgroundColor: dotColor}} />
      <span>{label}</span>
    </span>
    <span
      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
        checked ? 'bg-cyan-500 justify-end' : 'bg-[var(--border-strong)] justify-start'
      }`}
    >
      <span className="h-4 w-4 rounded-full bg-white shadow-sm block" />
    </span>
  </button>
);

const StepNumberInput: React.FC<{
  value: number;
  inputStr: string;
  step: number;
  min: number;
  max: number;
  accentClass?: string;
  ariaLabel: string;
  onValueChange: (val: number, str: string) => void;
}> = ({value, inputStr, step, min, max, accentClass = 'text-[var(--ink)]', ariaLabel, onValueChange}) => (
  <div className="flex items-stretch border border-[var(--border-strong)] rounded-[var(--radius-btn)] overflow-hidden bg-[var(--surface)]">
    <input
      type="number"
      step={step}
      value={inputStr}
      onChange={(e) => {
        const raw = e.target.value;
        const parsed = Number(raw);
        if (raw.trim() !== '' && Number.isFinite(parsed)) {
          onValueChange(Math.max(min, Math.min(max, parsed)), raw);
        } else {
          onValueChange(value, raw);
        }
      }}
      aria-label={ariaLabel}
      className={`flex-1 min-w-0 px-3 py-1.5 text-sm font-mono font-semibold bg-transparent focus:outline-none tabular-nums ${accentClass}`}
    />
    <button
      type="button"
      onClick={() => {
        const next = Math.max(min, Number((value - step).toFixed(4)));
        onValueChange(next, String(next));
      }}
      aria-label={`Decrease ${ariaLabel}`}
      className="px-2.5 border-l border-[var(--border)] hover:bg-[var(--surface-subtle)] text-[var(--ink-muted)] cursor-pointer transition-colors"
    >
      <Minus className="h-3.5 w-3.5" />
    </button>
    <button
      type="button"
      onClick={() => {
        const next = Math.min(max, Number((value + step).toFixed(4)));
        onValueChange(next, String(next));
      }}
      aria-label={`Increase ${ariaLabel}`}
      className="px-2.5 border-l border-[var(--border)] hover:bg-[var(--surface-subtle)] text-[var(--ink-muted)] cursor-pointer transition-colors"
    >
      <Plus className="h-3.5 w-3.5" />
    </button>
  </div>
);

export const InteractiveLabView: React.FC<InteractiveLabViewProps> = ({
  lab,
  theme,
  onClose,
  embedded = false,
  backLabel = 'All Interactive Labs',
}) => {
  const initialValues = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of lab.parameters) {
      map[p.id] = p.defaultValue;
    }
    return map;
  }, [lab]);

  const initialMathMode = useMemo(() => detectMathMode(lab), [lab]);

  const [values, setValues] = useState<Record<string, number>>(initialValues);
  const [circuitMode, setCircuitMode] = useState<'single' | 'series' | 'parallel'>(
    lab.circuitMode || 'series',
  );
  const [isPlaying, setIsPlaying] = useState(true);
  const [activeStage, setActiveStage] = useState(0);
  const [simTick, setSimTick] = useState(0);

  // Math workspace state (shared equation + topic-specific controls)
  const [mathTab, setMathTab] = useState<MathWorkspaceMode>(initialMathMode);
  const [equationInput, setEquationInput] = useState<string>(() =>
    deriveInitialEquation(lab, initialMathMode),
  );
  const [activeEquation, setActiveEquation] = useState<string>(() =>
    deriveInitialEquation(lab, initialMathMode),
  );
  const [zoomScale, setZoomScale] = useState<number>(1);

  // Equation Graph controls
  const [traceX, setTraceX] = useState<number>(1);
  const [traceXStr, setTraceXStr] = useState<string>('1');
  const [showIntercepts, setShowIntercepts] = useState<boolean>(true);
  const [showTracePoint, setShowTracePoint] = useState<boolean>(true);

  // Derivatives controls
  const [tangentA, setTangentA] = useState<number>(1);
  const [tangentAStr, setTangentAStr] = useState<string>('1');
  const [secantH, setSecantH] = useState<number>(0.5);
  const [secantHStr, setSecantHStr] = useState<string>('0.5');
  const [showTangent, setShowTangent] = useState<boolean>(true);
  const [showSecant, setShowSecant] = useState<boolean>(true);
  const [showDerivCurve, setShowDerivCurve] = useState<boolean>(true);

  // Limits controls
  const [limitA, setLimitA] = useState<number>(0.95);
  const [limitAStr, setLimitAStr] = useState<string>('0.95');
  const [deltaLeft, setDeltaLeft] = useState<number>(0.35);
  const [deltaRight, setDeltaRight] = useState<number>(0.35);
  const [lockDelta, setLockDelta] = useState<boolean>(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    setValues(initialValues);
    setCircuitMode(lab.circuitMode || 'series');
    setActiveStage(0);
    setSimTick(0);
    const mode = detectMathMode(lab);
    setMathTab(mode);
    const eq = deriveInitialEquation(lab, mode);
    setEquationInput(eq);
    setActiveEquation(eq);
    setZoomScale(1);
    setTraceX(1);
    setTraceXStr('1');
    setTangentA(1);
    setTangentAStr('1');
    setSecantH(0.5);
    setSecantHStr('0.5');
    setLimitA(0.95);
    setLimitAStr('0.95');
    setDeltaLeft(0.35);
    setDeltaRight(0.35);
    setLockDelta(true);
  }, [lab, initialValues]);

  const compiledExpr = useMemo(() => compileMathExpression(activeEquation), [activeEquation]);

  const applyEquation = (expr?: string) => {
    const candidate = (expr ?? equationInput).trim();
    if (!candidate) return;
    setEquationInput(candidate);
    setActiveEquation(candidate);
  };

  const viewBounds = useMemo(() => {
    if (mathTab === 'limits') {
      return {halfX: 4 / zoomScale, halfY: 1.8 / zoomScale};
    }
    if (mathTab === 'derivatives') {
      return {halfX: 4.5 / zoomScale, halfY: 7 / zoomScale};
    }
    return {halfX: 6 / zoomScale, halfY: 6 / zoomScale};
  }, [mathTab, zoomScale]);

  const limitAnalysis = useMemo(() => {
    if (lab.labType !== 'math_graph' || mathTab !== 'limits' || compiledExpr.error) return null;
    return analyzeLimitAtPoint(compiledExpr.evaluate, limitA);
  }, [lab.labType, mathTab, compiledExpr, limitA]);

  const derivAnalysis = useMemo(() => {
    if (lab.labType !== 'math_graph' || mathTab !== 'derivatives' || compiledExpr.error) return null;
    return analyzeDerivativeAtPoint(compiledExpr.evaluate, tangentA, secantH);
  }, [lab.labType, mathTab, compiledExpr, tangentA, secantH]);

  const eqAnalysis = useMemo(() => {
    if (lab.labType !== 'math_graph' || mathTab !== 'equation' || compiledExpr.error) return null;
    const fX = compiledExpr.evaluate(traceX);
    const f0 = compiledExpr.evaluate(0);
    const f1 = compiledExpr.evaluate(1);
    const fm1 = compiledExpr.evaluate(-1);
    const f2 = compiledExpr.evaluate(2);
    const fm2 = compiledExpr.evaluate(-2);
    const deriv = analyzeDerivativeAtPoint(compiledExpr.evaluate, traceX, 0.01);
    const roots = findRootsInRange(compiledExpr.evaluate, -viewBounds.halfX, viewBounds.halfX);

    let vertex: {x: number; y: number; kind: 'Minimum' | 'Maximum'} | null = null;
    if (
      Number.isFinite(f0) &&
      Number.isFinite(f1) &&
      Number.isFinite(fm1) &&
      Number.isFinite(f2) &&
      Number.isFinite(fm2)
    ) {
      const c = f0;
      const a = (f1 + fm1 - 2 * c) / 2;
      const b = (f1 - fm1) / 2;
      const check2 = Math.abs(a * 4 + b * 2 + c - f2);
      const checkm2 = Math.abs(a * 4 - b * 2 + c - fm2);
      if (Math.abs(a) > 1e-6 && check2 < 1e-4 && checkm2 < 1e-4) {
        const vx = -b / (2 * a);
        const vy = compiledExpr.evaluate(vx);
        if (Number.isFinite(vy)) {
          vertex = {
            x: Number(vx.toFixed(4)),
            y: Number(vy.toFixed(4)),
            kind: a > 0 ? 'Minimum' : 'Maximum',
          };
        }
      }
    }

    return {
      fAtX: Number.isFinite(fX) ? fX : null,
      yIntercept: Number.isFinite(f0) ? f0 : null,
      slopeAtX: deriv.mTan,
      roots,
      vertex,
      category: detectFunctionCategory(activeEquation),
    };
  }, [lab.labType, mathTab, compiledExpr, traceX, viewBounds.halfX, activeEquation]);

  const getParam = (id: string, fallback: number): number => {
    if (values[id] !== undefined) return values[id];
    const match = lab.parameters.find((p) => p.id.toLowerCase().includes(id.toLowerCase()));
    return match ? values[match.id] ?? match.defaultValue : fallback;
  };

  // Animation loop for motion & chemistry canvases
  useEffect(() => {
    if (lab.labType !== 'physics_motion' && lab.labType !== 'chemistry_reaction') return;
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      setSimTick((t) => t + 1);
    }, 50);
    return () => window.clearInterval(interval);
  }, [lab.labType, isPlaying]);

  // Cycle stage progression when playing
  useEffect(() => {
    if (lab.labType !== 'science_cycle' || !isPlaying) return;
    const stagesLen = lab.cycleStages?.length || 4;
    const intensity = Math.max(1, getParam('intensity', 5));
    const ms = Math.max(1400, 3800 - intensity * 220);
    const id = window.setInterval(() => {
      setActiveStage((s) => (s + 1) % stagesLen);
    }, ms);
    return () => window.clearInterval(id);
  }, [lab.labType, lab.cycleStages, isPlaying, values]);

  // Unified high-contrast Math Plotter for Equation Graph, Derivatives, Limits, and Coefficients
  useEffect(() => {
    if (lab.labType !== 'math_graph') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const isDarkCanvas = mathTab !== 'coefficients' || isDark;
    const bgColor = mathTab !== 'coefficients' ? '#07172b' : isDark ? '#0f172a' : '#f8fafc';
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);

    const {halfX, halfY} = mathTab === 'coefficients' ? {halfX: 8, halfY: 8} : viewBounds;
    const xMin = -halfX;
    const xMax = halfX;
    const yMin = -halfY;
    const yMax = halfY;
    const toPxX = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
    const toPxY = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

    // Gridlines
    const xStep = halfX <= 2.5 ? 0.5 : halfX <= 6 ? 1 : 2;
    const yStep = halfY <= 2.5 ? 0.5 : halfY <= 5 ? 1 : 2;
    ctx.strokeStyle = isDarkCanvas ? 'rgba(148,163,184,0.16)' : '#e2e8f0';
    ctx.lineWidth = 1;

    for (let g = Math.ceil(xMin / xStep) * xStep; g <= xMax; g += xStep) {
      const px = toPxX(g);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
    for (let g = Math.ceil(yMin / yStep) * yStep; g <= yMax; g += yStep) {
      const py = toPxY(g);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = isDarkCanvas ? '#94a3b8' : '#475569';
    ctx.lineWidth = 1.6;
    if (yMin <= 0 && yMax >= 0) {
      ctx.beginPath();
      ctx.moveTo(0, toPxY(0));
      ctx.lineTo(w, toPxY(0));
      ctx.stroke();
    }
    if (xMin <= 0 && xMax >= 0) {
      ctx.beginPath();
      ctx.moveTo(toPxX(0), 0);
      ctx.lineTo(toPxX(0), h);
      ctx.stroke();
    }

    // Axis labels
    ctx.fillStyle = isDarkCanvas ? '#94a3b8' : '#475569';
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    for (let g = Math.ceil(xMin / xStep) * xStep; g <= xMax; g += xStep) {
      if (Math.abs(g) < 1e-6) continue;
      ctx.fillText(Number(g.toFixed(1)).toString(), toPxX(g) - 6, Math.min(h - 6, Math.max(14, toPxY(0) + 15)));
    }
    for (let g = Math.ceil(yMin / yStep) * yStep; g <= yMax; g += yStep) {
      if (Math.abs(g) < 1e-6) continue;
      ctx.fillText(Number(g.toFixed(1)).toString(), Math.min(w - 28, Math.max(6, toPxX(0) + 6)), toPxY(g) + 4);
    }

    const drawCurve = (
      fn: (x: number) => number,
      color: string,
      width = 3,
      dash: number[] = [],
    ) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      let prevPy = 0;
      for (let px = 0; px <= w; px += 1.5) {
        const x = xMin + (px / w) * (xMax - xMin);
        const y = fn(x);
        if (!Number.isFinite(y) || Math.abs(y) > Math.max(60, halfY * 10)) {
          started = false;
          continue;
        }
        const py = toPxY(y);
        if (!started || Math.abs(py - prevPy) > h * 0.72) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        prevPy = py;
      }
      ctx.stroke();
      ctx.restore();
    };

    // --- COEFFICIENTS MODE ---
    if (mathTab === 'coefficients') {
      const p0 = lab.parameters[0] ? values[lab.parameters[0].id] ?? lab.parameters[0].defaultValue : 1;
      const p1 = lab.parameters[1] ? values[lab.parameters[1].id] ?? lab.parameters[1].defaultValue : 0;
      const p2 = lab.parameters[2] ? values[lab.parameters[2].id] ?? lab.parameters[2].defaultValue : 0;
      const curve = lab.curveType || 'quadratic';
      const evalY = (x: number) => {
        if (curve === 'linear') return p0 * x + p1;
        if (curve === 'sine') return p0 * Math.sin(p1 * x + p2);
        if (curve === 'exponential') return p0 * Math.exp(p1 * 0.25 * x) + p2;
        return p0 * x * x + p1 * x + p2;
      };
      drawCurve(evalY, isDark ? '#60a5fa' : '#1d4ed8', 3);

      const y0 = evalY(0);
      if (Number.isFinite(y0) && y0 >= yMin && y0 <= yMax) {
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(toPxX(0), toPxY(y0), 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
        ctx.font = '600 12px "IBM Plex Mono", monospace';
        ctx.fillText(`(0, ${y0.toFixed(1)})`, toPxX(0) + 9, toPxY(y0) - 6);
      }
      if (curve === 'quadratic' && Math.abs(p0) > 0.05) {
        const vx = -p1 / (2 * p0);
        const vy = evalY(vx);
        if (vx >= xMin && vx <= xMax && vy >= yMin && vy <= yMax) {
          ctx.fillStyle = '#0d9488';
          ctx.beginPath();
          ctx.arc(toPxX(vx), toPxY(vy), 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = isDark ? '#5eead4' : '#0f766e';
          ctx.font = '600 12px "IBM Plex Mono", monospace';
          ctx.fillText(`V(${vx.toFixed(1)}, ${vy.toFixed(1)})`, toPxX(vx) + 9, toPxY(vy) + 15);
        }
      }
      return;
    }

    if (compiledExpr.error) return;
    const evalY = compiledExpr.evaluate;

    // --- EQUATION GRAPH MODE ---
    if (mathTab === 'equation') {
      drawCurve(evalY, '#22d3ee', 3);

      if (showIntercepts) {
        // y-intercept
        const f0 = eqAnalysis?.yIntercept;
        if (f0 !== null && f0 !== undefined && f0 >= yMin && f0 <= yMax) {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(toPxX(0), toPxY(f0), 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#fde68a';
          ctx.font = '600 11px "IBM Plex Mono", monospace';
          ctx.fillText(`(0, ${f0.toFixed(2)})`, toPxX(0) + 10, toPxY(f0) - 6);
        }

        // x-intercepts (roots)
        for (const r of eqAnalysis?.roots || []) {
          const pxR = toPxX(r);
          const pyR = toPxY(0);
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(pxR, pyR, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#a7f3d0';
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          ctx.fillText(`(${r.toFixed(2)}, 0)`, pxR - 18, pyR - 10);
        }

        // quadratic vertex
        const vtx = eqAnalysis?.vertex;
        if (vtx && vtx.x >= xMin && vtx.x <= xMax && vtx.y >= yMin && vtx.y <= yMax) {
          const pxV = toPxX(vtx.x);
          const pyV = toPxY(vtx.y);
          ctx.fillStyle = '#a855f7';
          ctx.beginPath();
          ctx.arc(pxV, pyV, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.fillStyle = '#d8b4fe';
          ctx.font = '600 11px "IBM Plex Mono", monospace';
          const yOffset = vtx.kind === 'Minimum' ? 18 : -10;
          ctx.fillText(`V(${Number(vtx.x.toFixed(2))}, ${Number(vtx.y.toFixed(2))})`, pxV - 28, pyV + yOffset);
        }
      }

      if (showTracePoint && eqAnalysis?.fAtX !== null && eqAnalysis?.fAtX !== undefined) {
        const yT = eqAnalysis.fAtX;
        const pxT = toPxX(traceX);
        const pyT = toPxY(yT);
        ctx.save();
        ctx.strokeStyle = 'rgba(244,63,94,0.65)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pxT, toPxY(0));
        ctx.lineTo(pxT, pyT);
        ctx.lineTo(toPxX(0), pyT);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(pxT, pyT, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fda4af';
        ctx.font = '700 11px "IBM Plex Mono", monospace';
        ctx.fillText(`(${traceX.toFixed(2)}, ${yT.toFixed(2)})`, pxT + 10, pyT - 8);
      }
      return;
    }

    // --- DERIVATIVES MODE ---
    if (mathTab === 'derivatives') {
      // Optional dashed derivative curve f'(x)
      if (showDerivCurve) {
        const eps = 1e-4;
        const fPrime = (x: number) => {
          const l = evalY(x - eps);
          const r = evalY(x + eps);
          if (!Number.isFinite(l) || !Number.isFinite(r)) return Number.NaN;
          return (r - l) / (2 * eps);
        };
        drawCurve(fPrime, '#22d3ee', 2, [6, 5]);
      }

      // Solid main function curve f(x)
      drawCurve(evalY, '#38bdf8', 3);

      const fA = derivAnalysis?.fAtA;
      const fAH = derivAnalysis?.fAtAPlusH;

      // Tangent line (orange)
      if (showTangent && fA !== null && fA !== undefined && derivAnalysis?.mTan !== null && derivAnalysis?.mTan !== undefined) {
        const mTan = derivAnalysis.mTan;
        drawCurve((x) => fA + mTan * (x - tangentA), '#f97316', 2.4);
      }

      // Secant line (purple)
      if (
        showSecant &&
        fA !== null &&
        fA !== undefined &&
        fAH !== null &&
        fAH !== undefined &&
        derivAnalysis?.mSec !== null &&
        derivAnalysis?.mSec !== undefined
      ) {
        const mSec = derivAnalysis.mSec;
        drawCurve((x) => fA + mSec * (x - tangentA), '#a855f7', 2.2);

        // Second point (a+h, f(a+h))
        const px2 = toPxX(tangentA + secantH);
        const py2 = toPxY(fAH);
        if (px2 >= 0 && px2 <= w && py2 >= 0 && py2 <= h) {
          ctx.fillStyle = '#a855f7';
          ctx.beginPath();
          ctx.arc(px2, py2, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Tangent point (a, f(a))
      if (fA !== null && fA !== undefined) {
        const pxA = toPxX(tangentA);
        const pyA = toPxY(fA);
        if (pxA >= 0 && pxA <= w && pyA >= 0 && pyA <= h) {
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.arc(pxA, pyA, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      return;
    }

    // --- LIMITS MODE ---
    const xL = limitA - deltaLeft;
    const xR = limitA + deltaRight;
    const pxL = toPxX(xL);
    const pxR = toPxX(xR);
    const pxA = toPxX(limitA);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.fillRect(pxL, 0, Math.max(0, pxR - pxL), h);

    ctx.save();
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(pxA, 0);
    ctx.lineTo(pxA, h);
    ctx.stroke();
    const guideY = limitAnalysis?.twoSidedLimit ?? limitAnalysis?.fAtA;
    if (guideY !== null && guideY !== undefined && Number.isFinite(guideY) && guideY >= yMin && guideY <= yMax) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, toPxY(guideY));
      ctx.lineTo(w, toPxY(guideY));
      ctx.stroke();
    }
    ctx.restore();

    const axisY = Math.min(h - 14, Math.max(14, toPxY(0)));
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pxL, axisY - 6);
    ctx.lineTo(pxL, axisY + 6);
    ctx.stroke();
    ctx.strokeStyle = '#a855f7';
    ctx.beginPath();
    ctx.moveTo(pxR, axisY - 6);
    ctx.lineTo(pxR, axisY + 6);
    ctx.stroke();

    drawCurve(evalY, '#22d3ee', 3);

    const yL = evalY(xL);
    if (Number.isFinite(yL) && yL >= yMin - 1 && yL <= yMax + 1) {
      const pyL = toPxY(yL);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pxL, pyL);
      ctx.lineTo(Math.max(pxL + 8, pxA - 6), pyL);
      ctx.stroke();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(pxL, pyL, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    const yR = evalY(xR);
    if (Number.isFinite(yR) && yR >= yMin - 1 && yR <= yMax + 1) {
      const pyR = toPxY(yR);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pxR, pyR);
      ctx.lineTo(Math.min(pxR - 8, pxA + 6), pyR);
      ctx.stroke();
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(pxR, pyR, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    const fA = limitAnalysis?.fAtA;
    const holeY = fA ?? limitAnalysis?.twoSidedLimit;
    if (holeY !== null && holeY !== undefined && Number.isFinite(holeY) && holeY >= yMin && holeY <= yMax) {
      const pyA = toPxY(holeY);
      ctx.beginPath();
      ctx.arc(pxA, pyA, 6.5, 0, Math.PI * 2);
      if (limitAnalysis?.isDefined) {
        ctx.fillStyle = limitAnalysis.isContinuous ? '#10b981' : '#f43f5e';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = bgColor;
        ctx.fill();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  }, [
    lab,
    values,
    isDark,
    mathTab,
    compiledExpr,
    viewBounds,
    traceX,
    showIntercepts,
    showTracePoint,
    eqAnalysis,
    tangentA,
    secantH,
    showTangent,
    showSecant,
    showDerivCurve,
    derivAnalysis,
    limitA,
    deltaLeft,
    deltaRight,
    limitAnalysis,
  ]);

  // Draw Projectile Motion on HTML5 Canvas
  useEffect(() => {
    if (lab.labType !== 'physics_motion') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    const u = Math.max(5, getParam('velocity', 25));
    const deg = Math.max(5, Math.min(85, getParam('angle', 45)));
    const g = Math.max(1.5, getParam('gravity', 9.8));
    const rad = (deg * Math.PI) / 180;

    const totalTime = (2 * u * Math.sin(rad)) / g;
    const maxRange = Math.max(10, (u * u * Math.sin(2 * rad)) / g);
    const maxHeight = Math.max(5, (u * u * Math.sin(rad) ** 2) / (2 * g));

    const padX = 48;
    const padY = 44;
    const scaleX = (w - padX * 2) / Math.max(maxRange * 1.15, 60);
    const scaleY = (h - padY * 2) / Math.max(maxHeight * 1.25, 35);
    const scale = Math.min(scaleX, scaleY);
    const originX = padX;
    const originY = h - padY;

    ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(originX - 10, originY);
    ctx.lineTo(w - 20, originY);
    ctx.stroke();

    ctx.strokeStyle = isDark ? 'rgba(96,165,250,0.5)' : 'rgba(29,78,216,0.45)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * totalTime;
      const x = u * Math.cos(rad) * t;
      const y = u * Math.sin(rad) * t - 0.5 * g * t * t;
      const px = originX + x * scale;
      const py = originY - y * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const phase = (simTick * 0.06) % Math.max(0.5, totalTime);
    const bx = u * Math.cos(rad) * phase;
    const by = Math.max(0, u * Math.sin(rad) * phase - 0.5 * g * phase * phase);
    const px = originX + bx * scale;
    const py = originY - by * scale;

    const vx = u * Math.cos(rad);
    const vy = u * Math.sin(rad) - g * phase;
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + vx * 1.4, py - vy * 1.4);
    ctx.stroke();

    ctx.fillStyle = isDark ? '#38bdf8' : '#1d4ed8';
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.font = '500 12px "IBM Plex Mono", monospace';
    ctx.fillText(`R = ${maxRange.toFixed(1)} m`, originX, 24);
    ctx.fillText(`H = ${maxHeight.toFixed(1)} m`, originX + 130, 24);
    ctx.fillText(`T = ${totalTime.toFixed(2)} s`, originX + 260, 24);
  }, [lab.labType, values, simTick, isDark]);

  // Draw Chemistry Particle Collision Chamber
  useEffect(() => {
    if (lab.labType !== 'chemistry_reaction') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = isDark ? '#334155' : '#94a3b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    const temp = Math.max(200, getParam('temperature', 350));
    const conc = Math.max(1, Math.min(10, getParam('concentration', 5)));
    const ea = Math.max(5, getParam('activation', 35));

    const speedFactor = (temp / 300) * 1.4;
    const count = Math.round(conc * 3.5);
    const productChance = Math.min(0.95, Math.max(0.08, Math.exp(-ea / (temp * 0.09))));

    for (let i = 0; i < count; i++) {
      const seedA = i * 137.5;
      const rx = 44 + ((Math.sin(seedA + simTick * 0.05 * speedFactor) * 0.5 + 0.5) * (w - 88));
      const ry = 44 + ((Math.cos(seedA * 1.3 + simTick * 0.06 * speedFactor) * 0.5 + 0.5) * (h - 88));
      const isProduct = i / count < productChance;

      ctx.fillStyle = isProduct ? '#0d9488' : i % 2 === 0 ? '#0284c7' : '#ea580c';
      ctx.beginPath();
      ctx.arc(rx, ry, isProduct ? 9 : 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
    ctx.font = '500 12px "IBM Plex Mono", monospace';
    ctx.fillText(`Effective Yield ~ ${(productChance * 100).toFixed(0)}%`, 36, h - 34);
  }, [lab.labType, values, simTick, isDark]);

  // Derived readouts for circuit & fraction
  const voltage = Math.max(1, getParam('voltage', 12));
  const r1 = Math.max(1, getParam('r1', 6));
  const r2 = Math.max(1, getParam('r2', 6));
  const rEq =
    circuitMode === 'single'
      ? r1
      : circuitMode === 'series'
        ? r1 + r2
        : (r1 * r2) / (r1 + r2);
  const current = voltage / rEq;
  const power = voltage * current;

  const num = Math.max(1, Math.round(getParam('numerator', 3)));
  const den = Math.max(2, Math.round(getParam('denominator', 4)));
  const mult = Math.max(1, Math.round(getParam('multiplier', 2)));
  const clampedNum = Math.min(num, den);

  const activeExamples =
    mathTab === 'derivatives'
      ? DERIVATIVE_EXAMPLES
      : mathTab === 'limits'
        ? LIMIT_EXAMPLES
        : EQUATION_EXAMPLES;

  const renderMathWorkspace = () => {
    const p0 = lab.parameters[0] ? values[lab.parameters[0].id] ?? lab.parameters[0].defaultValue : 1;
    const p1 = lab.parameters[1] ? values[lab.parameters[1].id] ?? lab.parameters[1].defaultValue : 0;
    const p2 = lab.parameters[2] ? values[lab.parameters[2].id] ?? lab.parameters[2].defaultValue : 0;
    const liveCoeffExpr = formatCoeffEquation(lab.curveType || 'quadratic', p0, p1, p2);

    return (
      <div className="p-4 sm:p-6 space-y-4">
        {mathTab === 'coefficients' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 flex flex-col gap-4">
              <div className="w-full overflow-hidden rounded-[calc(var(--radius-card)*0.75)] border border-[var(--border)] bg-[var(--surface-subtle)]">
                <canvas ref={canvasRef} width={720} height={390} className="w-full h-auto block" />
              </div>
              <div className="px-4 py-3 rounded-[calc(var(--radius-card)*0.65)] bg-[var(--accent-soft)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-sm sm:text-base font-bold text-[var(--ink)]">
                  f(x) = {liveCoeffExpr}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    applyEquation(liveCoeffExpr);
                    setMathTab('equation');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-btn)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] cursor-pointer transition-colors"
                >
                  <span>Open in Equation Graph</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="lg:col-span-4 space-y-4">
              <p className="text-sm text-[var(--ink-muted)] leading-relaxed">{lab.summary}</p>
              {lab.parameters.map((param) => {
                const val = values[param.id] ?? param.defaultValue;
                return (
                  <div key={param.id}>
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <label htmlFor={`lab-param-${param.id}`} className="font-medium text-[var(--ink-muted)]">
                        {param.label}
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={param.min}
                          max={param.max}
                          step={param.step}
                          value={val}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            if (Number.isFinite(n)) {
                              setValues((prev) => ({
                                ...prev,
                                [param.id]: Math.max(param.min, Math.min(param.max, n)),
                              }));
                            }
                          }}
                          aria-label={`${param.label} value`}
                          className="w-16 px-1.5 py-0.5 text-right font-mono text-xs font-semibold tabular-nums bg-[var(--surface)] border border-[var(--border-strong)] rounded-[6px] text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                        />
                        {param.unit && <span className="text-[var(--ink-soft)] font-mono">{param.unit}</span>}
                      </div>
                    </div>
                    <input
                      id={`lab-param-${param.id}`}
                      type="range"
                      min={param.min}
                      max={param.max}
                      step={param.step}
                      value={val}
                      onChange={(e) => setValues((prev) => ({...prev, [param.id]: Number(e.target.value)}))}
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT PANEL — Topic-Specific Controls */}
            <div className="xl:col-span-3 space-y-3.5">
              {/* Function Input (shared concept, tailored examples) */}
              <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                  Function
                </h3>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-semibold text-[var(--ink-muted)] shrink-0">
                    f(x) =
                  </span>
                  <input
                    type="text"
                    value={equationInput}
                    onChange={(e) => setEquationInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyEquation();
                    }}
                    placeholder={activeExamples[0].expr}
                    aria-label="Function equation f(x)"
                    className="flex-1 min-w-0 px-2.5 py-2 text-xs sm:text-sm font-mono bg-[var(--surface)] border border-[var(--border-strong)] rounded-[var(--radius-btn)] text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => applyEquation()}
                    aria-label="Plot function"
                    title="Apply equation"
                    className="h-9 px-2.5 inline-flex items-center justify-center rounded-[var(--radius-btn)] bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-ink)] text-xs font-bold cursor-pointer transition-colors shrink-0"
                  >
                    fₓ
                  </button>
                </div>

                {compiledExpr.error && (
                  <p className="text-xs text-red-600 dark:text-red-400">{compiledExpr.error}</p>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  {activeExamples.map((ex) => {
                    const selected = activeEquation.replace(/\s+/g, '') === ex.expr;
                    return (
                      <button
                        key={ex.expr}
                        type="button"
                        onClick={() => applyEquation(ex.expr)}
                        className={`px-1.5 py-1.5 text-[11px] font-mono rounded-[8px] border cursor-pointer transition-colors truncate ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                            : 'bg-[var(--surface)] border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--accent)]'
                        }`}
                      >
                        {ex.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* EQUATION GRAPH Controls */}
              {mathTab === 'equation' && (
                <>
                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Evaluate Point
                    </h3>
                    <StepNumberInput
                      value={traceX}
                      inputStr={traceXStr}
                      step={0.5}
                      min={-10}
                      max={10}
                      accentClass="text-rose-600 dark:text-rose-400"
                      ariaLabel="Evaluate x"
                      onValueChange={(v, s) => {
                        setTraceX(v);
                        setTraceXStr(s);
                      }}
                    />
                    <input
                      type="range"
                      min={-6}
                      max={6}
                      step={0.1}
                      value={traceX}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setTraceX(v);
                        setTraceXStr(String(Number(v.toFixed(2))));
                      }}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Display
                    </h3>
                    <ToggleSwitch
                      checked={showIntercepts}
                      onChange={setShowIntercepts}
                      label="Intercepts & roots"
                      dotColor="#10b981"
                    />
                    <ToggleSwitch
                      checked={showTracePoint}
                      onChange={setShowTracePoint}
                      label="Trace point (x, f(x))"
                      dotColor="#f43f5e"
                    />
                  </div>
                </>
              )}

              {/* DERIVATIVES Controls (matches 2nd screenshot!) */}
              {mathTab === 'derivatives' && (
                <>
                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Tangent Point
                    </h3>
                    <StepNumberInput
                      value={tangentA}
                      inputStr={tangentAStr}
                      step={0.1}
                      min={-6}
                      max={6}
                      accentClass="text-orange-600 dark:text-orange-400"
                      ariaLabel="Tangent point a"
                      onValueChange={(v, s) => {
                        setTangentA(v);
                        setTangentAStr(s);
                      }}
                    />
                    <input
                      type="range"
                      min={-4}
                      max={4}
                      step={0.05}
                      value={tangentA}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setTangentA(v);
                        setTangentAStr(String(Number(v.toFixed(2))));
                      }}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Secant Distance
                    </h3>
                    <StepNumberInput
                      value={secantH}
                      inputStr={secantHStr}
                      step={0.05}
                      min={-3}
                      max={3}
                      accentClass="text-purple-600 dark:text-purple-400"
                      ariaLabel="Secant distance h"
                      onValueChange={(v, s) => {
                        setSecantH(Math.abs(v) < 0.01 ? 0.01 : v);
                        setSecantHStr(s);
                      }}
                    />
                    <input
                      type="range"
                      min={0.01}
                      max={2}
                      step={0.01}
                      value={Math.max(0.01, Math.min(2, Math.abs(secantH)))}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSecantH(v);
                        setSecantHStr(String(Number(v.toFixed(2))));
                      }}
                      className="w-full accent-purple-500 cursor-pointer"
                    />
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Display
                    </h3>
                    <ToggleSwitch
                      checked={showTangent}
                      onChange={setShowTangent}
                      label="Tangent line"
                      dotColor="#f97316"
                    />
                    <ToggleSwitch
                      checked={showSecant}
                      onChange={setShowSecant}
                      label="Secant line"
                      dotColor="#a855f7"
                    />
                    <ToggleSwitch
                      checked={showDerivCurve}
                      onChange={setShowDerivCurve}
                      label="Derivative curve f'(x)"
                      dotColor="#22d3ee"
                    />
                  </div>
                </>
              )}

              {/* LIMITS Controls */}
              {mathTab === 'limits' && (
                <>
                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Limit Point a
                    </h3>
                    <StepNumberInput
                      value={limitA}
                      inputStr={limitAStr}
                      step={0.05}
                      min={-5}
                      max={5}
                      accentClass="text-orange-600 dark:text-orange-400"
                      ariaLabel="Limit point a"
                      onValueChange={(v, s) => {
                        setLimitA(v);
                        setLimitAStr(s);
                      }}
                    />
                    <input
                      type="range"
                      min={-5}
                      max={5}
                      step={0.05}
                      value={limitA}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setLimitA(v);
                        setLimitAStr(String(Number(v.toFixed(2))));
                      }}
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Approach Distance δ
                    </h3>
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lockDelta}
                        onChange={(e) => {
                          setLockDelta(e.target.checked);
                          if (e.target.checked) setDeltaRight(deltaLeft);
                        }}
                        className="accent-[var(--accent)]"
                      />
                      <span>Lock left and right δ</span>
                    </label>
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                        <span className="text-orange-600 dark:text-orange-400">
                          {lockDelta ? 'δ' : 'δ⁻ (left)'}
                        </span>
                        <span>{deltaLeft.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={1.5}
                        step={0.05}
                        value={deltaLeft}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setDeltaLeft(v);
                          if (lockDelta) setDeltaRight(v);
                        }}
                        className="w-full accent-orange-500 cursor-pointer"
                      />
                    </div>
                    {!lockDelta && (
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                          <span className="text-purple-600 dark:text-purple-400">δ⁺ (right)</span>
                          <span>{deltaRight.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1.5}
                          step={0.05}
                          value={deltaRight}
                          onChange={(e) => setDeltaRight(Number(e.target.value))}
                          className="w-full accent-purple-500 cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* CENTER PANEL — Interactive Dark Graph Canvas */}
            <div className="xl:col-span-6 rounded-[var(--radius-card)] overflow-hidden bg-[#07172b] border border-slate-800 text-slate-100 flex flex-col">
              <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-slate-800/90">
                <div className="text-xs sm:text-sm font-mono font-semibold text-cyan-300 truncate">
                  f(x) = {activeEquation}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setZoomScale((z) => Math.max(0.4, Number((z / 1.25).toFixed(2))))}
                    aria-label="Zoom out"
                    className="h-7 w-7 inline-flex items-center justify-center rounded-[6px] border border-slate-700 hover:bg-slate-800 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomScale((z) => Math.min(4, Number((z * 1.25).toFixed(2))))}
                    aria-label="Zoom in"
                    className="h-7 w-7 inline-flex items-center justify-center rounded-[6px] border border-slate-700 hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomScale(1)}
                    aria-label="Reset zoom"
                    className="px-2 h-7 text-[11px] font-mono rounded-[6px] border border-slate-700 hover:bg-slate-800 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div className="p-2 sm:p-3 relative">
                <canvas
                  ref={canvasRef}
                  width={720}
                  height={440}
                  className="w-full h-auto block rounded-[8px]"
                />
                {mathTab === 'derivatives' && (
                  <div className="hidden sm:flex flex-col gap-1 p-2.5 rounded-[10px] bg-slate-950/85 border border-slate-700/70 text-[11px] font-mono absolute top-5 left-5 pointer-events-none">
                    <div className="flex items-center gap-2 text-sky-300">
                      <span className="h-0.5 w-4 bg-sky-400 inline-block" />
                      <span>f(x) = {activeEquation}</span>
                    </div>
                    {showTangent && (
                      <div className="flex items-center gap-2 text-orange-300">
                        <span className="h-0.5 w-4 bg-orange-500 inline-block" />
                        <span>Tangent at x = {tangentA.toFixed(2)}</span>
                      </div>
                    )}
                    {showSecant && (
                      <div className="flex items-center gap-2 text-purple-300">
                        <span className="h-0.5 w-4 bg-purple-500 inline-block" />
                        <span>Secant (h = {secantH.toFixed(2)})</span>
                      </div>
                    )}
                    {showDerivCurve && (
                      <div className="flex items-center gap-2 text-cyan-300">
                        <span className="h-0.5 w-4 border-t-2 border-dashed border-cyan-400 inline-block" />
                        <span>f&apos;(x)</span>
                      </div>
                    )}
                    <div className="pt-1 mt-1 border-t border-slate-800 text-orange-400">
                      m_tan = {fmtNum(derivAnalysis?.mTan ?? null)}
                    </div>
                    <div className="text-purple-400">
                      m_sec = {fmtNum(derivAnalysis?.mSec ?? null)}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-4 py-3 border-t border-slate-800/90 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
                {mathTab === 'equation' && (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 bg-cyan-400 inline-block" />
                      f(x) = {activeEquation}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400 inline-block" />
                      y-intercept
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 inline-block" />
                      x-intercepts (roots)
                    </span>
                    {eqAnalysis?.vertex && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-purple-400 inline-block" />
                        Vertex ({Number(eqAnalysis.vertex.x.toFixed(2))}, {Number(eqAnalysis.vertex.y.toFixed(2))})
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-500 inline-block" />
                      ({traceX.toFixed(2)}, {fmtNum(eqAnalysis?.fAtX ?? null, 2)})
                    </span>
                  </>
                )}
                {mathTab === 'derivatives' && (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 bg-sky-400 inline-block" />
                      f(x) = {activeEquation}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-orange-500 inline-block" />
                      Tangent (a = {tangentA.toFixed(2)})
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-purple-500 inline-block" />
                      Secant (a + h = {(tangentA + secantH).toFixed(2)})
                    </span>
                  </>
                )}
                {mathTab === 'limits' && (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 bg-cyan-400 inline-block" />
                      f(x) = {activeEquation}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-orange-500 inline-block" />
                      Left approach (x → a⁻)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-purple-500 inline-block" />
                      Right approach (x → a⁺)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`h-2.5 w-2.5 rounded-full inline-block ${limitAnalysis?.isDefined ? 'bg-emerald-400' : 'border-2 border-rose-400'}`} />
                      f({limitA.toFixed(2)}) {limitAnalysis?.isDefined ? 'defined' : 'undefined'}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* RIGHT PANEL — Topic-Specific Live Results */}
            <div className="xl:col-span-3 space-y-3.5">
              {/* EQUATION GRAPH Results */}
              {mathTab === 'equation' && (
                <>
                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Live Values
                    </h3>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-rose-300/70 dark:border-rose-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        f({traceX.toFixed(2)})
                      </span>
                      <span className="font-bold text-[var(--ink)] tabular-nums">
                        {fmtNum(eqAnalysis?.fAtX ?? null)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-amber-300/70 dark:border-amber-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">
                        y-intercept
                      </span>
                      <span className="font-bold text-[var(--ink)] tabular-nums">
                        {fmtNum(eqAnalysis?.yIntercept ?? null)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-cyan-300/70 dark:border-cyan-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-cyan-700 dark:text-cyan-400 font-semibold">
                        Slope at x
                      </span>
                      <span className="font-bold text-[var(--ink)] tabular-nums">
                        {fmtNum(eqAnalysis?.slopeAtX ?? null)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Equation Properties
                    </h3>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--ink-soft)]">Type</span>
                      <span className="font-semibold text-[var(--ink)]">{eqAnalysis?.category}</span>
                    </div>
                    {eqAnalysis?.vertex && (
                      <div className="pt-2 border-t border-[var(--border)] space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--ink-soft)]">Vertex ({eqAnalysis.vertex.kind})</span>
                        </div>
                        <span className="inline-block px-2 py-0.5 text-xs font-mono font-semibold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 rounded-[6px] tabular-nums">
                          ({Number(eqAnalysis.vertex.x.toFixed(2))}, {Number(eqAnalysis.vertex.y.toFixed(2))})
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-[var(--border)] space-y-1">
                      <div className="text-xs text-[var(--ink-soft)]">Real Roots (in view)</div>
                      {eqAnalysis?.roots && eqAnalysis.roots.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {eqAnalysis.roots.map((r) => (
                            <span
                              key={r}
                              className="px-2 py-0.5 text-xs font-mono font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 rounded-[6px] tabular-nums"
                            >
                              x = {r}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-[var(--ink-muted)]">
                          None in current window
                        </span>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* DERIVATIVES Results (matches 2nd screenshot!) */}
              {mathTab === 'derivatives' && (
                <>
                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Live Derivative
                    </h3>
                    <div className="overflow-x-auto text-center text-xs">
                      <KaTeXFormula latex="f'(a) = \lim_{h \to 0} \frac{f(a+h) - f(a)}{h}" display />
                    </div>
                    <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-emerald-300/70 dark:border-emerald-800/60 text-center font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      f&apos;({tangentA.toFixed(2)}) = {fmtNum(derivAnalysis?.mTan ?? null)}
                    </div>
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Slope Comparison
                    </h3>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-purple-300/70 dark:border-purple-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-purple-600 dark:text-purple-400 font-semibold">
                        Secant slope
                      </span>
                      <span className="font-bold text-purple-600 dark:text-purple-300 tabular-nums">
                        {fmtNum(derivAnalysis?.mSec ?? null)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-orange-300/70 dark:border-orange-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-orange-600 dark:text-orange-400 font-semibold">
                        Tangent slope
                      </span>
                      <span className="font-bold text-orange-600 dark:text-orange-300 tabular-nums">
                        {fmtNum(derivAnalysis?.mTan ?? null)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        Difference
                      </span>
                      <span className="font-bold text-rose-600 dark:text-rose-300 tabular-nums">
                        {fmtNum(derivAnalysis?.slopeDiff ?? null)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Difference Quotient
                    </h3>
                    <div className="overflow-x-auto text-xs text-center bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-btn)] p-2">
                      <KaTeXFormula
                        latex={`\\frac{${derivAnalysis?.fAtAPlusH !== null && derivAnalysis?.fAtAPlusH !== undefined ? derivAnalysis.fAtAPlusH.toFixed(3) : '?'} - (${derivAnalysis?.fAtA !== null && derivAnalysis?.fAtA !== undefined ? derivAnalysis.fAtA.toFixed(3) : '?'})}{${secantH.toFixed(2)}} = ${derivAnalysis?.mSec !== null && derivAnalysis?.mSec !== undefined ? derivAnalysis.mSec.toFixed(4) : '\\text{DNE}'}`}
                        display
                      />
                    </div>
                  </div>
                </>
              )}

              {/* LIMITS Results */}
              {mathTab === 'limits' && (
                <>
                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Live Results
                    </h3>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-orange-300/70 dark:border-orange-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-orange-600 dark:text-orange-400 font-semibold">
                        lim x→{limitA.toFixed(2)}⁻
                      </span>
                      <span className="font-bold text-[var(--ink)] tabular-nums">
                        {fmtNum(limitAnalysis?.leftLimit ?? null, 5)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-purple-300/70 dark:border-purple-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-purple-600 dark:text-purple-400 font-semibold">
                        lim x→{limitA.toFixed(2)}⁺
                      </span>
                      <span className="font-bold text-[var(--ink)] tabular-nums">
                        {fmtNum(limitAnalysis?.rightLimit ?? null, 5)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--surface)] border border-cyan-300/70 dark:border-cyan-700/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-cyan-700 dark:text-cyan-400 font-semibold">
                        lim x→{limitA.toFixed(2)}
                      </span>
                      <span className="font-bold text-[var(--ink)] tabular-nums">
                        {limitAnalysis?.limitExists ? fmtNum(limitAnalysis.twoSidedLimit, 5) : 'DNE'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-[var(--radius-btn)] bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/60 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        f({limitA.toFixed(2)})
                      </span>
                      <span className="font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                        {fmtNum(limitAnalysis?.fAtA ?? null, 5)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
                      Continuity Check
                    </h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2 text-[var(--ink-muted)]">
                        <span>f({limitA.toFixed(2)}) is defined</span>
                        {limitAnalysis?.isDefined ? (
                          <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[var(--ink-muted)]">
                        <span>Two-sided limit exists</span>
                        {limitAnalysis?.limitExists ? (
                          <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[var(--ink-muted)]">
                        <span>Limit equals f({limitA.toFixed(2)})</span>
                        {limitAnalysis?.isContinuous ? (
                          <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                        )}
                      </div>
                    </div>
                    <div
                      className={`pt-2 border-t border-[var(--border)] text-xs font-bold ${
                        limitAnalysis?.isContinuous
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      Conclusion:{' '}
                      {limitAnalysis?.isContinuous
                        ? `Continuous at x = ${limitA.toFixed(2)}`
                        : `Discontinuous at x = ${limitA.toFixed(2)}`}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderStage = () => {
    if (lab.labType === 'counting_blocks') {
      const firstGroup = Math.max(0, Math.min(10, Math.round(getParam('first', 2))));
      const secondGroup = Math.max(0, Math.min(10, Math.round(getParam('second', 2))));
      const opParam = lab.parameters.find((p) => p.id.toLowerCase().includes('operation'));
      const opVal = Math.round(getParam('operation', 1));
      const isAdd = opVal >= 1;
      const result = isAdd ? firstGroup + secondGroup : Math.max(0, firstGroup - secondGroup);

      return (
        <div className="w-full rounded-[calc(var(--radius-card)*0.75)] border border-[var(--border)] bg-[var(--surface-subtle)] p-6 space-y-5">
          {opParam && (
            <div className="flex justify-center">
              <div className="inline-flex p-1 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-btn)]">
                <button
                  type="button"
                  onClick={() => setValues((prev) => ({...prev, [opParam.id]: 1}))}
                  className={`px-4 py-1.5 text-sm font-bold rounded-[calc(var(--radius-btn)*0.7)] cursor-pointer transition-colors ${
                    isAdd ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  + Add
                </button>
                <button
                  type="button"
                  onClick={() => setValues((prev) => ({...prev, [opParam.id]: 0}))}
                  className={`px-4 py-1.5 text-sm font-bold rounded-[calc(var(--radius-btn)*0.7)] cursor-pointer transition-colors ${
                    !isAdd ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  − Subtract
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-5">
            <div className="p-4 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] min-w-[140px]">
              <div className="flex flex-wrap gap-2 justify-center">
                {Array.from({length: firstGroup}, (_, i) => (
                  <span
                    key={i}
                    className="h-9 w-9 rounded-[12px] bg-orange-500 text-white font-display font-bold text-sm flex items-center justify-center shadow-sm"
                  >
                    {i + 1}
                  </span>
                ))}
                {firstGroup === 0 && <span className="text-xs text-[var(--ink-soft)]">0</span>}
              </div>
              <div className="text-center text-sm font-mono font-bold mt-2 text-[var(--ink)]">{firstGroup}</div>
            </div>

            <span className="font-display text-3xl font-extrabold text-[var(--accent)]">
              {isAdd ? '+' : '−'}
            </span>

            <div className="p-4 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] min-w-[140px]">
              <div className="flex flex-wrap gap-2 justify-center">
                {Array.from({length: secondGroup}, (_, i) => (
                  <span
                    key={i}
                    className="h-9 w-9 rounded-[12px] bg-sky-500 text-white font-display font-bold text-sm flex items-center justify-center shadow-sm"
                  >
                    {i + 1}
                  </span>
                ))}
                {secondGroup === 0 && <span className="text-xs text-[var(--ink-soft)]">0</span>}
              </div>
              <div className="text-center text-sm font-mono font-bold mt-2 text-[var(--ink)]">{secondGroup}</div>
            </div>

            <span className="font-display text-3xl font-extrabold text-[var(--ink-muted)]">=</span>

            <div className="p-4 rounded-[20px] bg-[var(--accent-soft)] border border-[var(--accent)] min-w-[160px]">
              <div className="flex flex-wrap gap-1.5 justify-center">
                {Array.from({length: result}, (_, i) => (
                  <span
                    key={i}
                    className="h-8 w-8 rounded-[10px] bg-emerald-500 text-white font-display font-bold text-xs flex items-center justify-center"
                  >
                    {i + 1}
                  </span>
                ))}
                {result === 0 && <span className="text-xs text-[var(--ink-soft)]">0</span>}
              </div>
              <div className="text-center text-lg font-mono font-bold mt-2 text-[var(--ink)]">
                {firstGroup} {isAdd ? '+' : '−'} {secondGroup} = {result}
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (lab.labType === 'physics_motion' || lab.labType === 'chemistry_reaction') {
      return (
        <div
          onClick={() => setIsPlaying((p) => !p)}
          role="button"
          tabIndex={0}
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              setIsPlaying((p) => !p);
            }
          }}
          className="relative w-full overflow-hidden rounded-[calc(var(--radius-card)*0.75)] border border-[var(--border)] bg-[var(--surface-subtle)] cursor-pointer select-none"
        >
          <canvas ref={canvasRef} width={680} height={360} className="w-full h-auto block" />
          {!isPlaying && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
              <div className="h-14 w-14 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white shadow-lg">
                <Play className="h-6 w-6 fill-white ml-0.5" />
              </div>
            </div>
          )}
        </div>
      );
    }

    if (lab.labType === 'physics_circuit') {
      const flowDuration = Math.max(0.35, Math.min(3.5, 2.2 / Math.max(0.25, current)));
      const bulbOpacity = Math.min(1, Math.max(0.18, power / 36));
      return (
        <div className="w-full rounded-[calc(var(--radius-card)*0.75)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex p-1 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-btn)]">
              {(['single', 'series', 'parallel'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCircuitMode(m)}
                  className={`px-3 py-1 text-xs font-medium capitalize rounded-[calc(var(--radius-btn)*0.7)] cursor-pointer transition-colors ${
                    circuitMode === m
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="font-mono tabular-nums text-xs text-[var(--ink-muted)]">
              R<sub>eq</sub> = {rEq.toFixed(2)} Ω · I = {current.toFixed(2)} A · P = {power.toFixed(1)} W
            </div>
          </div>

          <svg viewBox="0 0 600 280" className="w-full h-auto">
            <rect x="70" y="55" width="460" height="170" rx="12" fill="none" stroke={isDark ? '#334155' : '#94a3b8'} strokeWidth="4" />
            <rect
              x="70"
              y="55"
              width="460"
              height="170"
              rx="12"
              fill="none"
              stroke={isDark ? '#38bdf8' : '#0284c7'}
              strokeWidth="3"
              strokeDasharray="10 14"
              style={{animation: isPlaying ? `dashFlow ${flowDuration}s linear infinite` : 'none'}}
            />
            <rect x="44" y="108" width="52" height="64" rx="8" fill={isDark ? '#1e293b' : '#ffffff'} stroke="var(--accent)" strokeWidth="2.5" />
            <text x="70" y="137" textAnchor="middle" fill="var(--ink)" fontSize="13" fontWeight="700" fontFamily="IBM Plex Mono, monospace">{voltage}V</text>
            <text x="70" y="155" textAnchor="middle" fill="var(--ink-soft)" fontSize="10">DC</text>
            <circle cx="530" cy="140" r="28" fill="#fbbf24" fillOpacity={bulbOpacity} stroke="#d97706" strokeWidth="2.5" />
            <circle cx="530" cy="140" r="12" fill="#fef3c7" />
            <text x="530" y="185" textAnchor="middle" fill="var(--ink)" fontSize="12" fontWeight="600" fontFamily="IBM Plex Mono, monospace">{power.toFixed(1)}W</text>
            {circuitMode === 'single' && (
              <g>
                <rect x="240" y="37" width="120" height="36" rx="8" fill={isDark ? '#1e293b' : '#ffffff'} stroke="#0f766e" strokeWidth="2.5" />
                <text x="300" y="60" textAnchor="middle" fill="var(--ink)" fontSize="13" fontWeight="600" fontFamily="IBM Plex Mono, monospace">R₁ = {r1}Ω</text>
              </g>
            )}
            {circuitMode === 'series' && (
              <g>
                <rect x="175" y="37" width="105" height="36" rx="8" fill={isDark ? '#1e293b' : '#ffffff'} stroke="#0f766e" strokeWidth="2.5" />
                <text x="227" y="60" textAnchor="middle" fill="var(--ink)" fontSize="13" fontWeight="600" fontFamily="IBM Plex Mono, monospace">R₁ = {r1}Ω</text>
                <rect x="320" y="37" width="105" height="36" rx="8" fill={isDark ? '#1e293b' : '#ffffff'} stroke="#2563eb" strokeWidth="2.5" />
                <text x="372" y="60" textAnchor="middle" fill="var(--ink)" fontSize="13" fontWeight="600" fontFamily="IBM Plex Mono, monospace">R₂ = {r2}Ω</text>
              </g>
            )}
            {circuitMode === 'parallel' && (
              <g>
                <path d="M 190 55 L 190 105 L 410 105 L 410 55" fill="none" stroke={isDark ? '#38bdf8' : '#0284c7'} strokeWidth="3" />
                <rect x="245" y="37" width="110" height="36" rx="8" fill={isDark ? '#1e293b' : '#ffffff'} stroke="#0f766e" strokeWidth="2.5" />
                <text x="300" y="60" textAnchor="middle" fill="var(--ink)" fontSize="13" fontWeight="600" fontFamily="IBM Plex Mono, monospace">R₁ = {r1}Ω</text>
                <rect x="245" y="87" width="110" height="36" rx="8" fill={isDark ? '#1e293b' : '#ffffff'} stroke="#2563eb" strokeWidth="2.5" />
                <text x="300" y="110" textAnchor="middle" fill="var(--ink)" fontSize="13" fontWeight="600" fontFamily="IBM Plex Mono, monospace">R₂ = {r2}Ω</text>
              </g>
            )}
          </svg>
        </div>
      );
    }

    if (lab.labType === 'fraction_ratio') {
      const totalEqDen = den * mult;
      const totalEqNum = clampedNum * mult;
      const pieAngle = (clampedNum / den) * 360;
      return (
        <div className="w-full rounded-[calc(var(--radius-card)*0.75)] border border-[var(--border)] bg-[var(--surface-subtle)] p-6 flex flex-col gap-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
            <div className="flex flex-col items-center gap-3">
              <div
                className="w-40 h-40 rounded-full border-4 border-[var(--surface)] shadow-sm"
                style={{
                  background: `conic-gradient(var(--accent) 0deg ${pieAngle}deg, ${isDark ? '#1e293b' : '#e2e8f0'} ${pieAngle}deg 360deg)`,
                }}
                aria-label={`${clampedNum} out of ${den} shaded`}
              />
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">
                {clampedNum}/{den} = {((clampedNum / den) * 100).toFixed(0)}%
              </span>
            </div>

            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-[var(--ink-soft)] mb-1.5">
                  Original ({clampedNum} of {den})
                </div>
                <div className="grid gap-1 h-10" style={{gridTemplateColumns: `repeat(${den}, 1fr)`}}>
                  {Array.from({length: den}, (_, i) => (
                    <div key={i} className={`rounded-[6px] transition-colors ${i < clampedNum ? 'bg-[var(--accent)]' : 'bg-[var(--surface)] border border-[var(--border)]'}`} />
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-[var(--ink-soft)] mb-1.5">
                  Equivalent ({totalEqNum} of {totalEqDen})
                </div>
                <div className="grid gap-0.5 h-10" style={{gridTemplateColumns: `repeat(${totalEqDen}, 1fr)`}}>
                  {Array.from({length: totalEqDen}, (_, i) => (
                    <div key={i} className={`rounded-[4px] transition-colors ${i < totalEqNum ? 'bg-[var(--accent-secondary)]' : 'bg-[var(--surface)] border border-[var(--border)]'}`} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const stages = lab.cycleStages?.length
      ? lab.cycleStages
      : [
          {label: 'Stage 1', description: 'Starting energy enters the system.'},
          {label: 'Stage 2', description: 'Transformation moves matter forward.'},
          {label: 'Stage 3', description: 'Active peak drives the visible effect.'},
          {label: 'Stage 4', description: 'Collection resets the natural loop.'},
        ];
    const activeCycleStage = stages[activeStage] || stages[0];

    return (
      <div className="w-full rounded-[calc(var(--radius-card)*0.75)] border border-[var(--border)] bg-[var(--surface-subtle)] p-6 flex flex-col gap-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {stages.slice(0, 4).map((st, idx) => {
            const active = idx === activeStage;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setActiveStage(idx);
                  setIsPlaying(false);
                }}
                className={`p-3.5 text-left rounded-[var(--radius-btn)] border transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] shadow-sm'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className={`text-xs font-mono tabular-nums ${active ? 'opacity-90' : 'text-[var(--ink-soft)]'}`}>0{idx + 1}</div>
                <div className="text-sm font-semibold mt-1">{st.label}</div>
              </button>
            );
          })}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[calc(var(--radius-card)*0.65)] p-5 flex items-center gap-5">
          <svg viewBox="0 0 120 120" className="w-24 h-24 shrink-0">
            <circle cx="60" cy="60" r="46" fill="none" stroke={isDark ? '#334155' : '#e2e8f0'} strokeWidth="8" />
            <circle
              cx="60"
              cy="60"
              r="46"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="8"
              strokeDasharray="72 220"
              strokeLinecap="round"
              transform={`rotate(${activeStage * 90 - 90} 60 60)`}
              style={{transition: 'transform 350ms cubic-bezier(0.16, 1, 0.3, 1)'}}
            />
            <text x="60" y="65" textAnchor="middle" fill="var(--ink)" fontSize="18" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
              {activeStage + 1}/4
            </text>
          </svg>
          <div>
            <h4 className="font-display text-lg font-bold text-[var(--ink)]">{activeCycleStage.label}</h4>
            <p className="text-sm text-[var(--ink-muted)] mt-1 leading-relaxed">{activeCycleStage.description}</p>
          </div>
        </div>
      </div>
    );
  };

  const cardContent = (
    <div
      className={
        embedded
          ? 'w-full bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] shadow-sm overflow-hidden animate-fade-up'
          : `w-full ${lab.labType === 'math_graph' ? 'max-w-7xl' : 'max-w-5xl'} max-h-[92vh] flex flex-col overflow-hidden bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] shadow-xl animate-fade-up`
      }
      onClick={embedded ? undefined : (e) => e.stopPropagation()}
    >
      <div className="shrink-0 flex items-start justify-between gap-4 p-4 sm:p-5 border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="min-w-0">
          {embedded && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer mb-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{backLabel}</span>
            </button>
          )}
          <div className="text-xs text-[var(--ink-soft)]">
            {lab.subject} · Class {lab.grade} ·{' '}
            {lab.labType === 'math_graph'
              ? mathTab === 'derivatives'
                ? 'Derivatives Workspace'
                : mathTab === 'limits'
                  ? 'Limits Workspace'
                  : mathTab === 'coefficients'
                    ? 'Coefficient Sliders'
                    : 'Equation Graph'
              : lab.isBuiltIn
                ? 'Interactive Lab'
                : lab.cached
                  ? 'Saved Offline'
                  : 'Live Lab'}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)] mt-0.5 truncate">
            {lab.title}
          </h2>
        </div>
        {!embedded && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lab"
            className="p-2 rounded-[var(--radius-btn)] text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className={embedded ? '' : 'flex-1 overflow-y-auto'}>
        {lab.labType === 'math_graph' ? (
          renderMathWorkspace()
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 sm:p-6">
            <div className="lg:col-span-8 flex flex-col gap-4">
              {renderStage()}
              {lab.equationLatex && (
                <div className="px-4 py-3 rounded-[calc(var(--radius-card)*0.65)] bg-[var(--accent-soft)] border border-[var(--border)] text-center overflow-x-auto">
                  <KaTeXFormula latex={lab.equationLatex} display />
                </div>
              )}
            </div>

            <div className="lg:col-span-4 flex flex-col gap-5">
              <p className="text-sm text-[var(--ink-muted)] leading-relaxed">{lab.summary}</p>

              {(lab.labType === 'physics_circuit' ||
                lab.labType === 'physics_motion' ||
                lab.labType === 'chemistry_reaction' ||
                lab.labType === 'science_cycle') && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-medium rounded-[var(--radius-btn)] cursor-pointer transition-colors"
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setValues(initialValues);
                      setSimTick(0);
                      setActiveStage(0);
                    }}
                    aria-label="Reset lab"
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)] text-sm font-medium rounded-[var(--radius-btn)] cursor-pointer transition-colors"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset</span>
                  </button>
                </div>
              )}

              {(lab.labType === 'physics_circuit' ||
                lab.labType === 'physics_motion' ||
                lab.labType === 'chemistry_reaction' ||
                lab.labType === 'fraction_ratio') && (
                <div className="p-3.5 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-btn)] space-y-2">
                  <div className="text-xs font-bold text-[var(--ink)]">Live Results</div>
                  {lab.labType === 'physics_circuit' && (
                    <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs tabular-nums">
                      <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                        <div className="text-[10px] text-[var(--ink-soft)]">R_eq</div>
                        <div className="font-bold text-[var(--ink)]">{rEq.toFixed(1)}Ω</div>
                      </div>
                      <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                        <div className="text-[10px] text-[var(--ink-soft)]">Current</div>
                        <div className="font-bold text-[var(--accent)]">{current.toFixed(2)}A</div>
                      </div>
                      <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                        <div className="text-[10px] text-[var(--ink-soft)]">Power</div>
                        <div className="font-bold text-amber-600 dark:text-amber-400">{power.toFixed(1)}W</div>
                      </div>
                    </div>
                  )}
                  {lab.labType === 'physics_motion' && (() => {
                    const u = Math.max(5, getParam('velocity', 25));
                    const deg = Math.max(5, Math.min(85, getParam('angle', 45)));
                    const g = Math.max(1.5, getParam('gravity', 9.8));
                    const rad = (deg * Math.PI) / 180;
                    const range = (u * u * Math.sin(2 * rad)) / g;
                    const maxH = (u * u * Math.sin(rad) ** 2) / (2 * g);
                    const totalT = (2 * u * Math.sin(rad)) / g;
                    return (
                      <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs tabular-nums">
                        <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                          <div className="text-[10px] text-[var(--ink-soft)]">Range</div>
                          <div className="font-bold text-[var(--accent)]">{range.toFixed(1)}m</div>
                        </div>
                        <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                          <div className="text-[10px] text-[var(--ink-soft)]">Height</div>
                          <div className="font-bold text-[var(--ink)]">{maxH.toFixed(1)}m</div>
                        </div>
                        <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                          <div className="text-[10px] text-[var(--ink-soft)]">Time</div>
                          <div className="font-bold text-[var(--ink)]">{totalT.toFixed(2)}s</div>
                        </div>
                      </div>
                    );
                  })()}
                  {lab.labType === 'chemistry_reaction' && (() => {
                    const temp = Math.max(200, getParam('temperature', 350));
                    const ea = Math.max(5, getParam('activation', 35));
                    const yieldPct = Math.min(95, Math.max(8, Math.exp(-ea / (temp * 0.09)) * 100));
                    const rateFactor = (temp / 300) * 1.4;
                    return (
                      <div className="grid grid-cols-2 gap-2 text-center font-mono text-xs tabular-nums">
                        <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                          <div className="text-[10px] text-[var(--ink-soft)]">Effective Yield</div>
                          <div className="font-bold text-teal-600 dark:text-teal-400">{yieldPct.toFixed(0)}%</div>
                        </div>
                        <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                          <div className="text-[10px] text-[var(--ink-soft)]">Collision Speed</div>
                          <div className="font-bold text-[var(--accent)]">{rateFactor.toFixed(2)}×</div>
                        </div>
                      </div>
                    );
                  })()}
                  {lab.labType === 'fraction_ratio' && (
                    <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs tabular-nums">
                      <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                        <div className="text-[10px] text-[var(--ink-soft)]">Decimal</div>
                        <div className="font-bold text-[var(--ink)]">{(clampedNum / den).toFixed(2)}</div>
                      </div>
                      <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                        <div className="text-[10px] text-[var(--ink-soft)]">Percent</div>
                        <div className="font-bold text-[var(--accent)]">{((clampedNum / den) * 100).toFixed(0)}%</div>
                      </div>
                      <div className="p-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
                        <div className="text-[10px] text-[var(--ink-soft)]">Equivalent</div>
                        <div className="font-bold text-[var(--ink)]">{clampedNum * mult}/{den * mult}</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-4">
                {lab.parameters
                  .filter((p) => !(lab.labType === 'counting_blocks' && p.id.toLowerCase().includes('operation')))
                  .map((param) => {
                    const val = values[param.id] ?? param.defaultValue;
                    return (
                      <div key={param.id}>
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <label htmlFor={`lab-param-${param.id}`} className="font-medium text-[var(--ink-muted)]">
                            {param.label}
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={param.min}
                              max={param.max}
                              step={param.step}
                              value={val}
                              onChange={(e) => {
                                const n = Number(e.target.value);
                                if (Number.isFinite(n)) {
                                  setValues((prev) => ({
                                    ...prev,
                                    [param.id]: Math.max(param.min, Math.min(param.max, n)),
                                  }));
                                }
                              }}
                              aria-label={`${param.label} value`}
                              className="w-16 px-1.5 py-0.5 text-right font-mono text-xs font-semibold tabular-nums bg-[var(--surface)] border border-[var(--border-strong)] rounded-[6px] text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                            />
                            {param.unit && <span className="text-[var(--ink-soft)] font-mono">{param.unit}</span>}
                          </div>
                        </div>
                        <input
                          id={`lab-param-${param.id}`}
                          type="range"
                          min={param.min}
                          max={param.max}
                          step={param.step}
                          value={val}
                          onChange={(e) =>
                            setValues((prev) => ({...prev, [param.id]: Number(e.target.value)}))
                          }
                          className="w-full accent-[var(--accent)] cursor-pointer"
                        />
                      </div>
                    );
                  })}
              </div>

              <div className="pt-4 border-t border-[var(--border)]">
                <div className="text-xs font-semibold text-[var(--ink)] mb-1">Try Observing</div>
                <p className="text-xs text-[var(--ink-soft)] leading-relaxed">
                  {lab.observationPrompt}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return cardContent;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={lab.title}
      onClick={onClose}
    >
      {cardContent}
    </div>
  );
};
