// Breadboard electrical model: holes -> nets via real internal contact structure.
export type HoleId = string; // "c5:a" (column 5, row a) or "rail:top+:7"
export interface BoardSpec { name: string; columns: number; railSegments: number }
export const HALF_BOARD: BoardSpec = { name: 'half', columns: 30, railSegments: 1 };
export const FULL_BOARD: BoardSpec = { name: 'full', columns: 63, railSegments: 1 };
export const ROWS_TOP = ['a', 'b', 'c', 'd', 'e'] as const;
export const ROWS_BOTTOM = ['f', 'g', 'h', 'i', 'j'] as const;
export const RAILS = ['top+', 'top-', 'bot+', 'bot-'] as const;

export const hole = (col: number, row: string): HoleId => `c${col}:${row}`;
export const railHole = (rail: string, i: number): HoleId => `rail:${rail}:${i}`;

export class UnionFind {
  private p = new Map<string, string>();
  find(x: string): string {
    if (!this.p.has(x)) this.p.set(x, x);
    let r = x;
    while (this.p.get(r) !== r) r = this.p.get(r)!;
    while (this.p.get(x) !== r) { const n = this.p.get(x)!; this.p.set(x, r); x = n; }
    return r;
  }
  union(a: string, b: string) { this.p.set(this.find(a), this.find(b)); }
}

/** Apply the board's internal contacts: a-e strip and f-j strip per column; each rail is one continuous strip. */
export function applyBoardConnectivity(uf: UnionFind, spec: BoardSpec) {
  for (let c = 1; c <= spec.columns; c++) {
    for (const r of ROWS_TOP.slice(1)) uf.union(hole(c, 'a'), hole(c, r));
    for (const r of ROWS_BOTTOM.slice(1)) uf.union(hole(c, 'f'), hole(c, r));
  }
  for (const rail of RAILS) for (let i = 2; i <= spec.columns; i++) uf.union(railHole(rail, 1), railHole(rail, i));
}
export function isValidHole(spec: BoardSpec, id: HoleId): boolean {
  const m = /^c(\d+):([a-j])$/.exec(id);
  if (m) return +m[1] >= 1 && +m[1] <= spec.columns;
  const r = /^rail:(top\+|top-|bot\+|bot-):(\d+)$/.exec(id);
  return !!r && +r[2] >= 1 && +r[2] <= spec.columns;
}
