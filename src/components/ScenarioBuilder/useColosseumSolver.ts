import { useEffect, useState } from 'react';
import type { ColosseumSolvePlan, SolverTile } from '../../scenario/colosseumSimulation';
import { type ColosseumSolveReport, searchColosseum, trySolverMove } from '../../scenario/colosseumSolver';
import type { CustomScenarioConfig } from '../../scenario/customScenario';
import { OSRS_TICK_MS } from '../../types/simulation';

interface SearchResult {
  input: CustomScenarioConfig;
  warband: boolean;
  report: ColosseumSolveReport;
}

export function useColosseumSolver(scenario: CustomScenarioConfig, enabled: boolean) {
  const [horizon, setHorizon] = useState(28);
  const [range, setRange] = useState(10);
  const [warband, setWarband] = useState(true);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState(0);
  const [edits, setEdits] = useState<ColosseumSolvePlan[]>([]);
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [editing, setEditing] = useState(false);

  const report =
    result?.input === scenario &&
    result.warband === warband &&
    result.report.horizonTicks === horizon &&
    result.report.range === range
      ? result.report
      : null;
  const plan = enabled && report ? (edits.at(-1) ?? report.solutions[selection]) : undefined;
  const frame = plan?.frames[tick];

  useEffect(() => {
    setPlaying(false);
    setEditing(false);
    if (!enabled || report) return;
    setTick(0);
    setSelection(0);
    setEdits([]);
    setError('');
    setProgress(0);
    setResult(null);
    const search = searchColosseum(scenario, horizon, warband, range);
    // No asynchronous boundary inside a candidate: a cancelled search always leaves the
    // scene's own arena in place. Yield to input between small groups of simulations.
    let timer: number;
    let lastProgress = 0;
    function runBatch() {
      const end = performance.now() + 12;
      try {
        let step = search.next();
        while (!step.done && performance.now() < end) step = search.next();
        if (step.done) {
          setResult({ input: scenario, warband, report: step.value });
        } else {
          if (performance.now() - lastProgress > 150) {
            setProgress(step.value);
            lastProgress = performance.now();
          }
          timer = window.setTimeout(runBatch, 0);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to simulate this setup.');
      }
    }
    timer = window.setTimeout(runBatch, 0);
    return () => window.clearTimeout(timer);
  }, [enabled, scenario, horizon, warband, report, range]);

  useEffect(() => {
    if (!playing || !plan) return;
    if (tick >= horizon - 1) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setTick(tick + 1), OSRS_TICK_MS);
    return () => window.clearTimeout(id);
  }, [playing, tick, horizon, plan]);

  function seek(next: number) {
    setPlaying(false);
    setTick(Math.max(0, Math.min(next, horizon - 1)));
  }

  function select(index: number) {
    seek(0);
    setEditing(false);
    setSelection(index);
    setEdits([]);
  }

  function tryMove(tile: SolverTile) {
    if (!editing || !plan || !report) return;
    const next = trySolverMove(report, plan, tick, tile);
    if (next === plan) return;
    setEdits((prev) => [...prev.slice(-19), next]);
    setEditing(false);
  }

  return {
    report,
    plan,
    frame,
    progress,
    error,
    horizon,
    setHorizon,
    warband,
    setWarband,
    tick,
    playing,
    editing,
    select,
    range,
    setRange,
    seek,
    tryMove,
    togglePlay() {
      setEditing(false);
      if (tick === horizon - 1) setTick(0);
      setPlaying(!playing);
    },
    toggleEditing() {
      setPlaying(false);
      setEditing(!editing);
    },
    undo() {
      setPlaying(false);
      setEditing(false);
      setEdits((prev) => prev.slice(0, -1));
    },
  };
}
