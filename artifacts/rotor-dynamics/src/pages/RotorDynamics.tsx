import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Activity, Gauge, Shield, Target, List, Radio, Sun, Moon, RotateCcw } from "lucide-react";
import { ShaftCanvas } from "@/components/ShaftCanvas";
import { ModeChart, ChartLegend } from "@/components/ModeChart";
import { AIPanel } from "@/components/AIPanel";
import { ParameterPanel } from "@/components/ParameterPanel";
import {
  MODES, DEFAULT_SHAFT, DEFAULT_DISCS,
  getStability, computeFemResult,
} from "@/lib/rotorPhysics";
import type { ShaftParams, DiscConfig } from "@/lib/rotorPhysics";

type TabType = "freq" | "crit" | "radar";

function useIsDark() {
  const [isDark, setIsDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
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
      const t = Math.min(1, (Date.now() - start) / dur);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      setDisplay(from + (to - from) * ease);
      if (t < 1) requestAnimationFrame(frame);
      else { setDisplay(to); prevRef.current = to; }
    };
    requestAnimationFrame(frame);
  }, [value]);
  return <>{decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString()}</>;
}

export default function RotorDynamics() {
  const [shaft, setShaft] = useState<ShaftParams>(DEFAULT_SHAFT);
  const [discs, setDiscs] = useState<DiscConfig[]>(DEFAULT_DISCS);
  const [tab, setTab] = useState<TabType>("freq");
  const [darkMode, setDarkMode] = useState(() => document.documentElement.classList.contains("dark"));
  const sysIsDark = useIsDark();
  const effectiveDark = darkMode || sysIsDark;

  useEffect(() => {
    if (darkMode) document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
  }, [darkMode]);

  // ── Core FEM computation (memoised) ────────────────────────────────────────
  const femResult = useMemo(() => computeFemResult(shaft, discs), [shaft, discs]);

  const f1 = femResult.naturalFrequenciesHz[0] ?? 0;
  const cs = femResult.criticalSpeedsRpm[0] ?? 0;
  const si = getStability(cs);
  const dist = Math.abs((discs[0]?.positionFrac ?? 0.5) * shaft.lengthMm - femResult.optimalPositionMm);
  const deltaRPM = Math.round(cs - femResult.optimalCritRpm);
  const nModes = femResult.naturalFrequenciesHz.length;
  const maxF = Math.max(...femResult.naturalFrequenciesHz, 1);

  const handleReset = () => {
    setShaft(DEFAULT_SHAFT);
    setDiscs(DEFAULT_DISCS);
  };

  const tabs: { id: TabType; label: string }[] = [
    { id: "freq", label: "Frequency" },
    { id: "crit", label: "Critical Speed" },
    { id: "radar", label: "Mode Map" },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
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
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#F8A821" }} />
              Live FEM
            </span>
            <span className="hidden sm:inline-flex items-center text-[11px] font-medium px-2.5 py-1 rounded-full border"
              style={{ background: "rgba(29,158,117,0.08)", borderColor: "rgba(29,158,117,0.25)", color: "#0F6E56" }}>
              {nModes} mode{nModes !== 1 ? "s" : ""}
            </span>
            <button
              onClick={handleReset}
              title="Reset to defaults"
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <RotateCcw size={13} />
            </button>
            <button
              onClick={() => setDarkMode(d => !d)}
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {effectiveDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>
      </header>

      {/* ── Main ───────────────────────────────────────────────────────────── */}
      <main className="flex-1 max-w-[1600px] mx-auto w-full px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-5">

        {/* ── Left column ─────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4">

          {/* Parameter Panel (shaft + disc manager) */}
          <ParameterPanel
            shaft={shaft}
            discs={discs}
            onShaftChange={setShaft}
            onDiscsChange={setDiscs}
          />

          {/* Disc position sliders */}
          <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                Disc Positions
              </div>
              <div className="text-[10px] text-muted-foreground">
                Optimal disc 1: {femResult.optimalPositionMm.toFixed(0)} mm
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {discs.map((disc, di) => {
                const posMm = disc.positionFrac * shaft.lengthMm;
                const discColor = disc.color ?? "#F8A821";
                return (
                  <div key={disc.id}>
                    <div className="flex items-baseline justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full" style={{ background: discColor }} />
                        <span className="text-[11px] font-medium text-foreground">{disc.label}</span>
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-bold tabular-nums text-foreground">
                          <AnimatedValue value={posMm} />
                        </span>
                        <span className="text-[12px] text-muted-foreground">mm</span>
                      </div>
                    </div>

                    <div className="relative py-1">
                      {/* Optimal marker (disc 0 only) */}
                      {di === 0 && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 rounded-full pointer-events-none z-10"
                          style={{
                            left: `${(femResult.optimalPositionMm / shaft.lengthMm) * 100}%`,
                            background: "#1D9E75",
                            transform: "translateX(-50%)",
                          }}
                        >
                          <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] font-semibold whitespace-nowrap" style={{ color: "#1D9E75" }}>
                            ▲ opt
                          </span>
                        </div>
                      )}
                      <input
                        type="range"
                        min={0.01}
                        max={0.99}
                        step={0.002}
                        value={disc.positionFrac}
                        onChange={e => {
                          const frac = parseFloat(e.target.value);
                          setDiscs(prev => prev.map((d, i) => i === di ? { ...d, positionFrac: frac } : d));
                        }}
                        className="w-full"
                        style={{
                          background: `linear-gradient(to right, ${discColor} ${disc.positionFrac * 100}%, hsl(var(--muted)) ${disc.positionFrac * 100}%)`,
                        }}
                      />
                    </div>

                    <div className="flex justify-between text-[10px] text-muted-foreground mt-0.5">
                      <span>0 mm</span>
                      {di === 0 && (
                        <span className="font-medium" style={{ color: "#1D9E75" }}>
                          ▲ Optimal: {femResult.optimalPositionMm.toFixed(0)} mm
                        </span>
                      )}
                      <span>{shaft.lengthMm} mm</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Shaft visualization */}
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-5 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Activity size={13} className="text-primary" />
                <span className="text-[12px] font-medium text-foreground">
                  Shaft Model — {shaft.lengthMm} mm × ⌀{shaft.diameterMm} mm
                </span>
              </div>
              <span className="text-[10px] text-muted-foreground font-mono">
                Mode 1 shape · {shaft.nElements} elements
              </span>
            </div>
            <ShaftCanvas shaft={shaft} discs={discs} femResult={femResult} isDark={effectiveDark} />
          </div>

          {/* Chart panel */}
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            <div className="flex border-b border-border">
              {tabs.map(t => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex-1 px-4 py-3 text-[12px] font-medium transition-all relative ${
                    tab === t.id ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label}
                  {tab === t.id && (
                    <motion.div
                      layoutId="tab-underline"
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary rounded-t-full"
                    />
                  )}
                </button>
              ))}
            </div>
            <div className="p-5">
              <ChartLegend tab={tab} nModes={nModes} />
              <div style={{ height: 230 }}>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={tab}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{ height: "100%" }}
                  >
                    <ModeChart tab={tab} shaft={shaft} discs={discs} femResult={femResult} isDark={effectiveDark} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between text-[10px] text-muted-foreground px-1">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
              Euler-Bernoulli FEM · {shaft.nElements} elements · pinned-pinned supports
            </div>
            <span className="font-mono">
              Mode 1: {f1.toFixed(2)} Hz · {Math.round(cs).toLocaleString()} rpm
            </span>
          </div>
        </div>

        {/* ── Right sidebar ────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3">

          {/* Mode 1 freq */}
          <motion.div
            className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
            style={{ borderLeftWidth: 3, borderLeftColor: "#F8A821" }}
            layout
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Activity size={12} style={{ color: "#F8A821" }} />
              Mode 1 Frequency
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[28px] font-bold text-foreground tabular-nums leading-none">
                <AnimatedValue value={f1} decimals={2} />
              </span>
              <span className="text-[13px] text-muted-foreground">Hz</span>
            </div>
            {nModes > 1 && (
              <div className="text-[10px] text-muted-foreground mt-1.5">
                +{((femResult.naturalFrequenciesHz[1] ?? 0) - f1).toFixed(1)} Hz gap to Mode 2
              </div>
            )}
          </motion.div>

          {/* Critical speed */}
          <motion.div
            className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
            style={{ borderLeftWidth: 3, borderLeftColor: "#1D9E75" }}
            layout
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Gauge size={12} style={{ color: "#1D9E75" }} />
              Critical Speed
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[28px] font-bold text-foreground tabular-nums leading-none">
                <AnimatedValue value={cs} />
              </span>
              <span className="text-[13px] text-muted-foreground">rpm</span>
            </div>
            <div className="text-[10px] text-muted-foreground mt-1.5">
              {deltaRPM >= 0 ? "+" : ""}{deltaRPM.toLocaleString()} rpm vs optimal
            </div>
          </motion.div>

          {/* Stability */}
          <motion.div
            className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
            style={{ borderLeftWidth: 3, borderLeftColor: si.border }}
            layout
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Shield size={12} style={{ color: si.border }} />
              Stability
            </div>
            <AnimatePresence mode="wait">
              <motion.div
                key={si.label}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-[13px] font-semibold border"
                style={{ background: si.bg, color: si.fg, borderColor: si.border }}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: si.dot }} />
                {si.label}
              </motion.div>
            </AnimatePresence>
            <div className="text-[10px] text-muted-foreground mt-2">{si.note}</div>
          </motion.div>

          {/* Optimal position */}
          <motion.div
            className="bg-card border border-border rounded-xl p-4 shadow-sm card-hover"
            style={{ borderLeftWidth: 3, borderLeftColor: "#1D9E75" }}
            layout
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Target size={12} style={{ color: "#1D9E75" }} />
              Optimal Position
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[24px] font-bold tabular-nums leading-none" style={{ color: "#1D9E75" }}>
                {femResult.optimalPositionMm.toFixed(0)}
              </span>
              <span className="text-[12px] text-muted-foreground">mm</span>
              <span className="text-[11px] text-muted-foreground ml-1">
                {Math.round(femResult.optimalCritRpm).toLocaleString()} rpm
              </span>
            </div>
            <div className="mt-2">
              {dist < 5 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded"
                  style={{ background: "rgba(29,158,117,0.12)", color: "#0F6E56" }}>
                  ✓ At optimal
                </span>
              ) : (
                <span className="text-[11px] text-muted-foreground">{dist.toFixed(0)} mm from optimal</span>
              )}
            </div>
          </motion.div>

          {/* All modes bar */}
          <div className="bg-card border border-border rounded-xl p-4 shadow-sm flex-1">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              <List size={12} />
              All Modes at Position
            </div>
            <div className="flex flex-col gap-2.5">
              {MODES.slice(0, nModes).map((m, i) => {
                const f = femResult.naturalFrequenciesHz[i] ?? 0;
                const pct = Math.max(4, Math.min(100, (f / maxF) * 100));
                return (
                  <div key={m.label} className="flex items-center gap-2">
                    <span className="text-[10px] font-medium w-12 flex-shrink-0" style={{ color: m.color }}>
                      {m.label}
                    </span>
                    <div className="flex-1 h-[5px] bg-muted rounded-full overflow-hidden">
                      <motion.div
                        className="h-full rounded-full"
                        style={{ background: m.color }}
                        animate={{ width: `${pct.toFixed(1)}%` }}
                        transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
                      />
                    </div>
                    <span className="text-[10px] font-semibold tabular-nums text-foreground w-14 text-right flex-shrink-0">
                      {f.toFixed(1)} Hz
                    </span>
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
