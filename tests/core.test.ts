import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hole, railHole, HALF_BOARD, UnionFind, applyBoardConnectivity } from '../src/core/breadboard.ts';
import { solveDC } from '../src/core/solver.ts';
import { simulate, validate } from '../src/core/circuit.ts';
import type { Circuit } from '../src/core/circuit.ts';
const near = (a: number, b: number, tol: number, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} got ${a}, want ${b}±${tol}`);

test('breadboard: column strips connect a-e and f-j, not across the gap', () => {
  const uf = new UnionFind(); applyBoardConnectivity(uf, HALF_BOARD);
  assert.equal(uf.find(hole(5, 'a')), uf.find(hole(5, 'e')));
  assert.equal(uf.find(hole(5, 'f')), uf.find(hole(5, 'j')));
  assert.notEqual(uf.find(hole(5, 'e')), uf.find(hole(5, 'f')));
  assert.notEqual(uf.find(hole(5, 'a')), uf.find(hole(6, 'a')));
  assert.equal(uf.find(railHole('top+', 1)), uf.find(railHole('top+', 30)));
  assert.notEqual(uf.find(railHole('top+', 1)), uf.find(railHole('top-', 1)));
});
test('voltage divider 10V, 1k/3k -> 7.5V', () => {
  const r = solveDC(3, [{ kind: 'V', id: 'V1', p: 1, n: 0, volts: 10 }, { kind: 'R', id: 'R1', a: 1, b: 2, ohms: 1000 }, { kind: 'R', id: 'R2', a: 2, b: 0, ohms: 3000 }]);
  assert.ok(r.converged); near(r.v[2], 7.5, 1e-6); near(r.currents.R1, 2.5e-3, 1e-9); near(r.currents.V1, 2.5e-3, 1e-9);
});
test('parallel resistors 1k||1k from 5V draw 10mA', () => {
  const r = solveDC(2, [{ kind: 'V', id: 'V', p: 1, n: 0, volts: 5 }, { kind: 'R', id: 'a', a: 1, b: 0, ohms: 1000 }, { kind: 'R', id: 'b', a: 1, b: 0, ohms: 1000 }]);
  near(r.currents.V, 0.01, 1e-9);
});
test('KCL at a node', () => {
  const r = solveDC(3, [{ kind: 'V', id: 'V', p: 1, n: 0, volts: 9 }, { kind: 'R', id: 'R1', a: 1, b: 2, ohms: 330 }, { kind: 'R', id: 'R2', a: 2, b: 0, ohms: 470 }, { kind: 'R', id: 'R3', a: 2, b: 0, ohms: 680 }]);
  near(r.currents.R1 - r.currents.R2 - r.currents.R3, 0, 1e-9);
});
test('diode matches analytic Shockley solution', () => {
  const Is = 1e-14, n = 1, Vs = 5, R = 1000;
  const r = solveDC(3, [{ kind: 'V', id: 'V', p: 1, n: 0, volts: Vs }, { kind: 'R', id: 'R', a: 1, b: 2, ohms: R }, { kind: 'D', id: 'D', a: 2, k: 0, Is, n }]);
  assert.ok(r.converged);
  const vd = r.v[2], resid = (Vs - vd) / R - Is * (Math.exp(vd / (n * 0.025852)) - 1);
  near(resid, 0, 1e-9); assert.ok(vd > 0.6 && vd < 0.8);
});
test('FIRST MILESTONE: 9V battery + 330R + LED on breadboard', () => {
  const c: Circuit = {
    board: HALF_BOARD,
    parts: [
      { type: 'battery', id: 'B1', pins: [railHole('top+', 1), railHole('bot-', 1)], volts: 9 },
      { type: 'resistor', id: 'R1', pins: [hole(10, 'a'), hole(15, 'a')], ohms: 330 },
      { type: 'led', id: 'LED1', pins: [hole(15, 'c'), hole(20, 'c')] },
    ],
    wires: [
      { id: 'w1', a: railHole('top+', 5), b: hole(10, 'e'), color: 'red' },
      { id: 'w2', a: hole(20, 'a'), b: railHole('bot-', 9), color: 'black' },
    ],
  };
  assert.deepEqual(validate(c), []);
  const r = simulate(c);
  assert.ok(r.converged, 'converged');
  const vf = r.nodeVoltage(hole(15, 'a')) - 0 - (r.nodeVoltage(hole(20, 'c')));
  const iLed = r.currents.LED1;
  near(r.currents.R1, iLed, 1e-9, 'series current');
  near((9 - r.nodeVoltage(hole(15, 'a'))) / 330, iLed, 1e-9, 'Ohm on R1');
  assert.ok(vf > 1.7 && vf < 2.3, `LED Vf ${vf}`);
  near(iLed, (9 - vf) / 330, 1e-6); // ≈ 21 mA
  console.log(`  LED Vf=${vf.toFixed(3)} V, I=${(iLed * 1e3).toFixed(2)} mA, iterations=${r.iterations}`);
});
test('floating/unwired LED circuit without return path is detected or zero current', () => {
  const c: Circuit = { board: HALF_BOARD, parts: [
    { type: 'battery', id: 'B1', pins: [railHole('top+', 1), railHole('bot-', 1)], volts: 9 },
    { type: 'led', id: 'L', pins: [hole(3, 'a'), hole(4, 'a')] }], wires: [] };
  const r = simulate(c); near(r.currents.L, 0, 1e-9);
});
test('invalid hole rejected', () => {
  const c: Circuit = { board: HALF_BOARD, parts: [{ type: 'resistor', id: 'R', pins: [hole(99, 'a'), hole(1, 'a')], ohms: 1 }], wires: [] };
  assert.ok(validate(c).length > 0);
});
