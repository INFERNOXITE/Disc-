// ─────────────────────────────────────────────────────────────────────────────
// rotorPhysics.ts
// Re-exports FEM types + provides display helpers (mode colours, stability,
// analysis text) and default parameter values.
// ─────────────────────────────────────────────────────────────────────────────

export type {
  ShaftParams,
  DiscConfig,
  FemResult,
  SweepPoint,
} from './femSolver';

export {
  computeFemResult,
  nodePositionsMm,
  discMassKg,
} from './femSolver';

import type { FemResult } from './femSolver';
import type { ShaftParams, DiscConfig } from './femSolver';

// ── Mode display colours ──────────────────────────────────────────────────────
export const MODES = [
  { label: 'Mode 1', color: '#F8A821', dash: [] as number[] },
  { label: 'Mode 2', color: '#1D9E75', dash: [6, 3] },
  { label: 'Mode 3', color: '#E0643A', dash: [3, 3] },
  { label: 'Mode 4', color: '#A78BFA', dash: [8, 2, 2, 2] },
  { label: 'Mode 5', color: '#38BDF8', dash: [4, 2] },
] as const;

// Disc accent colours for multi-disc rendering (up to 10 discs)
export const DISC_COLORS = [
  '#F8A821', // amber
  '#38BDF8', // sky
  '#A78BFA', // violet
  '#E0643A', // orange
  '#1D9E75', // emerald
  '#EC4899', // pink
  '#84CC16', // lime
  '#F97316', // orange-500
  '#14B8A6', // teal
  '#6366F1', // indigo
] as const;

// ── Defaults ──────────────────────────────────────────────────────────────────
// The initial disc placement is only a starting configuration. Recommended
// locations are calculated by the FEM optimizer from the current parameters.

export const DEFAULT_SHAFT: ShaftParams = {
  lengthMm: 500,
  diameterMm: 40,
  E_GPa: 200,
  rho_kgm3: 7850,
  nElements: 10,
};

export const DEFAULT_DISCS: DiscConfig[] = [
  {
    id: 'd1',
    label: 'Disc 1',
    positionFrac: 0.25,
    diameterMm: 300,
    thicknessMm: 60,
    massKg: 0,          // auto-computed from geometry
    materialRho_kgm3: 7850,
    color: DISC_COLORS[0],
  },
];

// ── Preset materials ──────────────────────────────────────────────────────────
export const MATERIALS = [
  { label: 'Steel',        E_GPa: 200, rho_kgm3: 7850 },
  { label: 'Stainless',    E_GPa: 193, rho_kgm3: 8000 },
  { label: 'Aluminium',    E_GPa: 69,  rho_kgm3: 2700 },
  { label: 'Titanium',     E_GPa: 116, rho_kgm3: 4500 },
  { label: 'Cast Iron',    E_GPa: 170, rho_kgm3: 7200 },
  { label: 'Custom',       E_GPa: 200, rho_kgm3: 7850 },
] as const;

// ── Stability assessment ──────────────────────────────────────────────────────
export type StabilityLevel = 'Excellent' | 'Good' | 'Moderate' | 'Low';

export interface StabilityInfo {
  label: StabilityLevel;
  bg: string;
  fg: string;
  border: string;
  dot: string;
  note: string;
}

export function getStability(critRPM: number): StabilityInfo {
  if (critRPM > 4500) return {
    label: 'Excellent', bg: 'rgba(29,158,117,0.12)', fg: '#0F6E56',
    border: '#1D9E75', dot: '#1D9E75', note: 'Well above resonance zone',
  };
  if (critRPM > 3500) return {
    label: 'Good', bg: 'rgba(55,138,221,0.12)', fg: '#185FA5',
    border: '#378ADD', dot: '#378ADD', note: 'Safe operating margin',
  };
  if (critRPM > 2500) return {
    label: 'Moderate', bg: 'rgba(186,117,23,0.12)', fg: '#854F0B',
    border: '#BA7517', dot: '#BA7517', note: 'Monitor vibration closely',
  };
  return {
    label: 'Low', bg: 'rgba(216,90,48,0.12)', fg: '#A32D2D',
    border: '#D85A30', dot: '#D85A30', note: 'Resonance risk — reposition disc',
  };
}

// ── Analysis text (fallback / offline) ───────────────────────────────────────
export function buildAnalysis(
  femResult: FemResult,
  discs: DiscConfig[],
  shaft: ShaftParams,
  optimalPositionMm = femResult.optimalPositionMm,
  optimalCritRpm = femResult.optimalCritRpm,
): string {
  const f1 = femResult.naturalFrequenciesHz[0] ?? 0;
  const cs = femResult.criticalSpeedsRpm[0] ?? 0;
  const si = getStability(cs);
  const optMm = optimalPositionMm;
  const disc0 = discs[0];
  const pos0Mm = disc0 ? disc0.positionFrac * shaft.lengthMm : 0;
  const dist = Math.abs(pos0Mm - optMm);
  const delta = Math.round(cs - optimalCritRpm);
  const deltaStr = delta >= 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString();

  const modeList = femResult.naturalFrequenciesHz
    .map((f, i) => `Mode ${i + 1}: ${f.toFixed(1)} Hz`)
    .join(', ');

  const discDesc = discs.length === 1
    ? `single disc at ${pos0Mm.toFixed(0)} mm`
    : `${discs.length} discs (primary at ${pos0Mm.toFixed(0)} mm)`;

  if (dist <= 5 || pos0Mm === optMm) {
    return `Configuration with ${discDesc} on a ${shaft.lengthMm} mm shaft is at the globally optimal position, achieving Mode 1 critical speed of ${Math.round(cs).toLocaleString()} rpm (${f1.toFixed(2)} Hz). Mode distribution: ${modeList}. ${si.label} stability — ${si.note.toLowerCase()}. No repositioning required.`;
  }
  if (dist <= 30) {
    return `${discDesc.charAt(0).toUpperCase() + discDesc.slice(1)} on ${shaft.lengthMm} mm shaft, ${dist.toFixed(0)} mm from optimal (${optMm.toFixed(0)} mm). Mode 1 critical speed: ${Math.round(cs).toLocaleString()} rpm (${deltaStr} rpm vs peak). Frequencies: ${modeList}. ${si.label} stability — minor repositioning toward ${optMm.toFixed(0)} mm recovers the remaining margin.`;
  }
  return `With ${discDesc} on ${shaft.lengthMm} mm shaft, Mode 1 critical speed is ${Math.round(cs).toLocaleString()} rpm (${f1.toFixed(2)} Hz), ${deltaStr} rpm from the ${optMm.toFixed(0)} mm optimum. Frequencies: ${modeList}. ${si.label} stability — ${si.note.toLowerCase()}. Repositioning toward ${optMm.toFixed(0)} mm is recommended to maximise resonance-free operating margin.`;
}
