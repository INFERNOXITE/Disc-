import { useState, useEffect, useRef } from "react";
import { Sparkles, ChevronRight, AlertCircle } from "lucide-react";
import { buildAnalysis } from "@/lib/rotorPhysics";
import type { FemResult, ShaftParams, DiscConfig } from "@/lib/rotorPhysics";

interface AIPanelProps {
  femResult: FemResult;
  shaft: ShaftParams;
  discs: DiscConfig[];
  optimalPositions: number[];
  optimalCritRpm: number;
}

type State = "idle" | "thinking" | "done" | "error";

export function AIPanel({ femResult, shaft, discs, optimalPositions, optimalCritRpm }: AIPanelProps) {
  const [state, setState] = useState<State>("idle");
  const [text, setText] = useState("Move a disc or adjust parameters to trigger an engineering assessment.");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKeyRef = useRef<string>("");

  // Debounce key: stringify the primary metrics
  const configKey = [
    shaft.lengthMm, shaft.diameterMm, shaft.E_GPa,
    ...discs.map(d => `${d.positionFrac.toFixed(3)}-${d.diameterMm}-${d.thicknessMm}-${d.massKg}`),
    femResult.naturalFrequenciesHz[0]?.toFixed(2) ?? "0",
  ].join("|");

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (lastKeyRef.current !== configKey) runAnalysis();
    }, 1400);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [configKey]);

  async function runAnalysis() {
    lastKeyRef.current = configKey;
    setState("thinking");

    const disc0 = discs[0];
    const pos0Mm = disc0 ? disc0.positionFrac * shaft.lengthMm : shaft.lengthMm / 2;

    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/analyse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pos: pos0Mm,
          shaftLengthMm: shaft.lengthMm,
          shaftDiameterMm: shaft.diameterMm,
          discCount: discs.length,
          freqsHz: femResult.naturalFrequenciesHz,
          critSpeedsRpm: femResult.criticalSpeedsRpm,
          optimalPositionMm: (optimalPositions[0] ?? 0.5) * shaft.lengthMm,
          optimalCritRpm,
        }),
      });
      if (!res.ok) throw new Error("API error");
      const data = await res.json() as { analysis: string };
      setText(data.analysis);
      setState("done");
    } catch {
      setText(buildAnalysis(femResult, discs, shaft, (optimalPositions[0] ?? 0.5) * shaft.lengthMm, optimalCritRpm));
      setState("done");
    }
  }

  const disc0 = discs[0];
  const pos0Mm = disc0 ? (disc0.positionFrac * shaft.lengthMm).toFixed(0) : "—";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(248,168,33,0.12)" }}>
          <Sparkles size={14} style={{ color: "#F8A821" }} />
        </div>
        <span className="text-[13px] font-semibold text-foreground">AI Analysis</span>
        {state === "done" && (
          <span className="ml-auto text-[10px] text-muted-foreground font-mono">@ {pos0Mm} mm</span>
        )}
      </div>

      <div className="min-h-[80px]">
        {state === "thinking" && (
          <div className="flex items-center gap-1.5 py-2">
            {[0, 1, 2].map(i => (
              <span
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-muted-foreground"
                style={{ animation: `thinking-pulse 1.1s ease-in-out infinite`, animationDelay: `${i * 0.18}s` }}
              />
            ))}
            <span className="text-[11px] text-muted-foreground ml-1">Analysing configuration…</span>
          </div>
        )}

        {state === "error" && (
          <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
            <AlertCircle size={13} className="mt-0.5 flex-shrink-0 text-destructive" />
            <span>Analysis unavailable.</span>
          </div>
        )}

        {(state === "done" || state === "idle") && (
          <p className="text-[12px] text-muted-foreground leading-relaxed">{text}</p>
        )}
      </div>

      <button
        onClick={runAnalysis}
        disabled={state === "thinking"}
        className="flex items-center justify-center gap-1.5 w-full py-2.5 px-4 rounded-lg text-[12px] font-medium transition-all duration-150 border disabled:opacity-50 disabled:cursor-not-allowed"
        style={{
          background: "rgba(248,168,33,0.08)",
          borderColor: "rgba(248,168,33,0.28)",
          color: "#d97706",
        }}
        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(248,168,33,0.15)"; }}
        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(248,168,33,0.08)"; }}
      >
        Analyse this configuration
        <ChevronRight size={13} />
      </button>
    </div>
  );
}
