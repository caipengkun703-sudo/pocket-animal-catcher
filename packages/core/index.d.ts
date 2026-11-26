export interface Ball {
  id: number;
  /** Zero-based index in the level palette. */
  c: number;
  /** Remaining capacity; initial capacity is stored as n in level JSON. */
  n: number;
  bond?: number;
  serial?: number;
  ready?: boolean;
  running?: boolean;
  display?: number;
}
export interface State {
  /** Row-major square board; -1 means transparent/removed. */
  a: number[];
  /** Four columns, each ordered top to bottom. */
  q: Ball[][];
  /** Occupied slots ordered by selection time. No null entries. */
  ss: Ball[];
  bondsActivated?: number;
  bondTrySignature?: string;
}
export interface RulesConfig {
  size: number;
  levelIndex: number;
  /** Base seed, not base + levelIndex. */
  seed?: number;
  bondMilestones?: number[];
}
export interface LegacyProof {
  path: number[] | null;
  visits: number;
  status: 'solved' | 'unknown' | 'unsolvable';
}
export interface GenerationReport {
  q: Ball[][];
  proof: LegacyProof;
  bondCount: number;
  metrics: { peak: number; pressure: number };
  ballCount: number;
  smallBalls: number;
}
export interface BondContext {
  grid: number[];
  queue: Ball[][];
  slots: (Ball | null)[];
  total: number;
  bondsActivated?: number;
  bondTrySignature?: string;
  done?: boolean;
  active?: number;
  arrivals?: number;
  netBusy?: boolean;
}
export interface BondResult {
  activated: boolean;
  bondsActivated: number;
  bondTrySignature: string;
  freshBondIds: number[];
  proof: LegacyProof | null;
  probeVisits: number;
}
export interface ValidationOptions {
  /** Maximum main search states; legacy bond probes have separate fixed budgets. */
  budget?: number;
  /** Fixed slot count for a validation run, defaults to the original five. */
  capacity?: number;
  total?: number;
  bondsActivated?: number;
}
export interface BondEvent { step: number; ids: number[] }
export interface RuntimeProof {
  path: number[] | null;
  visits: number;
  probeVisits: number;
  status: 'solved' | 'unsolved' | 'budget';
  verified: boolean;
  bondEvents?: BondEvent[];
}
export interface ReplayResult {
  valid: boolean;
  reason: 'trailing-actions' | 'illegal-selection' | 'win' | 'incomplete';
  step: number;
  state: State;
  events: BondEvent[];
  probeVisits: number;
}
export type CaptureSlot = { kind: 'running' | 'idle' } | { kind: 'capture' | 'waiting'; index: number };
export interface NetPlan { color: number; pixels: number[]; queue: Ball[][]; slots: (Ball | null)[] }
export interface Rules {
  readonly size: number;
  readonly levelIndex: number;
  readonly seed: number;
  readonly milestones: number[];
  exposed(a: number[], i: number): boolean;
  exposedColorInColumn(a: number[], c: number, x: number): number;
  nextColumnCapture(a: number[], c: number, lockedColumn?: number): number;
  /** Mutates board in place and returns removed pixel count. */
  consume(a: number[], c: number, n: number): number;
  topPairColumns(state: Pick<State, 'q' | 'ss'>, column: number, capacity?: number): number[] | null;
  /** Historical planning transition; retained only for migration fidelity. */
  advance(state: State, column: number, capacity?: number): State | null;
  outcome(state: State, capacity?: number): 'win' | 'lose' | 'play';
  /** Historical solver used by queue generation and legacy bond safety probes. */
  solve(initial: State, budget?: number, capacity?: number): LegacyProof;
  rng(seed: number): () => number;
  /** Pass base seed + levelIndex to reproduce the default old queue. */
  generate(a: number[], seed?: number, difficulty?: number): GenerationReport;
  rebalanceNetColor(queue: Ball[][], slots: (Ball | null)[], color: number, count: number, mode?: number): { q: Ball[][]; ss: (Ball | null)[] } | null;
  netTrial(grid: number[], color: number, target: number, random?: () => number): { a: number[]; pixels: number[] };
  findBalancedNetPlan(grid: number[], queue: Ball[][], slots: (Ball | null)[], available: number[], random?: () => number): NetPlan | null;
  /** Mutates only queue bond fields, not pixels or capacities. */
  activateBonds(context: BondContext): BondResult;
  selection(queue: Ball[][], slots: (Ball | null)[], column: number, row?: number, grabMode?: boolean): { c: number; row: number }[] | null;
  nextCaptureSlot(grid: number[], slots: (Ball | null)[]): CaptureSlot;
  settle(initial: State): State;
  advanceRuntime(initial: State, column: number, capacity?: number): State | null;
  validateSolution(initial: State, path: number[], options?: ValidationOptions): ReplayResult;
  solveLevel(initial: State, options?: ValidationOptions): RuntimeProof;
}
export function cloneState(state: State): State;
export function createRules(config: RulesConfig): Readonly<Rules>;
