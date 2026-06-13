// shaftOptimization.ts
// Full FEM-based multi-disc optimization engine.
//
// Algorithm:
//   N = 1  → dense 1-D grid scan (60 points)
//   N = 2  → 2-D triangular grid scan (24 × 24 with ordering)
//   N = 3  → 3-D grid scan (16 × 16 × 16 with ordering)
//   N ≥ 4  → coordinate descent: 6 passes × N discs × 25 sweep steps
//
// Objective (all weights ∈ [0,1], sum = 1):
//   score = w_cs × CS₁_norm + w_msi × MSI_norm + w_stab × stability_factor
//
// References:
//   Nelson & McVaugh (1976), Ruhl & Booker (1972) for FEM formulation.
//   Vance (1988) for critical speed margin guidelines.

import type { ShaftParams, DiscConfig } from './femSolver';
import { computeFemFast } from './femSolver';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface OptimizationWeights {
  critSpeed: number;   // Mode-1 critical speed (default 0.50)
  modalSep:  number;   // Modal separation index (default 0.30)
  stability: number;   // Stability margin tier  (default 0.20)
}

export interface ShaftOptResult {
  positions:             number[];   // optimal position fractions per disc
  score:                 number;     // composite 0-1 score
  criticalSpeedRpm:      number;     // Mode-1 CS at optimal
  naturalFrequenciesHz:  number[];   // all modes at optimal
  criticalSpeedsRpm:     number[];   // all critical speeds at optimal
  modalSepPct:           number;     // (CS₂ − CS₁) / CS₁ × 100
  iterationsRun:         number;
  recommendation:        string;
}

const DEFAULTS: OptimizationWeights = { critSpeed: 0.50, modalSep: 0.30, stability: 0.20 };

// ── Scoring ───────────────────────────────────────────────────────────────────

function score(
  shaft: ShaftParams,
  templates: DiscConfig[],
  fracs: number[],
  w: OptimizationWeights,
  refRpm: number,
): { s: number; hz: number[]; rpm: number[] } {
  const discs = templates.map((d, i) => ({ ...d, positionFrac: fracs[i] ?? d.positionFrac }));
  const { naturalFrequenciesHz: hz, criticalSpeedsRpm: rpm } = computeFemFast(shaft, discs);

  const cs1 = rpm[0] ?? 0;
  const cs2 = rpm[1] ?? 0;

  // Normalize: 1.0 when cs1 equals the reference
  const csNorm   = refRpm > 0 ? Math.min(cs1 / refRpm, 2.0) : 0;
  // Modal separation index, clamp at 200 %
  const msiNorm  = cs1 > 0 ? Math.min((cs2 - cs1) / cs1, 2.0) / 2.0 : 0;
  // Stability tier
  const stabNorm = cs1 > 4500 ? 1.0 : cs1 > 3500 ? 0.75 : cs1 > 2500 ? 0.5 : 0.25;

  const s = w.critSpeed * csNorm + w.modalSep * msiNorm + w.stability * stabNorm;
  return { s, hz, rpm };
}

// ── Seed positions ────────────────────────────────────────────────────────────

function seedFracs(n: number): number[] {
  return Array.from({ length: n }, (_, i) => (i + 1) / (n + 1));
}

// ── Algorithm ─────────────────────────────────────────────────────────────────

function grid1D(
  shaft: ShaftParams, tpl: DiscConfig[], w: OptimizationWeights, ref: number
): { best: number[]; s: number; hz: number[]; rpm: number[]; iters: number } {
  let best = [0.5], bestS = -Infinity, hz: number[] = [], rpm: number[] = [];
  const G = 60;
  for (let i = 1; i < G; i++) {
    const frac = i / G;
    const r = score(shaft, tpl, [frac], w, ref);
    if (r.s > bestS) { bestS = r.s; best = [frac]; hz = r.hz; rpm = r.rpm; }
  }
  return { best, s: bestS, hz, rpm, iters: G - 1 };
}

function grid2D(
  shaft: ShaftParams, tpl: DiscConfig[], w: OptimizationWeights, ref: number
): { best: number[]; s: number; hz: number[]; rpm: number[]; iters: number } {
  let best = seedFracs(2), bestS = -Infinity, hz: number[] = [], rpm: number[] = [];
  let iters = 0;
  const G = 24;
  for (let i = 1; i < G - 1; i++) {
    for (let j = i + 2; j < G; j++) {
      const fracs = [i / G, j / G];
      const r = score(shaft, tpl, fracs, w, ref);
      iters++;
      if (r.s > bestS) { bestS = r.s; best = fracs; hz = r.hz; rpm = r.rpm; }
    }
  }
  return { best, s: bestS, hz, rpm, iters };
}

function grid3D(
  shaft: ShaftParams, tpl: DiscConfig[], w: OptimizationWeights, ref: number
): { best: number[]; s: number; hz: number[]; rpm: number[]; iters: number } {
  let best = seedFracs(3), bestS = -Infinity, hz: number[] = [], rpm: number[] = [];
  let iters = 0;
  const G = 16;
  for (let i = 1; i < G - 4; i++) {
    for (let j = i + 2; j < G - 2; j++) {
      for (let k = j + 2; k < G; k++) {
        const fracs = [i / G, j / G, k / G];
        const r = score(shaft, tpl, fracs, w, ref);
        iters++;
        if (r.s > bestS) { bestS = r.s; best = fracs; hz = r.hz; rpm = r.rpm; }
      }
    }
  }
  return { best, s: bestS, hz, rpm, iters };
}

function coordDescent(
  shaft: ShaftParams, tpl: DiscConfig[], w: OptimizationWeights, ref: number
): { best: number[]; s: number; hz: number[]; rpm: number[]; iters: number } {
  const N = tpl.length;
  let cur = seedFracs(N);
  let bestS = -Infinity, hz: number[] = [], rpm: number[] = [];
  let iters = 0;
  const PASSES = 6, STEPS = 25;

  for (let pass = 0; pass < PASSES; pass++) {
    for (let di = 0; di < N; di++) {
      const lo = di > 0     ? cur[di - 1]! + 0.04 : 0.03;
      const hi = di < N - 1 ? cur[di + 1]! - 0.04 : 0.97;
      if (lo >= hi) continue;
      let localBest = cur[di]!, localS = -Infinity;

      for (let s = 0; s <= STEPS; s++) {
        const frac = lo + (s / STEPS) * (hi - lo);
        const test = [...cur];
        test[di] = frac;
        const r = score(shaft, tpl, test, w, ref);
        iters++;
        if (r.s > localS) {
          localS = r.s;
          localBest = frac;
          hz = r.hz;
          rpm = r.rpm;
        }
      }
      cur[di] = localBest;
      if (localS > bestS) bestS = localS;
    }
  }
  return { best: cur, s: bestS, hz, rpm, iters };
}

// ── Public API ────────────────────────────────────────────────────────────────

export function optimizeShaft(
  shaft: ShaftParams,
  templateDiscs: DiscConfig[],
  weights: Partial<OptimizationWeights> = {},
): ShaftOptResult {
  const N = templateDiscs.length;

  if (N === 0) {
    return {
      positions: [], score: 0, criticalSpeedRpm: 0,
      naturalFrequenciesHz: [], criticalSpeedsRpm: [],
      modalSepPct: 0, iterationsRun: 0,
      recommendation: 'Add at least one disc to optimize.',
    };
  }

  const w: OptimizationWeights = { ...DEFAULTS, ...weights };

  // Reference: equal spacing seed
  const seed = seedFracs(N);
  const seedDiscs = templateDiscs.map((d, i) => ({ ...d, positionFrac: seed[i] ?? 0.5 }));
  const { criticalSpeedsRpm: seedCsRpm } = computeFemFast(shaft, seedDiscs);
  const refRpm = Math.max(seedCsRpm[0] ?? 1000, 500);

  let result: { best: number[]; s: number; hz: number[]; rpm: number[]; iters: number };

  if      (N === 1) result = grid1D(shaft, templateDiscs, w, refRpm);
  else if (N === 2) result = grid2D(shaft, templateDiscs, w, refRpm);
  else if (N === 3) result = grid3D(shaft, templateDiscs, w, refRpm);
  else              result = coordDescent(shaft, templateDiscs, w, refRpm);

  const cs1 = result.rpm[0] ?? 0;
  const cs2 = result.rpm[1] ?? 0;
  const msiPct = cs1 > 0 ? ((cs2 - cs1) / cs1) * 100 : 0;
  const scorePct = Math.min(result.s, 1);

  return {
    positions:            result.best,
    score:                scorePct,
    criticalSpeedRpm:     cs1,
    naturalFrequenciesHz: result.hz,
    criticalSpeedsRpm:    result.rpm,
    modalSepPct:          msiPct,
    iterationsRun:        result.iters,
    recommendation:       buildNote(shaft, result.best, cs1, msiPct, N),
  };
}

// ── Engineering recommendation text ──────────────────────────────────────────

function buildNote(
  shaft: ShaftParams,
  positions: number[],
  cs1: number,
  msiPct: number,
  nDiscs: number,
): string {
  const posDesc = positions
    .map((f, i) => `Disc ${i + 1} → ${(f * shaft.lengthMm).toFixed(0)} mm`)
    .join('; ');
  const margin =
    cs1 > 4500 ? 'Excellent — well above resonance zone' :
    cs1 > 3500 ? 'Good — safe operating margin' :
    cs1 > 2500 ? 'Moderate — monitor vibration' :
    'Low — resonance risk, review design';
  const sep =
    msiPct > 150 ? 'wide separation (safe multi-mode operation)' :
    msiPct > 80  ? 'adequate separation' :
    'narrow — avoid running between critical speeds';
  const safeRpm = Math.round(cs1 * 0.80);
  return (
    `${nDiscs}-disc optimum: ${posDesc}. ` +
    `Mode 1 CS: ${Math.round(cs1).toLocaleString()} rpm. ` +
    `Stability: ${margin}. ` +
    `Modal separation: ${msiPct.toFixed(0)}% (${sep}). ` +
    `Recommended max operating speed: ${safeRpm.toLocaleString()} rpm (80 % of CS₁).`
  );
}
