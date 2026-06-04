import { Router, type IRouter } from "express";

const router: IRouter = Router();

const COEFFS = [
  { a: -0.00346311, b: 1.82013889, c: -159.58694 },
  { a: -0.00520,    b: 2.73,       c: -240.1 },
  { a: -0.00690,    b: 3.64,       c: -320.4 },
  { a: -0.00830,    b: 4.38,       c: -385.0 },
  { a: -0.00950,    b: 5.02,       c: -441.0 },
];

const MODE_LABELS = ["Mode 2", "Mode 3", "Mode 4", "Mode 5", "Mode 6"];

function modeFreq(idx: number, pos: number): number {
  const c = COEFFS[idx];
  return c.a * pos * pos + c.b * pos + c.c;
}
function critRPM(idx: number, pos: number): number {
  return 60 * modeFreq(idx, pos);
}

const OPTIMAL = (() => {
  let optPos = 0, optVal = -Infinity;
  for (let p = 0; p <= 500; p++) {
    const v = critRPM(0, p);
    if (v > optVal) { optVal = v; optPos = p; }
  }
  return { pos: optPos, critRPM: optVal };
})();

function buildFallbackAnalysis(pos: number): string {
  const f2 = modeFreq(0, pos);
  const cs = critRPM(0, pos);
  const dist = Math.abs(pos - OPTIMAL.pos);
  const delta = Math.round(cs - OPTIMAL.critRPM);
  const deltaStr = delta >= 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString();
  const modeList = MODE_LABELS.map((lbl, i) => `${lbl}: ${modeFreq(i, pos).toFixed(1)} Hz`).join(", ");

  let stability: string;
  let note: string;
  if (cs > 4500) { stability = "Excellent"; note = "well above resonance zone"; }
  else if (cs > 3500) { stability = "Good"; note = "safe operating margin maintained"; }
  else if (cs > 2500) { stability = "Moderate"; note = "vibration monitoring recommended"; }
  else { stability = "Low"; note = "resonance risk — repositioning required"; }

  if (pos === OPTIMAL.pos) {
    return `Disc at ${pos} mm is at the globally optimal position, maximising Mode 2 critical speed at ${Math.round(cs).toLocaleString()} rpm (${f2.toFixed(2)} Hz). All five modes show favourable separation — ${modeList}. ${stability} stability: ${note}. No repositioning required.`;
  }
  if (dist <= 30) {
    return `Disc at ${pos} mm is ${dist} mm from optimal (${OPTIMAL.pos} mm), yielding ${Math.round(cs).toLocaleString()} rpm critical speed (${deltaStr} rpm vs peak). Mode frequencies: ${modeList}. ${stability} stability — minor adjustment toward ${OPTIMAL.pos} mm would recover the remaining operating margin.`;
  }
  return `With disc at ${pos} mm, Mode 2 critical speed is ${Math.round(cs).toLocaleString()} rpm (${f2.toFixed(2)} Hz), ${deltaStr} rpm from the ${OPTIMAL.pos} mm peak. Current mode distribution: ${modeList}. ${stability} stability — ${note}. Repositioning toward ${OPTIMAL.pos} mm is recommended to increase the resonance-free operating margin.`;
}

router.post("/analyse", async (req, res) => {
  const { pos } = req.body as { pos: number };

  if (typeof pos !== "number" || pos < 0 || pos > 500) {
    res.status(400).json({ error: "pos must be a number between 0 and 500" });
    return;
  }

  const baseUrl = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL;
  const apiKey = process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;

  if (baseUrl && apiKey) {
    try {
      const f2 = modeFreq(0, pos).toFixed(2);
      const cs = Math.round(critRPM(0, pos));
      const dist = Math.abs(pos - OPTIMAL.pos);
      const modeList = MODE_LABELS.map((lbl, i) => `${lbl}: ${modeFreq(i, pos).toFixed(1)} Hz`).join(", ");

      const prompt = `You are a senior rotor dynamics engineer. Write a concise 3-sentence plain-text assessment (no markdown, no bullet points) of this rotor configuration:
Disc at ${pos} mm (optimal is ${OPTIMAL.pos} mm, ${dist} mm away).
Mode frequencies: ${modeList}.
Critical speed: ${cs} rpm (Mode 2: ${f2} Hz).
Cover: resonance risk, proximity to optimal, and one actionable recommendation.`;

      const response = await fetch(`${baseUrl}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-haiku-4-5",
          max_tokens: 256,
          messages: [{ role: "user", content: prompt }],
        }),
      });

      if (response.ok) {
        const data = await response.json() as { content?: Array<{ text?: string }> };
        const text = data.content?.map(c => c.text || "").join("") || "";
        if (text) {
          res.json({ analysis: text });
          return;
        }
      }
    } catch {
      // fall through to fallback
    }
  }

  res.json({ analysis: buildFallbackAnalysis(pos) });
});

export default router;
