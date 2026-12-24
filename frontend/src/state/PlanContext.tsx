import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { scoreProposal, type ScoreResult } from '../services/climateApi';
import type { AssessmentInputs, FieldErrors, RunStatus } from '../types';
import { LIMITS } from '../config';

interface PlanContextValue {
  inputs: AssessmentInputs;
  setInput: <K extends keyof AssessmentInputs>(key: K, value: AssessmentInputs[K]) => void;
  setInputs: (partial: AssessmentInputs) => void;
  resetInputs: () => void;
  errors: FieldErrors;
  status: RunStatus;
  errorMessage: string | null;
  result: ScoreResult | null;
  stale: boolean;
  submit: () => Promise<boolean>;
  dismissError: () => void;
}

const Ctx = createContext<PlanContextValue | null>(null);

const DEFAULT_INPUTS: AssessmentInputs = {
  planName: 'Hadapsar greening plan',
  wardNo: 2,
  builtUpAreaSqm: 2000,
  plotAreaSqm: 4000,
  builtUpPct: 50,
  pavedPct: 20,
  canopyPct: 10,
  storeys: null,
  materials: [
    { materialId: 'cement_opc', quantityKg: 180_000 },
    { materialId: 'steel_reinforcement', quantityKg: 95_000 },
    { materialId: 'brick_clay', quantityKg: 210_000 },
    { materialId: 'river_sand', quantityKg: 140_000 },
    { materialId: 'concrete_ready_mix', quantityKg: 600_000 },
  ],
  goal: 'balanced',
  projectType: 'residential',
};

const MIN_AREA_SQM = LIMITS.minAreaSqm;
const MAX_AREA_SQM = LIMITS.maxAreaSqm;
const MAX_STOREYS = LIMITS.maxStoreys;
const MAX_QUANTITY_KG = LIMITS.maxQuantityKg;

const validate = (inputs: AssessmentInputs): FieldErrors => {
  const errors: FieldErrors = {};
  if (!inputs.planName.trim()) errors.planName = 'Give the plan a name.';
  if (!Number.isFinite(inputs.wardNo) || inputs.wardNo < 1 || inputs.wardNo > 41)
    errors.wardNo = 'Ward must be between 1 and 41.';
  const area = (v: number, label: string) => {
    if (!Number.isFinite(v)) return `${label} is required.`;
    if (v < MIN_AREA_SQM) return `${label} must be at least ${MIN_AREA_SQM} m².`;
    if (v > MAX_AREA_SQM) return `${label} cannot exceed ${MAX_AREA_SQM.toLocaleString('en-IN')} m².`;
    return undefined;
  };
  errors.builtUpAreaSqm = area(inputs.builtUpAreaSqm, 'Built-up area');
  errors.plotAreaSqm = area(inputs.plotAreaSqm, 'Plot area');
  if (!errors.builtUpAreaSqm && !errors.plotAreaSqm && inputs.builtUpAreaSqm > inputs.plotAreaSqm)
    errors.builtUpAreaSqm = 'Built-up area cannot exceed plot area.';

  if (inputs.storeys != null) {
    const s = inputs.storeys;
    if (!Number.isInteger(s)) errors.storeys = 'Storeys must be a whole number.';
    else if (s < 1 || s > MAX_STOREYS) errors.storeys = `Storeys must be between 1 and ${MAX_STOREYS}.`;
  }

  if (inputs.materials.length === 0) {
    errors.materials = 'Add at least one material line. The carbon score needs a bill of quantities.';
  } else if (
    inputs.materials.some(
      (m) => !m.materialId.trim() || !Number.isFinite(m.quantityKg) || m.quantityKg <= 0 || m.quantityKg > MAX_QUANTITY_KG,
    )
  ) {
    errors.materials = `Every material line needs a name and a quantity between 0 and ${MAX_QUANTITY_KG.toLocaleString('en-IN')} kg.`;
  }

  const pct = (v: number | null | undefined, label: string) =>
    v != null && (!Number.isFinite(v) || v < 0 || v > 100) ? `${label} must be between 0 and 100.` : undefined;
  errors.builtUpPct = pct(inputs.builtUpPct, 'Built-up');
  errors.pavedPct = pct(inputs.pavedPct, 'Paved');
  errors.canopyPct = pct(inputs.canopyPct, 'Canopy');
  const landCover = (inputs.builtUpPct ?? 0) + (inputs.pavedPct ?? 0) + (inputs.canopyPct ?? 0);
  if (!errors.builtUpPct && !errors.pavedPct && !errors.canopyPct && landCover > 100)
    errors.builtUpPct = `Built-up, paved and canopy together are ${landCover}% and cannot exceed 100%.`;
  return errors;
};

/** Session storage survives refresh and back/forward in the same tab. It does not carry over to a new tab. */
const PLAN_STORAGE_KEY = 'dishadharti.plan.v1';

interface SavedPlan {
  inputs: AssessmentInputs;
  result: ScoreResult | null;
  scoredInputs: AssessmentInputs | null;
}

function loadSavedPlan(): SavedPlan | null {
  try {
    const raw = window.sessionStorage.getItem(PLAN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPlan;
    return parsed && typeof parsed.inputs === 'object' ? parsed : null;
  } catch {
    return null; // unreadable or storage blocked: start fresh rather than fail
  }
}

export function PlanProvider({ children }: { children: ReactNode }) {
  // Read once on mount; later renders use state.
  const [saved] = useState<SavedPlan | null>(() => loadSavedPlan());
  const [inputs, setInputsState] = useState<AssessmentInputs>(saved?.inputs ?? DEFAULT_INPUTS);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState<RunStatus>(saved?.result ? 'success' : 'idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ScoreResult | null>(saved?.result ?? null);
  // The inputs that were sent for the current result.
  const [scoredInputs, setScoredInputs] = useState<AssessmentInputs | null>(saved?.scoredInputs ?? null);
  const runId = useRef(0);

  useEffect(() => {
    try {
      const plan: SavedPlan = { inputs, result, scoredInputs };
      window.sessionStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(plan));
    } catch {
      // Storage full or blocked: the plan still works in memory.
    }
  }, [inputs, result, scoredInputs]);

  const errors = useMemo(() => (attempted ? validate(inputs) : {}), [attempted, inputs]);

  const setInput = useCallback<PlanContextValue['setInput']>((key, value) => {
    setInputsState((prev) => ({ ...prev, [key]: value }));
  }, []);

  const setInputs = useCallback((partial: AssessmentInputs) => {
    setInputsState((prev) => ({ ...prev, ...partial }));
  }, []);

  const resetInputs = useCallback(() => {
    setInputsState(DEFAULT_INPUTS);
    setAttempted(false);
    setStatus('idle'); // otherwise 'Scored. Results are below.' stayed on screen with no result
    setErrorMessage(null);
    setResult(null);
    setScoredInputs(null);
  }, []);

  const submit = useCallback(async (): Promise<boolean> => {
    setAttempted(true);
    const found = validate(inputs);
    if (Object.keys(found).length > 0) {
      setErrorMessage(null);
      const first = Object.keys(found)[0];
      requestAnimationFrame(() => document.getElementById(`f-${first}`)?.focus({ preventScroll: true }));
      return false;
    }
    const id = ++runId.current;
    setStatus('loading');
    setErrorMessage(null);

    const cleanMaterials = inputs.materials
      .filter((m) => m.materialId.trim() && Number.isFinite(m.quantityKg) && m.quantityKg > 0)
      .map((m) => ({ materialId: m.materialId.trim(), quantityKg: Math.round(m.quantityKg) }));

    const payload = {
      ward: inputs.wardNo,
      builtUpAreaSqm: inputs.builtUpAreaSqm,
      plotAreaSqm: inputs.plotAreaSqm,
      materials: cleanMaterials.map((m) => ({ name: m.materialId, quantityKg: m.quantityKg })),
      storeys: inputs.storeys ?? undefined,
      projectType: inputs.projectType,
      impervious: inputs.builtUpPct ?? undefined,
      vegetation: inputs.canopyPct ?? undefined,
      water: 0,
      slope: undefined,
    };

    try {
      const res = await scoreProposal(payload);
      if (id !== runId.current) return false;
      setResult(res);
      setScoredInputs(inputs);
      setStatus('success');
      return true;
    } catch (err) {
      if (id !== runId.current) return false;
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'The climate backend could not score the proposal. Please try again.');
      return false;
    }
  }, [inputs]);

  const dismissError = useCallback(() => {
    setErrorMessage(null);
    setStatus(result ? 'success' : 'idle');
  }, [result]);

  const stale = useMemo(
    () => (result && scoredInputs ? JSON.stringify(inputs) !== JSON.stringify(scoredInputs) : false),
    [inputs, result, scoredInputs],
  );

  const value = useMemo<PlanContextValue>(
    () => ({ inputs, setInput, setInputs, resetInputs, errors, status, errorMessage, result, stale, submit, dismissError }),
    [inputs, setInput, setInputs, resetInputs, errors, status, errorMessage, result, stale, submit, dismissError],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlan(): PlanContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlan must be used inside PlanProvider');
  return v;
}
