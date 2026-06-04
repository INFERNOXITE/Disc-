import { useRef, useEffect } from "react";
import { OPTIMAL } from "@/lib/rotorPhysics";

interface ShaftCanvasProps {
  pos: number;
  isDark: boolean;
}

export function ShaftCanvas({ pos, isDark }: ShaftCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.parentElement?.clientWidth || 600;
    const H = 140;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, W, H);

    // Background
    const bgColor = isDark ? "rgba(30,36,48,1)" : "rgba(247,249,252,1)";
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, W, H);

    // Grid lines
    const xL = 60, xR = W - 60;
    const span = xR - xL;
    const cy = H / 2;

    for (let g = 1; g <= 4; g++) {
      const gx = xL + g * (span / 5);
      ctx.beginPath();
      ctx.moveTo(gx, 16);
      ctx.lineTo(gx, H - 16);
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)";
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    // Mode shape deflection
    const amp = 14 * Math.sin(Math.PI * pos / 500);
    const shaftR = 7;
    const steps = 120;

    // Shaft body with gradient
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      if (i === 0) ctx.moveTo(x, cy - d - shaftR);
      else ctx.lineTo(x, cy - d - shaftR);
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      ctx.lineTo(x, cy - d + shaftR);
    }
    ctx.closePath();

    const shaftGrad = ctx.createLinearGradient(0, cy - shaftR - 14, 0, cy + shaftR + 14);
    if (isDark) {
      shaftGrad.addColorStop(0, "#5a5a5a");
      shaftGrad.addColorStop(0.3, "#888");
      shaftGrad.addColorStop(0.6, "#666");
      shaftGrad.addColorStop(1, "#3a3a3a");
    } else {
      shaftGrad.addColorStop(0, "#ccc");
      shaftGrad.addColorStop(0.3, "#e8e8e8");
      shaftGrad.addColorStop(0.6, "#c0c0c0");
      shaftGrad.addColorStop(1, "#999");
    }
    ctx.fillStyle = shaftGrad;
    ctx.fill();
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.12)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Shaft highlight line
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      if (i === 0) ctx.moveTo(x, cy - d - shaftR + 2);
      else ctx.lineTo(x, cy - d - shaftR + 2);
    }
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Bearings
    const drawBearing = (bx: number) => {
      const bh = 40, bw = 14;
      const bGrad = ctx.createLinearGradient(bx - bw / 2, 0, bx + bw / 2, 0);
      if (isDark) {
        bGrad.addColorStop(0, "#2a3a4a");
        bGrad.addColorStop(1, "#3a4e60");
      } else {
        bGrad.addColorStop(0, "#b0c4de");
        bGrad.addColorStop(1, "#d4e4f5");
      }
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - bw / 2, cy - bh / 2, bw, bh, 3);
      else ctx.rect(bx - bw / 2, cy - bh / 2, bw, bh);
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.12)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // Highlight
      ctx.fillStyle = isDark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.45)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - bw / 2 + 2, cy - bh / 2 + 2, bw - 4, bh / 2 - 2, 2);
      else ctx.rect(bx - bw / 2 + 2, cy - bh / 2 + 2, bw - 4, bh / 2 - 2);
      ctx.fill();
      // Label
      ctx.fillStyle = isDark ? "#6a8aaa" : "#5577aa";
      ctx.font = `bold 9px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("BRG", bx, cy + bh / 2 + 11);
    };
    drawBearing(xL + 10);
    drawBearing(xR - 10);

    // Disc
    const discX = xL + (pos / 500) * span;
    const dw = 17, dh = 40;

    ctx.beginPath();
    ctx.ellipse(discX, cy, dw, dh / 2, 0, 0, Math.PI * 2);
    const discGrad = ctx.createRadialGradient(discX - 5, cy - 7, 2, discX, cy, dw);
    if (isDark) {
      discGrad.addColorStop(0, "#4a8acc");
      discGrad.addColorStop(1, "#1a4878");
    } else {
      discGrad.addColorStop(0, "#c8dff5");
      discGrad.addColorStop(1, "#2977c9");
    }
    ctx.fillStyle = discGrad;
    ctx.fill();
    ctx.strokeStyle = isDark ? "#4488bb" : "#1060b0";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Disc highlight
    ctx.fillStyle = isDark ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.ellipse(discX - 3, cy - 6, dw * 0.48, dh * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Disc position label
    ctx.fillStyle = isDark ? "#aaa" : "#333";
    ctx.font = `11px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(`${pos} mm`, discX, cy - dh / 2 - 9);

    // Optimal marker (only if not near disc)
    const optX = xL + (OPTIMAL.pos / 500) * span;
    if (Math.abs(optX - discX) > 20) {
      ctx.fillStyle = "#1D9E75";
      ctx.beginPath();
      ctx.moveTo(optX, cy - 30);
      ctx.lineTo(optX - 5, cy - 41);
      ctx.lineTo(optX + 5, cy - 41);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isDark ? "#5DCAA5" : "#0F6E56";
      ctx.font = `9px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(`opt ${OPTIMAL.pos}`, optX, cy - 45);
    }

    // Deflection amplitude label
    const deflAmp = Math.abs(amp).toFixed(1);
    ctx.fillStyle = isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.3)";
    ctx.font = `9px system-ui, sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText(`Δ ${deflAmp} µm`, xR - 4, 12);

    // Axis labels
    ctx.fillStyle = isDark ? "#666" : "#aaa";
    ctx.font = `9px system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.fillText("0", xL, H - 4);
    ctx.textAlign = "right";
    ctx.fillText("500 mm", xR, H - 4);
  }, [pos, isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`Shaft model showing disc at ${pos}mm with mode shape deflection`}
      style={{ display: "block", width: "100%" }}
    />
  );
}
