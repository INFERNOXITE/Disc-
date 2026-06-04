import { useMemo } from "react";
import {
  LineChart, Line, ScatterChart, Scatter, XAxis, YAxis, CartesianGrid,
  Tooltip, ReferenceLine, ResponsiveContainer, RadarChart, PolarGrid,
  PolarAngleAxis, Radar, Legend,
} from "recharts";
import { MODES, COEFFS, POSITIONS, ANSYS_PTS, modeFreq, modeCritRPM, OPTIMAL } from "@/lib/rotorPhysics";

type TabType = "freq" | "crit" | "radar";

interface ModeChartProps {
  tab: TabType;
  pos: number;
  isDark: boolean;
}

const DASHES = ["", "6 3", "3 3", "8 2 2 2", "4 2"];
const tc = (dark: boolean) => dark ? "#666" : "#999";
const gc = (dark: boolean) => dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";

const CustomTooltip = ({ active, payload, label, tab }: any) => {
  if (!active || !payload?.length) return null;
  const unit = tab === "freq" ? " Hz" : " rpm";
  return (
    <div className="bg-card border border-border rounded-lg shadow-lg p-3 text-xs min-w-[140px]">
      <div className="font-medium text-foreground mb-2">{label} mm</div>
      {payload.filter((p: any) => p.value != null && p.name !== "Current" && p.name !== "Optimal").map((p: any) => (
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

export function ModeChart({ tab, pos, isDark }: ModeChartProps) {
  const textColor = tc(isDark);
  const gridColor = gc(isDark);

  const lineData = useMemo(() => {
    return POSITIONS.map(p => {
      const row: Record<string, number> = { pos: p };
      MODES.forEach((_, i) => {
        row[`m${i}`] = tab === "freq" ? +modeFreq(i, p).toFixed(2) : +modeCritRPM(i, p).toFixed(0);
      });
      return row;
    });
  }, [tab]);

  const ansysData = useMemo(() => {
    return ANSYS_PTS.map(a => ({
      pos: a.pos,
      val: tab === "freq" ? +a.freq.toFixed(2) : Math.round(a.freq * 60),
    }));
  }, [tab]);

  const radarData = useMemo(() => {
    return MODES.map((m, i) => ({
      mode: m.label,
      current: +modeFreq(i, pos).toFixed(2),
      optimal: +modeFreq(i, OPTIMAL.pos).toFixed(2),
    }));
  }, [pos]);

  const yLabel = tab === "freq" ? "Frequency (Hz)" : "Critical speed (rpm)";

  if (tab === "radar") {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={radarData} margin={{ top: 8, right: 24, bottom: 8, left: 24 }}>
          <PolarGrid stroke={gridColor} />
          <PolarAngleAxis
            dataKey="mode"
            tick={{ fill: textColor, fontSize: 11 }}
          />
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
            name={`At ${pos}mm`}
            dataKey="current"
            stroke="#378ADD"
            fill="rgba(55,138,221,0.15)"
            strokeWidth={2}
            dot={{ fill: "#378ADD", r: 3 }}
          />
          <Legend
            wrapperStyle={{ fontSize: 11, color: textColor }}
            iconType="circle"
            iconSize={8}
          />
          <Tooltip
            contentStyle={{
              background: isDark ? "hsl(220 18% 13%)" : "#fff",
              border: isDark ? "1px solid hsl(220 14% 20%)" : "1px solid #e5e7eb",
              borderRadius: 8,
              fontSize: 11,
            }}
            formatter={(val: number) => [`${val.toFixed(2)} Hz`, undefined]}
          />
        </RadarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={lineData} margin={{ top: 6, right: 16, bottom: 28, left: 10 }}>
        <CartesianGrid stroke={gridColor} strokeWidth={0.5} />
        <XAxis
          dataKey="pos"
          type="number"
          domain={[0, 500]}
          tick={{ fill: textColor, fontSize: 10 }}
          label={{ value: "Disc position (mm)", position: "insideBottom", offset: -16, fill: textColor, fontSize: 10 }}
          tickCount={6}
        />
        <YAxis
          tick={{ fill: textColor, fontSize: 10 }}
          label={{ value: yLabel, angle: -90, position: "insideLeft", offset: 14, fill: textColor, fontSize: 10 }}
          width={tab === "freq" ? 46 : 58}
        />
        <Tooltip content={<CustomTooltip tab={tab} />} />

        {/* Current position line */}
        <ReferenceLine
          x={pos}
          stroke={isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)"}
          strokeWidth={1}
          strokeDasharray="3 3"
          label={{ value: `${pos}`, position: "top", fill: isDark ? "#888" : "#999", fontSize: 9 }}
        />

        {/* Optimal position line */}
        <ReferenceLine
          x={OPTIMAL.pos}
          stroke="#1D9E75"
          strokeWidth={1.5}
          strokeDasharray="5 3"
          label={{ value: `opt ${OPTIMAL.pos}`, position: "top", fill: "#1D9E75", fontSize: 9 }}
        />

        {/* Mode lines */}
        {MODES.map((m, i) => (
          <Line
            key={m.label}
            type="monotone"
            dataKey={`m${i}`}
            name={m.label}
            stroke={m.color}
            strokeWidth={i === 0 ? 2 : 1.5}
            strokeDasharray={DASHES[i]}
            dot={false}
            activeDot={{ r: 4, fill: m.color }}
            isAnimationActive={false}
          />
        ))}

        {/* ANSYS points as dots */}
        {ansysData.map((pt, idx) => (
          <ReferenceLine
            key={idx}
            x={pt.pos}
            stroke="transparent"
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

interface LegendProps {
  tab: TabType;
}

export function ChartLegend({ tab }: LegendProps) {
  if (tab === "radar") return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 mb-3">
      {MODES.map((m) => (
        <span key={m.label} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <span className="w-4 h-0.5 rounded-full inline-block" style={{ background: m.color }} />
          {m.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
        <span className="w-2 h-2 rounded-full inline-block bg-[#D85A30]" />
        ANSYS pts
      </span>
      <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
        <span className="w-4 h-0.5 rounded-full inline-block bg-[#1D9E75]" />
        Optimal
      </span>
    </div>
  );
}
