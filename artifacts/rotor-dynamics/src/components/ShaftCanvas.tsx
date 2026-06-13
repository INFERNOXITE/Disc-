import { useRef, useEffect, useState, useCallback } from "react";
import type { ShaftParams, DiscConfig, FemResult } from "@/lib/rotorPhysics";
import { DISC_COLORS, discMassKg } from "@/lib/rotorPhysics";

interface ShaftCanvasProps {
  shaft: ShaftParams;
  discs: DiscConfig[];
  femResult: FemResult;
  isDark: boolean;
}

interface TooltipState {
  disc: DiscConfig;
  x: number;
  y: number;
}

// Compute disc canvas geometry from props (mirrors the useEffect drawing math)
function discGeometry(
  disc: DiscConfig,
  shaft: ShaftParams,
  shape: number[],
  W: number,
) {
  const xL = 72, xR = W - 72, span = xR - xL;
  const H = 200, cy = H / 2 - 2, AMP = 20;
  const nNodes = shape.length;

  const shapeAtFrac = (frac: number) => {
    if (nNodes <= 1) return 0;
    const t = frac * (nNodes - 1);
    const i = Math.min(Math.floor(t), nNodes - 2);
    return (shape[i] ?? 0) * (1 - (t - i)) + (shape[i + 1] ?? 0) * (t - i);
  };

  const shaftDScale = Math.max(0.4, Math.min(1.6, shaft.diameterMm / 40));
  const frac = Math.max(0, Math.min(1, disc.positionFrac));
  const discX = xL + frac * span;
  const discCy = cy - AMP * shapeAtFrac(frac);
  const discVisualScale = Math.max(0.5, Math.min(2.5, (disc.diameterMm / 300) * shaftDScale));
  const dW = Math.max(10, Math.min(20, 14 * shaftDScale));
  const dH = Math.max(30, Math.min(72, 50 * discVisualScale));

  return { discX, discCy, dW, dH };
}

export function ShaftCanvas({ shaft, discs, femResult, isDark }: ShaftCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  // ── Canvas drawing ─────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.parentElement?.clientWidth || 700;
    const H = 200;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = isDark ? "#0c0f1c" : "#f5f0e8";
    ctx.fillRect(0, 0, W, H);

    const xL = 72, xR = W - 72;
    const span = xR - xL;
    const cy = H / 2 - 2;

    for (let g = 0; g <= 10; g++) {
      ctx.beginPath();
      ctx.moveTo(xL + g * span / 10, 20);
      ctx.lineTo(xL + g * span / 10, H - 26);
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.03)";
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    const shape = femResult.modeShapes[0] ?? [];
    const nNodes = shape.length;
    const AMP = 20;

    const nodeX = (i: number) => xL + (i / Math.max(nNodes - 1, 1)) * span;
    void nodeX;

    const shapeAtFrac = (frac: number): number => {
      if (nNodes <= 1) return 0;
      const t = frac * (nNodes - 1);
      const i = Math.min(Math.floor(t), nNodes - 2);
      const alpha = t - i;
      return (shape[i] ?? 0) * (1 - alpha) + (shape[i + 1] ?? 0) * alpha;
    };

    const shaftR = Math.max(4, Math.min(14, 4 + (shaft.diameterMm / 500) * 10));
    const steps = 120;

    // Shaft drop shadow
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = xL + t * span;
      const d = AMP * shapeAtFrac(t);
      if (i === 0) ctx.moveTo(x, cy - d + shaftR + 6);
      else ctx.lineTo(x, cy - d + shaftR + 6);
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const x = xL + t * span;
      const d = AMP * shapeAtFrac(t);
      ctx.lineTo(x, cy - d + shaftR + 3);
    }
    ctx.closePath();
    ctx.fillStyle = isDark ? "rgba(0,0,0,0.4)" : "rgba(0,0,0,0.1)";
    ctx.filter = "blur(5px)";
    ctx.fill();
    ctx.filter = "none";
    ctx.restore();

    const buildShaftPath = () => {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = xL + t * span;
        const d = AMP * shapeAtFrac(t);
        if (i === 0) ctx.moveTo(x, cy - d - shaftR);
        else ctx.lineTo(x, cy - d - shaftR);
      }
      for (let i = steps; i >= 0; i--) {
        const t = i / steps;
        const x = xL + t * span;
        const d = AMP * shapeAtFrac(t);
        ctx.lineTo(x, cy - d + shaftR);
      }
      ctx.closePath();
    };

    buildShaftPath();
    ctx.save();
    ctx.clip();

    const shaftGrad = ctx.createLinearGradient(0, cy - shaftR - 2, 0, cy + shaftR + 2);
    if (isDark) {
      shaftGrad.addColorStop(0,    "#1a1a1a");
      shaftGrad.addColorStop(0.08, "#444");
      shaftGrad.addColorStop(0.22, "#c8c8c8");
      shaftGrad.addColorStop(0.38, "#e8e8e8");
      shaftGrad.addColorStop(0.52, "#9a9a9a");
      shaftGrad.addColorStop(0.68, "#555");
      shaftGrad.addColorStop(0.82, "#333");
      shaftGrad.addColorStop(1,    "#1a1a1a");
    } else {
      shaftGrad.addColorStop(0,    "#777");
      shaftGrad.addColorStop(0.08, "#aaa");
      shaftGrad.addColorStop(0.22, "#f0f0f0");
      shaftGrad.addColorStop(0.38, "#ffffff");
      shaftGrad.addColorStop(0.52, "#d8d8d8");
      shaftGrad.addColorStop(0.68, "#aaa");
      shaftGrad.addColorStop(0.82, "#888");
      shaftGrad.addColorStop(1,    "#666");
    }
    ctx.fillStyle = shaftGrad;
    ctx.fillRect(xL, cy - shaftR - 2, span, (shaftR + 2) * 2);
    if (isDark) {
      const warm = ctx.createLinearGradient(0, cy - shaftR, 0, cy);
      warm.addColorStop(0, "rgba(248,168,33,0)");
      warm.addColorStop(1, "rgba(248,168,33,0.04)");
      ctx.fillStyle = warm;
      ctx.fillRect(xL, cy - shaftR, span, shaftR);
    }
    ctx.restore();

    buildShaftPath();
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.14)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = xL + t * span;
      const d = AMP * shapeAtFrac(t);
      if (i === 0) ctx.moveTo(x, cy - d - shaftR + 1.5);
      else ctx.lineTo(x, cy - d - shaftR + 1.5);
    }
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = xL + t * span;
      const d = AMP * shapeAtFrac(t);
      if (i === 0) ctx.moveTo(x, cy - d);
      else ctx.lineTo(x, cy - d);
    }
    ctx.strokeStyle = isDark ? "rgba(248,168,33,0.35)" : "rgba(186,117,23,0.3)";
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.setLineDash([2, 5]);
    ctx.moveTo(xL, cy);
    ctx.lineTo(xR, cy);
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.setLineDash([]);

    const drawBearing = (bx: number) => {
      const bW = 18, bH = 60, hW = 26, hH = 72;
      const hg = ctx.createLinearGradient(bx - hW / 2, 0, bx + hW / 2, 0);
      if (isDark) {
        hg.addColorStop(0, "#1c2535"); hg.addColorStop(0.3, "#2e3f54");
        hg.addColorStop(0.7, "#253348"); hg.addColorStop(1, "#1a2232");
      } else {
        hg.addColorStop(0, "#9ab0cc"); hg.addColorStop(0.3, "#c8daea");
        hg.addColorStop(0.7, "#b8ccdc"); hg.addColorStop(1, "#9ab0cc");
      }
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - hW / 2, cy - hH / 2, hW, hH, 4);
      else ctx.rect(bx - hW / 2, cy - hH / 2, hW, hH);
      ctx.fillStyle = hg;
      ctx.fill();
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.15)";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      const rg = ctx.createLinearGradient(bx - bW / 2, 0, bx + bW / 2, 0);
      if (isDark) { rg.addColorStop(0, "#111820"); rg.addColorStop(0.4, "#1e2a38"); rg.addColorStop(1, "#111820"); }
      else { rg.addColorStop(0, "#7a90a8"); rg.addColorStop(0.4, "#9fb8cc"); rg.addColorStop(1, "#7a90a8"); }
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - bW / 2, cy - bH / 2, bW, bH, 2);
      else ctx.rect(bx - bW / 2, cy - bH / 2, bW, bH);
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.1)";
      ctx.lineWidth = 0.5;
      ctx.stroke();

      [-1, 1].forEach(side => {
        ctx.beginPath();
        ctx.arc(bx, cy + side * (hH / 2 - 9), 2.5, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "#0d141e" : "#7a9ab4";
        ctx.fill();
        ctx.strokeStyle = isDark ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.5)";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      });

      ctx.fillStyle = isDark ? "#4e6a88" : "#5577aa";
      ctx.font = `bold 8px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("BRG", bx, cy + hH / 2 + 12);
    };
    drawBearing(xL + 8);
    drawBearing(xR - 8);

    // ── Discs ─────────────────────────────────────────────────────────────────
    const discScale = Math.max(0.4, Math.min(1.6, shaft.diameterMm / 40));

    discs.forEach((disc, di) => {
      const discColor = disc.color ?? DISC_COLORS[di % DISC_COLORS.length];
      const frac = Math.max(0, Math.min(1, disc.positionFrac));
      const discX = xL + frac * span;
      const d_shape = AMP * shapeAtFrac(frac);
      const discCy = cy - d_shape;
      const discVisualScale = Math.max(0.5, Math.min(2.5, (disc.diameterMm / 300) * discScale));
      const dW = Math.max(10, Math.min(20, 14 * discScale));
      const dH = Math.max(30, Math.min(72, 50 * discVisualScale));
      const rimW = dW * 0.55;

      // Drop shadow
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(discX + 2, discCy + dH / 2 + 7, dW * 0.9, 5, 0, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.15)";
      ctx.filter = "blur(4px)";
      ctx.fill();
      ctx.filter = "none";
      ctx.restore();

      // Rear face
      ctx.beginPath();
      ctx.ellipse(discX - rimW, discCy, dW, dH, 0, 0, Math.PI * 2);
      const bgG = ctx.createRadialGradient(discX - rimW - 4, discCy - 8, 2, discX - rimW, discCy, dH);
      bgG.addColorStop(0, isDark ? "#2a3040" : "#8899bb");
      bgG.addColorStop(1, isDark ? "#141822" : "#556688");
      ctx.fillStyle = bgG;
      ctx.fill();

      // Rim face
      ctx.beginPath();
      ctx.moveTo(discX - rimW, discCy - dH);
      ctx.lineTo(discX, discCy - dH);
      ctx.lineTo(discX, discCy + dH);
      ctx.lineTo(discX - rimW, discCy + dH);
      ctx.closePath();
      const rimG = ctx.createLinearGradient(discX - rimW, 0, discX, 0);
      rimG.addColorStop(0, isDark ? "#1e2838" : "#6688aa");
      rimG.addColorStop(0.5, isDark ? "#2e3e52" : "#88aacc");
      rimG.addColorStop(1, isDark ? "#1a2230" : "#5577aa");
      ctx.fillStyle = rimG;
      ctx.fill();

      // Front face
      ctx.beginPath();
      ctx.ellipse(discX, discCy, dW, dH, 0, 0, Math.PI * 2);
      const faceG = ctx.createLinearGradient(discX - dW, discCy - dH, discX + dW, discCy + dH);
      faceG.addColorStop(0,   isDark ? "#3a4a62" : "#aabbcc");
      faceG.addColorStop(0.3, isDark ? "#5a7090" : "#ccdde8");
      faceG.addColorStop(0.7, isDark ? "#4a5e7a" : "#b8ccdc");
      faceG.addColorStop(1,   isDark ? "#242e40" : "#8899aa");
      ctx.fillStyle = faceG;
      ctx.fill();

      [0.85, 0.65, 0.45, 0.28].forEach((r, ri) => {
        ctx.beginPath();
        ctx.ellipse(discX, discCy, dW * r, dH * r, 0, 0, Math.PI * 2);
        ctx.strokeStyle = isDark ? `rgba(255,255,255,${ri === 0 ? 0.07 : 0.04})` : `rgba(0,0,0,${ri === 0 ? 0.08 : 0.05})`;
        ctx.lineWidth = 0.6;
        ctx.stroke();
      });

      ctx.beginPath();
      ctx.ellipse(discX, discCy, dW * 0.2, dH * 0.2, 0, 0, Math.PI * 2);
      const hubG = ctx.createRadialGradient(discX - 1, discCy - 2, 1, discX, discCy, dW * 0.2);
      hubG.addColorStop(0, isDark ? "#5a6880" : "#ccd8e8");
      hubG.addColorStop(1, isDark ? "#2a3040" : "#8899bb");
      ctx.fillStyle = hubG;
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(discX - 3, discCy - dH * 0.3, dW * 0.45, dH * 0.22, -0.3, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.35)";
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(discX, discCy, dW, dH, 0, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? "#5a7090" : "#6688aa";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(discX, discCy, dW + 2.5, dH + 2.5, 0, 0, Math.PI * 2);
      ctx.strokeStyle = discColor + (isDark ? "55" : "40");
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Label pill
      const labelY = discCy - dH - 14;
      ctx.beginPath();
      ctx.moveTo(discX, discCy - dH - 2);
      ctx.lineTo(discX, labelY + 2);
      ctx.strokeStyle = discColor + "88";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      const lbl = disc.label;
      ctx.font = `bold 9px system-ui, sans-serif`;
      const tw = ctx.measureText(lbl).width;
      const lx = discX - tw / 2 - 5, ly = labelY - 11;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(lx, ly, tw + 10, 13, 3);
      else ctx.rect(lx, ly, tw + 10, 13);
      ctx.fillStyle = discColor + "22";
      ctx.fill();
      ctx.strokeStyle = discColor + "66";
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.fillStyle = discColor;
      ctx.textAlign = "center";
      ctx.fillText(lbl, discX, ly + 9);

      ctx.font = `9px system-ui, sans-serif`;
      ctx.fillStyle = isDark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.45)";
      ctx.textAlign = "center";
      ctx.fillText(`${(disc.positionFrac * shaft.lengthMm).toFixed(0)} mm`, discX, ly - 3);
    });

    // ── Optimal position marker ───────────────────────────────────────────────
    const optFrac = femResult.optimalPositionMm / shaft.lengthMm;
    const optX = xL + optFrac * span;
    const nearAny = discs.some(d => Math.abs((d.positionFrac - optFrac) * span) < 24);
    if (!nearAny) {
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.moveTo(optX, cy - 32);
      ctx.lineTo(optX, cy + 32);
      ctx.strokeStyle = isDark ? "rgba(29,158,117,0.35)" : "rgba(15,110,86,0.3)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(optX, cy - 32);
      ctx.lineTo(optX - 5, cy - 43);
      ctx.lineTo(optX + 5, cy - 43);
      ctx.closePath();
      ctx.fillStyle = "#1D9E75";
      ctx.fill();
      ctx.font = `bold 8px system-ui, sans-serif`;
      ctx.fillStyle = isDark ? "#5DCAA5" : "#0F6E56";
      ctx.textAlign = "center";
      ctx.fillText("OPT", optX, cy - 47);
    }

    ctx.font = `8px system-ui, sans-serif`;
    ctx.fillStyle = isDark ? "rgba(248,168,33,0.4)" : "rgba(186,117,23,0.5)";
    ctx.textAlign = "left";
    ctx.fillText("FEM mode shape", xL + 4, 14);
    ctx.fillStyle = isDark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.28)";
    ctx.textAlign = "right";
    ctx.fillText(`deflection: normalised`, xR - 4, 14);
    ctx.fillStyle = isDark ? "#3a4a5e" : "#9aacbc";
    ctx.textAlign = "left";
    ctx.fillText(`0 mm`, xL, H - 8);
    ctx.textAlign = "right";
    ctx.fillText(`${shaft.lengthMm} mm`, xR, H - 8);
  }, [shaft, discs, femResult, isDark]);

  // ── Hover tooltip hit testing ──────────────────────────────────────────────
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const W = rect.width;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const shape = femResult.modeShapes[0] ?? [];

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
  }, [shaft, discs, femResult]);

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  return (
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

      {/* ── Hover tooltip ─────────────────────────────────────────────────── */}
      {tooltip && (() => {
        const mass = discMassKg(tooltip.disc);
        const positionMm = (tooltip.disc.positionFrac * shaft.lengthMm).toFixed(0);
        const rect = containerRef.current?.getBoundingClientRect();
        const W = rect?.width ?? 700;
        const tipX = tooltip.x > W / 2 ? tooltip.x - 150 : tooltip.x + 14;
        const tipY = Math.max(4, tooltip.y - 30);
        return (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border shadow-lg px-3 py-2 text-[11px] leading-relaxed w-36"
            style={{
              left: tipX,
              top: tipY,
              background: "hsl(var(--card))",
              borderColor: tooltip.disc.color ?? "#F8A821",
              borderWidth: 1.5,
            }}
          >
            <div className="font-semibold mb-1 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: tooltip.disc.color ?? "#F8A821" }} />
              {tooltip.disc.label}
            </div>
            <div className="flex flex-col gap-0.5 text-muted-foreground">
              <div className="flex justify-between">
                <span>Position</span>
                <span className="font-mono text-foreground">{positionMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span>Diameter</span>
                <span className="font-mono text-foreground">{tooltip.disc.diameterMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span>Thickness</span>
                <span className="font-mono text-foreground">{tooltip.disc.thicknessMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span>Mass</span>
                <span className="font-mono text-foreground">{mass.toFixed(2)} kg</span>
              </div>
              <div className="flex justify-between">
                <span>Density</span>
                <span className="font-mono text-foreground">{tooltip.disc.materialRho_kgm3} kg/m³</span>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
