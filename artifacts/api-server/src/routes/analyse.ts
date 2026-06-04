import { Router, type IRouter } from "express";

const router: IRouter = Router();

function buildFallback(body: {
  pos: number;
  shaftLengthMm?: number;
  discCount?: number;
  freqsHz?: number[];
  critSpeedsRpm?: number[];
  optimalPositionMm?: number;
  optimalCritRpm?: number;
}): string {
  const {
    pos,
    shaftLengthMm = 500,
    discCount = 1,
    freqsHz = [],
    critSpeedsRpm = [],
    optimalPositionMm = 0,
    optimalCritRpm = 0,
  } = body;

  const f1 = freqsHz[0] ?? 0;
  const cs = critSpeedsRpm[0] ?? 0;
  const dist = Math.abs(pos - optimalPositionMm);
  const delta = Math.round(cs - optimalCritRpm);
  const deltaStr = delta >= 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString();
  const modeList = freqsHz.map((f, i) => `Mode ${i + 1}: ${f.toFixed(1)} Hz`).join(", ");

  let stability: string;
  let note: string;
  if (cs > 4500) { stability = "Excellent"; note = "well above resonance zone"; }
  else if (cs > 3500) { stability = "Good"; note = "safe operating margin maintained"; }
  else if (cs > 2500) { stability = "Moderate"; note = "vibration monitoring recommended"; }
  else { stability = "Low"; note = "resonance risk — repositioning required"; }

  const discDesc = discCount === 1 ? `disc at ${pos.toFixed(0)} mm` : `${discCount} discs (primary at ${pos.toFixed(0)} mm)`;

  if (dist < 5) {
    return `Configuration with ${discDesc} on a ${shaftLengthMm} mm shaft is at the globally optimal position, achieving Mode 1 critical speed of ${Math.round(cs).toLocaleString()} rpm (${f1.toFixed(2)} Hz). Mode distribution: ${modeList}. ${stability} stability: ${note}. No repositioning required.`;
  }
  return `With ${discDesc} on a ${shaftLengthMm} mm shaft, Mode 1 critical speed is ${Math.round(cs).toLocaleString()} rpm (${f1.toFixed(2)} Hz), ${deltaStr} rpm from the ${optimalPositionMm.toFixed(0)} mm optimum. ${modeList}. ${stability} stability — ${note}. ${dist > 40 ? `Repositioning toward ${optimalPositionMm.toFixed(0)} mm is recommended.` : `Minor adjustment toward ${optimalPositionMm.toFixed(0)} mm recovers the remaining margin.`}`;
}

router.post("/analyse", async (req, res) => {
  const body = req.body as {
    pos: number;
    shaftLengthMm?: number;
    shaftDiameterMm?: number;
    discCount?: number;
    freqsHz?: number[];
    critSpeedsRpm?: number[];
    optimalPositionMm?: number;
    optimalCritRpm?: number;
  };

  const { pos } = body;
  if (typeof pos !== "number") {
    res.status(400).json({ error: "pos must be a number" });
    return;
  }

  const baseUrl = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL;
  const apiKey  = process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;

  if (baseUrl && apiKey) {
    try {
      const f1       = body.freqsHz?.[0]?.toFixed(2) ?? "—";
      const cs       = Math.round(body.critSpeedsRpm?.[0] ?? 0);
      const optMm    = body.optimalPositionMm?.toFixed(0) ?? "—";
      const dist     = Math.abs(pos - (body.optimalPositionMm ?? 0)).toFixed(0);
      const modeList = (body.freqsHz ?? []).map((f, i) => `Mode ${i + 1}: ${f.toFixed(1)} Hz`).join(", ");
      const shaftDesc = `${body.shaftLengthMm ?? 500} mm shaft, ⌀${body.shaftDiameterMm ?? 40} mm`;
      const discDesc  = body.discCount === 1 ? `disc at ${pos.toFixed(0)} mm` : `${body.discCount ?? 1} discs (primary at ${pos.toFixed(0)} mm)`;

      const prompt = `You are a senior rotor dynamics engineer. Write a concise 3-sentence plain-text assessment (no markdown, no bullet points) of this rotor configuration:
Shaft: ${shaftDesc}. Disc: ${discDesc}. Optimal position for disc 1: ${optMm} mm (${dist} mm away).
Mode frequencies: ${modeList || "not computed"}.
Mode 1 critical speed: ${cs.toLocaleString()} rpm (${f1} Hz).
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
          max_tokens: 280,
          messages: [{ role: "user", content: prompt }],
        }),
      });

      if (response.ok) {
        const data = await response.json() as { content?: Array<{ text?: string }> };
        const text = data.content?.map(c => c.text ?? "").join("") ?? "";
        if (text.trim()) {
          res.json({ analysis: text });
          return;
        }
      }
    } catch {
      // fall through to fallback
    }
  }

  res.json({ analysis: buildFallback(body) });
});

export default router;
