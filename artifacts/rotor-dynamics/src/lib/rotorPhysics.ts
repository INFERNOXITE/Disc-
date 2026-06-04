export const MODES = [
  { label: 'Mode 2', color: '#378ADD', dash: [] as number[] },
  { label: 'Mode 3', color: '#1D9E75', dash: [6, 3] },
  { label: 'Mode 4', color: '#BA7517', dash: [3, 3] },
  { label: 'Mode 5', color: '#D85A30', dash: [8, 2, 2, 2] },
  { label: 'Mode 6', color: '#D4537E', dash: [4, 2] },
] as const;

export const COEFFS = [
  { a: -0.00346311, b: 1.82013889, c: -159.58694 },
  { a: -0.00520,    b: 2.73,       c: -240.1 },
  { a: -0.00690,    b: 3.64,       c: -320.4 },
  { a: -0.00830,    b: 4.38,       c: -385.0 },
  { a: -0.00950,    b: 5.02,       c: -441.0 },
];

export const ANSYS_PTS = [
  { pos: 175, freq: 50.84 },
  { pos: 250, freq: 77.71 },
  { pos: 375, freq: 50.34 },
];

export const POSITIONS = Array.from({ length: 51 }, (_, i) => i * 10);

export function modeFreq(modeIdx: number, pos: number): number {
  const c = COEFFS[modeIdx];
  return c.a * pos * pos + c.b * pos + c.c;
}

export function modeCritRPM(modeIdx: number, pos: number): number {
  return 60 * modeFreq(modeIdx, pos);
}

export const OPTIMAL = (() => {
  let optPos = 0;
  let optVal = -Infinity;
  for (let p = 0; p <= 500; p++) {
    const v = modeCritRPM(0, p);
    if (v > optVal) { optVal = v; optPos = p; }
  }
  return { pos: optPos, critRPM: optVal };
})();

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
    label: 'Excellent',
    bg: 'rgba(29,158,117,0.12)',
    fg: '#0F6E56',
    border: '#1D9E75',
    dot: '#1D9E75',
    note: 'Well above resonance zone',
  };
  if (critRPM > 3500) return {
    label: 'Good',
    bg: 'rgba(55,138,221,0.12)',
    fg: '#185FA5',
    border: '#378ADD',
    dot: '#378ADD',
    note: 'Safe operating margin',
  };
  if (critRPM > 2500) return {
    label: 'Moderate',
    bg: 'rgba(186,117,23,0.12)',
    fg: '#854F0B',
    border: '#BA7517',
    dot: '#BA7517',
    note: 'Monitor vibration closely',
  };
  return {
    label: 'Low',
    bg: 'rgba(216,90,48,0.12)',
    fg: '#A32D2D',
    border: '#D85A30',
    dot: '#D85A30',
    note: 'Resonance risk — reposition disc',
  };
}

export function buildAnalysis(pos: number): string {
  const f2 = modeFreq(0, pos);
  const cs = modeCritRPM(0, pos);
  const si = getStability(cs);
  const dist = Math.abs(pos - OPTIMAL.pos);
  const delta = Math.round(cs - OPTIMAL.critRPM);
  const deltaStr = delta >= 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString();

  const modeList = MODES.map((m, i) => `${m.label}: ${modeFreq(i, pos).toFixed(1)} Hz`).join(', ');

  let assessment = '';

  if (pos === OPTIMAL.pos) {
    assessment = `Disc at ${pos} mm is at the globally optimal position, maximising Mode 2 critical speed at ${Math.round(cs).toLocaleString()} rpm (${f2.toFixed(2)} Hz). `;
    assessment += `All five modes show favourable separation — ${modeList}. `;
    assessment += `${si.label} stability: ${si.note.toLowerCase()}. No repositioning required.`;
  } else if (dist <= 25) {
    assessment = `Disc at ${pos} mm is ${dist} mm from optimal (${OPTIMAL.pos} mm), yielding ${Math.round(cs).toLocaleString()} rpm critical speed (${deltaStr} rpm vs peak). `;
    assessment += `Mode frequencies: ${modeList}. `;
    assessment += `${si.label} stability — minor adjustment toward ${OPTIMAL.pos} mm would recover the remaining margin.`;
  } else if (dist <= 80) {
    assessment = `With disc at ${pos} mm, Mode 2 critical speed is ${Math.round(cs).toLocaleString()} rpm (${f2.toFixed(2)} Hz), ${deltaStr} rpm from the ${OPTIMAL.pos} mm peak. `;
    assessment += `Current mode distribution: ${modeList}. `;
    assessment += `${si.label} stability — ${si.note.toLowerCase()}. Repositioning toward ${OPTIMAL.pos} mm recommended to increase operating margin.`;
  } else {
    assessment = `Disc at ${pos} mm is significantly off-optimal (${dist} mm from ${OPTIMAL.pos} mm), reducing critical speed to ${Math.round(cs).toLocaleString()} rpm (${deltaStr} rpm). `;
    assessment += `Mode frequencies: ${modeList}. `;
    assessment += `${si.label} stability — ${si.note.toLowerCase()}. Strong recommendation to reposition the disc toward ${OPTIMAL.pos} mm to avoid resonance excitation.`;
  }

  return assessment;
}
