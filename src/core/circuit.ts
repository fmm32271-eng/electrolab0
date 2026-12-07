// Single shared circuit model: placed components + wires -> nets -> solver netlist.
import { UnionFind, applyBoardConnectivity, isValidHole, railHole } from './breadboard.ts';
import type { BoardSpec, HoleId } from './breadboard.ts';
import { solveDC } from './solver.ts';
import type { Element, DcResult } from './solver.ts';

export type Part =
  | { type: 'resistor'; id: string; pins: [HoleId, HoleId]; ohms: number }
  | { type: 'led'; id: string; pins: [HoleId, HoleId]; /* [anode, cathode] */ Is?: number; n?: number }
  | { type: 'battery'; id: string; pins: [HoleId, HoleId]; /* [+, -] */ volts: number };
export interface Wire { id: string; a: HoleId; b: HoleId; color: string }
export interface Circuit { board: BoardSpec; parts: Part[]; wires: Wire[] }

export const LED_PRESETS = { red: { Is: 1e-18, n: 2 } }; // Vf ~ 1.9-2.0 V at ~10 mA

export function validate(c: Circuit): string[] {
  const errs: string[] = [];
  const pts = [...c.parts.flatMap(p => p.pins), ...c.wires.flatMap(w => [w.a, w.b])];
  for (const h of pts) if (!isValidHole(c.board, h)) errs.push(`Invalid hole ${h}`);
  for (const p of c.parts) if (p.pins[0] === p.pins[1]) errs.push(`${p.id}: pins in same hole`);
  return errs;
}

export function netOf(c: Circuit) {
  const uf = new UnionFind();
  applyBoardConnectivity(uf, c.board);
  for (const w of c.wires) uf.union(w.a, w.b);
  return (h: HoleId) => uf.find(h);
}

/** Ground = the negative rail (bot-); battery/source negative is wired there by the user. */
export function simulate(c: Circuit, groundHole: HoleId = railHole('bot-', 1)) {
  const errs = validate(c);
  if (errs.length) throw new Error(errs.join('; '));
  const net = netOf(c);
  const ids = new Map<string, number>([[net(groundHole), 0]]);
  const idx = (h: HoleId) => { const r = net(h); if (!ids.has(r)) ids.set(r, ids.size); return ids.get(r)!; };
  const els: Element[] = c.parts.map(p => {
    const [a, b] = [idx(p.pins[0]), idx(p.pins[1])];
    if (p.type === 'resistor') return { kind: 'R', id: p.id, a, b, ohms: p.ohms };
    if (p.type === 'led') return { kind: 'D', id: p.id, a, k: b, Is: p.Is ?? LED_PRESETS.red.Is, n: p.n ?? LED_PRESETS.red.n };
    return { kind: 'V', id: p.id, p: a, n: b, volts: p.volts };
  });
  const res: DcResult = solveDC(ids.size, els);
  return { ...res, nodeVoltage: (h: HoleId) => res.v[ids.get(net(h)) ?? -1] };
}
