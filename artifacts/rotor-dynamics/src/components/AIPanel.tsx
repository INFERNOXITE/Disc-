import { useState, useEffect, useRef } from "react";
import { Sparkles, ChevronRight, AlertCircle } from "lucide-react";
import { buildAnalysis } from "@/lib/rotorPhysics";

interface AIPanelProps {
  pos: number;
}

type State = "idle" | "thinking" | "done" | "error";

export function AIPanel({ pos }: AIPanelProps) {
  const [state, setState] = useState<State>("idle");
  const [text, setText] = useState("Move the slider to analyse rotor dynamics at any disc position.");
  const [lastPos, setLastPos] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-analyse after 1.2s idle
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (lastPos !== pos) runAnalysis(pos);
    }, 1200);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [pos]);

  async function runAnalysis(position: number) {
    setLastPos(position);
    setState("thinking");
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/analyse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pos: position }),
      });
      if (!res.ok) throw new Error("API error");
      const data = await res.json();
      setText(data.analysis);
      setState("done");
    } catch {
      // Fallback to smart physics-based analysis
      setText(buildAnalysis(position));
      setState("done");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(127,119,221,0.15)" }}>
          <Sparkles size={14} style={{ color: "#7F77DD" }} />
        </div>
        <span className="text-[13px] font-semibold text-foreground">AI Analysis</span>
        {state === "done" && lastPos !== null && (
          <span className="ml-auto text-[10px] text-muted-foreground font-mono">@ {lastPos} mm</span>
        )}
      </div>

      <div className="min-h-[80px] relative">
        {state === "thinking" && (
          <div className="flex items-center gap-1.5 py-2">
            {[0, 1, 2].map(i => (
              <span
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-muted-foreground"
                style={{
                  animation: `thinking-pulse 1.1s ease-in-out infinite`,
                  animationDelay: `${i * 0.18}s`,
                }}
              />
            ))}
            <span className="text-[11px] text-muted-foreground ml-1">Analysing configuration…</span>
          </div>
        )}

        {state === "error" && (
          <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
            <AlertCircle size={13} className="mt-0.5 flex-shrink-0 text-destructive" />
            <span>Analysis unavailable. Check your connection and try again.</span>
          </div>
        )}

        {(state === "done" || state === "idle") && (
          <p className="text-[12px] text-muted-foreground leading-relaxed">{text}</p>
        )}
      </div>

      <button
        onClick={() => runAnalysis(pos)}
        disabled={state === "thinking"}
        className="flex items-center justify-center gap-1.5 w-full py-2.5 px-4 rounded-lg text-[12px] font-medium transition-all duration-150 border disabled:opacity-50 disabled:cursor-not-allowed"
        style={{
          background: "rgba(127,119,221,0.08)",
          borderColor: "rgba(127,119,221,0.25)",
          color: "#7F77DD",
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLButtonElement).style.background = "rgba(127,119,221,0.15)";
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLButtonElement).style.background = "rgba(127,119,221,0.08)";
        }}
      >
        Analyse this configuration
        <ChevronRight size={13} />
      </button>
    </div>
  );
}
