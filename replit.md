# Rotor Dynamics Predictor

An interactive, FEM-calibrated rotor dynamics simulation tool with multi-mode frequency analysis, live shaft visualization, and AI-powered engineering assessment.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/rotor-dynamics run dev` — run the frontend (port 23609)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React 18 + Vite + Tailwind CSS + Framer Motion + Recharts
- API: Express 5
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/rotor-dynamics/src/lib/rotorPhysics.ts` — all physics calculations (FEM coefficients, optimal position, stability)
- `artifacts/rotor-dynamics/src/components/ShaftCanvas.tsx` — canvas-based shaft + mode shape visualization
- `artifacts/rotor-dynamics/src/components/ModeChart.tsx` — Recharts multi-mode frequency/critical-speed/radar charts
- `artifacts/rotor-dynamics/src/components/AIPanel.tsx` — AI analysis panel with auto-debounce
- `artifacts/rotor-dynamics/src/pages/RotorDynamics.tsx` — main layout page
- `artifacts/api-server/src/routes/analyse.ts` — `/api/analyse` endpoint (Anthropic AI or physics fallback)
- `lib/api-spec/openapi.yaml` — OpenAPI contract (source of truth)

## Architecture decisions

- Physics runs entirely client-side (quadratic FEM model) — no DB needed
- AI analysis is proxied through the API server; falls back to a deterministic physics-based assessment if no API key is available
- Recharts used for charts (already in the monorepo catalog) instead of Chart.js
- Framer Motion used for animated tab transitions and metric updates
- Dark/light mode is CSS-variable driven; toggle persists in session

## Product

- Interactive slider to set disc position (0–500 mm)
- Real-time shaft canvas with mode shape deflection and bearing visualization
- Three chart tabs: Frequency vs Position, Critical Speed, Mode Map (radar)
- Sidebar: Mode 2 frequency, critical speed, stability badge, optimal position, all-modes bar chart
- AI engineering assessment panel (auto-triggers 1.2s after slider stops)

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- The API server must be restarted after route changes (it builds with esbuild)
- Quadratic FEM model produces negative frequencies at extreme positions — this is consistent with the original reference files and is expected behavior
- `BASE_URL` env var is injected by Vite; use `import.meta.env.BASE_URL` for API calls in the frontend

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
