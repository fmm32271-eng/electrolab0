// Modified Nodal Analysis DC operating point with Newton-Raphson for diodes.
export interface Resistor { kind: 'R'; id: string; a: number; b: number; ohms: number }
export interface VSource { kind: 'V'; id: string; p: number; n: number; volts: number }
export interface Diode { kind: 'D'; id: string; a: number; k: number; Is: number; n: number }
export type Element = Resistor | VSource | Diode;
export interface DcResult { converged: boolean; iterations: number; v: number[]; currents: Record<string, number> }
const VT = 0.025852, GMIN = 1e-12;

export function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    if (Math.abs(A[piv][i]) < 1e-18) throw new Error('Singular matrix: floating node or voltage-source loop');
    [A[i], A[piv]] = [A[piv], A[i]]; [b[i], b[piv]] = [b[piv], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      if (f === 0) continue;
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}

/** Node 0 is ground. Returns v[0..nodes-1] (v[0]=0). */
export function solveDC(nodes: number, els: Element[], maxIter = 200): DcResult {
  const vs = els.filter((e): e is VSource => e.kind === 'V');
  const N = nodes - 1, size = N + vs.length;
  let v = new Array(nodes).fill(0);
  const vcrit = (d: Diode) => d.n * VT * Math.log((d.n * VT) / (Math.SQRT2 * d.Is));
  for (let it = 1; it <= maxIter; it++) {
    const A = Array.from({ length: size }, () => new Array(size).fill(0));
    const z = new Array(size).fill(0);
    const stamp = (i: number, j: number, g: number) => { if (i > 0 && j > 0) A[i - 1][j - 1] += g; };
    const cond = (a: number, b: number, g: number) => { stamp(a, a, g); stamp(b, b, g); stamp(a, b, -g); stamp(b, a, -g); };
    const inj = (n: number, i: number) => { if (n > 0) z[n - 1] += i; };
    for (let i = 1; i < nodes; i++) A[i - 1][i - 1] += GMIN;
    for (const e of els) {
      if (e.kind === 'R') cond(e.a, e.b, 1 / e.ohms);
      else if (e.kind === 'D') {
        const vd = v[e.a] - v[e.k], nVt = e.n * VT;
        const ex = Math.exp(Math.min(vd / nVt, 60)), id = e.Is * (ex - 1), g = (e.Is / nVt) * ex + GMIN;
        cond(e.a, e.k, g);
        const ieq = id - g * vd; inj(e.a, -ieq); inj(e.k, ieq);
      }
    }
    vs.forEach((s, j) => {
      const r = N + j;
      if (s.p > 0) { A[r][s.p - 1] += 1; A[s.p - 1][r] += 1; }
      if (s.n > 0) { A[r][s.n - 1] -= 1; A[s.n - 1][r] -= 1; }
      z[r] = s.volts;
    });
    const x = solveLinear(A, z);
    const nv = [0, ...x.slice(0, N)];
    // Newton damping: scale the step so no diode voltage jumps past its critical region
    let alpha = 1;
    for (const e of els) if (e.kind === 'D') {
      const old = v[e.a] - v[e.k], nw = nv[e.a] - nv[e.k], vc = vcrit(e);
      if (nw > vc && nw - old > 2 * e.n * VT) {
        const lim = old > 0 ? old + e.n * VT * Math.log(1 + (nw - old) / (e.n * VT)) : vc;
        alpha = Math.min(alpha, Math.max((lim - old) / (nw - old), 0.01));
      }
    }
    if (alpha < 1) for (let i = 0; i < nodes; i++) nv[i] = v[i] + alpha * (nv[i] - v[i]);
    const err = Math.max(...nv.map((q, i) => Math.abs(q - v[i])));
    v = nv;
    if (err < 1e-9 && it > 1 && alpha === 1) {
      const currents: Record<string, number> = {};
      for (const e of els) {
        if (e.kind === 'R') currents[e.id] = (v[e.a] - v[e.b]) / e.ohms;
        if (e.kind === 'D') currents[e.id] = e.Is * (Math.exp((v[e.a] - v[e.k]) / (e.n * VT)) - 1);
      }
      vs.forEach((s, j) => { currents[s.id] = -x[N + j]; }); // current delivered by source
      return { converged: true, iterations: it, v, currents };
    }
  }
  return { converged: false, iterations: maxIter, v, currents: {} };
}
