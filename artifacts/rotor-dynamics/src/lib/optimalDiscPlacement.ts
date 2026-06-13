// optimalDiscPlacement.ts
// Engineering-based optimal disc positioning for rotor dynamics.
// References:
//   Vance, Rotordynamics of Turbomachinery (1988)
//   Childs, Turbomachinery Rotordynamics (1993)

import type { ShaftParams, DiscConfig } from './femSolver';
import { computeFemResult } from './femSolver';

// Pre-computed engineering position fractions for N equally-important discs.
//
// 1 disc  → shaft centre (maximum Mode-1 participation / supercritical optimum)
// 2 discs → symmetric quarter-span pair (Mode-1 and Mode-2 balance)
// 3 discs → 3-point Lobatto nodes on (0,1) — minimises modal participation spread
// 4–10    → Chebyshev-like spacing within (0.10, 0.90) — good mode energy coverage
const PRESET_FRACS: ReadonlyArray<ReadonlyArray<number>> = [
  [],                                                                          // 0
  [0.500],                                                                     // 1
  [0.250, 0.750],                                                              // 2
  [0.211, 0.500, 0.789],                                                       // 3
  [0.150, 0.375, 0.625, 0.850],                                                // 4
  [0.150, 0.312, 0.500, 0.688, 0.850],                                         // 5
  [0.125, 0.275, 0.425, 0.575, 0.725, 0.875],                                  // 6
  [0.107, 0.250, 0.375, 0.500, 0.625, 0.750, 0.893],                           // 7
  [0.100, 0.225, 0.350, 0.450, 0.550, 0.650, 0.775, 0.900],                   // 8
  [0.100, 0.200, 0.300, 0.400, 0.500, 0.600, 0.700, 0.800, 0.900],            // 9
  [0.091, 0.182, 0.273, 0.364, 0.455, 0.545, 0.636, 0.727, 0.818, 0.909],    // 10
];

// Return the optimal position fractions for a given disc count.
export function optimalDiscFracs(nDiscs: number): number[] {
  const n = Math.max(0, Math.min(10, Math.round(nDiscs)));
  const preset = PRESET_FRACS[n];
  if (preset && preset.length > 0) return [...preset];
  // Fallback: evenly space in (0.1, 0.9)
  return Array.from({ length: n }, (_, i) => 0.1 + (i / Math.max(n - 1, 1)) * 0.8);
}

// Return new disc array with positions snapped to engineering-optimal fractions.
export function applyOptimalPositions(discs: DiscConfig[]): DiscConfig[] {
  const fracs = optimalDiscFracs(discs.length);
  return discs.map((d, i) => ({
    ...d,
    positionFrac: fracs[i] ?? d.positionFrac,
  }));
}

// Placement efficiency: how close each disc is to its ideal position, 0–1.
// Each disc contributes 1 when at its optimal fraction, 0 when off by ≥ 0.4 of shaft length.
export function placementEfficiency(discs: DiscConfig[]): number {
  if (discs.length === 0) return 1;
  const fracs = optimalDiscFracs(discs.length);
  const sum = discs.reduce((acc, d, i) => {
    const err = Math.abs(d.positionFrac - (fracs[i] ?? 0.5));
    return acc + Math.max(0, 1 - err / 0.4);
  }, 0);
  return sum / discs.length;
}

export interface OptimizationResult {
  optimizedDiscs: DiscConfig[];
  beforeCritRpm: number;
  afterCritRpm: number;
  improvementPct: number;
}

// Run FEM before and after, return full comparison.
export function optimizeDiscPositions(
  shaft: ShaftParams,
  discs: DiscConfig[],
): OptimizationResult {
  const before = computeFemResult(shaft, discs);
  const optimizedDiscs = applyOptimalPositions(discs);
  const after = computeFemResult(shaft, optimizedDiscs);

  const beforeCrit = before.criticalSpeedsRpm[0] ?? 0;
  const afterCrit  = after.criticalSpeedsRpm[0]  ?? 0;
  const improvementPct =
    beforeCrit > 0 ? ((afterCrit - beforeCrit) / beforeCrit) * 100 : 0;

  return { optimizedDiscs, beforeCritRpm: beforeCrit, afterCritRpm: afterCrit, improvementPct };
}
