// rdsi.ts — Rotor Dynamic Stability Index (RDSI)
//
// Weighted composite score 0–100 based on 7 engineering factors.
//
// Formula from spec §17:
//   RDSI = 0.25 × CriticalSpeedMargin
//        + 0.20 × ModalSeparation
//        + 0.15 × ShaftStiffnessFactor
//        + 0.15 × DeflectionFactor
//        + 0.10 × DiscDistributionFactor
//        + 0.10 × MassBalanceFactor
//        + 0.05 × OperatingMargin
//
// References:
//   Vance (1988), Rao (1995), ISO 14694 for stability margin guidelines.

import type { ShaftParams, DiscConfig } from './femSolver';
import { discMassKg } from './femSolver';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RdsiBreakdown {
  critSpeedMargin:  number;  // 0-1
  modalSeparation:  number;  // 0-1
  shaftStiffness:   number;  // 0-1
  deflectionFactor: number;  // 0-1
  discDistribution: number;  // 0-1
  massBalance:      number;  // 0-1
  operatingMargin:  number;  // 0-1
}

export interface RdsiResult {
  score:       number;         // 0-100
  label:       string;
  color:       string;
  bg:          string;
  breakdown:   RdsiBreakdown;
  explanation: string;
  slenderness: number;         // L/D shaft slenderness ratio
  specificStiffness: number;   // EI / (rhoA L^4) — dimensional stiffness parameter
  discMassRatio: number;       // total disc mass / shaft mass
  safeOperatingRpm: number;    // 80 % of CS1
}

interface MinimalFemResult {
  naturalFrequenciesHz: number[];
  criticalSpeedsRpm:    number[];
  modeShapes?:          number[][];
}

// ── Weights (from spec) ───────────────────────────────────────────────────────

const W = {
  critSpeedMargin:  0.25,
  modalSeparation:  0.20,
  shaftStiffness:   0.15,
  deflectionFactor: 0.15,
  discDistribution: 0.10,
  massBalance:      0.10,
  operatingMargin:  0.05,
} as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

// ── Component computations ────────────────────────────────────────────────────

/** 1 — Critical speed margin (higher CS1 = better) */
function critSpeedMarginFactor(cs1: number): number {
  // Reference: 5 000 rpm. 1.0 at or above reference, scales linearly below.
  return clamp01(cs1 / 5000);
}

/** 2 — Modal separation index (gap between CS1 and CS2) */
function modalSeparationFactor(cs1: number, cs2: number): number {
  if (cs1 <= 0) return 0;
  const msi = (cs2 - cs1) / cs1; // fraction; 2.0 = 200%
  return clamp01(msi / 2);        // 200 % gap → 1.0
}

/** 3 — Shaft stiffness (midspan stiffness / reference) */
function shaftStiffnessFactor(shaft: ShaftParams): number {
  const E  = shaft.E_GPa * 1e9;
  const d  = shaft.diameterMm / 1000;
  const L  = shaft.lengthMm / 1000;
  const I  = (Math.PI * d ** 4) / 64;
  const EI = E * I;
  // Simply-supported midspan stiffness: K = 48EI/L³
  const kShaft = (48 * EI) / (L ** 3);
  // Reference: 20 MN/m  (steel ⌀40 × 500 mm shaft ≈ 19.3 MN/m)
  const kRef = 20e6;
  return clamp01(kShaft / kRef);
}

/** 4 — Deflection factor (lower static deflection = higher score) */
function deflectionFactor(shaft: ShaftParams, discs: DiscConfig[]): number {
  const E  = shaft.E_GPa * 1e9;
  const d  = shaft.diameterMm / 1000;
  const L  = shaft.lengthMm / 1000;
  const I  = (Math.PI * d ** 4) / 64;
  const EI = E * I;

  const totalW = discs.reduce((s, disc) => s + discMassKg(disc) * 9.81, 0);
  if (totalW <= 0) return 1.0; // no discs → no deflection

  // Conservative: assume all disc load at midspan (worst case)
  const delta = (totalW * L ** 3) / (48 * EI); // m
  // Reference: 1 mm deflection = 0.5 score, 0 = 1.0, ≥2 mm = 0
  const deltaRef = 0.002; // 2 mm
  return clamp01(1 - delta / deltaRef);
}

/** 5 — Disc distribution (how evenly spread across the span) */
function discDistributionFactor(discs: DiscConfig[]): number {
  const N = discs.length;
  if (N <= 1) return 1.0; // single disc — no distribution concern
  const sorted = [...discs.map(d => d.positionFrac)].sort((a, b) => a - b);
  let dev = 0;
  for (let i = 0; i < N; i++) {
    const ideal = (i + 1) / (N + 1);
    dev += Math.abs((sorted[i] ?? 0.5) - ideal);
  }
  const avgDev = dev / N; // average positional deviation
  // ≥0.25 average deviation → score 0
  return clamp01(1 - avgDev / 0.25);
}

/** 6 — Mass balance (mass centroid near shaft midpoint) */
function massBalanceFactor(discs: DiscConfig[]): number {
  if (discs.length === 0) return 1.0;
  const masses    = discs.map(d => discMassKg(d));
  const totalMass = masses.reduce((s, m) => s + m, 0);
  if (totalMass <= 0) return 1.0;
  const centroid  = masses.reduce((s, m, i) => s + m * (discs[i]?.positionFrac ?? 0), 0) / totalMass;
  const imbalance = Math.abs(centroid - 0.5); // 0 = perfect, 0.5 = worst
  return clamp01(1 - 2 * imbalance);
}

/** 7 — Operating margin (how far the operating RPM is from CS1) */
function operatingMarginFactor(opRpm: number, cs1: number): number {
  if (cs1 <= 0) return 0;
  const r = opRpm / cs1;
  return clamp01(1 - r); // r=0 → 1.0, r=1 → 0.0
}

// ── Shaft properties ──────────────────────────────────────────────────────────

export function shaftProperties(shaft: ShaftParams, discs: DiscConfig[]) {
  const L   = shaft.lengthMm / 1000;
  const d   = shaft.diameterMm / 1000;
  const E   = shaft.E_GPa * 1e9;
  const A   = (Math.PI * d ** 2) / 4;
  const I   = (Math.PI * d ** 4) / 64;
  const EI  = E * I;
  const rhoA = shaft.rho_kgm3 * A;

  return {
    slenderness:       shaft.lengthMm / shaft.diameterMm,          // L/D
    specificStiffness: EI / (rhoA * L ** 4),                        // rad²/s² per mode⁴
    kMidspan:          (48 * EI) / (L ** 3),                        // N/m
    shaftMass:         rhoA * L,                                     // kg
    discMassTotal:     discs.reduce((s, d_) => s + discMassKg(d_), 0), // kg
    massRatio:         discs.reduce((s, d_) => s + discMassKg(d_), 0) / Math.max(rhoA * L, 0.001),
    EI,
    I_m4:              I,
    A_m2:              A,
  };
}

// ── Engineering explanation ───────────────────────────────────────────────────

function buildExplanation(score: number, bd: RdsiBreakdown, cs1: number, shaft: ShaftParams, discs: DiscConfig[]): string {
  const props   = shaftProperties(shaft, discs);
  const ld      = props.slenderness.toFixed(1);
  const safe    = Math.round(cs1 * 0.8).toLocaleString();
  const labelMap: Record<string, string> = {
    critSpeedMargin:  "critical speed margin",
    modalSeparation:  "modal separation",
    shaftStiffness:   "shaft stiffness",
    deflectionFactor: "deflection resistance",
    discDistribution: "disc distribution",
    massBalance:      "mass balance",
    operatingMargin:  "operating margin",
  };

  // Find lowest scoring factor
  const worst = Object.entries(bd).reduce(
    (a, [k, v]) => (v < a[1] ? [k, v] as [string, number] : a),
    ["none", 1] as [string, number]
  );

  const weakNote = worst[1] < 0.5
    ? ` Dominant limitation: ${labelMap[worst[0]] ?? worst[0]} (${(worst[1] * 100).toFixed(0)}%).`
    : "";

  const slendNote = props.slenderness > 20
    ? " High slenderness (L/D > 20) — shaft is flexible; increase diameter or reduce length."
    : props.slenderness > 15
      ? " Moderate slenderness (L/D > 15) — consider bearing preload optimisation."
      : "";

  const lines = [
    score >= 80 ? `RDSI ${score}/100 — highly stable rotor.` :
    score >= 60 ? `RDSI ${score}/100 — stable; minor tuning possible.` :
    score >= 40 ? `RDSI ${score}/100 — moderate stability; optimise disc layout.` :
                  `RDSI ${score}/100 — unstable; redesign recommended.`,
    `L/D slenderness: ${ld}. Safe operating speed: ${safe} rpm.`,
    weakNote, slendNote,
  ].filter(Boolean).join(" ");

  return lines;
}

// ── Public API ────────────────────────────────────────────────────────────────

export function computeRdsi(
  shaft:        ShaftParams,
  discs:        DiscConfig[],
  fem:          MinimalFemResult,
  operatingRpm?: number,
): RdsiResult {
  const cs1 = fem.criticalSpeedsRpm[0] ?? 0;
  const cs2 = fem.criticalSpeedsRpm[1] ?? 0;

  // Default operating speed: 75 % of CS1
  const opRpm = operatingRpm ?? cs1 * 0.75;

  const bd: RdsiBreakdown = {
    critSpeedMargin:  critSpeedMarginFactor(cs1),
    modalSeparation:  modalSeparationFactor(cs1, cs2),
    shaftStiffness:   shaftStiffnessFactor(shaft),
    deflectionFactor: deflectionFactor(shaft, discs),
    discDistribution: discDistributionFactor(discs),
    massBalance:      massBalanceFactor(discs),
    operatingMargin:  operatingMarginFactor(opRpm, cs1),
  };

  const raw =
    W.critSpeedMargin  * bd.critSpeedMargin  +
    W.modalSeparation  * bd.modalSeparation  +
    W.shaftStiffness   * bd.shaftStiffness   +
    W.deflectionFactor * bd.deflectionFactor +
    W.discDistribution * bd.discDistribution +
    W.massBalance      * bd.massBalance      +
    W.operatingMargin  * bd.operatingMargin;

  const score = Math.round(clamp01(raw) * 100);

  const label =
    score >= 80 ? "Highly Stable"   :
    score >= 60 ? "Stable"          :
    score >= 40 ? "Moderate"        :
    score >= 20 ? "Unstable"        :
                  "Highly Unstable";

  const color =
    score >= 80 ? "#1D9E75" :
    score >= 60 ? "#3AA871" :
    score >= 40 ? "#BA7517" :
    score >= 20 ? "#D85A30" :
                  "#CC3333";

  const bg =
    score >= 80 ? "rgba(29,158,117,0.10)" :
    score >= 60 ? "rgba(58,168,113,0.10)" :
    score >= 40 ? "rgba(186,117,23,0.10)" :
    score >= 20 ? "rgba(216,90,48,0.10)"  :
                  "rgba(204,51,51,0.10)";

  const props = shaftProperties(shaft, discs);

  return {
    score,
    label,
    color,
    bg,
    breakdown: bd,
    explanation: buildExplanation(score, bd, cs1, shaft, discs),
    slenderness: props.slenderness,
    specificStiffness: props.specificStiffness,
    discMassRatio: props.massRatio,
    safeOperatingRpm: Math.round(cs1 * 0.80),
  };
}

// Breakdown label map for display
export const RDSI_LABELS: Record<keyof RdsiBreakdown, string> = {
  critSpeedMargin:  "CS Margin",
  modalSeparation:  "Modal Sep.",
  shaftStiffness:   "Stiffness",
  deflectionFactor: "Deflection",
  discDistribution: "Distribution",
  massBalance:      "Mass Balance",
  operatingMargin:  "Op. Margin",
};

export const RDSI_WEIGHTS: Record<keyof RdsiBreakdown, number> = { ...W };
