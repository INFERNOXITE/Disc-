import { useRef, useEffect, useState, useCallback } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import type { ShaftParams, DiscConfig, FemResult } from "@/lib/rotorPhysics";
import { DISC_COLORS, discMassKg } from "@/lib/rotorPhysics";

interface ShaftCanvasProps {
  shaft: ShaftParams;
  discs: DiscConfig[];
  femResult: FemResult;
  optimalPositions: number[];
  isDark: boolean;
}

interface TooltipState {
  disc: DiscConfig;
  x: number;
  y: number;
}

// Mirrors the canvas geometry for mouse hit-testing
function discGeometry(disc: DiscConfig, shaft: ShaftParams, shape: number[], W: number) {
  const xL = 72, xR = W - 72, span = xR - xL;
  const H = 200, cy = H / 2 - 2, AMP_BASE = 20;
  const nNodes = shape.length;
  const shapeAtFrac = (frac: number) => {
    if (nNodes <= 1) return 0;
    const t = frac * (nNodes - 1);
    const i = Math.min(Math.floor(t), nNodes - 2);
    return (shape[i] ?? 0) * (1 - (t - i)) + (shape[i + 1] ?? 0) * (t - i);
  };
  const dScale = Math.max(0.4, Math.min(1.6, shaft.diameterMm / 40));
  const frac = Math.max(0, Math.min(1, disc.positionFrac));
  const discX = xL + frac * span;
  const discCy = cy - AMP_BASE * shapeAtFrac(frac);
  const dVis = Math.max(0.5, Math.min(2.5, (disc.diameterMm / 300) * dScale));
  const dW = Math.max(10, Math.min(20, 14 * dScale));
  const dH = Math.max(30, Math.min(72, 50 * dVis));
  return { discX, discCy, dW, dH };
}

// Dynamic amplification factor (underdamped, ζ = 5 %)
function dynAmp(rpm: number, critRpm: number): number {
  if (critRpm <= 0) return 1;
  const r = rpm / critRpm;
  const zeta = 0.05;
  return Math.min(1 / Math.sqrt((1 - r * r) ** 2 + (2 * zeta * r) ** 2), 12);
}

export function ShaftCanvas({ shaft, discs, femResult, optimalPositions, isDark }: ShaftCanvasProps) {
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const drawRef      = useRef<((amplitudeFactor: number) => void) | null>(null);

  // Always-current refs (so the RAF loop doesn't go stale)
  const femResultRef    = useRef(femResult);
  const selectedModeRef = useRef(0);
  const animRpmRef      = useRef(0);
  const speedMultRef    = useRef(1);
  const isPlayingRef    = useRef(false);
  femResultRef.current  = femResult;

  const [isPlaying,    setIsPlaying]    = useState(false);
  const [animRpm,      setAnimRpm]      = useState(0);
  const [selectedMode, setSelectedMode] = useState(0);
  const [speedMult,    setSpeedMult]    = useState(1);
  const [tooltip,      setTooltip]      = useState<TooltipState | null>(null);

  // Keep refs in sync
  selectedModeRef.current = selectedMode;
  animRpmRef.current      = animRpm;
  speedMultRef.current    = speedMult;
  isPlayingRef.current    = isPlaying;

  // ── Draw function factory ─────────────────────────────────────────────────
  useEffect(() => {
    const draw = (amplitudeFactor: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const W = canvas.parentElement?.clientWidth || 700;
      const H = 200;

      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width  = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        canvas.style.width  = W + "px";
        canvas.style.height = H + "px";
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const xL = 72, xR = W - 72, span = xR - xL, cy = H / 2 - 2;
      const AMP = 20 * amplitudeFactor;

      const modeIdx = Math.min(selectedModeRef.current, (femResult.modeShapes.length || 1) - 1);
      const shape = femResult.modeShapes[modeIdx] ?? [];
      const nNodes = shape.length;
      const shapeAtFrac = (frac: number): number => {
        if (nNodes <= 1) return 0;
        const t = frac * (nNodes - 1);
        const i = Math.min(Math.floor(t), nNodes - 2);
        const a = t - i;
        return (shape[i] ?? 0) * (1 - a) + (shape[i + 1] ?? 0) * a;
      };

      // Background
      ctx.fillStyle = isDark ? "#0c0f1c" : "#f5f0e8";
      ctx.fillRect(0, 0, W, H);

      // Grid
      for (let g = 0; g <= 10; g++) {
        ctx.beginPath();
        ctx.moveTo(xL + g * span / 10, 20);
        ctx.lineTo(xL + g * span / 10, H - 26);
        ctx.strokeStyle = isDark ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.03)";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }

      const shaftR = Math.max(4, Math.min(14, 4 + (shaft.diameterMm / 500) * 10));
      const STEPS  = 120;

      // Shaft drop shadow
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS, x = xL + t * span, d = AMP * shapeAtFrac(t);
        if (i === 0) ctx.moveTo(x, cy - d + shaftR + 6);
        else         ctx.lineTo(x, cy - d + shaftR + 6);
      }
      for (let i = STEPS; i >= 0; i--) {
        const t = i / STEPS, x = xL + t * span, d = AMP * shapeAtFrac(t);
        ctx.lineTo(x, cy - d + shaftR + 3);
      }
      ctx.closePath();
      ctx.fillStyle = isDark ? "rgba(0,0,0,0.4)" : "rgba(0,0,0,0.1)";
      ctx.filter = "blur(5px)"; ctx.fill(); ctx.filter = "none";
      ctx.restore();

      const buildShaftPath = () => {
        ctx.beginPath();
        for (let i = 0; i <= STEPS; i++) {
          const t = i / STEPS, x = xL + t * span, d = AMP * shapeAtFrac(t);
          if (i === 0) ctx.moveTo(x, cy - d - shaftR); else ctx.lineTo(x, cy - d - shaftR);
        }
        for (let i = STEPS; i >= 0; i--) {
          const t = i / STEPS, x = xL + t * span, d = AMP * shapeAtFrac(t);
          ctx.lineTo(x, cy - d + shaftR);
        }
        ctx.closePath();
      };

      buildShaftPath();
      ctx.save(); ctx.clip();
      const sg = ctx.createLinearGradient(0, cy - shaftR - 2, 0, cy + shaftR + 2);
      if (isDark) {
        sg.addColorStop(0, "#1a1a1a"); sg.addColorStop(0.08, "#444");
        sg.addColorStop(0.22, "#c8c8c8"); sg.addColorStop(0.38, "#e8e8e8");
        sg.addColorStop(0.52, "#9a9a9a"); sg.addColorStop(0.68, "#555");
        sg.addColorStop(0.82, "#333"); sg.addColorStop(1, "#1a1a1a");
      } else {
        sg.addColorStop(0, "#777"); sg.addColorStop(0.08, "#aaa");
        sg.addColorStop(0.22, "#f0f0f0"); sg.addColorStop(0.38, "#ffffff");
        sg.addColorStop(0.52, "#d8d8d8"); sg.addColorStop(0.68, "#aaa");
        sg.addColorStop(0.82, "#888"); sg.addColorStop(1, "#666");
      }
      ctx.fillStyle = sg;
      ctx.fillRect(xL, cy - shaftR - 2, span, (shaftR + 2) * 2);
      ctx.restore();

      buildShaftPath();
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.14)";
      ctx.lineWidth = 0.8; ctx.stroke();

      // Specular glint
      ctx.beginPath();
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS, x = xL + t * span, d = AMP * shapeAtFrac(t);
        if (i === 0) ctx.moveTo(x, cy - d - shaftR + 1.5); else ctx.lineTo(x, cy - d - shaftR + 1.5);
      }
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.85)";
      ctx.lineWidth = 1.2; ctx.stroke();

      // Deflected centre-line
      ctx.beginPath(); ctx.setLineDash([6, 4]);
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS, x = xL + t * span, d = AMP * shapeAtFrac(t);
        if (i === 0) ctx.moveTo(x, cy - d); else ctx.lineTo(x, cy - d);
      }
      ctx.strokeStyle = isDark ? "rgba(248,168,33,0.35)" : "rgba(186,117,23,0.3)";
      ctx.lineWidth = 0.75; ctx.stroke(); ctx.setLineDash([]);

      // Reference axis
      ctx.beginPath(); ctx.setLineDash([2, 5]);
      ctx.moveTo(xL, cy); ctx.lineTo(xR, cy);
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
      ctx.lineWidth = 0.5; ctx.stroke(); ctx.setLineDash([]);

      // Bearings
      const drawBearing = (bx: number) => {
        const bW = 18, bH = 60, hW = 26, hH = 72;
        const hg = ctx.createLinearGradient(bx - hW / 2, 0, bx + hW / 2, 0);
        if (isDark) { hg.addColorStop(0, "#1c2535"); hg.addColorStop(0.3, "#2e3f54"); hg.addColorStop(0.7, "#253348"); hg.addColorStop(1, "#1a2232"); }
        else        { hg.addColorStop(0, "#9ab0cc"); hg.addColorStop(0.3, "#c8daea"); hg.addColorStop(0.7, "#b8ccdc"); hg.addColorStop(1, "#9ab0cc"); }
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx - hW / 2, cy - hH / 2, hW, hH, 4);
        else ctx.rect(bx - hW / 2, cy - hH / 2, hW, hH);
        ctx.fillStyle = hg; ctx.fill();
        ctx.strokeStyle = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.15)"; ctx.lineWidth = 0.8; ctx.stroke();
        const rg = ctx.createLinearGradient(bx - bW / 2, 0, bx + bW / 2, 0);
        if (isDark) { rg.addColorStop(0, "#111820"); rg.addColorStop(0.4, "#1e2a38"); rg.addColorStop(1, "#111820"); }
        else        { rg.addColorStop(0, "#7a90a8"); rg.addColorStop(0.4, "#9fb8cc"); rg.addColorStop(1, "#7a90a8"); }
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx - bW / 2, cy - bH / 2, bW, bH, 2);
        else ctx.rect(bx - bW / 2, cy - bH / 2, bW, bH);
        ctx.fillStyle = rg; ctx.fill();
        ctx.strokeStyle = isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.1)"; ctx.lineWidth = 0.5; ctx.stroke();
        [-1, 1].forEach(s => {
          ctx.beginPath(); ctx.arc(bx, cy + s * (hH / 2 - 9), 2.5, 0, Math.PI * 2);
          ctx.fillStyle = isDark ? "#0d141e" : "#7a9ab4"; ctx.fill();
          ctx.strokeStyle = isDark ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.5)"; ctx.lineWidth = 0.5; ctx.stroke();
        });
        ctx.fillStyle = isDark ? "#4e6a88" : "#5577aa";
        ctx.font = `bold 8px system-ui`; ctx.textAlign = "center";
        ctx.fillText("BRG", bx, cy + hH / 2 + 12);
      };
      drawBearing(xL + 8); drawBearing(xR - 8);

      // Discs
      const dScale = Math.max(0.4, Math.min(1.6, shaft.diameterMm / 40));
      discs.forEach((disc, di) => {
        const col  = disc.color ?? DISC_COLORS[di % DISC_COLORS.length];
        const frac = Math.max(0, Math.min(1, disc.positionFrac));
        const dX   = xL + frac * span;
        const dCy  = cy - AMP * shapeAtFrac(frac);
        const dVis = Math.max(0.5, Math.min(2.5, (disc.diameterMm / 300) * dScale));
        const dW   = Math.max(10, Math.min(20, 14 * dScale));
        const dH   = Math.max(30, Math.min(72, 50 * dVis));
        const rimW = dW * 0.55;

        ctx.save();
        ctx.beginPath(); ctx.ellipse(dX + 2, dCy + dH / 2 + 7, dW * 0.9, 5, 0, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.15)";
        ctx.filter = "blur(4px)"; ctx.fill(); ctx.filter = "none"; ctx.restore();

        ctx.beginPath(); ctx.ellipse(dX - rimW, dCy, dW, dH, 0, 0, Math.PI * 2);
        const bg = ctx.createRadialGradient(dX - rimW - 4, dCy - 8, 2, dX - rimW, dCy, dH);
        bg.addColorStop(0, isDark ? "#2a3040" : "#8899bb"); bg.addColorStop(1, isDark ? "#141822" : "#556688");
        ctx.fillStyle = bg; ctx.fill();

        ctx.beginPath();
        ctx.moveTo(dX - rimW, dCy - dH); ctx.lineTo(dX, dCy - dH);
        ctx.lineTo(dX, dCy + dH); ctx.lineTo(dX - rimW, dCy + dH); ctx.closePath();
        const rim = ctx.createLinearGradient(dX - rimW, 0, dX, 0);
        rim.addColorStop(0, isDark ? "#1e2838" : "#6688aa"); rim.addColorStop(0.5, isDark ? "#2e3e52" : "#88aacc"); rim.addColorStop(1, isDark ? "#1a2230" : "#5577aa");
        ctx.fillStyle = rim; ctx.fill();

        ctx.beginPath(); ctx.ellipse(dX, dCy, dW, dH, 0, 0, Math.PI * 2);
        const face = ctx.createLinearGradient(dX - dW, dCy - dH, dX + dW, dCy + dH);
        face.addColorStop(0, isDark ? "#3a4a62" : "#aabbcc"); face.addColorStop(0.3, isDark ? "#5a7090" : "#ccdde8");
        face.addColorStop(0.7, isDark ? "#4a5e7a" : "#b8ccdc"); face.addColorStop(1, isDark ? "#242e40" : "#8899aa");
        ctx.fillStyle = face; ctx.fill();

        [0.85, 0.65, 0.45, 0.28].forEach((r, ri) => {
          ctx.beginPath(); ctx.ellipse(dX, dCy, dW * r, dH * r, 0, 0, Math.PI * 2);
          ctx.strokeStyle = isDark ? `rgba(255,255,255,${ri === 0 ? 0.07 : 0.04})` : `rgba(0,0,0,${ri === 0 ? 0.08 : 0.05})`;
          ctx.lineWidth = 0.6; ctx.stroke();
        });

        ctx.beginPath(); ctx.ellipse(dX, dCy, dW * 0.2, dH * 0.2, 0, 0, Math.PI * 2);
        const hub = ctx.createRadialGradient(dX - 1, dCy - 2, 1, dX, dCy, dW * 0.2);
        hub.addColorStop(0, isDark ? "#5a6880" : "#ccd8e8"); hub.addColorStop(1, isDark ? "#2a3040" : "#8899bb");
        ctx.fillStyle = hub; ctx.fill();

        ctx.beginPath(); ctx.ellipse(dX - 3, dCy - dH * 0.3, dW * 0.45, dH * 0.22, -0.3, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.35)"; ctx.fill();

        ctx.beginPath(); ctx.ellipse(dX, dCy, dW, dH, 0, 0, Math.PI * 2);
        ctx.strokeStyle = isDark ? "#5a7090" : "#6688aa"; ctx.lineWidth = 1.2; ctx.stroke();

        ctx.beginPath(); ctx.ellipse(dX, dCy, dW + 2.5, dH + 2.5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = col + (isDark ? "55" : "40"); ctx.lineWidth = 1.5; ctx.stroke();

        // Label
        const labelY = dCy - dH - 14;
        ctx.beginPath(); ctx.moveTo(dX, dCy - dH - 2); ctx.lineTo(dX, labelY + 2);
        ctx.strokeStyle = col + "88"; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.font = `bold 9px system-ui`; ctx.textAlign = "center";
        const tw = ctx.measureText(disc.label).width;
        const lx = dX - tw / 2 - 5, ly = labelY - 11;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(lx, ly, tw + 10, 13, 3); else ctx.rect(lx, ly, tw + 10, 13);
        ctx.fillStyle = col + "22"; ctx.fill(); ctx.strokeStyle = col + "66"; ctx.lineWidth = 0.7; ctx.stroke();
        ctx.fillStyle = col; ctx.fillText(disc.label, dX, ly + 9);
        ctx.font = `9px system-ui`;
        ctx.fillStyle = isDark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.45)";
        ctx.fillText(`${(disc.positionFrac * shaft.lengthMm).toFixed(0)} mm`, dX, ly - 3);
      });

      // Optimal marker
      const optFrac = optimalPositions[0] ?? 0.5;
      const optX    = xL + optFrac * span;
      if (!discs.some(d => Math.abs((d.positionFrac - optFrac) * span) < 24)) {
        ctx.beginPath(); ctx.setLineDash([3, 3]);
        ctx.moveTo(optX, cy - 32); ctx.lineTo(optX, cy + 32);
        ctx.strokeStyle = isDark ? "rgba(29,158,117,0.35)" : "rgba(15,110,86,0.3)";
        ctx.lineWidth = 0.8; ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(optX, cy - 32); ctx.lineTo(optX - 5, cy - 43); ctx.lineTo(optX + 5, cy - 43); ctx.closePath();
        ctx.fillStyle = "#1D9E75"; ctx.fill();
        ctx.font = `bold 8px system-ui`; ctx.fillStyle = isDark ? "#5DCAA5" : "#0F6E56";
        ctx.textAlign = "center"; ctx.fillText("OPT", optX, cy - 47);
      }

      // Animation live overlay
      const curRpm  = animRpmRef.current;
      const curMode = selectedModeRef.current;
      if (isPlayingRef.current && curRpm > 0) {
        const critRpm = femResult.criticalSpeedsRpm[curMode] ?? Infinity;
        const r       = curRpm / critRpm;
        const daf     = dynAmp(curRpm, critRpm);

        // Status bar background
        const barH = 20;
        ctx.fillStyle = isDark ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.7)";
        ctx.fillRect(xL, H - barH - 26, span, barH);

        ctx.font = `bold 9px system-ui`; ctx.textAlign = "left";
        ctx.fillStyle = isDark ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)";
        ctx.fillText(
          `Mode ${curMode + 1}  ·  Sim: ${Math.round(curRpm).toLocaleString()} rpm  ·  CS: ${Math.round(critRpm).toLocaleString()} rpm  ·  DAF: ${daf.toFixed(2)}×`,
          xL + 6, H - barH - 26 + 13
        );

        if (r > 0.85 && r < 1.15) {
          ctx.font = `bold 9px system-ui`; ctx.textAlign = "right";
          ctx.fillStyle = r > 0.93 && r < 1.07 ? "#D85A30" : "#BA7517";
          ctx.fillText(r > 0.93 && r < 1.07 ? "⚠ RESONANCE" : "⚠ NEAR CRITICAL", xR - 4, H - barH - 26 + 13);
        }
      }

      // Axis labels
      ctx.font = `8px system-ui`;
      ctx.fillStyle = isDark ? "rgba(248,168,33,0.4)" : "rgba(186,117,23,0.5)";
      ctx.textAlign = "left";
      ctx.fillText(`Mode ${modeIdx + 1} shape`, xL + 4, 14);
      ctx.fillStyle = isDark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.28)";
      ctx.textAlign = "right";
      ctx.fillText("deflection: normalised", xR - 4, 14);
      ctx.fillStyle = isDark ? "#3a4a5e" : "#9aacbc";
      ctx.textAlign = "left"; ctx.fillText("0 mm", xL, H - 8);
      ctx.textAlign = "right"; ctx.fillText(`${shaft.lengthMm} mm`, xR, H - 8);
    };

    drawRef.current = draw;
    if (!isPlayingRef.current) draw(1.0);
  }, [shaft, discs, femResult, isDark]);  // NOTE: selectedMode / animRpm read via refs inside draw

  // Trigger static redraw when user switches mode or adjusts RPM while paused
  useEffect(() => {
    if (!isPlaying) drawRef.current?.(1.0);
  }, [selectedMode, animRpm, isPlaying]);

  // ── Animation loop ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isPlaying) {
      drawRef.current?.(1.0);
      return;
    }
    let phase    = 0;
    let lastTime: number | null = null;
    let rafId:   number;

    const loop = (now: number) => {
      if (lastTime === null) lastTime = now;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const modeIdx  = Math.min(selectedModeRef.current, (femResultRef.current.modeShapes.length || 1) - 1);
      const fn       = femResultRef.current.naturalFrequenciesHz[modeIdx] ?? 20;
      const critRpm  = femResultRef.current.criticalSpeedsRpm[modeIdx]    ?? Infinity;
      const daf      = dynAmp(animRpmRef.current, critRpm);

      phase += 2 * Math.PI * fn * speedMultRef.current * dt;
      drawRef.current?.(Math.sin(phase) * daf);
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // ── Hover tooltip hit-testing ──────────────────────────────────────────────
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const W    = rect.width;
    const mx   = e.clientX - rect.left;
    const my   = e.clientY - rect.top;
    const modeIdx = Math.min(selectedModeRef.current, (femResult.modeShapes.length || 1) - 1);
    const shape   = femResult.modeShapes[modeIdx] ?? [];

    for (const disc of discs) {
      const { discX, discCy, dW, dH } = discGeometry(disc, shaft, shape, W);
      const dx = (mx - discX) / (dW + 6);
      const dy = (my - discCy) / (dH + 6);
      if (dx * dx + dy * dy <= 1) {
        setTooltip({ disc, x: mx, y: my });
        return;
      }
    }
    setTooltip(null);
  }, [shaft, discs, femResult, optimalPositions]);

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  const nModes   = femResult.naturalFrequenciesHz.length;
  const critRpm0 = femResult.criticalSpeedsRpm[selectedMode] ?? 4000;
  const maxRpm   = Math.round(critRpm0 * 1.8 / 100) * 100;
  const daf      = dynAmp(animRpm, critRpm0);
  const rRatio   = animRpm / Math.max(critRpm0, 1);

  return (
    <div className="flex flex-col">
      {/* Canvas + tooltip wrapper */}
      <div
        ref={containerRef}
        className="relative"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        <canvas
          ref={canvasRef}
          aria-label="Shaft model with FEM mode shape"
          style={{ display: "block", width: "100%" }}
        />

        {/* Hover tooltip */}
        {tooltip && (() => {
          const mass  = discMassKg(tooltip.disc);
          const posMm = (tooltip.disc.positionFrac * shaft.lengthMm).toFixed(0);
          const rect  = containerRef.current?.getBoundingClientRect();
          const W     = rect?.width ?? 700;
          const tipX  = tooltip.x > W / 2 ? tooltip.x - 152 : tooltip.x + 14;
          const tipY  = Math.max(4, tooltip.y - 30);
          return (
            <div
              className="pointer-events-none absolute z-20 rounded-lg border shadow-lg px-3 py-2 text-[11px] leading-relaxed w-36"
              style={{ left: tipX, top: tipY, background: "hsl(var(--card))", borderColor: tooltip.disc.color ?? "#F8A821", borderWidth: 1.5 }}
            >
              <div className="font-semibold mb-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: tooltip.disc.color ?? "#F8A821" }} />
                {tooltip.disc.label}
              </div>
              <div className="flex flex-col gap-0.5 text-muted-foreground">
                {[
                  ["Position",  `${posMm} mm`],
                  ["Diameter",  `${tooltip.disc.diameterMm} mm`],
                  ["Thickness", `${tooltip.disc.thicknessMm} mm`],
                  ["Mass",      `${mass.toFixed(2)} kg`],
                  ["Density",   `${tooltip.disc.materialRho_kgm3} kg/m³`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between">
                    <span>{k}</span>
                    <span className="font-mono text-foreground">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* ── Animation controls ─────────────────────────────────────────────── */}
      <div className="border-t border-border px-4 py-3 flex flex-col gap-3">
        {/* Row 1: transport + speed + mode */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Play / Pause */}
          <button
            onClick={() => setIsPlaying(p => !p)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
            style={{
              background: isPlaying ? "rgba(216,90,48,0.12)" : "rgba(248,168,33,0.12)",
              border: `1px solid ${isPlaying ? "rgba(216,90,48,0.4)" : "rgba(248,168,33,0.4)"}`,
              color: isPlaying ? "#D85A30" : "#d97706",
            }}
          >
            {isPlaying ? <Pause size={11} /> : <Play size={11} />}
            {isPlaying ? "Pause" : "Animate"}
          </button>

          {/* Reset */}
          <button
            onClick={() => { setIsPlaying(false); setAnimRpm(0); }}
            className="w-7 h-7 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <RotateCcw size={11} />
          </button>

          <span className="text-[10px] text-muted-foreground">Speed:</span>
          {([0.05, 0.1, 0.5, 1] as const).map(s => (
            <button
              key={s}
              onClick={() => setSpeedMult(s)}
              className="px-2 py-0.5 rounded text-[10px] font-medium transition-colors"
              style={{
                background: speedMult === s ? "rgba(248,168,33,0.15)" : "transparent",
                border: `1px solid ${speedMult === s ? "rgba(248,168,33,0.5)" : "hsl(var(--border))"}`,
                color: speedMult === s ? "#d97706" : "hsl(var(--muted-foreground))",
              }}
            >
              {s}×
            </button>
          ))}

          <span className="text-[10px] text-muted-foreground ml-1">Mode:</span>
          {Array.from({ length: nModes }, (_, i) => (
            <button
              key={i}
              onClick={() => setSelectedMode(i)}
              className="w-6 h-6 rounded text-[10px] font-bold transition-colors"
              style={{
                background: selectedMode === i ? "rgba(248,168,33,0.15)" : "transparent",
                border: `1px solid ${selectedMode === i ? "rgba(248,168,33,0.5)" : "hsl(var(--border))"}`,
                color: selectedMode === i ? "#d97706" : "hsl(var(--muted-foreground))",
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>

        {/* Row 2: RPM slider */}
        <div>
          <div className="flex justify-between text-[10px] mb-1">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Simulation RPM:</span>
              <span className="font-mono font-semibold text-foreground">
                {Math.round(animRpm).toLocaleString()}
              </span>
              {isPlaying && (
                <span
                  className="font-semibold text-[10px]"
                  style={{ color: rRatio > 0.93 && rRatio < 1.07 ? "#D85A30" : rRatio > 0.75 ? "#BA7517" : "#1D9E75" }}
                >
                  {rRatio > 0.93 && rRatio < 1.07 ? "⚠ RESONANCE" : rRatio > 0.75 ? "⚠ Near critical" : `DAF: ${daf.toFixed(2)}×`}
                </span>
              )}
            </div>
            <div className="text-muted-foreground font-mono">
              CS<sub>{selectedMode + 1}</sub>: {Math.round(critRpm0).toLocaleString()} rpm
            </div>
          </div>
          <div className="relative">
            {/* Critical speed marker */}
            <div
              className="absolute top-0 bottom-0 w-0.5 rounded-full pointer-events-none z-10"
              style={{
                left: `${(critRpm0 / Math.max(maxRpm, 1)) * 100}%`,
                background: "#D85A30",
                transform: "translateX(-50%)",
              }}
            />
            <input
              type="range"
              min={0}
              max={maxRpm}
              step={Math.max(1, Math.round(maxRpm / 200))}
              value={animRpm}
              onChange={e => setAnimRpm(parseFloat(e.target.value))}
              className="w-full"
              style={{
                background: `linear-gradient(to right, ${
                  rRatio > 0.9 ? "#D85A30" : rRatio > 0.7 ? "#BA7517" : "#1D9E75"
                } ${(animRpm / Math.max(maxRpm, 1)) * 100}%, hsl(var(--muted)) ${(animRpm / Math.max(maxRpm, 1)) * 100}%)`,
              }}
            />
          </div>
          <div className="flex justify-between text-[9px] text-muted-foreground mt-0.5">
            <span>0 rpm</span>
            <span style={{ color: "#D85A30" }}>▲ CS₁</span>
            <span>{maxRpm.toLocaleString()} rpm</span>
          </div>
        </div>
      </div>
    </div>
  );
}
