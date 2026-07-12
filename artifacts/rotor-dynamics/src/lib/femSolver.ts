// ─────────────────────────────────────────────────────────────────────────────
// femSolver.ts — Euler-Bernoulli beam FEM for lateral rotor vibration
//
// DOF ordering per node:  [w_i (lateral), θ_i (rotation)]
// Global DOF for node i:  [2i, 2i+1]
// Boundary conditions:    pinned-pinned (w = 0 at both bearing nodes)
// Eigenvalue problem:     K · φ = ω² · M · φ
// Solver:                 Cholesky transform + Jacobi iteration
// ─────────────────────────────────────────────────────────────────────────────

// ── Public types ──────────────────────────────────────────────────────────────

export interface ShaftParams {
  lengthMm: number;        // shaft length [mm]
  diameterMm: number;      // shaft diameter (uniform circular) [mm]
  E_GPa: number;           // Young's modulus [GPa]
  rho_kgm3: number;        // material density [kg/m³]
  nElements: number;       // number of beam elements (min 2)
}

export interface DiscConfig {
  id: string;
  label: string;
  positionFrac: number;        // 0–1, fraction along shaft
  diameterMm: number;          // outer diameter [mm]
  thicknessMm: number;         // axial thickness [mm]
  massKg: number;              // 0 = auto-compute from geometry
  materialRho_kgm3: number;    // disc material density (for auto mass)
  color?: string;              // optional display colour
}

export interface SweepPoint {
  positionMm: number;
  frequencies: number[];      // natural frequencies [Hz]
  critSpeeds: number[];       // critical speeds [rpm]
}

export interface FemResult {
  naturalFrequenciesHz: number[];
  modeShapes: number[][];     // normalised nodal lateral displacements
  criticalSpeedsRpm: number[];
  sweep: SweepPoint[];        // disc-0 position sweep, others held fixed
  optimalPositionMm: number;  // disc-0 position that maximises first crit speed
  optimalCritRpm: number;
}

// ── Matrix helpers ────────────────────────────────────────────────────────────

function zeroMat(n: number): number[][] {
  return Array.from({ length: n }, () => new Array(n).fill(0));
}

function identityMat(n: number): number[][] {
  const I = zeroMat(n);
  for (let i = 0; i < n; i++) I[i][i] = 1;
  return I;
}

// Cholesky decomposition  A = L · Lᵀ  (lower triangular L)
function cholesky(A: number[][]): number[][] {
  const n = A.length;
  const L = zeroMat(n);
  for (let j = 0; j < n; j++) {
    let d = A[j][j];
    for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    L[j][j] = d > 1e-30 ? Math.sqrt(d) : 1e-15;
    for (let i = j + 1; i < n; i++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      L[i][j] = s / L[j][j];
    }
  }
  return L;
}

// Solve  L · x = b  (forward substitution)
function forwardSub(L: number[][], b: number[]): number[] {
  const n = b.length;
  const x = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    x[i] = b[i];
    for (let j = 0; j < i; j++) x[i] -= L[i][j] * x[j];
    x[i] /= L[i][i];
  }
  return x;
}

// Solve  Lᵀ · x = b  (backward substitution)
function backwardSub(L: number[][], b: number[]): number[] {
  const n = b.length;
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = b[i];
    for (let j = i + 1; j < n; j++) x[i] -= L[j][i] * x[j]; // Lᵀ[i][j] = L[j][i]
    x[i] /= L[i][i];
  }
  return x;
}

// Jacobi eigenvalue algorithm for real symmetric matrix A
// Returns eigenvalues sorted ascending + corresponding eigenvectors (columns of V)
function jacobiEigen(A_in: number[][]): { values: number[]; vectors: number[][] } {
  const n = A_in.length;
  const A = A_in.map(row => [...row]);
  const V = identityMat(n);

  for (let sweep = 0; sweep < 80; sweep++) {
    let maxOff = 0;
    for (let i = 0; i < n - 1; i++)
      for (let j = i + 1; j < n; j++)
        if (Math.abs(A[i][j]) > maxOff) maxOff = Math.abs(A[i][j]);
    if (maxOff < 1e-14) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-15) continue;
        const tau = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = tau >= 0
          ? 1 / (tau + Math.sqrt(1 + tau * tau))
          : 1 / (tau - Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        const App = A[p][p], Aqq = A[q][q], Apq = A[p][q];
        A[p][p] = App - t * Apq;
        A[q][q] = Aqq + t * Apq;
        A[p][q] = A[q][p] = 0;

        for (let r = 0; r < n; r++) {
          if (r !== p && r !== q) {
            const Apr = A[p][r], Aqr = A[q][r];
            A[p][r] = A[r][p] = c * Apr - s * Aqr;
            A[q][r] = A[r][q] = s * Apr + c * Aqr;
          }
          const Vrp = V[r][p], Vrq = V[r][q];
          V[r][p] = c * Vrp - s * Vrq;
          V[r][q] = s * Vrp + c * Vrq;
        }
      }
    }
  }

  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[a][a] - A[b][b]);
  return {
    values: idx.map(i => A[i][i]),
    vectors: idx.map(i => V.map(row => row[i])),
  };
}

// ── Beam element matrices ─────────────────────────────────────────────────────

// Euler-Bernoulli lateral stiffness matrix (4×4, DOFs: [w_i, θ_i, w_j, θ_j])
function elemStiffness(EI: number, le: number): number[][] {
  const f = EI / (le * le * le);
  const l = le;
  return [
    [ 12*f,      6*l*f,  -12*f,      6*l*f ],
    [  6*l*f,  4*l*l*f,   -6*l*f,  2*l*l*f ],
    [-12*f,     -6*l*f,   12*f,     -6*l*f ],
    [  6*l*f,  2*l*l*f,   -6*l*f,  4*l*l*f ],
  ];
}

// Consistent mass matrix (4×4)
function elemMass(rhoA: number, le: number): number[][] {
  const f = rhoA * le / 420;
  const l = le;
  return [
    [ 156*f,    22*l*f,    54*f,   -13*l*f ],
    [  22*l*f,  4*l*l*f,  13*l*f,  -3*l*l*f ],
    [  54*f,    13*l*f,  156*f,   -22*l*f ],
    [ -13*l*f, -3*l*l*f, -22*l*f,  4*l*l*f ],
  ];
}

// ── Disc helpers ──────────────────────────────────────────────────────────────

export function discMassKg(disc: DiscConfig): number {
  if (disc.massKg > 0) return disc.massKg;
  const r = disc.diameterMm / 2000; // m
  const t = disc.thicknessMm / 1000; // m
  return disc.materialRho_kgm3 * Math.PI * r * r * t;
}

function discDiametralInertia(disc: DiscConfig): number {
  const md = discMassKg(disc);
  const r = disc.diameterMm / 2000; // m
  return (md * r * r) / 4; // thin disc diametral MOI = mr²/4
}

// ── Assembly ──────────────────────────────────────────────────────────────────

interface ReducedSystem {
  K: number[][];
  M: number[][];
  freeDofs: number[];
  nNodes: number;
}

function assembleSystem(shaft: ShaftParams, discs: DiscConfig[]): ReducedSystem {
  const N = Math.max(2, Math.round(shaft.nElements));
  const nNodes = N + 1;
  const nDof = 2 * nNodes;

  // SI conversion
  const L  = shaft.lengthMm / 1000;          // m
  const d  = shaft.diameterMm / 1000;         // m
  const E  = shaft.E_GPa * 1e9;               // Pa
  const rho = shaft.rho_kgm3;                 // kg/m³
  const le = L / N;                            // element length

  const Ix  = (Math.PI * d * d * d * d) / 64; // 2nd moment of area [m⁴]
  const A   = (Math.PI * d * d) / 4;           // cross-section area [m²]
  const EI  = E * Ix;
  const rhoA = rho * A;

  const Kg = zeroMat(nDof);
  const Mg = zeroMat(nDof);

  // Pre-compute element matrices (uniform shaft → same for every element)
  const ks = elemStiffness(EI, le);
  const ms = elemMass(rhoA, le);

  for (let e = 0; e < N; e++) {
    const dofs = [2*e, 2*e+1, 2*(e+1), 2*(e+1)+1];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        Kg[dofs[i]][dofs[j]] += ks[i][j];
        Mg[dofs[i]][dofs[j]] += ms[i][j];
      }
  }

  // Add disc contributions at nearest nodes
  for (const disc of discs) {
    const frac = Math.max(0, Math.min(1, disc.positionFrac));
    // Clamp away from bearing nodes (avoid zero-displacement nodes)
    const nodeRaw = frac * N;
    const node = Math.min(Math.max(Math.round(nodeRaw), 1), N - 1);
    const wDof = 2 * node;
    const tDof = 2 * node + 1;
    Mg[wDof][wDof] += discMassKg(disc);
    Mg[tDof][tDof] += discDiametralInertia(disc);
  }

  // Pinned-pinned BCs: remove w at node 0 (DOF 0) and w at node N (DOF 2N)
  const removed = new Set([0, 2 * N]);
  const freeDofs = Array.from({ length: nDof }, (_, i) => i).filter(i => !removed.has(i));
  const n = freeDofs.length;

  const K = zeroMat(n);
  const M = zeroMat(n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      K[i][j] = Kg[freeDofs[i]][freeDofs[j]];
      M[i][j] = Mg[freeDofs[i]][freeDofs[j]];
    }

  return { K, M, freeDofs, nNodes };
}

// ── Eigenvalue solver ─────────────────────────────────────────────────────────

const N_MODES_MAX = 5;

function solveSystem(K: number[][], M: number[][]): { freqsHz: number[]; shapes: number[][] } {
  const n = K.length;
  if (n < 2) return { freqsHz: [], shapes: [] };

  // Transform K·v = λ·M·v  →  B·u = λ·u  where B = L⁻¹·K·L⁻ᵀ, M = L·Lᵀ
  const L = cholesky(M);

  const B = zeroMat(n);
  for (let j = 0; j < n; j++) {
    // g = L⁻ᵀ · eⱼ
    const ej = new Array(n).fill(0); ej[j] = 1;
    const g = backwardSub(L, ej);
    // h = K · g
    const h = new Array(n).fill(0);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < n; k++) h[i] += K[i][k] * g[k];
    // b = L⁻¹ · h  → solve L·b = h
    const b = forwardSub(L, h);
    for (let i = 0; i < n; i++) B[i][j] = b[i];
  }

  // Symmetrize (absorb round-off)
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      B[i][j] = B[j][i] = (B[i][j] + B[j][i]) / 2;

  const { values, vectors } = jacobiEigen(B);

  const freqsHz: number[] = [];
  const shapes: number[][] = [];
  const nModes = Math.min(N_MODES_MAX, n);

  for (let m = 0; m < values.length && freqsHz.length < nModes; m++) {
    if (values[m] <= 0) continue;
    freqsHz.push(Math.sqrt(values[m]) / (2 * Math.PI));
    // Back-transform: v = L⁻ᵀ · u
    shapes.push(backwardSub(L, vectors[m]));
  }

  return { freqsHz, shapes };
}

// ── Fast FEM evaluation (no sweep) — used by the optimizer ───────────────────

export interface FastFemResult {
  naturalFrequenciesHz: number[];
  criticalSpeedsRpm: number[];
  modeShapes: number[][];
}

export function computeFemFast(shaft: ShaftParams, discs: DiscConfig[]): FastFemResult {
  const N = Math.max(2, Math.round(shaft.nElements));
  const nNodes = N + 1;
  const { K, M, freeDofs } = assembleSystem(shaft, discs);
  const { freqsHz, shapes } = solveSystem(K, M);

  const modeShapes: number[][] = shapes.map(shape => {
    const nodal = new Array(nNodes).fill(0);
    freeDofs.forEach((dof, idx) => {
      if (dof % 2 === 0) nodal[dof / 2] = shape[idx];
    });
    const maxAbs = Math.max(...nodal.map(Math.abs), 1e-12);
    return nodal.map(v => v / maxAbs);
  });

  return {
    naturalFrequenciesHz: freqsHz,
    criticalSpeedsRpm: freqsHz.map(f => f * 60),
    modeShapes,
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

export function computeFemResult(shaft: ShaftParams, discs: DiscConfig[]): FemResult {
  const L_mm = shaft.lengthMm;
  const N = Math.max(2, Math.round(shaft.nElements));

  // ── Current configuration ─────────────────────────────────────────────────
  const { K, M, freeDofs, nNodes } = assembleSystem(shaft, discs);
  const { freqsHz, shapes } = solveSystem(K, M);

  // Map reduced eigenvectors → nodal lateral displacement arrays (length = nNodes)
  const modeShapes: number[][] = shapes.map(shape => {
    const nodal = new Array(nNodes).fill(0);
    freeDofs.forEach((dof, idx) => {
      if (dof % 2 === 0) nodal[dof / 2] = shape[idx]; // lateral DOF
    });
    const maxAbs = Math.max(...nodal.map(Math.abs), 1e-12);
    return nodal.map(v => v / maxAbs);
  });

  // ── Disc-0 position sweep ─────────────────────────────────────────────────
  const N_SWEEP = 41;
  const sweep: SweepPoint[] = [];

  for (let i = 0; i <= N_SWEEP; i++) {
    const posMm = (i / N_SWEEP) * L_mm;
    const sweepDiscs = discs.length === 0
      ? discs
      : discs.map((d, di) =>
          di === 0 ? { ...d, positionFrac: posMm / L_mm } : d
        );
    const sys = assembleSystem(shaft, sweepDiscs);
    const { freqsHz: fq } = solveSystem(sys.K, sys.M);
    sweep.push({
      positionMm: posMm,
      frequencies: fq,
      critSpeeds: fq.map(f => f * 60),
    });
  }

  // ── Optimal position ──────────────────────────────────────────────────────
  // Score = Mode1_CS × sin²(πx/L).
  // sin²(πx/L) is the Mode-1 modal-shape squared: 0 at bearings, 1 at centre.
  // Multiplying by CS penalises bearing-adjacent positions (where disc barely
  // participates in Mode 1) and rewards the mid-shaft region where the disc is
  // structurally balanced — giving the optimal near the shaft centre.
  // Start from the first evaluated candidate, never from a presumed centre
  // position.  The loop below selects the best evaluated location.
  let optPos = sweep[0]?.positionMm ?? 0, optScore = -Infinity, optCrit = 0;
  for (const pt of sweep) {
    const frac   = pt.positionMm / L_mm;
    const weight = Math.sin(Math.PI * frac) ** 2;
    const score  = (pt.critSpeeds[0] ?? 0) * weight;
    if (score > optScore) {
      optScore = score;
      optPos   = pt.positionMm;
      optCrit  = pt.critSpeeds[0] ?? 0;
    }
  }

  return {
    naturalFrequenciesHz: freqsHz,
    modeShapes,
    criticalSpeedsRpm: freqsHz.map(f => f * 60),
    sweep,
    optimalPositionMm: optPos,
    optimalCritRpm: optCrit,
  };
}

// ── Element node positions ────────────────────────────────────────────────────
// Returns x-coordinates (mm) of FEM nodes along the shaft
export function nodePositionsMm(shaft: ShaftParams): number[] {
  const N = Math.max(2, Math.round(shaft.nElements));
  return Array.from({ length: N + 1 }, (_, i) => (i / N) * shaft.lengthMm);
}
