import { useState, useCallback, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity, Gauge, Shield, Target, List, Radio,
  Sun, Moon, ChevronRight,
} from "lucide-react";
import { ShaftCanvas } from "@/components/ShaftCanvas";
import { ModeChart, ChartLegend } from "@/components/ModeChart";
import { AIPanel } from "@/components/AIPanel";
import {
  MODES, OPTIMAL, modeFreq, modeCritRPM, getStability,
} from "@/lib/rotorPhysics";

type TabType = "freq" | "crit" | "radar";

function useIsDark() {
  const [isDark, setIsDark] = useState(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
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
    const from = prevRef.current;
    const to = value;
    if (from === to) return;
    const start = Date.now();
    const dur = 250;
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
  const [pos, setPos] = useState(250);
  const [tab, setTab] = useState<TabType>("freq");
  const [darkMode, setDarkMode] = useState(() =>
    document.documentElement.classList.contains("dark")
  );
  const isDark = useIsDark();

  const effectiveDark = darkMode ? true : isDark;

  useEffect(() => {
    if (darkMode) document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
  }, [darkMode]);

  const f2 = modeFreq(0, pos);
  const cs = modeCritRPM(0, pos);
  const si = getStability(cs);
  const dist = Math.abs(pos - OPTIMAL.pos);
  const deltaRPM = Math.round(cs - OPTIMAL.critRPM);
  const maxF = modeFreq(4, OPTIMAL.pos);

  const tabs: { id: TabType; label: string }[] = [
    { id: "freq", label: "Frequency" },
    { id: "crit", label: "Critical Speed" },
    { id: "radar", label: "Mode Map" },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top bar */}
      <header className="border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Radio size={16} className="text-primary" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-foreground leading-tight">
                Rotor Dynamics Predictor
              </div>
              <div className="text-[11px] text-muted-foreground leading-tight">
                FEM-calibrated · ANSYS validated · Modes 2–6
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border"
              style={{ background: "rgba(248,168,33,0.1)", borderColor: "rgba(248,168,33,0.3)", color: "#d97706" }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#F8A821" }} />
              Live model
            </span>
            <span className="hidden sm:inline-flex items-center text-[11px] font-medium px-2.5 py-1 rounded-full border"
              style={{ background: "rgba(29,158,117,0.08)", borderColor: "rgba(29,158,117,0.25)", color: "#0F6E56" }}>
              5 modes
            </span>
            <button
              onClick={() => setDarkMode(d => !d)}
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {effectiveDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 max-w-[1400px] mx-auto w-full px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-5">

        {/* Left column */}
        <div className="flex flex-col gap-4">

          {/* Slider panel */}
          <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
            <div className="flex items-baseline justify-between mb-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-0.5">
                  Disc Position
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-bold text-foreground tabular-nums">
                  <AnimatedValue value={pos} />
                </span>
                <span className="text-[14px] text-muted-foreground">mm</span>
              </div>
            </div>

            <div className="relative py-2">
              {/* Optimal position marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 rounded-full pointer-events-none z-10"
                style={{
                  left: `${(OPTIMAL.pos / 500) * 100}%`,
                  background: "#1D9E75",
                  transform: "translateX(-50%)",
                }}
              >
                <span
                  className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] font-semibold whitespace-nowrap"
                  style={{ color: "#1D9E75" }}
                >
                  ▲ opt
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={500}
                step={1}
                value={pos}
                onChange={e => setPos(Number(e.target.value))}
                className="w-full"
                style={{
                  background: `linear-gradient(to right, hsl(var(--primary)) ${pos / 5}%, hsl(var(--muted)) ${pos / 5}%)`,
                }}
              />
            </div>

            <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
              <span>0 mm</span>
              <span className="font-medium" style={{ color: "#1D9E75" }}>
                ▲ Optimal: {OPTIMAL.pos} mm
              </span>
              <span>500 mm</span>
            </div>
          </div>

          {/* Shaft visualization */}
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-5 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Activity size={13} className="text-primary" />
                <span className="text-[12px] font-medium text-foreground">Shaft Model — Mode Shape & Disc Position</span>
              </div>
              <span className="text-[10px] text-muted-foreground font-mono">
                Δ {(14 * Math.sin(Math.PI * pos / 500)).toFixed(1)} µm deflection
              </span>
            </div>
            <ShaftCanvas pos={pos} isDark={effectiveDark} />
          </div>

          {/* Chart panel */}
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            {/* Tabs */}
            <div className="flex border-b border-border">
              {tabs.map(t => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex-1 px-4 py-3 text-[12px] font-medium transition-all relative ${
                    tab === t.id
                      ? "text-primary"
                      : "text-muted-foreground hover:text-foreground"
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
              <ChartLegend tab={tab} />
              <div style={{ height: 220 }}>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={tab}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{ height: "100%" }}
                  >
                    <ModeChart tab={tab} pos={pos} isDark={effectiveDark} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* Footer note */}
          <div className="flex items-center justify-between text-[10px] text-muted-foreground px-1">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
              Quadratic FEM fit · ANSYS calibration pts at 175, 250, 375 mm
            </div>
            <span className="font-mono">
              Mode 2: {f2.toFixed(2)} Hz · {Math.round(cs).toLocaleString()} rpm
            </span>
          </div>
        </div>

        {/* Right sidebar */}
        <div className="flex flex-col gap-3">

          {/* Mode 2 freq */}
          <motion.div
            className="bg-card border border-border rounded-xl p-4 shadow-sm"
            style={{ borderLeftWidth: 3, borderLeftColor: "#F8A821" }}
            layout
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Activity size={12} style={{ color: "#F8A821" }} />
              Mode 2 Frequency
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[28px] font-bold text-foreground tabular-nums leading-none">
                <AnimatedValue value={f2} decimals={2} />
              </span>
              <span className="text-[13px] text-muted-foreground">Hz</span>
            </div>
            <div className="text-[10px] text-muted-foreground mt-1.5">
              +{(modeFreq(1, pos) - f2).toFixed(1)} Hz gap to Mode 3
            </div>
          </motion.div>

          {/* Critical speed */}
          <motion.div
            className="bg-card border border-border rounded-xl p-4 shadow-sm"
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
              {deltaRPM >= 0 ? "+" : ""}{deltaRPM.toLocaleString()} rpm vs peak
            </div>
          </motion.div>

          {/* Stability */}
          <motion.div
            className="bg-card border border-border rounded-xl p-4 shadow-sm"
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
            className="bg-card border border-border rounded-xl p-4 shadow-sm"
            style={{ borderLeftWidth: 3, borderLeftColor: "#1D9E75" }}
            layout
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              <Target size={12} style={{ color: "#1D9E75" }} />
              Optimal Position
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[24px] font-bold tabular-nums leading-none" style={{ color: "#1D9E75" }}>
                {OPTIMAL.pos}
              </span>
              <span className="text-[12px] text-muted-foreground">mm</span>
              <span className="text-[11px] text-muted-foreground ml-1">
                {Math.round(OPTIMAL.critRPM).toLocaleString()} rpm
              </span>
            </div>
            <div className="mt-2">
              {pos === OPTIMAL.pos ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded"
                  style={{ background: "rgba(29,158,117,0.12)", color: "#0F6E56" }}>
                  ✓ At optimal
                </span>
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  {dist} mm from optimal
                </span>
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
              {MODES.map((m, i) => {
                const f = modeFreq(i, pos);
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
            <AIPanel pos={pos} />
          </div>

        </div>
      </main>
    </div>
  );
}
