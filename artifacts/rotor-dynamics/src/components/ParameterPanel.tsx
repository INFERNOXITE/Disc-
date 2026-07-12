import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Plus, Trash2, Settings, Edit3, Check, X } from "lucide-react";
import { DISC_COLORS, MATERIALS } from "@/lib/rotorPhysics";
import type { ShaftParams, DiscConfig } from "@/lib/rotorPhysics";
import { discMassKg } from "@/lib/rotorPhysics";
import { optimizeShaft } from "@/lib/shaftOptimization";

interface Props {
  shaft: ShaftParams;
  discs: DiscConfig[];
  onShaftChange: (s: ShaftParams) => void;
  onDiscsChange: (d: DiscConfig[]) => void;
}

function NumInput({
  label, value, unit, min, max, step, onChange,
}: {
  label: string; value: number; unit?: string; min?: number; max?: number; step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[10px] text-muted-foreground font-medium">{label}</span>
      <div className="flex items-center gap-1">
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step ?? 1}
          onChange={e => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v)) onChange(v);
          }}
          className="w-full text-[12px] font-mono bg-muted border border-border rounded-md px-2 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
        />
        {unit && <span className="text-[10px] text-muted-foreground whitespace-nowrap">{unit}</span>}
      </div>
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground border-b border-border pb-1">
        {title}
      </div>
      {children}
    </div>
  );
}

interface DiscRowProps {
  disc: DiscConfig;
  onUpdate: (d: DiscConfig) => void;
  onRemove: () => void;
  canRemove: boolean;
  shaftLengthMm: number;
}

function DiscRow({ disc, onUpdate, onRemove, canRemove, shaftLengthMm }: DiscRowProps) {
  const [expanded, setExpanded] = useState(false);
  const computedMass = discMassKg(disc);

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      {/* Header row */}
      <div className="flex items-center gap-2 px-3 py-2 bg-muted/40">
        <span
          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
          style={{ background: disc.color ?? DISC_COLORS[0] }}
        />
        <span className="text-[11px] font-medium text-foreground flex-1 truncate">{disc.label}</span>
        <span className="text-[10px] text-muted-foreground font-mono tabular-nums">
          {(disc.positionFrac * shaftLengthMm).toFixed(0)} mm
        </span>
        <button
          onClick={() => setExpanded(x => !x)}
          className="w-5 h-5 flex items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <Edit3 size={11} />
        </button>
        {canRemove && (
          <button
            onClick={onRemove}
            className="w-5 h-5 flex items-center justify-center text-destructive/60 hover:text-destructive"
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>

      {/* Expanded editor */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="p-3 grid grid-cols-2 gap-2 border-t border-border bg-card">
              <div className="col-span-2">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-muted-foreground font-medium">
                    Position — {(disc.positionFrac * shaftLengthMm).toFixed(0)} mm
                  </span>
                  <input
                    type="range"
                    min={0.02}
                    max={0.98}
                    step={0.01}
                    value={disc.positionFrac}
                    onChange={e => onUpdate({ ...disc, positionFrac: parseFloat(e.target.value) })}
                    className="w-full"
                    style={{
                      background: `linear-gradient(to right, ${disc.color ?? '#F8A821'} ${disc.positionFrac * 100}%, hsl(var(--muted)) ${disc.positionFrac * 100}%)`,
                    }}
                  />
                </label>
              </div>
              <NumInput
                label="Outer Diameter"
                value={disc.diameterMm}
                unit="mm"
                min={10}
                max={2000}
                step={5}
                onChange={v => onUpdate({ ...disc, diameterMm: v })}
              />
              <NumInput
                label="Thickness"
                value={disc.thicknessMm}
                unit="mm"
                min={1}
                max={500}
                step={1}
                onChange={v => onUpdate({ ...disc, thicknessMm: v })}
              />
              <NumInput
                label="Mass Override (0=auto)"
                value={disc.massKg}
                unit="kg"
                min={0}
                step={0.1}
                onChange={v => onUpdate({ ...disc, massKg: v })}
              />
              <NumInput
                label="Material Density"
                value={disc.materialRho_kgm3}
                unit="kg/m³"
                min={100}
                step={10}
                onChange={v => onUpdate({ ...disc, materialRho_kgm3: v })}
              />
              <div className="col-span-2 text-[10px] text-muted-foreground font-mono">
                Computed mass: {computedMass.toFixed(2)} kg
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ParameterPanel({ shaft, discs, onShaftChange, onDiscsChange }: Props) {
  const [open, setOpen] = useState(true);
  const [matIdx, setMatIdx] = useState(0);

  const setShaft = (patch: Partial<ShaftParams>) => onShaftChange({ ...shaft, ...patch });
  const applyOptimalPositions = (nextDiscs: DiscConfig[]) => {
    const optimum = optimizeShaft(shaft, nextDiscs);
    onDiscsChange(nextDiscs.map((disc, i) => ({
      ...disc,
      positionFrac: optimum.positions[i] ?? disc.positionFrac,
    })));
  };

  const addDisc = () => {
    const newIdx = discs.length;
    const newDisc: DiscConfig = {
      id: `d${Date.now()}`,
      label: `Disc ${newIdx + 1}`,
      positionFrac: Math.min(0.3 + newIdx * 0.2, 0.85),
      diameterMm: 200,
      thicknessMm: 40,
      massKg: 0,
      materialRho_kgm3: 7850,
      color: DISC_COLORS[newIdx % DISC_COLORS.length],
    };
    const nextDiscs = [...discs, newDisc];
    // A new disc changes the dynamic system. Re-run the multi-disc FEM search
    // and place every disc at the best position for this new arrangement.
    applyOptimalPositions(nextDiscs);
  };

  const removeDisc = (id: string) => {
    applyOptimalPositions(discs.filter(d => d.id !== id));
  };

  const updateDisc = (id: string, updated: DiscConfig) => {
    onDiscsChange(discs.map(d => (d.id === id ? updated : d)));
  };

  const handleMaterial = (idx: number) => {
    setMatIdx(idx);
    const mat = MATERIALS[idx];
    if (mat.label !== 'Custom') {
      setShaft({ E_GPa: mat.E_GPa, rho_kgm3: mat.rho_kgm3 });
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
      {/* Panel header */}
      <button
        onClick={() => setOpen(x => !x)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Settings size={13} className="text-primary" />
          <span className="text-[12px] font-semibold text-foreground">Shaft & Disc Parameters</span>
        </div>
        <motion.div animate={{ rotate: open ? 0 : -90 }} transition={{ duration: 0.15 }}>
          <ChevronDown size={14} className="text-muted-foreground" />
        </motion.div>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 flex flex-col gap-4 border-t border-border">

              {/* ── Shaft ─────────────────────────────────── */}
              <Section title="Shaft Properties">
                {/* Material preset */}
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-muted-foreground font-medium">Material</span>
                  <select
                    value={matIdx}
                    onChange={e => handleMaterial(Number(e.target.value))}
                    className="text-[12px] bg-muted border border-border rounded-md px-2 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
                  >
                    {MATERIALS.map((m, i) => (
                      <option key={m.label} value={i}>{m.label}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <NumInput
                    label="Length"
                    value={shaft.lengthMm}
                    unit="mm"
                    min={50}
                    max={10000}
                    step={10}
                    onChange={v => setShaft({ lengthMm: v })}
                  />
                  <NumInput
                    label="Diameter"
                    value={shaft.diameterMm}
                    unit="mm"
                    min={5}
                    max={1000}
                    step={1}
                    onChange={v => setShaft({ diameterMm: v })}
                  />
                  <NumInput
                    label="Young's Modulus"
                    value={shaft.E_GPa}
                    unit="GPa"
                    min={1}
                    max={500}
                    step={1}
                    onChange={v => setShaft({ E_GPa: v })}
                  />
                  <NumInput
                    label="Density"
                    value={shaft.rho_kgm3}
                    unit="kg/m³"
                    min={100}
                    step={10}
                    onChange={v => setShaft({ rho_kgm3: v })}
                  />
                  <div className="col-span-2">
                    <NumInput
                      label={`FEM Elements — ${shaft.nElements + 1} nodes`}
                      value={shaft.nElements}
                      min={2}
                      max={30}
                      step={1}
                      onChange={v => setShaft({ nElements: Math.max(2, Math.round(v)) })}
                    />
                  </div>
                </div>
              </Section>

              {/* ── Discs ─────────────────────────────────── */}
              <Section title="Disc Configuration">
                <div className="flex flex-col gap-2">
                  {discs.map(disc => (
                    <DiscRow
                      key={disc.id}
                      disc={disc}
                      onUpdate={updated => updateDisc(disc.id, updated)}
                      onRemove={() => removeDisc(disc.id)}
                      canRemove={discs.length > 1}
                      shaftLengthMm={shaft.lengthMm}
                    />
                  ))}
                </div>

                <button
                  onClick={addDisc}
                  disabled={discs.length >= 10}
                  className="flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-lg text-[11px] font-medium border border-dashed transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    borderColor: "rgba(248,168,33,0.35)",
                    color: "#d97706",
                  }}
                >
                  <Plus size={12} />
                  Add Disc & Optimize Positions
                </button>
              </Section>

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
