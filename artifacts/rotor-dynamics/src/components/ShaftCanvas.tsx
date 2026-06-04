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
    const W = canvas.parentElement?.clientWidth || 700;
    const H = 190;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // ── Background ──────────────────────────────────────────
    const bgDark = "#0c0f1c";
    const bgLight = "#f5f0e8";
    ctx.fillStyle = isDark ? bgDark : bgLight;
    ctx.fillRect(0, 0, W, H);

    // Subtle grid
    for (let g = 0; g <= 10; g++) {
      const gx = 70 + g * ((W - 140) / 10);
      ctx.beginPath();
      ctx.moveTo(gx, 20);
      ctx.lineTo(gx, H - 24);
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.03)";
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    const xL = 72, xR = W - 72;
    const span = xR - xL;
    const cy = H / 2 - 4;

    // ── Mode shape deflection amplitude ─────────────────────
    const amp = 18 * Math.sin(Math.PI * pos / 500);
    const shaftR = 9; // radius of shaft

    // ── Drop shadow under shaft ──────────────────────────────
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      const y = cy - d + shaftR + 1;
      if (i === 0) ctx.moveTo(x, y + 6);
      else ctx.lineTo(x, y + 6);
    }
    for (let i = 120; i >= 0; i--) {
      const t = i / 120;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      const y = cy - d + shaftR + 1;
      ctx.lineTo(x, y + 3);
    }
    ctx.closePath();
    ctx.fillStyle = isDark ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.12)";
    ctx.filter = "blur(6px)";
    ctx.fill();
    ctx.filter = "none";
    ctx.restore();

    // ── Shaft body — 5 horizontal gradient bands for 3D cylinder ──
    // Build the path first so we can clip
    const buildShaftPath = () => {
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const t = i / 120;
        const x = xL + t * span;
        const d = amp * Math.sin(Math.PI * t);
        if (i === 0) ctx.moveTo(x, cy - d - shaftR);
        else ctx.lineTo(x, cy - d - shaftR);
      }
      for (let i = 120; i >= 0; i--) {
        const t = i / 120;
        const x = xL + t * span;
        const d = amp * Math.sin(Math.PI * t);
        ctx.lineTo(x, cy - d + shaftR);
      }
      ctx.closePath();
    };

    // Base fill — main cylindrical gradient (top-to-bottom)
    buildShaftPath();
    ctx.save();
    ctx.clip();

    const shaftGrad = ctx.createLinearGradient(0, cy - shaftR - 2, 0, cy + shaftR + 2);
    if (isDark) {
      shaftGrad.addColorStop(0,    "#1a1a1a");   // dark top edge
      shaftGrad.addColorStop(0.08, "#444");       // top dark shadow
      shaftGrad.addColorStop(0.22, "#c8c8c8");   // primary highlight (top specular)
      shaftGrad.addColorStop(0.38, "#e8e8e8");   // peak highlight
      shaftGrad.addColorStop(0.52, "#9a9a9a");   // mid diffuse
      shaftGrad.addColorStop(0.68, "#555");       // lower shadow
      shaftGrad.addColorStop(0.82, "#333");       // bottom rim
      shaftGrad.addColorStop(1,    "#1a1a1a");   // dark bottom edge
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

    // Subtle linear texture stripes (lathe-turned look)
    for (let band = 0; band < 6; band++) {
      const yBand = cy - shaftR + (band / 6) * shaftR * 2;
      ctx.fillStyle = isDark
        ? `rgba(255,255,255,${band % 2 === 0 ? 0.025 : 0})`
        : `rgba(0,0,0,${band % 2 === 0 ? 0.02 : 0})`;
      ctx.fillRect(xL, yBand, span, shaftR * 2 / 6);
    }

    // Warm tint (amber glow on shaft for dark mode)
    if (isDark) {
      const warmGrad = ctx.createLinearGradient(0, cy - shaftR, 0, cy);
      warmGrad.addColorStop(0, "rgba(248,168,33,0.0)");
      warmGrad.addColorStop(1, "rgba(248,168,33,0.04)");
      ctx.fillStyle = warmGrad;
      ctx.fillRect(xL, cy - shaftR, span, shaftR);
    }

    ctx.restore();

    // ── Shaft outline ────────────────────────────────────────
    buildShaftPath();
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.14)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // ── Specular highlight line (top edge glint) ─────────────
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      if (i === 0) ctx.moveTo(x, cy - d - shaftR + 1.5);
      else ctx.lineTo(x, cy - d - shaftR + 1.5);
    }
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Secondary glint (2nd reflection band)
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      if (i === 0) ctx.moveTo(x, cy - d - shaftR * 0.3);
      else ctx.lineTo(x, cy - d - shaftR * 0.3);
    }
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.45)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // ── Deflected center-line (dashed) ───────────────────────
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const x = xL + t * span;
      const d = amp * Math.sin(Math.PI * t);
      if (i === 0) ctx.moveTo(x, cy - d);
      else ctx.lineTo(x, cy - d);
    }
    ctx.strokeStyle = isDark ? "rgba(248,168,33,0.35)" : "rgba(186,117,23,0.3)";
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.setLineDash([]);

    // ── Undisplaced center-line reference ────────────────────
    ctx.beginPath();
    ctx.setLineDash([2, 5]);
    ctx.moveTo(xL, cy);
    ctx.lineTo(xR, cy);
    ctx.strokeStyle = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.setLineDash([]);

    // ── Bearings ─────────────────────────────────────────────
    const drawBearing = (bx: number) => {
      const bW = 18, bH = 58;
      const hW = 26, hH = 70;

      // Bearing housing (larger rectangle)
      const housingGrad = ctx.createLinearGradient(bx - hW / 2, 0, bx + hW / 2, 0);
      if (isDark) {
        housingGrad.addColorStop(0,   "#1c2535");
        housingGrad.addColorStop(0.3, "#2e3f54");
        housingGrad.addColorStop(0.7, "#253348");
        housingGrad.addColorStop(1,   "#1a2232");
      } else {
        housingGrad.addColorStop(0,   "#9ab0cc");
        housingGrad.addColorStop(0.3, "#c8daea");
        housingGrad.addColorStop(0.7, "#b8ccdc");
        housingGrad.addColorStop(1,   "#9ab0cc");
      }

      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - hW / 2, cy - hH / 2, hW, hH, 4);
      else ctx.rect(bx - hW / 2, cy - hH / 2, hW, hH);
      ctx.fillStyle = housingGrad;
      ctx.fill();
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.15)";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Inner race (darker inner ring)
      const raceGrad = ctx.createLinearGradient(bx - bW / 2, 0, bx + bW / 2, 0);
      if (isDark) {
        raceGrad.addColorStop(0,   "#111820");
        raceGrad.addColorStop(0.4, "#1e2a38");
        raceGrad.addColorStop(1,   "#111820");
      } else {
        raceGrad.addColorStop(0,   "#7a90a8");
        raceGrad.addColorStop(0.4, "#9fb8cc");
        raceGrad.addColorStop(1,   "#7a90a8");
      }
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - bW / 2, cy - bH / 2, bW, bH, 2);
      else ctx.rect(bx - bW / 2, cy - bH / 2, bW, bH);
      ctx.fillStyle = raceGrad;
      ctx.fill();
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.1)";
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Housing highlight (top glint)
      ctx.fillStyle = isDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.5)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - hW / 2 + 2, cy - hH / 2 + 2, hW - 4, hH / 3, 3);
      else ctx.rect(bx - hW / 2 + 2, cy - hH / 2 + 2, hW - 4, hH / 3);
      ctx.fill();

      // Bolt holes (4 small dots on housing)
      const boltPositions = [-1, 1];
      boltPositions.forEach(side => {
        const by = cy + side * (hH / 2 - 9);
        ctx.beginPath();
        ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "#0d141e" : "#7a9ab4";
        ctx.fill();
        ctx.strokeStyle = isDark ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.5)";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      });

      // Seam line in middle
      ctx.beginPath();
      ctx.moveTo(bx - hW / 2, cy);
      ctx.lineTo(bx + hW / 2, cy);
      ctx.strokeStyle = isDark ? "rgba(0,0,0,0.4)" : "rgba(0,0,0,0.12)";
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // "BRG" label
      ctx.fillStyle = isDark ? "#4e6a88" : "#5577aa";
      ctx.font = `bold 8px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("BRG", bx, cy + hH / 2 + 12);
    };

    drawBearing(xL + 8);
    drawBearing(xR - 8);

    // ── Disc (flywheel) ──────────────────────────────────────
    const discX = xL + (pos / 500) * span;
    const dW = 14; // half-width of disc face
    const dH = 52; // half-height of disc
    const rimW = 8; // rim depth

    // Drop shadow
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(discX + 2, cy + dH / 2 + 6, dW * 0.9, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.15)";
    ctx.filter = "blur(4px)";
    ctx.fill();
    ctx.filter = "none";
    ctx.restore();

    // Disc body — left ellipse (rear face)
    ctx.beginPath();
    ctx.ellipse(discX - rimW, cy, dW, dH, 0, 0, Math.PI * 2);
    const discBgGrad = ctx.createRadialGradient(
      discX - rimW - 4, cy - 8, 2,
      discX - rimW, cy, dH
    );
    if (isDark) {
      discBgGrad.addColorStop(0, "#2a3040");
      discBgGrad.addColorStop(1, "#141822");
    } else {
      discBgGrad.addColorStop(0, "#8899bb");
      discBgGrad.addColorStop(1, "#556688");
    }
    ctx.fillStyle = discBgGrad;
    ctx.fill();

    // Rim (side face — trapezoid connecting front and rear ellipses)
    ctx.beginPath();
    ctx.moveTo(discX - rimW, cy - dH);
    ctx.lineTo(discX, cy - dH);
    ctx.lineTo(discX, cy + dH);
    ctx.lineTo(discX - rimW, cy + dH);
    ctx.closePath();
    const rimGrad = ctx.createLinearGradient(discX - rimW, 0, discX, 0);
    if (isDark) {
      rimGrad.addColorStop(0, "#1e2838");
      rimGrad.addColorStop(0.5, "#2e3e52");
      rimGrad.addColorStop(1, "#1a2230");
    } else {
      rimGrad.addColorStop(0, "#6688aa");
      rimGrad.addColorStop(0.5, "#88aacc");
      rimGrad.addColorStop(1, "#5577aa");
    }
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Front face ellipse
    ctx.beginPath();
    ctx.ellipse(discX, cy, dW, dH, 0, 0, Math.PI * 2);
    const discFaceGrad = ctx.createLinearGradient(discX - dW, cy - dH, discX + dW, cy + dH);
    if (isDark) {
      discFaceGrad.addColorStop(0,    "#3a4a62");
      discFaceGrad.addColorStop(0.25, "#5a7090");
      discFaceGrad.addColorStop(0.5,  "#4a5e7a");
      discFaceGrad.addColorStop(0.75, "#38496a");
      discFaceGrad.addColorStop(1,    "#242e40");
    } else {
      discFaceGrad.addColorStop(0,    "#aabbcc");
      discFaceGrad.addColorStop(0.3,  "#ccdde8");
      discFaceGrad.addColorStop(0.6,  "#b8ccdc");
      discFaceGrad.addColorStop(1,    "#8899aa");
    }
    ctx.fillStyle = discFaceGrad;
    ctx.fill();

    // Concentric rings on disc face (machined look)
    [0.85, 0.65, 0.45, 0.28].forEach((r, i) => {
      ctx.beginPath();
      ctx.ellipse(discX, cy, dW * r, dH * r, 0, 0, Math.PI * 2);
      ctx.strokeStyle = isDark
        ? `rgba(255,255,255,${i === 0 ? 0.07 : 0.04})`
        : `rgba(0,0,0,${i === 0 ? 0.08 : 0.05})`;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    });

    // Hub circle
    ctx.beginPath();
    ctx.ellipse(discX, cy, dW * 0.2, dH * 0.2, 0, 0, Math.PI * 2);
    const hubGrad = ctx.createRadialGradient(discX - 1, cy - 2, 1, discX, cy, dW * 0.2);
    if (isDark) {
      hubGrad.addColorStop(0, "#5a6880");
      hubGrad.addColorStop(1, "#2a3040");
    } else {
      hubGrad.addColorStop(0, "#ccd8e8");
      hubGrad.addColorStop(1, "#8899bb");
    }
    ctx.fillStyle = hubGrad;
    ctx.fill();

    // Disc face highlight (specular)
    ctx.beginPath();
    ctx.ellipse(discX - 3, cy - dH * 0.3, dW * 0.45, dH * 0.22, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.35)";
    ctx.fill();

    // Disc outline
    ctx.beginPath();
    ctx.ellipse(discX, cy, dW, dH, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isDark ? "#5a7090" : "#6688aa";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Amber highlight ring (active indicator)
    ctx.beginPath();
    ctx.ellipse(discX, cy, dW + 2, dH + 2, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isDark ? "rgba(248,168,33,0.3)" : "rgba(186,117,23,0.2)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // ── Disc label ───────────────────────────────────────────
    const labelY = cy - dH - 16;
    // Leader line
    ctx.beginPath();
    ctx.moveTo(discX, cy - dH - 2);
    ctx.lineTo(discX, labelY + 3);
    ctx.strokeStyle = isDark ? "rgba(248,168,33,0.45)" : "rgba(186,117,23,0.4)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Label pill
    const label = `${pos} mm`;
    ctx.font = `bold 10px system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const lx = discX - tw / 2 - 6;
    const ly = labelY - 10;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx, ly, tw + 12, 14, 4);
    else ctx.rect(lx, ly, tw + 12, 14);
    ctx.fillStyle = isDark ? "rgba(248,168,33,0.15)" : "rgba(186,117,23,0.12)";
    ctx.fill();
    ctx.strokeStyle = isDark ? "rgba(248,168,33,0.4)" : "rgba(186,117,23,0.35)";
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = isDark ? "#f8a821" : "#b45309";
    ctx.textAlign = "center";
    ctx.fillText(label, discX, ly + 10);

    // ── Optimal position marker ──────────────────────────────
    const optX = xL + (OPTIMAL.pos / 500) * span;
    if (Math.abs(optX - discX) > 22) {
      // Vertical dashed line
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.moveTo(optX, cy - dH - 5);
      ctx.lineTo(optX, cy + dH + 5);
      ctx.strokeStyle = isDark ? "rgba(29,158,117,0.35)" : "rgba(15,110,86,0.3)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.setLineDash([]);

      // Triangle marker
      ctx.beginPath();
      ctx.moveTo(optX, cy - dH - 6);
      ctx.lineTo(optX - 5, cy - dH - 17);
      ctx.lineTo(optX + 5, cy - dH - 17);
      ctx.closePath();
      ctx.fillStyle = "#1D9E75";
      ctx.fill();

      // "OPT" label
      ctx.font = `bold 8px system-ui, sans-serif`;
      ctx.fillStyle = isDark ? "#5DCAA5" : "#0F6E56";
      ctx.textAlign = "center";
      ctx.fillText(`OPT`, optX, cy - dH - 21);
    }

    // ── Deflection info ──────────────────────────────────────
    const deflAmp = Math.abs(amp).toFixed(1);
    ctx.font = `9px system-ui, sans-serif`;
    ctx.fillStyle = isDark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.28)";
    ctx.textAlign = "right";
    ctx.fillText(`deflection: ${deflAmp} µm`, xR - 4, 14);

    // ── Axis labels ──────────────────────────────────────────
    ctx.font = `9px system-ui, sans-serif`;
    ctx.fillStyle = isDark ? "#3a4a5e" : "#9aacbc";
    ctx.textAlign = "left";
    ctx.fillText("0 mm", xL, H - 6);
    ctx.textAlign = "right";
    ctx.fillText("500 mm", xR, H - 6);

    // ── Mode annotation ─────────────────────────────────────
    ctx.font = `8px system-ui, sans-serif`;
    ctx.fillStyle = isDark ? "rgba(248,168,33,0.4)" : "rgba(186,117,23,0.5)";
    ctx.textAlign = "left";
    ctx.fillText("FEM mode shape", xL + 4, 13);

  }, [pos, isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`Shaft model showing disc at ${pos}mm with mode shape deflection`}
      style={{ display: "block", width: "100%" }}
    />
  );
}
