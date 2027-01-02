import { useEffect, useState } from 'react';
import type { ObjTypeLoader } from '../../rs/config/objtype/ObjTypeLoader';
import type { ColosseumSolvePlan, SolverTile } from '../../scenario/colosseumSimulation';
import {
  type ColosseumSolveReport,
  searchColosseum,
  searchColosseumRoom,
  trySolverMove,
} from '../../scenario/colosseumSolver';
import {
  buildColosseumSolverKey,
  getMemoryCachedSolveReport,
  hydrateCachedColosseumReport,
  lookupPersistedColosseumSolve,
  persistColosseumSolve,
  setMemoryCachedSolveReport,
} from '../../scenario/colosseumSolverCache';
import type { CustomScenarioConfig } from '../../scenario/customScenario';
import { OSRS_TICK_MS } from '../../types/simulation';

interface SearchResult {
  key: string;
  input: CustomScenarioConfig;
  loader?: ObjTypeLoader | null;
  warband: boolean;
  report: ColosseumSolveReport;
}

export type SolverPick = 'best' | 'easy' | 'relaxed' | 'route';

// T+0 is the result of the first turn. The previous position is replay frame 0.
const BEFORE_FIRST_TURN = -1;

export function useColosseumSolver(scenario: CustomScenarioConfig, enabled: boolean, loader?: ObjTypeLoader | null) {
  const [length, setHorizon] = useState(0);
  const horizon = length || (loader ? 0 : 28);
  const fullWave = horizon === 0;
  const [drillRange, setRange] = useState(10);
  const range = fullWave ? 10 : drillRange;
  const [drillWarband, setWarband] = useState(true);
  const warband = fullWave || drillWarband;
  const [result, setResult] = useState<SearchResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState(0);
  const [picked, setPicked] = useState<SolverPick>('best');
  const [edits, setEdits] = useState<ColosseumSolvePlan[]>([]);
  const [tick, setTick] = useState(BEFORE_FIRST_TURN);
  const [playing, setPlaying] = useState(false);
  const [editing, setEditing] = useState(false);

  const cacheKey = buildColosseumSolverKey(scenario, horizon, warband, range);
  const report =
    result?.key === cacheKey &&
    result.warband === warband &&
    result.loader === loader &&
    (result.report.fullWave ? fullWave : result.report.horizonTicks === horizon) &&
    result.report.range === range
      ? result.report
      : null;
  const plan = enabled && report ? (edits.at(-1) ?? report.solutions[selection]) : undefined;
  const frame = tick === BEFORE_FIRST_TURN ? plan?.start : plan?.frames[tick];
  const moveTick = Math.max(0, tick);
  const duration = plan?.frames.length ?? horizon;

  useEffect(() => {
    setPlaying(false);
    setEditing(false);
    if (!enabled || report) return;
    setTick(BEFORE_FIRST_TURN);
    setSelection(0);
    setPicked('best');
    setEdits([]);
    setError('');
    setProgress(0);

    const memoryHit = getMemoryCachedSolveReport(cacheKey);
    if (memoryHit) {
      setResult({ key: cacheKey, input: scenario, loader, warband, report: memoryHit });
      return;
    }

    setResult(null);
    let cancelled = false;
    let timer = 0;

    const createLiveSearch = () =>
      fullWave && loader
        ? searchColosseumRoom(scenario, loader, warband, range)
        : searchColosseum(scenario, horizon, warband, range);

    function startGenerator(search: Generator<number, ColosseumSolveReport>, fromCache: boolean) {
      let lastProgress = 0;
      function runBatch() {
        if (cancelled) return;
        const end = performance.now() + 12;
        try {
          let step = search.next();
          while (!step.done && performance.now() < end) step = search.next();
          if (step.done) {
            if (cancelled) return;
            setMemoryCachedSolveReport(cacheKey, step.value);
            if (!fromCache) void persistColosseumSolve(cacheKey, step.value);
            setResult({ key: cacheKey, input: scenario, loader, warband, report: step.value });
          } else {
            if (performance.now() - lastProgress > 150) {
              setProgress(step.value);
              lastProgress = performance.now();
            }
            timer = window.setTimeout(runBatch, 0);
          }
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to simulate this setup.');
        }
      }
      timer = window.setTimeout(runBatch, 0);
    }

    void lookupPersistedColosseumSolve(cacheKey).then((cached) => {
      if (cancelled) return;
      if (cached) {
        const hydrator = hydrateCachedColosseumReport(scenario, cached, warband, range, loader);
        const fallbackWrapper = (function* (): Generator<number, ColosseumSolveReport> {
          let step = hydrator.next();
          while (!step.done) {
            yield step.value;
            step = hydrator.next();
          }
          if (step.value) return step.value;
          const live = createLiveSearch();
          let liveStep = live.next();
          while (!liveStep.done) {
            yield liveStep.value;
            liveStep = live.next();
          }
          void persistColosseumSolve(cacheKey, liveStep.value);
          return liveStep.value;
        })();
        startGenerator(fallbackWrapper, true);
      } else {
        startGenerator(createLiveSearch(), false);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, scenario, horizon, warband, report, range, loader, fullWave, cacheKey]);

  useEffect(() => {
    if (!playing || !plan) return;
    if (tick >= duration - 1) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setTick(tick + 1), OSRS_TICK_MS);
    return () => window.clearTimeout(id);
  }, [playing, tick, duration, plan]);

  function seek(next: number) {
    setPlaying(false);
    setTick(Math.max(BEFORE_FIRST_TURN, Math.min(next, duration - 1)));
  }

  function select(index: number, nextPick: SolverPick = 'route') {
    if (index !== selection || edits.length > 0) seek(BEFORE_FIRST_TURN);
    else setPlaying(false);
    setEditing(false);
    setSelection(index);
    setPicked(nextPick);
    setEdits([]);
  }

  function tryMove(tile: SolverTile) {
    if (!editing || !plan || !report) return;
    const next = trySolverMove(report, plan, moveTick, tile);
    if (next === plan) return;
    seek(moveTick);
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
    duration,
    fullWave,
    canFight: !!loader,
    setHorizon,
    warband,
    setWarband,
    tick,
    moveTick,
    tickLabel: tick === BEFORE_FIRST_TURN ? 'Start' : `T+${tick}`,
    replayFrame: tick + 1,
    playing,
    editing,
    picked,
    select,
    range,
    setRange,
    seek,
    tryMove,
    togglePlay() {
      setEditing(false);
      if (tick === duration - 1) setTick(0);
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
