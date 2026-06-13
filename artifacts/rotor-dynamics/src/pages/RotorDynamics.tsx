import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity, Gauge, Shield, Target, List, Radio, Sun, Moon,
  RotateCcw, Download, BarChart2, Layers, Cpu, CheckCircle,
  TrendingUp, Info,
} from "lucide-react";
import { ShaftCanvas } from "@/components/ShaftCanvas";
import { ModeChart, ChartLegend } from "@/components/ModeChart";
import { AIPanel } from "@/components/AIPanel";
import { ParameterPanel } from "@/components/ParameterPanel";
import {
  MODES, DEFAULT_SHAFT, DEFAULT_DISCS,
  computeFemResult, discMassKg,
  DISC_COLORS,
} from "@/lib/rotorPhysics";
import { placementEfficiency } from "@/lib/optimalDiscPlacement";
import { optimizeShaft } from "@/lib/shaftOptimization";
import { computeRdsi, shaftProperties, RDSI_LABELS, RDSI_WEIGHTS } from "@/lib/rdsi";
import type { ShaftParams, DiscConfig } from "@/lib/rotorPhysics";
import type { ShaftOptResult } from "@/lib/shaftOptimization";
import type { RdsiResult } from "@/lib/rdsi";

type TabType = "freq" | "crit" | "radar" | "campbell";

function useIsDark() {
  const [isDark, setIsDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const h  = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);
  return isDark;
}

function AnimatedValue({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  useEffect(() => {
    const from = prevRef.current, to = value;
    if (from === to) return;
    const start = Date.now(), dur = 280;
    const frame = () => {
      const t    = Math.min(1, (Date.now() - start) / dur);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      setDisplay(from + (to - from) * ease);
      if (t < 1) requestAnimationFrame(frame);
      else { setDisplay(to); prevRef.current = to; }
    };
    requestAnimationFrame(frame);
  }, [value]);
  return <>{decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString()}</>;
}

// ── CSV export ────────────────────────────────────────────────────────────────
function exportCSV(
  shaft: ShaftParams,
  discs: DiscConfig[],
  femResult: ReturnType<typeof computeFemResult>,
  efficiency: number,
  rdsi: RdsiResult,
  optResult: ShaftOptResult | null,
) {
  const rows: (string | number)[][] = [
    ["Rotor Dynamics FEM Report", new Date().toISOString()],
    [],
    ["SHAFT PROPERTIES"],
    ["Length (mm)", shaft.lengthMm], ["Diameter (mm)", shaft.diameterMm],
    ["Young's Modulus (GPa)", shaft.E_GPa], ["Density (kg/m³)", shaft.rho_kgm3],
    ["FEM Elements", shaft.nElements],
    ["Slenderness L/D", rdsi.slenderness.toFixed(1)],
    [],
    ["DISC PROPERTIES"],
    ["Label","Position (mm)","Position (%)","Outer Dia (mm)","Thickness (mm)","Mass (kg)","Density (kg/m³)"],
    ...discs.map(d => [
      d.label,
      (d.positionFrac * shaft.lengthMm).toFixed(1),
      (d.positionFrac * 100).toFixed(1),
      d.diameterMm, d.thicknessMm,
      discMassKg(d).toFixed(3), d.materialRho_kgm3,
    ]),
    [],
    ["FEM RESULTS"],
    ["Mode","Frequency (Hz)","Critical Speed (rpm)"],
    ...femResult.naturalFrequenciesHz.map((f, i) => [
      `Mode ${i + 1}`, f.toFixed(3),
      (femResult.criticalSpeedsRpm[i] ?? 0).toFixed(0),
    ]),
    [],
    ["CAMPBELL DIAGRAM CROSSINGS"],
    ["Mode","Engine Order","Resonance Speed (rpm)","Frequency (Hz)"],
    ...femResult.naturalFrequenciesHz.flatMap((fn, mi) =>
      [1,2,3,4].map(n => [`Mode ${mi+1}`, `${n}×`, ((fn*60)/n).toFixed(0), fn.toFixed(2)])
    ),
    [],
    ["RDSI — STABILITY INDEX"],
    ["RDSI Score", rdsi.score],
    ["Label", rdsi.label],
    ...Object.entries(rdsi.breakdown).map(([k, v]) => [
      RDSI_LABELS[k as keyof typeof RDSI_LABELS] ?? k,
      (v * 100).toFixed(1) + "%",
      `(weight ${(RDSI_WEIGHTS[k as keyof typeof RDSI_WEIGHTS] * 100).toFixed(0)}%)`,
    ]),
    ["Safe Operating RPM", rdsi.safeOperatingRpm],
    [],
    ["ANALYSIS"],
    ["Optimal Position (mm)", femResult.optimalPositionMm.toFixed(0)],
    ["Optimal CS (rpm)", femResult.optimalCritRpm.toFixed(0)],
    ["Placement Efficiency (%)", (efficiency * 100).toFixed(1)],
    ...(optResult ? [
      [],
      ["OPTIMIZATION RESULTS"],
      ["Score", (optResult.score * 100).toFixed(0)],
      ["Optimized CS₁ (rpm)", optResult.criticalSpeedRpm.toFixed(0)],
      ["Modal Sep (%)", optResult.modalSepPct.toFixed(1)],
      ["Iterations", optResult.iterationsRun],
      ["Recommendation", optResult.recommendation],
    ] : []),
  ];
  const csv  = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a"); a.href = url;
  a.download = `rotor_dynamics_${Date.now()}.csv`; a.click();
  URL.revokeObjectURL(url);
}

// ── RDSI Sidebar Card ─────────────────────────────────────────────────────────
function RdsiCard({ rdsi, operatingRpm, cs1, onOpRpmChange }: {
  rdsi: RdsiResult;
  operatingRpm: number;
  cs1: number;
  onOpRpmChange: (rpm: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <motion.div
      className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
      style={{ borderLeftWidth: 3, borderLeftColor: rdsi.color }} layout
    >
      {/* Header */}
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
        <Shield size={12} style={{ color: rdsi.color }} />
        Stability Index (RDSI)
      </div>

      {/* Score */}
      <div className="flex items-end gap-2 mb-2">
        <motion.span
          key={rdsi.score}
          className="text-[32px] font-black tabular-nums leading-none"
          style={{ color: rdsi.color }}
          initial={{ scale: 0.9, opacity: 0.5 }}
          animate={{ scale: 1, opacity: 1 }}
        >
          {rdsi.score}
        </motion.span>
        <span className="text-[14px] text-muted-foreground pb-1">/100</span>
        <span
          className="ml-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
          style={{ background: rdsi.bg, color: rdsi.color }}
        >
          {rdsi.label}
        </span>
      </div>

      {/* Score bar */}
      <div className="h-2 rounded-full bg-muted overflow-hidden mb-3">
        <motion.div
          className="h-full rounded-full"
          style={{ background: `linear-gradient(to right, ${rdsi.color}99, ${rdsi.color})` }}
          animate={{ width: `${rdsi.score}%` }}
          transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
        />
      </div>

      {/* Breakdown toggle */}
      <button
        onClick={() => setExpanded(x => !x)}
        className="w-full flex items-center justify-between text-[10px] text-muted-foreground hover:text-foreground transition-colors mb-1"
      >
        <span className="font-semibold uppercase tracking-wider">Breakdown</span>
        <span>{expanded ? "▲" : "▼"}</span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-1.5 py-1">
              {(Object.entries(rdsi.breakdown) as [keyof typeof rdsi.breakdown, number][]).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2">
                  <span className="text-[9px] text-muted-foreground w-[72px] flex-shrink-0">
                    {RDSI_LABELS[k]}
                  </span>
                  <div className="flex-1 h-[4px] bg-muted rounded-full overflow-hidden">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: rdsi.color }}
                      animate={{ width: `${(v * 100).toFixed(1)}%` }}
                      transition={{ duration: 0.3 }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-foreground w-7 text-right flex-shrink-0">
                    {(v * 100).toFixed(0)}
                  </span>
                </div>
              ))}
            </div>

            {/* Operating RPM input */}
            <div className="border-t border-border mt-2 pt-2">
              <div className="flex items-center justify-between mb-1 text-[10px]">
                <span className="text-muted-foreground">Operating RPM</span>
                <span className="font-mono text-foreground">{Math.round(operatingRpm).toLocaleString()}</span>
              </div>
              <input
                type="range" min={0} max={Math.max(cs1 * 0.95, 100)} step={Math.max(10, Math.round(cs1 / 100))}
                value={operatingRpm}
                onChange={e => onOpRpmChange(parseFloat(e.target.value))}
                className="w-full"
                style={{
                  background: `linear-gradient(to right, ${rdsi.color} ${(operatingRpm / Math.max(cs1, 1)) * 95}%, hsl(var(--muted)) ${(operatingRpm / Math.max(cs1, 1)) * 95}%)`,
                }}
              />
              <div className="flex justify-between text-[9px] text-muted-foreground mt-0.5">
                <span>0</span>
                <span style={{ color: "#D85A30" }}>CS₁</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Note */}
      <p className="text-[10px] text-muted-foreground leading-relaxed mt-2 border-t border-border pt-2">
        {rdsi.explanation}
      </p>
    </motion.div>
  );
}

// ── Shaft Advisor Card ────────────────────────────────────────────────────────
function ShaftAdvisorCard({ shaft, discs, rdsi, femResult }: {
  shaft: ShaftParams;
  discs: DiscConfig[];
  rdsi: RdsiResult;
  femResult: ReturnType<typeof computeFemResult>;
}) {
  const [open, setOpen] = useState(false);
  const props = useMemo(() => shaftProperties(shaft, discs), [shaft, discs]);
  const cs1   = femResult.criticalSpeedsRpm[0] ?? 0;

  // Generate smart engineering suggestions
  const suggestions = useMemo(() => {
    const tips: string[] = [];

    if (rdsi.slenderness > 20) tips.push(`L/D = ${rdsi.slenderness.toFixed(1)} (very flexible). Increase diameter by ~15% or add an intermediate bearing.`);
    else if (rdsi.slenderness > 15) tips.push(`L/D = ${rdsi.slenderness.toFixed(1)} (flexible). Consider ⌀${Math.round(shaft.diameterMm * 1.1)} mm to improve stiffness.`);
    else tips.push(`L/D = ${rdsi.slenderness.toFixed(1)} — good slenderness for rigid-body modes.`);

    if (props.massRatio > 5) tips.push(`Disc mass is ${props.massRatio.toFixed(1)}× shaft mass — significant inertia loading. Reduce disc size or distribute across more elements.`);
    else if (props.massRatio > 2) tips.push(`Disc-to-shaft mass ratio ${props.massRatio.toFixed(1)}× — moderate loading. Design is within typical bounds.`);

    if (rdsi.breakdown.modalSeparation < 0.5) tips.push("Mode separation < 50 % — modes are closely spaced. Risk of multi-mode resonance sweep during run-up.");
    if (rdsi.breakdown.massBalance < 0.7)     tips.push("Mass centroid offset detected. Redistribute discs symmetrically to improve mass balance.");
    if (rdsi.breakdown.discDistribution < 0.6) tips.push("Uneven disc spacing — run the FEM Optimizer to find a better arrangement.");

    const optDia = Math.round(shaft.diameterMm * Math.pow(1.2 / Math.max(rdsi.breakdown.shaftStiffness, 0.2), 0.25));
    if (rdsi.breakdown.shaftStiffness < 0.7) tips.push(`Shaft stiffness below target. Optimal estimated diameter: ⌀${optDia} mm.`);

    if (cs1 > 0) tips.push(`Recommended max continuous speed: ${rdsi.safeOperatingRpm.toLocaleString()} rpm (80 % of CS₁ = ${Math.round(cs1).toLocaleString()} rpm).`);

    return tips;
  }, [rdsi, shaft, discs, props, cs1]);

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm"
      style={{ borderTopWidth: 2, borderTopColor: "#378ADD" }}>
      <button
        onClick={() => setOpen(x => !x)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <TrendingUp size={13} style={{ color: "#378ADD" }} />
          <span className="text-[12px] font-semibold text-foreground">Shaft Design Advisor</span>
          <span className="text-[10px] text-muted-foreground">— AI-assisted engineering tips</span>
        </div>
        <span
          className="text-[10px] font-bold px-2 py-0.5 rounded"
          style={{ background: rdsi.bg, color: rdsi.color }}
        >
          RDSI {rdsi.score}
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }}
            transition={{ duration: 0.2 }} className="overflow-hidden"
          >
            <div className="px-4 pb-4 border-t border-border">
              {/* Key shaft properties */}
              <div className="grid grid-cols-2 gap-2 pt-3 mb-3">
                {[
                  { label: "Slenderness L/D", value: rdsi.slenderness.toFixed(1), note: rdsi.slenderness > 20 ? "very flex." : rdsi.slenderness > 15 ? "flexible" : "rigid", color: rdsi.slenderness > 20 ? "#D85A30" : rdsi.slenderness > 15 ? "#BA7517" : "#1D9E75" },
                  { label: "Mass Ratio d/s",  value: props.massRatio.toFixed(2),  note: props.massRatio > 5 ? "heavy" : props.massRatio > 2 ? "moderate" : "light", color: props.massRatio > 5 ? "#D85A30" : props.massRatio > 2 ? "#BA7517" : "#1D9E75" },
                  { label: "Shaft Mass",      value: `${props.shaftMass.toFixed(1)} kg`, note: "", color: "hsl(var(--foreground))" },
                  { label: "Disc Mass Total", value: `${props.discMassTotal.toFixed(1)} kg`, note: "", color: "hsl(var(--foreground))" },
                  { label: "Safe Op. RPM",    value: rdsi.safeOperatingRpm.toLocaleString(), note: "80% of CS₁", color: "#1D9E75" },
                  { label: "Midspan K",       value: `${(props.kMidspan / 1e6).toFixed(1)} MN/m`, note: "", color: "hsl(var(--foreground))" },
                ].map(m => (
                  <div key={m.label} className="rounded-lg p-2.5 bg-muted">
                    <div className="text-[9px] text-muted-foreground font-semibold uppercase tracking-wider">{m.label}</div>
                    <div className="text-[12px] font-bold mt-0.5 flex items-baseline gap-1.5" style={{ color: m.color }}>
                      {m.value}
                      {m.note && <span className="text-[9px] font-normal opacity-70">{m.note}</span>}
                    </div>
                  </div>
                ))}
              </div>

              {/* Engineering suggestions */}
              <div className="flex flex-col gap-2">
                {suggestions.map((tip, i) => (
                  <div key={i} className="flex gap-2 rounded-lg p-2.5"
                    style={{ background: "rgba(55,138,221,0.06)", border: "1px solid rgba(55,138,221,0.15)" }}>
                    <Info size={11} className="flex-shrink-0 mt-0.5" style={{ color: "#378ADD" }} />
                    <p className="text-[11px] text-muted-foreground leading-relaxed">{tip}</p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Optimization Engine Panel ─────────────────────────────────────────────────
function OptimizationPanel({
  shaft, discs, optResult, isOptimizing, onRun, onApply,
}: {
  shaft: ShaftParams; discs: DiscConfig[];
  optResult: ShaftOptResult | null; isOptimizing: boolean;
  onRun: () => void; onApply: () => void;
}) {
  const [open, setOpen] = useState(true);
  const nDiscs = discs.length;

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm"
      style={{ borderTopWidth: 2, borderTopColor: "#A78BFA" }}>
      <button
        onClick={() => setOpen(x => !x)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Cpu size={13} style={{ color: "#A78BFA" }} />
          <span className="text-[12px] font-semibold text-foreground">Optimization Engine</span>
          <span className="text-[10px] text-muted-foreground">— FEM grid/coordinate-descent</span>
        </div>
        {optResult && !isOptimizing && (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded"
            style={{ background: "rgba(167,139,250,0.12)", color: "#7C3AED" }}>
            Score {(optResult.score * 100).toFixed(0)}/100
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }}
            transition={{ duration: 0.2 }} className="overflow-hidden"
          >
            <div className="px-4 pb-4 flex flex-col gap-3 border-t border-border">
              <div className="flex items-center gap-3 pt-3">
                <button
                  onClick={onRun} disabled={isOptimizing}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] font-semibold transition-all disabled:opacity-60 disabled:cursor-not-allowed active:scale-95"
                  style={{ background: "rgba(167,139,250,0.12)", border: "1px solid rgba(167,139,250,0.4)", color: "#7C3AED" }}
                >
                  {isOptimizing ? (
                    <><svg className="animate-spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>Searching…</>
                  ) : (
                    <><Cpu size={13} />Run Full FEM Optimization</>
                  )}
                </button>
                <span className="text-[10px] text-muted-foreground">
                  {nDiscs === 1 ? "60-pt grid" : nDiscs === 2 ? "2-D grid" : nDiscs === 3 ? "3-D grid" : `Coord-descent (${nDiscs} discs)`}
                </span>
              </div>

              <AnimatePresence>
                {optResult && !isOptimizing && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }}
                    className="flex flex-col gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Score</span>
                        <span className="text-[12px] font-bold" style={{ color: "#A78BFA" }}>{(optResult.score * 100).toFixed(0)} / 100</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <motion.div className="h-full rounded-full"
                          style={{ background: "linear-gradient(to right, #A78BFA, #7C3AED)" }}
                          animate={{ width: `${(optResult.score * 100).toFixed(1)}%` }}
                          transition={{ duration: 0.5 }} />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Optimal Positions</div>
                      {optResult.positions.map((frac, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ background: discs[i]?.color ?? DISC_COLORS[i % DISC_COLORS.length] }} />
                          <span className="text-[11px] text-muted-foreground flex-1">{discs[i]?.label ?? `Disc ${i + 1}`}</span>
                          <span className="text-[11px] font-mono font-semibold text-foreground">{(frac * shaft.lengthMm).toFixed(0)} mm</span>
                          <span className="text-[10px] text-muted-foreground">({(frac * 100).toFixed(0)}%)</span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { label: "CS₁",   value: `${Math.round(optResult.criticalSpeedRpm).toLocaleString()} rpm`, color: "#1D9E75" },
                        { label: "MSI",   value: `${optResult.modalSepPct.toFixed(0)}%`,                           color: "#378ADD" },
                        { label: "Iters", value: optResult.iterationsRun.toLocaleString(),                         color: "#A78BFA" },
                      ].map(m => (
                        <div key={m.label} className="rounded-lg p-2 text-center bg-muted">
                          <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{m.label}</div>
                          <div className="text-[12px] font-bold mt-0.5" style={{ color: m.color }}>{m.value}</div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg p-3 text-[11px] leading-relaxed text-muted-foreground"
                      style={{ background: "rgba(167,139,250,0.06)", border: "1px solid rgba(167,139,250,0.15)" }}>
                      {optResult.recommendation}
                    </div>

                    <button onClick={onApply}
                      className="flex items-center justify-center gap-2 w-full py-2 rounded-lg text-[12px] font-semibold transition-all active:scale-95"
                      style={{ background: "rgba(29,158,117,0.12)", border: "1px solid rgba(29,158,117,0.4)", color: "#0F6E56" }}>
                      <CheckCircle size={13} /> Apply Optimal Configuration
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function RotorDynamics() {
  const [shaft, setShaft] = useState<ShaftParams>(DEFAULT_SHAFT);
  const [discs, setDiscs] = useState<DiscConfig[]>(DEFAULT_DISCS);
  const [tab,   setTab]   = useState<TabType>("freq");
  const [darkMode, setDarkMode] = useState(
    () => document.documentElement.classList.contains("dark")
  );

  // Optimization
  const [shaftOptResult, setShaftOptResult] = useState<ShaftOptResult | null>(null);
  const [isOptimizing,   setIsOptimizing]   = useState(false);

  // Operating RPM for RDSI (default = 75% of CS1)
  const [operatingRpm, setOperatingRpm] = useState<number | null>(null);

  const sysIsDark     = useIsDark();
  const effectiveDark = darkMode || sysIsDark;

  useEffect(() => {
    if (darkMode) document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
  }, [darkMode]);

  // Clear opt result + reset operatingRpm when config changes
  useEffect(() => { setShaftOptResult(null); }, [shaft, discs]);

  // ── FEM (memoised) ─────────────────────────────────────────────────────────
  const femResult = useMemo(() => computeFemResult(shaft, discs), [shaft, discs]);

  const f1  = femResult.naturalFrequenciesHz[0] ?? 0;
  const f2  = femResult.naturalFrequenciesHz[1] ?? 0;
  const cs  = femResult.criticalSpeedsRpm[0]    ?? 0;
  const cs2 = femResult.criticalSpeedsRpm[1]    ?? 0;

  const nModes   = femResult.naturalFrequenciesHz.length;
  const maxF     = Math.max(...femResult.naturalFrequenciesHz, 1);
  const msi      = nModes >= 2 && cs > 0 ? ((cs2 - cs) / cs) * 100 : null;
  const dist     = Math.abs((discs[0]?.positionFrac ?? 0.5) * shaft.lengthMm - femResult.optimalPositionMm);
  const deltaRPM = Math.round(cs - femResult.optimalCritRpm);
  const efficiency = useMemo(() => placementEfficiency(discs), [discs]);

  // Effective operating RPM for RDSI
  const effectiveOpRpm = operatingRpm ?? cs * 0.75;

  // ── RDSI (memoised) ────────────────────────────────────────────────────────
  const rdsi = useMemo(
    () => computeRdsi(shaft, discs, femResult, effectiveOpRpm),
    [shaft, discs, femResult, effectiveOpRpm]
  );

  // Sync operatingRpm default when cs changes
  useEffect(() => {
    if (operatingRpm === null && cs > 0) setOperatingRpm(Math.round(cs * 0.75));
  }, [cs, operatingRpm]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleReset = () => {
    setShaft(DEFAULT_SHAFT); setDiscs(DEFAULT_DISCS);
    setShaftOptResult(null); setOperatingRpm(null);
  };

  const handleRunOptimization = useCallback(async () => {
    setIsOptimizing(true);
    await new Promise(r => setTimeout(r, 60));
    setShaftOptResult(optimizeShaft(shaft, discs));
    setIsOptimizing(false);
  }, [shaft, discs]);

  const handleApplyOptimization = useCallback(() => {
    if (!shaftOptResult) return;
    setDiscs(prev => prev.map((d, i) => ({ ...d, positionFrac: shaftOptResult.positions[i] ?? d.positionFrac })));
    setShaftOptResult(null);
  }, [shaftOptResult]);

  const tabs: { id: TabType; label: string }[] = [
    { id: "freq",     label: "Frequency"      },
    { id: "crit",     label: "Critical Speed" },
    { id: "radar",    label: "Mode Map"       },
    { id: "campbell", label: "Campbell"       },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <header className="border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Radio size={16} className="text-primary" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-foreground leading-tight">Rotor Dynamics Predictor</div>
              <div className="text-[11px] text-muted-foreground leading-tight">
                FEM — {shaft.lengthMm} mm shaft · {discs.length} disc{discs.length !== 1 ? "s" : ""} · {shaft.nElements} elements
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border"
              style={{ background: "rgba(248,168,33,0.1)", borderColor: "rgba(248,168,33,0.3)", color: "#d97706" }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#F8A821" }} /> Live FEM
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full border"
              style={{ background: rdsi.bg, borderColor: rdsi.color + "55", color: rdsi.color }}>
              RDSI {rdsi.score}
            </span>
            <button onClick={handleReset} title="Reset"
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
              <RotateCcw size={13} />
            </button>
            <button onClick={() => setDarkMode(d => !d)}
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
              {effectiveDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>
      </header>

      {/* ── Main ─────────────────────────────────────────────────────────── */}
      <main className="flex-1 max-w-[1600px] mx-auto w-full px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-5">

        {/* ── Left column ────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4">

          <ParameterPanel shaft={shaft} discs={discs} onShaftChange={setShaft} onDiscsChange={setDiscs} />

          <OptimizationPanel
            shaft={shaft} discs={discs}
            optResult={shaftOptResult} isOptimizing={isOptimizing}
            onRun={handleRunOptimization} onApply={handleApplyOptimization}
          />

          <ShaftAdvisorCard shaft={shaft} discs={discs} rdsi={rdsi} femResult={femResult} />

          {/* Disc position sliders */}
          <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Disc Positions</div>
              <div className="text-[10px] text-muted-foreground">Disc 1 optimal: {femResult.optimalPositionMm.toFixed(0)} mm</div>
            </div>
            <div className="flex flex-col gap-4">
              {discs.map((disc, di) => {
                const posMm     = disc.positionFrac * shaft.lengthMm;
                const discColor = disc.color ?? "#F8A821";
                return (
                  <div key={disc.id}>
                    <div className="flex items-baseline justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full" style={{ background: discColor }} />
                        <span className="text-[11px] font-medium text-foreground">{disc.label}</span>
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-bold tabular-nums text-foreground"><AnimatedValue value={posMm} /></span>
                        <span className="text-[12px] text-muted-foreground">mm</span>
                      </div>
                    </div>
                    <div className="relative py-1">
                      {di === 0 && (
                        <div className="absolute top-0 bottom-0 w-0.5 rounded-full pointer-events-none z-10"
                          style={{ left: `${(femResult.optimalPositionMm / shaft.lengthMm) * 100}%`, background: "#1D9E75", transform: "translateX(-50%)" }}>
                          <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] font-semibold whitespace-nowrap" style={{ color: "#1D9E75" }}>▲ opt</span>
                        </div>
                      )}
                      <input type="range" min={0.01} max={0.99} step={0.002}
                        value={disc.positionFrac}
                        onChange={e => {
                          const frac = parseFloat(e.target.value);
                          setDiscs(prev => prev.map((d, i) => i === di ? { ...d, positionFrac: frac } : d));
                        }}
                        className="w-full"
                        style={{ background: `linear-gradient(to right, ${discColor} ${disc.positionFrac * 100}%, hsl(var(--muted)) ${disc.positionFrac * 100}%)` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-muted-foreground mt-0.5">
                      <span>0 mm</span>
                      {di === 0 && <span className="font-medium" style={{ color: "#1D9E75" }}>▲ {femResult.optimalPositionMm.toFixed(0)} mm</span>}
                      <span>{shaft.lengthMm} mm</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Shaft canvas (animation built-in) */}
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-5 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Activity size={13} className="text-primary" />
                <span className="text-[12px] font-medium text-foreground">
                  Shaft Model — {shaft.lengthMm} mm × ⌀{shaft.diameterMm} mm
                </span>
              </div>
              <span className="text-[10px] text-muted-foreground font-mono">hover disc · animate · mode select</span>
            </div>
            <ShaftCanvas shaft={shaft} discs={discs} femResult={femResult} isDark={effectiveDark} />
          </div>

          {/* Chart panel */}
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            <div className="flex border-b border-border">
              {tabs.map(t => (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={`flex-1 px-3 py-3 text-[12px] font-medium transition-all relative ${tab === t.id ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                  {t.label}
                  {t.id === "campbell" && (
                    <span className="ml-1 text-[9px] px-1 py-0.5 rounded font-bold" style={{ background: "rgba(216,90,48,0.12)", color: "#D85A30" }}>new</span>
                  )}
                  {tab === t.id && (
                    <motion.div layoutId="tab-underline"
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary rounded-t-full" />
                  )}
                </button>
              ))}
            </div>
            <div className="p-5">
              <ChartLegend tab={tab} nModes={nModes} />
              <div style={{ height: tab === "campbell" ? 280 : 230 }}>
                <AnimatePresence mode="wait">
                  <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }} transition={{ duration: 0.15 }} style={{ height: "100%" }}>
                    <ModeChart tab={tab} shaft={shaft} discs={discs} femResult={femResult} isDark={effectiveDark} />
                  </motion.div>
                </AnimatePresence>
              </div>
              {tab === "campbell" && (
                <p className="text-[10px] text-muted-foreground mt-2 text-center">
                  Non-gyroscopic model — natural frequencies are constant with speed. Circles = resonance crossings (nΩ = ωₙ).
                </p>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between text-[10px] text-muted-foreground px-1">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
              Euler-Bernoulli FEM · {shaft.nElements} elements · pinned-pinned
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono">Mode 1: {f1.toFixed(2)} Hz · {Math.round(cs).toLocaleString()} rpm</span>
              <button
                onClick={() => exportCSV(shaft, discs, femResult, efficiency, rdsi, shaftOptResult)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                title="Export CSV report"
              >
                <Download size={11} /><span>Export CSV</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Right sidebar ──────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3">

          {/* Mode 1 Frequency */}
          <motion.div className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
            style={{ borderLeftWidth: 3, borderLeftColor: "#F8A821" }} layout>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Activity size={12} style={{ color: "#F8A821" }} /> Mode 1 Frequency
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[28px] font-bold text-foreground tabular-nums leading-none"><AnimatedValue value={f1} decimals={2} /></span>
              <span className="text-[13px] text-muted-foreground">Hz</span>
            </div>
            {nModes > 1 && <div className="text-[10px] text-muted-foreground mt-1.5">+{(f2 - f1).toFixed(1)} Hz gap to Mode 2</div>}
          </motion.div>

          {/* Critical Speed */}
          <motion.div className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
            style={{ borderLeftWidth: 3, borderLeftColor: "#1D9E75" }} layout>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Gauge size={12} style={{ color: "#1D9E75" }} /> Critical Speed
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[28px] font-bold text-foreground tabular-nums leading-none"><AnimatedValue value={cs} /></span>
              <span className="text-[13px] text-muted-foreground">rpm</span>
            </div>
            <div className="text-[10px] text-muted-foreground mt-1.5">
              {deltaRPM >= 0 ? "+" : ""}{deltaRPM.toLocaleString()} rpm vs optimal
            </div>
          </motion.div>

          {/* Modal Separation */}
          {msi !== null && (
            <motion.div className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
              style={{ borderLeftWidth: 3, borderLeftColor: "#378ADD" }} layout
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                <BarChart2 size={12} style={{ color: "#378ADD" }} /> Modal Separation
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-[24px] font-bold tabular-nums leading-none" style={{ color: "#378ADD" }}><AnimatedValue value={msi} decimals={0} /></span>
                <span className="text-[13px] text-muted-foreground">%</span>
              </div>
              <div className="text-[10px] text-muted-foreground mt-1.5">CS₂/CS₁ gap · higher is safer</div>
              <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden">
                <motion.div className="h-full rounded-full" style={{ background: "#378ADD" }}
                  animate={{ width: `${Math.min(100, msi / 5)}%` }} transition={{ duration: 0.3 }} />
              </div>
            </motion.div>
          )}

          {/* RDSI — replaces simple Stability badge */}
          <RdsiCard
            rdsi={rdsi}
            operatingRpm={effectiveOpRpm}
            cs1={cs}
            onOpRpmChange={rpm => setOperatingRpm(rpm)}
          />

          {/* Optimal Position + Placement Efficiency */}
          <motion.div className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
            style={{ borderLeftWidth: 3, borderLeftColor: "#1D9E75" }} layout>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Target size={12} style={{ color: "#1D9E75" }} /> Optimal Position
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[24px] font-bold tabular-nums leading-none" style={{ color: "#1D9E75" }}>{femResult.optimalPositionMm.toFixed(0)}</span>
              <span className="text-[12px] text-muted-foreground">mm</span>
              <span className="text-[11px] text-muted-foreground ml-1">{Math.round(femResult.optimalCritRpm).toLocaleString()} rpm</span>
            </div>
            <div className="mt-2">
              {dist < 5 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded"
                  style={{ background: "rgba(29,158,117,0.12)", color: "#0F6E56" }}>✓ At optimal</span>
              ) : (
                <span className="text-[11px] text-muted-foreground">{dist.toFixed(0)} mm from optimal</span>
              )}
            </div>
            <div className="mt-3 border-t border-border pt-3">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Layers size={10} /> Placement Efficiency
                </div>
                <span className="text-[11px] font-bold"
                  style={{ color: efficiency > 0.7 ? "#1D9E75" : efficiency > 0.4 ? "#BA7517" : "#D85A30" }}>
                  {(efficiency * 100).toFixed(0)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <motion.div className="h-full rounded-full"
                  style={{ background: efficiency > 0.7 ? "#1D9E75" : efficiency > 0.4 ? "#BA7517" : "#D85A30" }}
                  animate={{ width: `${(efficiency * 100).toFixed(1)}%` }} transition={{ duration: 0.35 }} />
              </div>
            </div>
          </motion.div>

          {/* All modes */}
          <div className="bg-card border border-border rounded-xl p-4 shadow-sm flex-1">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              <List size={12} /> All Modes
            </div>
            <div className="flex flex-col gap-2.5">
              {MODES.slice(0, nModes).map((m, i) => {
                const f   = femResult.naturalFrequenciesHz[i] ?? 0;
                const pct = Math.max(4, Math.min(100, (f / maxF) * 100));
                return (
                  <div key={m.label} className="flex items-center gap-2">
                    <span className="text-[10px] font-medium w-12 flex-shrink-0" style={{ color: m.color }}>{m.label}</span>
                    <div className="flex-1 h-[5px] bg-muted rounded-full overflow-hidden">
                      <motion.div className="h-full rounded-full" style={{ background: m.color }}
                        animate={{ width: `${pct.toFixed(1)}%` }} transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }} />
                    </div>
                    <span className="text-[10px] font-semibold tabular-nums text-foreground w-14 text-right flex-shrink-0">{f.toFixed(1)} Hz</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* AI Panel */}
          <div className="bg-card border border-border rounded-xl p-4 shadow-sm"
            style={{ borderTopWidth: 2, borderTopColor: "#F8A821" }}>
            <AIPanel femResult={femResult} shaft={shaft} discs={discs} />
          </div>

        </div>
      </main>
    </div>
  );
}
