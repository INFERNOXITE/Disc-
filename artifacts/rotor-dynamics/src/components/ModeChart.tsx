import { useMemo } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ReferenceLine, ReferenceDot, ResponsiveContainer,
  RadarChart, PolarGrid, PolarAngleAxis, Radar, Legend,
  ComposedChart,
} from "recharts";
import { MODES } from "@/lib/rotorPhysics";
import type { FemResult, ShaftParams, DiscConfig } from "@/lib/rotorPhysics";

type TabType = "freq" | "crit" | "radar" | "campbell";

interface ModeChartProps {
  tab: TabType;
  shaft: ShaftParams;
  discs: DiscConfig[];
  femResult: FemResult;
  optimalPositions: number[];
  isDark: boolean;
}

const tc = (dark: boolean) => dark ? "#666" : "#999";
const gc = (dark: boolean) => dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";

// ── Tooltips ──────────────────────────────────────────────────────────────────

const SweepTooltip = ({ active, payload, label, tab }: {
  active?: boolean; payload?: Array<{ name: string; value: number; color: string }>;
  label?: number; tab: TabType;
}) => {
  if (!active || !payload?.length) return null;
  const unit = tab === "freq" ? " Hz" : " rpm";
  return (
    <div className="bg-card border border-border rounded-lg shadow-lg p-3 text-xs min-w-[150px]">
      <div className="font-medium text-foreground mb-2">{(label ?? 0).toFixed(0)} mm</div>
      {payload.filter(p => p.value != null && p.name !== "Current" && p.name !== "Optimal").map(p => (
        <div key={p.name} className="flex items-center justify-between gap-4 mb-1">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full inline-block" style={{ background: p.color }} />
            <span className="text-muted-foreground">{p.name}</span>
          </span>
          <span className="font-mono font-medium text-foreground">
            {tab === "freq" ? Number(p.value).toFixed(2) : Math.round(p.value).toLocaleString()}{unit}
          </span>
        </div>
      ))}
    </div>
  );
};

const CampbellTooltip = ({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string; dataKey: string }>;
  label?: number;
}) => {
  if (!active || !payload?.length) return null;
  const rpm = label ?? 0;
  const modeEntries = (payload ?? []).filter(p => p.dataKey?.startsWith("mode") && p.value > 0);
  const eoEntries   = (payload ?? []).filter(p => p.dataKey?.startsWith("eo"));
  return (
    <div className="bg-card border border-border rounded-lg shadow-lg p-3 text-xs min-w-[170px]">
      <div className="font-medium text-foreground mb-2">{Math.round(rpm).toLocaleString()} rpm</div>
      {modeEntries.map(p => (
        <div key={p.dataKey} className="flex items-center justify-between gap-3 mb-1">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
            <span className="text-muted-foreground">{p.name}</span>
          </span>
          <span className="font-mono text-foreground">{Number(p.value).toFixed(1)} Hz</span>
        </div>
      ))}
      {eoEntries.length > 0 && (
        <div className="border-t border-border pt-1 mt-1 text-muted-foreground">
          Engine orders @ this speed:
          {eoEntries.map(p => (
            <div key={p.dataKey} className="flex justify-between">
              <span>{p.name}:</span>
              <span className="font-mono">{Number(p.value).toFixed(1)} Hz</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── Campbell Diagram ──────────────────────────────────────────────────────────

const ENGINE_ORDER_COLORS = [
  "rgba(248,168,33,0.55)",
  "rgba(29,158,117,0.4)",
  "rgba(224,100,58,0.4)",
  "rgba(167,139,250,0.4)",
];

function CampbellDiagram({ femResult, isDark }: { femResult: FemResult; isDark: boolean }) {
  const nModes  = femResult.naturalFrequenciesHz.length;
  const maxFreq = Math.max(...femResult.naturalFrequenciesHz, 1);
  const maxRpm  = Math.round(Math.max(...femResult.criticalSpeedsRpm, 1000) * 1.7 / 500) * 500;
  const STEPS   = 180;

  // Build unified dataset: x = rpm, y = Hz for each mode and engine order
  const data = useMemo(() => {
    return Array.from({ length: STEPS + 1 }, (_, i) => {
      const rpm: number = (i / STEPS) * maxRpm;
      const row: Record<string, number> = { rpm };
      femResult.naturalFrequenciesHz.forEach((fn, mi) => { row[`mode${mi}`] = fn; });
      [1, 2, 3, 4].forEach(n => { row[`eo${n}`] = (n * rpm) / 60; });
      return row;
    });
  }, [femResult.naturalFrequenciesHz, maxRpm]);

  // Resonance crossings: n×Ω/60 = fn_i  →  Ω = fn_i × 60 / n
  const crossings = useMemo(() =>
    femResult.naturalFrequenciesHz.flatMap((fn, mi) =>
      [1, 2, 3, 4]
        .map(n => ({ rpm: (fn * 60) / n, freq: fn, mi, n, label: `${n}×` }))
        .filter(c => c.rpm > 0 && c.rpm <= maxRpm && c.freq <= maxFreq * 1.05)
    ), [femResult.naturalFrequenciesHz, maxRpm, maxFreq]);

  const textColor = tc(isDark);
  const gridColor = gc(isDark);
  const eoStroke  = isDark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.14)";

  return (
    <div className="flex flex-col h-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 20, bottom: 28, left: 10 }}>
          <CartesianGrid stroke={gridColor} strokeWidth={0.5} />
          <XAxis
            dataKey="rpm"
            type="number"
            domain={[0, maxRpm]}
            tick={{ fill: textColor, fontSize: 10 }}
            label={{ value: "Rotor Speed (rpm)", position: "insideBottom", offset: -16, fill: textColor, fontSize: 10 }}
            tickCount={7}
            tickFormatter={v => Math.round(v / 1000) > 0 ? `${(v / 1000).toFixed(0)}k` : `${v}`}
          />
          <YAxis
            tick={{ fill: textColor, fontSize: 10 }}
            domain={[0, Math.ceil(maxFreq * 1.15)]}
            label={{ value: "Frequency (Hz)", angle: -90, position: "insideLeft", offset: 14, fill: textColor, fontSize: 10 }}
            width={52}
          />
          <Tooltip content={<CampbellTooltip />} />

          {/* Engine order lines (1× – 4×) */}
          {[1, 2, 3, 4].map((n, ni) => (
            <Line
              key={`eo${n}`}
              type="monotone"
              dataKey={`eo${n}`}
              name={`${n}× EO`}
              stroke={ENGINE_ORDER_COLORS[ni] ?? eoStroke}
              strokeWidth={n === 1 ? 1.8 : 1.2}
              strokeDasharray={n === 1 ? undefined : "5 3"}
              dot={false}
              isAnimationActive={false}
            />
          ))}

          {/* Natural frequency lines (horizontal) */}
          {MODES.slice(0, nModes).map((m, i) => (
            <Line
              key={`mode${i}`}
              type="monotone"
              dataKey={`mode${i}`}
              name={m.label}
              stroke={m.color}
              strokeWidth={i === 0 ? 2.5 : 1.8}
              strokeDasharray={m.dash.join(" ") || undefined}
              dot={false}
              isAnimationActive={false}
            />
          ))}

          {/* Crossing markers (resonance points) */}
          {crossings.map((c, i) => (
            <ReferenceDot
              key={i}
              x={c.rpm}
              y={c.freq}
              r={5}
              fill={MODES[c.mi]?.color ?? "#F8A821"}
              stroke={isDark ? "#0c0f1c" : "#ffffff"}
              strokeWidth={1.5}
              label={{ value: c.label, position: "top", fill: MODES[c.mi]?.color ?? "#F8A821", fontSize: 9, fontWeight: "bold" }}
            />
          ))}

          {/* CS1 reference line */}
          {femResult.criticalSpeedsRpm[0] != null && (
            <ReferenceLine
              x={femResult.criticalSpeedsRpm[0]}
              stroke="#D85A30"
              strokeWidth={1.2}
              strokeDasharray="4 3"
              label={{ value: "CS₁", position: "insideTopRight", fill: "#D85A30", fontSize: 9 }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Main chart ────────────────────────────────────────────────────────────────

export function ModeChart({ tab, shaft, discs, femResult, optimalPositions, isDark }: ModeChartProps) {
  const textColor = tc(isDark);
  const gridColor = gc(isDark);

  const disc0PosMm = discs.length > 0 ? discs[0]!.positionFrac * shaft.lengthMm : shaft.lengthMm / 2;
  const disc0OptMm = (optimalPositions[0] ?? 0.5) * shaft.lengthMm;

  const lineData = useMemo(() => {
    return femResult.sweep.map(pt => {
      const row: Record<string, number> = { pos: pt.positionMm };
      pt.frequencies.forEach((f, i) => {
        row[`m${i}`] = tab === "freq" ? +f.toFixed(2) : Math.round(f * 60);
      });
      return row;
    });
  }, [femResult.sweep, tab]);

  const nModes = Math.max(...femResult.sweep.map(pt => pt.frequencies.length), 0);

  const radarData = useMemo(() => {
    const optPt = femResult.sweep.reduce((best, pt) =>
      Math.abs(pt.positionMm - disc0OptMm) <
      Math.abs(best.positionMm - disc0OptMm) ? pt : best,
      femResult.sweep[0] ?? { positionMm: 0, frequencies: [], critSpeeds: [] }
    );
    return MODES.slice(0, Math.max(nModes, 1)).map((m, i) => ({
      mode: m.label,
      current: femResult.naturalFrequenciesHz[i] ?? 0,
      optimal: optPt.frequencies[i] ?? 0,
    }));
  }, [disc0OptMm, femResult, nModes]);

  if (tab === "campbell") {
    return <CampbellDiagram femResult={femResult} isDark={isDark} />;
  }

  if (tab === "radar") {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={radarData} margin={{ top: 8, right: 28, bottom: 8, left: 28 }}>
          <PolarGrid stroke={gridColor} />
          <PolarAngleAxis dataKey="mode" tick={{ fill: textColor, fontSize: 11 }} />
          <Radar name="Optimal" dataKey="optimal"
            stroke="#1D9E75" fill="rgba(29,158,117,0.08)"
            strokeWidth={1.5} dot={false} strokeDasharray="5 3" />
          <Radar name="Current" dataKey="current"
            stroke="#F8A821" fill="rgba(248,168,33,0.15)"
            strokeWidth={2} dot={{ fill: "#F8A821", r: 3 }} />
          <Legend wrapperStyle={{ fontSize: 11, color: textColor }} iconType="circle" iconSize={8} />
          <Tooltip
            contentStyle={{
              background: isDark ? "hsl(225 38% 10%)" : "#fff",
              border: isDark ? "1px solid hsl(225 28% 17%)" : "1px solid #e8dcc8",
              borderRadius: 8, fontSize: 11,
            }}
            formatter={(val: number) => [`${val.toFixed(2)} Hz`, undefined]}
          />
        </RadarChart>
      </ResponsiveContainer>
    );
  }

  const yLabel  = tab === "freq" ? "Frequency (Hz)" : "Critical speed (rpm)";
  const yWidth  = tab === "freq" ? 48 : 62;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={lineData} margin={{ top: 6, right: 16, bottom: 28, left: 10 }}>
        <CartesianGrid stroke={gridColor} strokeWidth={0.5} />
        <XAxis
          dataKey="pos" type="number" domain={[0, shaft.lengthMm]}
          tick={{ fill: textColor, fontSize: 10 }}
          label={{ value: "Disc 1 position (mm)", position: "insideBottom", offset: -16, fill: textColor, fontSize: 10 }}
          tickCount={6}
        />
        <YAxis
          tick={{ fill: textColor, fontSize: 10 }}
          label={{ value: yLabel, angle: -90, position: "insideLeft", offset: 14, fill: textColor, fontSize: 10 }}
          width={yWidth}
        />
        <Tooltip content={<SweepTooltip tab={tab} />} />

        <ReferenceLine
          x={disc0PosMm}
          stroke={isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)"}
          strokeWidth={1} strokeDasharray="3 3"
          label={{ value: `${disc0PosMm.toFixed(0)}`, position: "top", fill: isDark ? "#888" : "#999", fontSize: 9 }}
        />
        <ReferenceLine
          x={disc0OptMm}
          stroke="#1D9E75" strokeWidth={1.5} strokeDasharray="5 3"
          label={{ value: `opt ${disc0OptMm.toFixed(0)}`, position: "top", fill: "#1D9E75", fontSize: 9 }}
        />

        {MODES.slice(0, nModes).map((m, i) => (
          <Line
            key={m.label} type="monotone" dataKey={`m${i}`} name={m.label}
            stroke={m.color} strokeWidth={i === 0 ? 2 : 1.5}
            strokeDasharray={m.dash.join(" ") || undefined}
            dot={false} activeDot={{ r: 4, fill: m.color }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

// ── Legend ────────────────────────────────────────────────────────────────────

interface LegendProps { tab: TabType; nModes: number; }

export function ChartLegend({ tab, nModes }: LegendProps) {
  if (tab === "radar") return null;

  if (tab === "campbell") {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mb-3">
        {MODES.slice(0, Math.max(nModes, 1)).map(m => (
          <span key={m.label} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="w-4 h-0.5 rounded-full inline-block" style={{ background: m.color }} />
            {m.label} (fn)
          </span>
        ))}
        {[1, 2, 3, 4].slice(0, 3).map((n, ni) => (
          <span key={n} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="w-4 h-0.5 rounded-full inline-block"
              style={{ background: ENGINE_ORDER_COLORS[ni] ?? "currentColor" }} />
            {n}× EO
          </span>
        ))}
        <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <span className="w-2 h-2 rounded-full inline-block bg-primary" />
          crossing
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 mb-3">
      {MODES.slice(0, Math.max(nModes, 1)).map(m => (
        <span key={m.label} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <span className="w-4 h-0.5 rounded-full inline-block" style={{ background: m.color }} />
          {m.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
        <span className="w-4 h-0.5 rounded-full inline-block bg-[#1D9E75]" />
        Optimal
      </span>
    </div>
  );
}
