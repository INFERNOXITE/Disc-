import { useMemo } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ReferenceLine, ResponsiveContainer,
  RadarChart, PolarGrid, PolarAngleAxis, Radar, Legend,
} from "recharts";
import { MODES } from "@/lib/rotorPhysics";
import type { FemResult, ShaftParams, DiscConfig } from "@/lib/rotorPhysics";

type TabType = "freq" | "crit" | "radar";

interface ModeChartProps {
  tab: TabType;
  shaft: ShaftParams;
  discs: DiscConfig[];
  femResult: FemResult;
  isDark: boolean;
}

const tc = (dark: boolean) => dark ? "#666" : "#999";
const gc = (dark: boolean) => dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";

const CustomTooltip = ({ active, payload, label, tab }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: number; tab: TabType }) => {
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

export function ModeChart({ tab, shaft, discs, femResult, isDark }: ModeChartProps) {
  const textColor = tc(isDark);
  const gridColor = gc(isDark);

  // Current disc-0 position in mm
  const disc0PosMm = discs.length > 0 ? discs[0].positionFrac * shaft.lengthMm : shaft.lengthMm / 2;

  // ── Line / crit chart data ────────────────────────────────────────────────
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

  // ── Radar data ────────────────────────────────────────────────────────────
  const radarData = useMemo(() => {
    // Find optimal sweep point
    const optPt = femResult.sweep.reduce((best, pt) =>
      Math.abs(pt.positionMm - femResult.optimalPositionMm) <
      Math.abs(best.positionMm - femResult.optimalPositionMm) ? pt : best,
      femResult.sweep[0] ?? { positionMm: 0, frequencies: [], critSpeeds: [] }
    );
    return MODES.slice(0, Math.max(nModes, 1)).map((m, i) => ({
      mode: m.label,
      current: femResult.naturalFrequenciesHz[i] ?? 0,
      optimal: optPt.frequencies[i] ?? 0,
    }));
  }, [femResult, nModes]);

  const yLabel = tab === "freq" ? "Frequency (Hz)" : "Critical speed (rpm)";

  if (tab === "radar") {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={radarData} margin={{ top: 8, right: 28, bottom: 8, left: 28 }}>
          <PolarGrid stroke={gridColor} />
          <PolarAngleAxis dataKey="mode" tick={{ fill: textColor, fontSize: 11 }} />
          <Radar
            name="Optimal"
            dataKey="optimal"
            stroke="#1D9E75"
            fill="rgba(29,158,117,0.08)"
            strokeWidth={1.5}
            dot={false}
            strokeDasharray="5 3"
          />
          <Radar
            name="Current"
            dataKey="current"
            stroke="#F8A821"
            fill="rgba(248,168,33,0.15)"
            strokeWidth={2}
            dot={{ fill: "#F8A821", r: 3 }}
          />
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

  const yWidth = tab === "freq" ? 48 : 62;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={lineData} margin={{ top: 6, right: 16, bottom: 28, left: 10 }}>
        <CartesianGrid stroke={gridColor} strokeWidth={0.5} />
        <XAxis
          dataKey="pos"
          type="number"
          domain={[0, shaft.lengthMm]}
          tick={{ fill: textColor, fontSize: 10 }}
          label={{ value: "Disc 1 position (mm)", position: "insideBottom", offset: -16, fill: textColor, fontSize: 10 }}
          tickCount={6}
        />
        <YAxis
          tick={{ fill: textColor, fontSize: 10 }}
          label={{ value: yLabel, angle: -90, position: "insideLeft", offset: 14, fill: textColor, fontSize: 10 }}
          width={yWidth}
        />
        <Tooltip content={<CustomTooltip tab={tab} />} />

        {/* Current position */}
        <ReferenceLine
          x={disc0PosMm}
          stroke={isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)"}
          strokeWidth={1}
          strokeDasharray="3 3"
          label={{ value: `${disc0PosMm.toFixed(0)}`, position: "top", fill: isDark ? "#888" : "#999", fontSize: 9 }}
        />

        {/* Optimal position */}
        <ReferenceLine
          x={femResult.optimalPositionMm}
          stroke="#1D9E75"
          strokeWidth={1.5}
          strokeDasharray="5 3"
          label={{ value: `opt ${femResult.optimalPositionMm.toFixed(0)}`, position: "top", fill: "#1D9E75", fontSize: 9 }}
        />

        {/* Mode lines — only show modes that exist */}
        {MODES.slice(0, nModes).map((m, i) => (
          <Line
            key={m.label}
            type="monotone"
            dataKey={`m${i}`}
            name={m.label}
            stroke={m.color}
            strokeWidth={i === 0 ? 2 : 1.5}
            strokeDasharray={m.dash.join(" ") || undefined}
            dot={false}
            activeDot={{ r: 4, fill: m.color }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

interface LegendProps {
  tab: TabType;
  nModes: number;
}

export function ChartLegend({ tab, nModes }: LegendProps) {
  if (tab === "radar") return null;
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
