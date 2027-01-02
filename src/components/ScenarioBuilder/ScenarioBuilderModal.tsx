import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColosseumWaveSpecies } from '../../encounters/colosseum/waves/waveTable';
import type { PillarKey } from '../../encounters/inferno/pillars';
import { ESC_PRIORITY, useEscapeLayer } from '../../hooks/useEscapeLayer';
import type { ObjTypeLoader } from '../../rs/config/objtype/ObjTypeLoader';
import {
  COLOSSEUM_PRESET_CATEGORIES,
  COLOSSEUM_SPAWN_PRESETS,
  type ColosseumPresetCategory,
  type ColosseumSpawnPreset,
} from '../../scenario/colosseumPresets';
import { solverNpcLabels } from '../../scenario/colosseumSimulation';
import { afterTarget } from '../../scenario/colosseumSolver';
import {
  COLOSSEUM_SCENARIO_PALETTE,
  type CustomScenarioConfig,
  createDefaultScenario,
  defaultColosseumStart,
  generateRandomScenario,
  hasScenarioLineOfSight,
  hasScenarioLineOfSightToNpc,
  INFERNO_SCENARIO_PALETTE,
  isManticorePrecharged,
  isScenarioFootprintValid,
  isScenarioPillarIntact,
  isScenarioTileWalkable,
  isTileBlockedByPillar,
  type ManticoreScenarioMode,
  parseCustomScenario,
  SCENARIO_ARENA_SPECS,
  type ScenarioArenaId,
  type ScenarioNpcCatalogEntry,
  type ScenarioPlacement,
  scenarioNpcCatalogEntry,
  scenarioNpcSize,
  serializeCustomScenario,
} from '../../scenario/customScenario';
import { ColosseumSolverPanel, type WatchSolve } from './ColosseumSolverPanel';
import { useColosseumSolver } from './useColosseumSolver';
import './ScenarioBuilderModal.css';

type ToolSelection =
  | { readonly mode: 'move' }
  | { readonly mode: 'player' }
  | { readonly mode: 'eraser' }
  | { readonly mode: 'npc'; readonly entry: ScenarioNpcCatalogEntry };

type SelectionTarget = { readonly kind: 'player' } | { readonly kind: 'npc'; readonly id: string } | null;

interface DragState {
  readonly target:
    | { readonly kind: 'player'; readonly origX: number; readonly origY: number }
    | {
        readonly kind: 'npc';
        readonly id: string;
        readonly size: number;
        readonly origX: number;
        readonly origY: number;
      };
  readonly startClientX: number;
  readonly startClientY: number;
  readonly grabOffsetX: number;
  readonly grabOffsetY: number;
  readonly active: boolean;
  readonly currentX: number;
  readonly currentY: number;
  readonly valid: boolean;
}

export type ScenarioSideTab = 'inspector' | 'presets' | 'solver';

export interface ScenarioBuilderModalProps {
  readonly open: boolean;
  readonly onWatchSolve?: WatchSolve;
  readonly objTypeLoader?: ObjTypeLoader | null;
  readonly initialTab?: ScenarioSideTab;
  readonly scenario: CustomScenarioConfig;
  readonly onChange: (next: CustomScenarioConfig) => void;
  readonly onClose: () => void;
  readonly onPlay: (scenario: CustomScenarioConfig) => void;
  readonly onSaveScenario: (name: string, scenario: CustomScenarioConfig) => void;
  readonly canLoadCurrentFight: boolean;
  readonly onLoadCurrentFight: () => void;
  readonly onNotify: (message: string) => void;
}

const TILE_PX = 14;
const MAX_HISTORY = 50;
const MANTICORE_CYCLE_ORDER: readonly ManticoreScenarioMode[] = ['uncharged', 'charged_ranged', 'charged_magic'];
const MANTICORE_UNCHARGED_FIXED_ORDER: readonly ManticoreScenarioMode[] = ['uncharged_ranged', 'uncharged_magic'];

type ReinforcementPresetKey = 'none' | 'jaguar' | 'jaguar_shaman' | 'minotaur' | 'minotaur_shaman';

const REINFORCEMENT_OPTIONS: readonly {
  readonly key: ReinforcementPresetKey;
  readonly label: string;
  readonly species: readonly ColosseumWaveSpecies[];
}[] = [
  { key: 'none', label: 'Off', species: [] },
  { key: 'jaguar', label: 'Jaguar (W1–3)', species: ['jaguarWarrior'] },
  { key: 'jaguar_shaman', label: 'Jag + Sham (W4–6)', species: ['jaguarWarrior', 'serpentShaman'] },
  { key: 'minotaur', label: 'Minotaur (W7–9)', species: ['minotaur'] },
  { key: 'minotaur_shaman', label: 'Mino + Sham (W10–11)', species: ['minotaur', 'serpentShaman'] },
];

function reinforcementKeyOf(list?: readonly ColosseumWaveSpecies[]): ReinforcementPresetKey {
  if (!list || list.length === 0) return 'none';
  const hasMino = list.includes('minotaur');
  const hasJag = list.includes('jaguarWarrior');
  const hasSham = list.includes('serpentShaman');
  if (hasMino && hasSham) return 'minotaur_shaman';
  if (hasMino) return 'minotaur';
  if (hasJag && hasSham) return 'jaguar_shaman';
  if (hasJag) return 'jaguar';
  return 'none';
}

function nextManticoreMode(current?: ManticoreScenarioMode): ManticoreScenarioMode {
  if (current === 'uncharged_ranged' || current === 'uncharged_magic') {
    const idx = MANTICORE_UNCHARGED_FIXED_ORDER.indexOf(current);
    return MANTICORE_UNCHARGED_FIXED_ORDER[(idx + 1) % MANTICORE_UNCHARGED_FIXED_ORDER.length]!;
  }
  const idx = MANTICORE_CYCLE_ORDER.indexOf(current ?? 'uncharged');
  return MANTICORE_CYCLE_ORDER[(idx + 1) % MANTICORE_CYCLE_ORDER.length]!;
}

function toggleManticorePrechargedMode(current?: ManticoreScenarioMode): ManticoreScenarioMode {
  switch (current) {
    case 'charged_ranged':
      return 'uncharged_ranged';
    case 'charged_magic':
      return 'uncharged_magic';
    case 'uncharged_magic':
      return 'charged_magic';
    default:
      return 'charged_ranged';
  }
}

function findAdjacentValidTile(
  scenario: CustomScenarioConfig,
  origX: number,
  origY: number,
  size: number,
): readonly [number, number] | null {
  const offsets: readonly (readonly [number, number])[] = [
    [size, 0],
    [-size, 0],
    [0, size],
    [0, -size],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [size, size],
    [-size, -size],
  ];
  for (const [dx, dy] of offsets) {
    const nx = origX + dx;
    const ny = origY + dy;
    if (isScenarioFootprintValid(scenario.arena, nx, ny, size, scenario.destroyedPillars)) {
      const exactDup = scenario.placements.some((p) => p.x === nx && p.y === ny);
      if (!exactDup) return [nx, ny];
    }
  }
  return null;
}

export const ScenarioBuilderModal: React.FC<ScenarioBuilderModalProps> = ({
  open,
  initialTab,
  onWatchSolve,
  objTypeLoader,
  scenario,
  onChange,
  onClose,
  onPlay,
  onSaveScenario,
  canLoadCurrentFight,
  onLoadCurrentFight,
  onNotify,
}) => {
  const palette = scenario.arena === 'colosseum' ? COLOSSEUM_SCENARIO_PALETTE : INFERNO_SCENARIO_PALETTE;
  const spec = SCENARIO_ARENA_SPECS[scenario.arena];
  const cols = spec.maxX - spec.minX + 1;
  const rows = spec.maxY - spec.minY + 1;
  const svgWidth = cols * TILE_PX;
  const svgHeight = rows * TILE_PX;

  const [tool, setTool] = useState<ToolSelection>({ mode: 'move' });
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [undoStack, setUndoStack] = useState<readonly CustomScenarioConfig[]>([]);
  const [redoStack, setRedoStack] = useState<readonly CustomScenarioConfig[]>([]);
  const [showLos, setShowLos] = useState(true);
  const [hoverTile, setHoverTile] = useState<readonly [number, number] | null>(null);
  const [sideTab, setSideTab] = useState<ScenarioSideTab>(initialTab ?? 'inspector');
  const [presetCategory, setPresetCategory] = useState<'all' | ColosseumPresetCategory>('all');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const [saveName, setSaveName] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (open && initialTab) {
      setSideTab(scenario.arena === 'colosseum' ? initialTab : 'inspector');
    }
  }, [open, initialTab, scenario.arena]);

  const solving = scenario.arena === 'colosseum' && sideTab === 'solver';
  const solver = useColosseumSolver(scenario, open && solving, objTypeLoader);
  const activeSolvePlan = solver.plan;
  const solveFrame = solver.frame;

  const filteredPresets = useMemo(
    () =>
      presetCategory === 'all'
        ? COLOSSEUM_SPAWN_PRESETS
        : COLOSSEUM_SPAWN_PRESETS.filter((preset) => preset.category === presetCategory),
    [presetCategory],
  );

  const activePreset = useMemo(
    () => COLOSSEUM_SPAWN_PRESETS.find((preset) => preset.id === activePresetId) ?? null,
    [activePresetId],
  );

  useEscapeLayer(ESC_PRIORITY.ENCOUNTER_PICKER, open, onClose);

  const commitChange = useCallback(
    (next: CustomScenarioConfig) => {
      setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), scenario]);
      setRedoStack([]);
      onChange(next);
    },
    [scenario, onChange],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s.slice(-(MAX_HISTORY - 1)), scenario]);
    setDragState(null);
    onChange(prev);
  }, [undoStack, scenario, onChange]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s.slice(-(MAX_HISTORY - 1)), scenario]);
    setDragState(null);
    onChange(next);
  }, [redoStack, scenario, onChange]);

  // Reset selected NPC tool / stale selection when switching arenas or removing a placement.
  useEffect(() => {
    setTool((prev) => {
      if (prev.mode === 'npc' && prev.entry.arena !== scenario.arena) {
        return { mode: 'npc', entry: palette[0]! };
      }
      return prev;
    });
  }, [scenario.arena, palette]);

  useEffect(() => {
    if (selection?.kind === 'npc' && !scenario.placements.some((p) => p.id === selection.id)) {
      setSelection(null);
    }
  }, [selection, scenario.placements]);

  const switchArena = (arena: ScenarioArenaId) => {
    if (arena === scenario.arena) return;
    setSelection(null);
    setDragState(null);
    setActivePresetId(null);
    if (arena === 'inferno') setSideTab('inspector');
    commitChange(createDefaultScenario(arena));
  };

  const applyPreset = (preset: ColosseumSpawnPreset) => {
    setSelection(null);
    setDragState(null);
    setActivePresetId(preset.id);
    commitChange(preset.scenario);
    onNotify(`Loaded preset: ${preset.name}`);
  };

  const updatePlacementDelay = useCallback(
    (id: string, delayTicks: number) => {
      const clamped = Math.max(0, Math.min(200, Math.round(delayTicks)));
      commitChange({
        ...scenario,
        placements: scenario.placements.map((p) => {
          if (p.id !== id) return p;
          if (clamped === 0) {
            const { spawnDelayTicks: _drop, ...rest } = p;
            return rest;
          }
          return { ...p, spawnDelayTicks: clamped };
        }),
      });
    },
    [scenario, commitChange],
  );

  const clientToTile = useCallback(
    (clientX: number, clientY: number): readonly [number, number] | null => {
      const el = svgRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const gx = Math.floor(((clientX - rect.left) / rect.width) * cols);
      const gy = Math.floor(((clientY - rect.top) / rect.height) * rows);
      if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) return null;
      const tileX = spec.minX + gx;
      const tileY = spec.maxY - gy;
      return [tileX, tileY];
    },
    [cols, rows, spec.minX, spec.maxY],
  );

  const findPlacementAt = useCallback(
    (x: number, y: number): ScenarioPlacement | undefined => {
      for (let i = scenario.placements.length - 1; i >= 0; i--) {
        const p = scenario.placements[i]!;
        const s = scenarioNpcSize(p.kind);
        if (x >= p.x && x < p.x + s && y >= p.y && y < p.y + s) return p;
      }
      return undefined;
    },
    [scenario.placements],
  );

  const removePlacement = useCallback(
    (id: string) => {
      commitChange({
        ...scenario,
        placements: scenario.placements.filter((p) => p.id !== id),
      });
      setSelection((prev) => (prev?.kind === 'npc' && prev.id === id ? null : prev));
    },
    [scenario, commitChange],
  );

  const cycleManticorePlacement = useCallback(
    (id: string) => {
      commitChange({
        ...scenario,
        placements: scenario.placements.map((p) =>
          p.id === id && p.kind === 'manticore' ? { ...p, manticoreMode: nextManticoreMode(p.manticoreMode) } : p,
        ),
      });
    },
    [scenario, commitChange],
  );

  const toggleManticorePrecharged = useCallback(
    (id: string) => {
      commitChange({
        ...scenario,
        placements: scenario.placements.map((p) =>
          p.id === id && p.kind === 'manticore'
            ? { ...p, manticoreMode: toggleManticorePrechargedMode(p.manticoreMode) }
            : p,
        ),
      });
    },
    [scenario, commitChange],
  );

  const duplicatePlacement = useCallback(
    (id: string) => {
      const src = scenario.placements.find((p) => p.id === id);
      if (!src) return;
      const size = scenarioNpcSize(src.kind);
      const spot = findAdjacentValidTile(scenario, src.x, src.y, size);
      if (!spot) {
        onNotify('No open adjacent tile to duplicate this mob.');
        return;
      }
      const copy: ScenarioPlacement = {
        ...src,
        id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        x: spot[0],
        y: spot[1],
      };
      commitChange({
        ...scenario,
        placements: [...scenario.placements, copy],
      });
      setSelection({ kind: 'npc', id: copy.id });
    },
    [scenario, commitChange, onNotify],
  );

  const nudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (!selection) return;
      if (selection.kind === 'player') {
        const nx = scenario.playerTile[0] + dx;
        const ny = scenario.playerTile[1] + dy;
        if (!isScenarioTileWalkable(scenario.arena, nx, ny, scenario.destroyedPillars)) return;
        commitChange({ ...scenario, playerTile: [nx, ny] });
        return;
      }
      const target = scenario.placements.find((p) => p.id === selection.id);
      if (!target) return;
      const size = scenarioNpcSize(target.kind);
      const nx = target.x + dx;
      const ny = target.y + dy;
      if (!isScenarioFootprintValid(scenario.arena, nx, ny, size, scenario.destroyedPillars)) return;
      commitChange({
        ...scenario,
        placements: scenario.placements.map((p) => (p.id === target.id ? { ...p, x: nx, y: ny } : p)),
      });
    },
    [selection, scenario, commitChange],
  );

  const toggleInfernoPillar = useCallback(
    (key: PillarKey) => {
      if (scenario.arena !== 'inferno') return;
      const current = scenario.destroyedPillars ?? { west: false, south: false, northEast: false };
      const nextDestroyed = { ...current, [key]: !current[key] };
      const filtered = scenario.placements.filter((p) =>
        isScenarioFootprintValid('inferno', p.x, p.y, scenarioNpcSize(p.kind), nextDestroyed),
      );
      commitChange({
        ...scenario,
        destroyedPillars: nextDestroyed,
        placements: filtered,
      });
    },
    [scenario, commitChange],
  );

  // Keyboard shortcuts while modal is open (arrow nudge, delete, cycle Manticore, duplicate, tool switch, undo/redo)
  useEffect(() => {
    if (!open || solving) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key) {
        case 'ArrowUp':
          if (selection) {
            e.preventDefault();
            nudgeSelection(0, 1);
          }
          break;
        case 'ArrowDown':
          if (selection) {
            e.preventDefault();
            nudgeSelection(0, -1);
          }
          break;
        case 'ArrowLeft':
          if (selection) {
            e.preventDefault();
            nudgeSelection(-1, 0);
          }
          break;
        case 'ArrowRight':
          if (selection) {
            e.preventDefault();
            nudgeSelection(1, 0);
          }
          break;
        case 'Delete':
        case 'Backspace':
          if (selection?.kind === 'npc') {
            e.preventDefault();
            removePlacement(selection.id);
          }
          break;
        case 'r':
        case 'R':
          if (selection?.kind === 'npc') {
            const p = scenario.placements.find((item) => item.id === selection.id);
            if (p?.kind === 'manticore') {
              e.preventDefault();
              cycleManticorePlacement(p.id);
            }
          }
          break;
        case 'd':
        case 'D':
          if (selection?.kind === 'npc') {
            e.preventDefault();
            duplicatePlacement(selection.id);
          }
          break;
        case 'v':
        case 'V':
          e.preventDefault();
          setTool({ mode: 'move' });
          break;
        case 'p':
        case 'P':
          e.preventDefault();
          setTool({ mode: 'player' });
          break;
        case 'e':
        case 'E':
          e.preventDefault();
          setTool({ mode: 'eraser' });
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    solving,
    selection,
    scenario.placements,
    handleUndo,
    handleRedo,
    nudgeSelection,
    removePlacement,
    cycleManticorePlacement,
    duplicatePlacement,
  ]);

  const handleGridPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const tile = clientToTile(event.clientX, event.clientY);
    if (!tile) return;
    const [tx, ty] = tile;

    if (solving) {
      solver.tryMove(tile);
      return;
    }
    if (tool.mode === 'eraser') {
      const hit = findPlacementAt(tx, ty);
      if (hit) removePlacement(hit.id);
      return;
    }

    // Check if pointer grabbed the Player tile (1x1) or any existing placed mob -> drag to move!
    const hitPlayer = tx === scenario.playerTile[0] && ty === scenario.playerTile[1];
    const hitMob = findPlacementAt(tx, ty);

    if (hitPlayer) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setSelection({ kind: 'player' });
      setDragState({
        target: { kind: 'player', origX: scenario.playerTile[0], origY: scenario.playerTile[1] },
        startClientX: event.clientX,
        startClientY: event.clientY,
        grabOffsetX: 0,
        grabOffsetY: 0,
        active: false,
        currentX: scenario.playerTile[0],
        currentY: scenario.playerTile[1],
        valid: true,
      });
      return;
    }

    if (hitMob) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const size = scenarioNpcSize(hitMob.kind);
      setSelection({ kind: 'npc', id: hitMob.id });
      setDragState({
        target: { kind: 'npc', id: hitMob.id, size, origX: hitMob.x, origY: hitMob.y },
        startClientX: event.clientX,
        startClientY: event.clientY,
        grabOffsetX: tx - hitMob.x,
        grabOffsetY: ty - hitMob.y,
        active: false,
        currentX: hitMob.x,
        currentY: hitMob.y,
        valid: true,
      });
      return;
    }

    // Empty tile clicked: toggle intact Inferno pillar if clicked directly on one
    if (scenario.arena === 'inferno') {
      const hitPillar = spec.pillars.find((p) => tx >= p.x && tx < p.x + p.size && ty >= p.y && ty < p.y + p.size);
      if (hitPillar) {
        const isDestroyed = Boolean(scenario.destroyedPillars?.[hitPillar.key as PillarKey]);
        if (!isDestroyed) {
          toggleInfernoPillar(hitPillar.key as PillarKey);
          return;
        }
      }
    }

    if (tool.mode === 'move') {
      setSelection(null);
      return;
    }

    if (tool.mode === 'player') {
      if (!isScenarioTileWalkable(scenario.arena, tx, ty, scenario.destroyedPillars)) return;
      commitChange({ ...scenario, playerTile: [tx, ty] });
      setSelection({ kind: 'player' });
      return;
    }

    // Place new NPC with SW corner at (tx, ty)
    const { entry } = tool;
    if (!isScenarioFootprintValid(scenario.arena, tx, ty, entry.size, scenario.destroyedPillars)) return;
    const nextPlacement: ScenarioPlacement = {
      id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: entry.kind,
      x: tx,
      y: ty,
      ...(entry.manticoreMode ? { manticoreMode: entry.manticoreMode } : {}),
    };
    commitChange({
      ...scenario,
      placements: [...scenario.placements, nextPlacement],
    });
    setSelection({ kind: 'npc', id: nextPlacement.id });
  };

  const handleGridPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const tile = clientToTile(event.clientX, event.clientY);
    setHoverTile(tile);

    if (!dragState || !tile) return;
    const [tx, ty] = tile;
    const nextX = tx - dragState.grabOffsetX;
    const nextY = ty - dragState.grabOffsetY;
    const dist = Math.hypot(event.clientX - dragState.startClientX, event.clientY - dragState.startClientY);
    const active =
      dragState.active || dist >= 4 || nextX !== dragState.target.origX || nextY !== dragState.target.origY;
    const valid =
      dragState.target.kind === 'player'
        ? isScenarioTileWalkable(scenario.arena, nextX, nextY, scenario.destroyedPillars)
        : isScenarioFootprintValid(scenario.arena, nextX, nextY, dragState.target.size, scenario.destroyedPillars);

    if (
      active !== dragState.active ||
      nextX !== dragState.currentX ||
      nextY !== dragState.currentY ||
      valid !== dragState.valid
    ) {
      setDragState({
        ...dragState,
        active,
        currentX: nextX,
        currentY: nextY,
        valid,
      });
    }
  };

  const finishDrag = (event?: React.PointerEvent<SVGSVGElement>) => {
    if (event?.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!dragState) return;
    const { target, active, currentX, currentY, valid } = dragState;
    setDragState(null);

    if (active) {
      if (!valid || (currentX === target.origX && currentY === target.origY)) return;
      if (target.kind === 'player') {
        commitChange({ ...scenario, playerTile: [currentX, currentY] });
      } else {
        commitChange({
          ...scenario,
          placements: scenario.placements.map((p) => (p.id === target.id ? { ...p, x: currentX, y: currentY } : p)),
        });
      }
      return;
    }

    // Plain click (no drag) on an existing Manticore while a different Manticore orb tool is armed: update its orb order in place!
    if (target.kind === 'npc' && tool.mode === 'npc' && tool.entry.kind === 'manticore') {
      const existing = scenario.placements.find((p) => p.id === target.id);
      if (existing?.kind === 'manticore' && existing.manticoreMode !== tool.entry.manticoreMode) {
        commitChange({
          ...scenario,
          placements: scenario.placements.map((p) =>
            p.id === target.id ? { ...p, manticoreMode: tool.entry.manticoreMode } : p,
          ),
        });
      }
    }
  };

  const handleGridContextMenu = (event: React.MouseEvent<SVGSVGElement>) => {
    event.preventDefault();
    if (solving) return;
    const tile = clientToTile(event.clientX, event.clientY);
    if (!tile) return;
    const [tx, ty] = tile;
    const hit = findPlacementAt(tx, ty);
    if (hit) {
      removePlacement(hit.id);
      return;
    }
    if (scenario.arena === 'inferno') {
      const hitPillar = spec.pillars.find((p) => tx >= p.x && tx < p.x + p.size && ty >= p.y && ty < p.y + p.size);
      if (hitPillar) toggleInfernoPillar(hitPillar.key as PillarKey);
    }
  };

  // Live effective positions while dragging so LoS updates smoothly in real time!
  const effectivePlayerTile: readonly [number, number] =
    solveFrame?.playerTile ??
    (dragState?.active && dragState.valid && dragState.target.kind === 'player'
      ? [dragState.currentX, dragState.currentY]
      : scenario.playerTile);

  const effectivePlacements = useMemo(() => {
    if (solveFrame) return solveFrame.npcs;
    if (!dragState?.active || dragState.target.kind !== 'npc') return scenario.placements;
    const draggedId = dragState.target.id;
    return scenario.placements.map((p) =>
      p.id === draggedId && dragState.valid ? { ...p, x: dragState.currentX, y: dragState.currentY } : p,
    );
  }, [scenario.placements, dragState, solveFrame]);

  const floorCells = useMemo(() => {
    const [px, py] = effectivePlayerTile;
    const cells: { x: number; y: number; gx: number; gy: number; inLos: boolean; checker: boolean }[] = [];
    for (let x = spec.minX; x <= spec.maxX; x++) {
      for (let y = spec.minY; y <= spec.maxY; y++) {
        if (!spec.baseFloor.has(`${x},${y}`)) continue;
        if (isTileBlockedByPillar(scenario.arena, x, y, scenario.destroyedPillars)) continue;
        const gx = x - spec.minX;
        const gy = spec.maxY - y;
        const inLos = showLos ? hasScenarioLineOfSight(scenario.arena, px, py, x, y, scenario.destroyedPillars) : false;
        cells.push({ x, y, gx, gy, inLos, checker: (x + y) % 2 === 0 });
      }
    }
    return cells;
  }, [spec, scenario.arena, effectivePlayerTile, scenario.destroyedPillars, showLos]);

  const placementLosMap = useMemo(() => {
    const [px, py] = effectivePlayerTile;
    const map = new Map<string, boolean>();
    for (const p of effectivePlacements) {
      const size = scenarioNpcSize(p.kind);
      map.set(p.id, hasScenarioLineOfSightToNpc(scenario.arena, px, py, p.x, p.y, size, scenario.destroyedPillars));
    }
    return map;
  }, [scenario.arena, effectivePlayerTile, effectivePlacements, scenario.destroyedPillars]);

  const losCount = useMemo(() => {
    let count = 0;
    for (const v of placementLosMap.values()) if (v) count++;
    return count;
  }, [placementLosMap]);

  const selectedPlacement = useMemo(
    () => (selection?.kind === 'npc' ? (effectivePlacements.find((p) => p.id === selection.id) ?? null) : null),
    [selection, effectivePlacements],
  );

  if (!open) return null;

  const countdownEnabled = (scenario.countdownSeconds ?? 3) > 0;

  const handleCopyCode = () => {
    const code = serializeCustomScenario(scenario);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).then(() => onNotify('Scenario code copied to clipboard.'));
    }
  };

  const handleApplyImport = () => {
    const parsed = parseCustomScenario(importText.trim());
    if (!parsed) {
      onNotify('Invalid scenario JSON.');
      return;
    }
    commitChange(parsed);
    setSelection(null);
    setImportOpen(false);
    setImportText('');
    onNotify(`Loaded ${parsed.arena} scenario (${parsed.placements.length} mobs).`);
  };

  const handleSave = () => {
    const trimmed =
      saveName.trim() ||
      `${scenario.arena === 'colosseum' ? 'Colosseum' : 'Inferno'} (${scenario.placements.length} mobs)`;
    onSaveScenario(trimmed, scenario);
    setSaveName('');
    onNotify(`Saved scenario "${trimmed}".`);
  };

  // Hover footprint preview (for placing new entities, OR invalid drop ghost during drag)
  const hoverOverMovable =
    hoverTile !== null &&
    tool.mode !== 'eraser' &&
    ((hoverTile[0] === scenario.playerTile[0] && hoverTile[1] === scenario.playerTile[1]) ||
      findPlacementAt(hoverTile[0], hoverTile[1]) !== undefined);

  const preview = (() => {
    if (solving) {
      if (!solver.editing || !hoverTile) return null;
      return {
        gx: (hoverTile[0] - spec.minX) * TILE_PX,
        gy: (spec.maxY - hoverTile[1]) * TILE_PX,
        pxSize: TILE_PX,
        valid: isScenarioTileWalkable('colosseum', ...hoverTile),
      };
    }
    if (dragState?.active) {
      const size = dragState.target.kind === 'player' ? 1 : dragState.target.size;
      return {
        gx: (dragState.currentX - spec.minX) * TILE_PX,
        gy: (spec.maxY - (dragState.currentY + size - 1)) * TILE_PX,
        pxSize: size * TILE_PX,
        valid: dragState.valid,
      };
    }
    if (!hoverTile || tool.mode === 'eraser' || tool.mode === 'move' || hoverOverMovable) return null;
    const [hx, hy] = hoverTile;
    const size = tool.mode === 'player' ? 1 : tool.entry.size;
    const valid =
      tool.mode === 'player'
        ? isScenarioTileWalkable(scenario.arena, hx, hy, scenario.destroyedPillars)
        : isScenarioFootprintValid(scenario.arena, hx, hy, size, scenario.destroyedPillars);
    const gx = (hx - spec.minX) * TILE_PX;
    const gy = (spec.maxY - (hy + size - 1)) * TILE_PX;
    return { gx, gy, pxSize: size * TILE_PX, valid };
  })();

  const [px, py] = effectivePlayerTile;
  const playerGx = (px - spec.minX) * TILE_PX;
  const playerGy = (spec.maxY - py) * TILE_PX;

  const gridCursor = solving
    ? solver.editing
      ? 'crosshair'
      : 'default'
    : dragState?.active
      ? 'grabbing'
      : tool.mode === 'eraser'
        ? 'not-allowed'
        : hoverOverMovable
          ? 'grab'
          : tool.mode === 'move'
            ? 'default'
            : 'crosshair';

  return (
    <div className="rl-scenario-overlay" role="dialog" aria-modal="true" aria-label="Scenario Builder">
      <div className={solving ? 'rl-scenario-dialog rl-scenario-dialog--solving' : 'rl-scenario-dialog'}>
        {/* Header */}
        <div className="rl-scenario-head">
          <div className="rl-scenario-head__left">
            <h2 className="rl-scenario-head__title">Scenario Builder</h2>
            <div className="rl-scenario-arena-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={scenario.arena === 'colosseum'}
                className={`rl-scenario-arena-tab${scenario.arena === 'colosseum' ? ' rl-scenario-arena-tab--active' : ''}`}
                onClick={() => switchArena('colosseum')}
              >
                Fortis Colosseum
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scenario.arena === 'inferno'}
                className={`rl-scenario-arena-tab${scenario.arena === 'inferno' ? ' rl-scenario-arena-tab--active' : ''}`}
                onClick={() => switchArena('inferno')}
              >
                The Inferno
              </button>
            </div>
          </div>
          <button type="button" className="rl-btn rl-btn--sm" onClick={onClose} aria-label="Close Scenario Builder">
            ✕
          </button>
        </div>

        {/* Palette Strip (exact los.colosim.com workflow + Move/Select tool) */}
        {!solving && (
          <div className="rl-scenario-palette">
            <button
              type="button"
              className="rl-btn rl-btn--sm"
              style={{ height: 54 }}
              onClick={() => {
                setSelection(null);
                commitChange({ ...scenario, placements: [] });
              }}
              title="Clear all placed mobs"
            >
              Clear
            </button>

            <button
              type="button"
              className={`rl-palette-card${tool.mode === 'move' ? ' rl-palette-card--selected' : ''}`}
              style={{ borderColor: '#dc8a00' }}
              onClick={() => setTool({ mode: 'move' })}
              title="Move / Select tool (V) — drag any mob or Player to reposition, or click to select & nudge with arrows"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 16 16"
                fill="none"
                stroke="#dc8a00"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <path d="M8 2v12M2 8h12M8 2 6 4M8 2l2 2M8 14l-2-2M8 14l2-2M2 8l2-2M2 8l2 2M14 8l-2-2M14 8l-2 2" />
              </svg>
              <span className="rl-palette-card__label" style={{ color: '#f0b14b' }}>
                Move
              </span>
            </button>

            <button
              type="button"
              className={`rl-palette-card${tool.mode === 'player' ? ' rl-palette-card--selected' : ''}`}
              style={{ borderColor: '#e5534b' }}
              onClick={() => setTool({ mode: 'player' })}
              title="Place Player start tile (P, 1×1)"
            >
              <img src="/assets/scenario-npcs/player.png" alt="" className="rl-palette-card__img" />
              <span className="rl-palette-card__label">Player</span>
            </button>

            {palette.map((entry) => {
              const selected = tool.mode === 'npc' && tool.entry.paletteId === entry.paletteId;
              return (
                <button
                  key={entry.paletteId}
                  type="button"
                  className={`rl-palette-card${selected ? ' rl-palette-card--selected' : ''}`}
                  style={{ borderColor: entry.color }}
                  title={`${entry.label} (${entry.size}×${entry.size})`}
                  onClick={() => setTool({ mode: 'npc', entry })}
                >
                  {entry.orbs && (
                    <span className="rl-palette-orbs" aria-hidden="true">
                      {entry.orbs.map((orb) => (
                        <span key={`${entry.paletteId}_${orb}`} className={`rl-orb-dot rl-orb-dot--${orb}`} />
                      ))}
                    </span>
                  )}
                  <img src={`/assets/scenario-npcs/${entry.kind}.png`} alt="" className="rl-palette-card__img" />
                  <span className="rl-palette-card__label" style={{ color: entry.color }}>
                    {entry.shortLabel}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              className={`rl-palette-card${tool.mode === 'eraser' ? ' rl-palette-card--selected' : ''}`}
              style={{ borderColor: '#888' }}
              onClick={() => setTool({ mode: 'eraser' })}
              title="Erase tool (E) — or right-click any mob on the grid"
            >
              <span className="rl-palette-card__label">Erase</span>
              <span className="rl-palette-card__size">R-Click</span>
            </button>
          </div>
        )}

        {/* Controls Strip: grouped editing tools above + compact wave rules band below */}
        <div className="rl-scenario-controls">
          <div className="rl-scenario-controls__row">
            <div className="rl-controls-cluster">
              <button
                type="button"
                className="rl-btn rl-btn--sm"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
              >
                ↶ Undo
              </button>
              <button
                type="button"
                className="rl-btn rl-btn--sm"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                title="Redo (Ctrl+Y)"
              >
                ↷ Redo
              </button>
            </div>

            <div className="rl-controls-cluster">
              <button
                type="button"
                className={`rl-btn rl-btn--sm${showLos ? ' rl-btn--primary' : ''}`}
                onClick={() => setShowLos((v) => !v)}
              >
                Toggle LoS
              </button>
              <button
                type="button"
                className="rl-btn rl-btn--sm"
                onClick={() => {
                  setSelection(null);
                  setActivePresetId(null);
                  commitChange(generateRandomScenario(scenario.arena));
                }}
              >
                Randomise Spawn
              </button>
              {canLoadCurrentFight && (
                <button type="button" className="rl-btn rl-btn--sm" onClick={onLoadCurrentFight}>
                  {solving ? 'Copy live positions' : 'Load Live Fight'}
                </button>
              )}
            </div>

            {scenario.arena === 'colosseum' && (
              <div className="rl-controls-cluster">
                <button
                  type="button"
                  className={`rl-btn rl-btn--sm${sideTab === 'presets' ? ' rl-btn--primary' : ''}`}
                  onClick={() => setSideTab((tab) => (tab === 'presets' ? 'inspector' : 'presets'))}
                  title="Browse curated Fortis Colosseum hard-spawn presets (Double South, Wave 10-11, Pillar Stacks, Red Flag)"
                >
                  Presets ({COLOSSEUM_SPAWN_PRESETS.length})
                </button>
                <button
                  type="button"
                  className={`rl-btn rl-btn--sm${sideTab === 'solver' ? ' rl-btn--primary' : ''}`}
                  onClick={() => {
                    setSideTab((tab) => (tab === 'solver' ? 'inspector' : 'solver'));
                  }}
                  title="Compare opening routes around all four pillars"
                >
                  {solving ? 'Edit placement' : 'Auto-Solve'}
                </button>
              </div>
            )}

            <div className="rl-controls-cluster">
              <button type="button" className="rl-btn rl-btn--sm" onClick={handleCopyCode}>
                Copy Code
              </button>
              <button type="button" className="rl-btn rl-btn--sm" onClick={() => setImportOpen((o) => !o)}>
                Import Code
              </button>
            </div>
          </div>

          <div className="rl-scenario-controls__rules">
            <span className="rl-controls-rules-label">Rules</span>
            <label className="rl-check-row">
              <input
                type="checkbox"
                checked={countdownEnabled}
                onChange={(e) => commitChange({ ...scenario, countdownSeconds: e.target.checked ? 3 : 0 })}
              />
              3s Countdown
            </label>

            {scenario.arena === 'colosseum' && (
              <>
                <label className="rl-check-row" title="Minotaurs path around pillars (Red Flag modifier)">
                  <input
                    type="checkbox"
                    checked={Boolean(scenario.redFlag)}
                    onChange={(e) => commitChange({ ...scenario, redFlag: e.target.checked })}
                  />
                  Red Flag
                </label>

                <label
                  className="rl-check-row"
                  title="Auto starts a fresh wave at (23, 36). Elsewhere, placed NPCs are already active. Delayed spawns keep their timers."
                >
                  <span className="rl-controls-field-label">NPCs</span>
                  <select
                    aria-label="Colosseum NPC start"
                    className="rl-scenario-select"
                    value={scenario.colosseumStart ?? 'auto'}
                    onChange={(e) => {
                      const { colosseumStart: _old, ...rest } = scenario;
                      const mode = e.target.value;
                      commitChange(mode === 'wave' || mode === 'active' ? { ...rest, colosseumStart: mode } : rest);
                    }}
                  >
                    <option value="auto">
                      Auto ({defaultColosseumStart(scenario.playerTile) === 'wave' ? 'fresh wave' : 'active'})
                    </option>
                    <option value="active">Already active</option>
                    <option value="wave">Fresh wave</option>
                  </select>
                </label>

                <label className="rl-check-row" title="Authentic T0+66 gate reinforcements">
                  <span className="rl-controls-field-label">T+66</span>
                  <select
                    aria-label="Colosseum T+66 reinforcements"
                    className="rl-scenario-select"
                    value={reinforcementKeyOf(scenario.reinforcements)}
                    onChange={(e) => {
                      const chosen = REINFORCEMENT_OPTIONS.find((opt) => opt.key === e.target.value);
                      const { reinforcements: _old, ...rest } = scenario;
                      commitChange(
                        chosen && chosen.species.length > 0 ? { ...rest, reinforcements: chosen.species } : rest,
                      );
                    }}
                  >
                    {REINFORCEMENT_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            {scenario.arena === 'inferno' && (
              <span className="rl-controls-tip">Tip: Click pillars to toggle intact/down</span>
            )}
          </div>
        </div>

        {importOpen && (
          <div className="rl-scenario-import-box">
            <input
              type="text"
              className="rl-search-input"
              placeholder="Paste scenario JSON..."
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            <button type="button" className="rl-btn rl-btn--primary rl-btn--sm" onClick={handleApplyImport}>
              Load
            </button>
          </div>
        )}

        {/* Main 2D Grid + Placed List */}
        <div className="rl-scenario-body">
          <div className="rl-grid-stage">
            <span className="rl-grid-compass rl-grid-compass--north">North</span>
            <div className="rl-grid-canvas-wrap" style={{ cursor: gridCursor }}>
              <svg
                ref={svgRef}
                className="rl-grid-svg"
                width={svgWidth}
                height={svgHeight}
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                onPointerDown={handleGridPointerDown}
                onPointerMove={handleGridPointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                onContextMenu={handleGridContextMenu}
                onPointerLeave={() => {
                  if (!dragState) setHoverTile(null);
                }}
              >
                <title>
                  {scenario.arena === 'colosseum' ? 'Fortis Colosseum Arena Grid' : 'The Inferno Arena Grid'}
                </title>
                {/* Checkered Floor + Live LoS Overlay */}
                {floorCells.map((cell) => {
                  let fill = cell.checker ? '#d6d6d6' : '#c6c6c6';
                  if (showLos) {
                    fill = cell.inLos ? (cell.checker ? '#e8f5e0' : '#d7eccb') : cell.checker ? '#9c9c9c' : '#8e8e8e';
                  }
                  return (
                    <rect
                      key={`${cell.x},${cell.y}`}
                      x={cell.gx * TILE_PX}
                      y={cell.gy * TILE_PX}
                      width={TILE_PX}
                      height={TILE_PX}
                      fill={fill}
                    />
                  );
                })}

                {/* Spawn Spot Reference Guides */}
                {spec.spawnSpots.map(([sx, sy]) => {
                  const gx = (sx - spec.minX) * TILE_PX;
                  const gy = (spec.maxY - (sy + spec.spawnSpotSize - 1)) * TILE_PX;
                  return (
                    <rect
                      key={`spot_${sx}_${sy}`}
                      x={gx}
                      y={gy}
                      width={spec.spawnSpotSize * TILE_PX}
                      height={spec.spawnSpotSize * TILE_PX}
                      fill="rgba(0, 0, 0, 0.13)"
                      stroke="rgba(0, 0, 0, 0.2)"
                      strokeWidth="0.75"
                      pointerEvents="none"
                    />
                  );
                })}

                {/* Pillars */}
                {spec.pillars.map((pillar) => {
                  const intact = isScenarioPillarIntact(scenario.arena, pillar.key, scenario.destroyedPillars);
                  const gx = (pillar.x - spec.minX) * TILE_PX;
                  const gy = (spec.maxY - (pillar.y + pillar.size - 1)) * TILE_PX;
                  const pxSize = pillar.size * TILE_PX;
                  return (
                    <g key={pillar.key} pointerEvents="none">
                      <rect
                        x={gx}
                        y={gy}
                        width={pxSize}
                        height={pxSize}
                        fill={intact ? '#181818' : 'rgba(24, 24, 24, 0.2)'}
                        stroke={intact ? '#000000' : '#555555'}
                        strokeDasharray={intact ? undefined : '3 2'}
                        strokeWidth="1.5"
                      />
                      <text
                        x={gx + pxSize / 2}
                        y={gy + pxSize / 2 + 3}
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight="700"
                        fill={intact ? '#707070' : '#444444'}
                      >
                        {pillar.key.toUpperCase()}
                      </text>
                    </g>
                  );
                })}

                {/* Faint origin ghost while dragging a mob or Player */}
                {dragState?.active && (
                  <rect
                    x={(dragState.target.origX - spec.minX) * TILE_PX + 1}
                    y={
                      (spec.maxY -
                        (dragState.target.origY +
                          (dragState.target.kind === 'player' ? 1 : dragState.target.size) -
                          1)) *
                        TILE_PX +
                      1
                    }
                    width={(dragState.target.kind === 'player' ? 1 : dragState.target.size) * TILE_PX - 2}
                    height={(dragState.target.kind === 'player' ? 1 : dragState.target.size) * TILE_PX - 2}
                    fill="rgba(220, 138, 0, 0.12)"
                    stroke="#dc8a00"
                    strokeDasharray="3 2"
                    strokeWidth="1.2"
                    pointerEvents="none"
                  />
                )}

                {/* Placed Mobs */}
                {effectivePlacements.map((p) => {
                  const entry = scenarioNpcCatalogEntry(p.kind, p.manticoreMode);
                  const size = entry.size;
                  const gx = (p.x - spec.minX) * TILE_PX;
                  const gy = (spec.maxY - (p.y + size - 1)) * TILE_PX;
                  const pxSize = size * TILE_PX;
                  const inLos = placementLosMap.get(p.id) ?? false;
                  const isSelected = solveFrame
                    ? solveFrame.events.some(
                        (e) =>
                          e.actorId === p.id && (e.kind === 'attack' || e.kind === 'target' || e.kind === 'launch'),
                      )
                    : selection?.kind === 'npc' && selection.id === p.id;
                  const isDraggingThis =
                    dragState?.active && dragState.target.kind === 'npc' && dragState.target.id === p.id;
                  const imgPad = size === 1 ? 1 : 2;
                  const imgRightTrim = entry.orbs ? 6 : 0;
                  return (
                    <g key={p.id} pointerEvents="none" opacity={isDraggingThis ? 0.92 : 1}>
                      <rect
                        x={gx + 0.75}
                        y={gy + 0.75}
                        width={pxSize - 1.5}
                        height={pxSize - 1.5}
                        fill={inLos ? 'rgba(255, 248, 232, 0.86)' : 'rgba(232, 235, 240, 0.76)'}
                        stroke={entry.color}
                        strokeWidth={inLos ? 2.2 : 1.6}
                      />
                      <image
                        href={`/assets/scenario-npcs/${p.kind}.png`}
                        x={gx + imgPad}
                        y={gy + imgPad}
                        width={Math.max(8, pxSize - imgPad * 2 - imgRightTrim)}
                        height={Math.max(8, pxSize - imgPad * 2)}
                        preserveAspectRatio="xMidYMid meet"
                      />
                      {/* SW corner indicator square (true OSRS SW anchor) */}
                      <rect
                        x={gx + 1.5}
                        y={gy + pxSize - (size === 1 ? 4.5 : 6.5)}
                        width={size === 1 ? 3 : 5}
                        height={size === 1 ? 3 : 5}
                        fill={entry.color}
                        stroke="#000000"
                        strokeWidth="0.6"
                      />
                      {/* Selection highlight ring */}
                      {isSelected && (
                        <rect
                          x={gx - 1}
                          y={gy - 1}
                          width={pxSize + 2}
                          height={pxSize + 2}
                          fill="none"
                          stroke="#ffcf56"
                          strokeWidth="2"
                          strokeDasharray="4 2"
                        />
                      )}
                      {/* Manticore 3-orb dots (bright when pre-charged, muted when explicitly unchecked to uncharged) */}
                      {entry.orbs?.map((orb, oi) => (
                        <circle
                          key={`${p.id}_orb_${orb}`}
                          cx={gx + pxSize - 6}
                          cy={gy + 8 + oi * 11}
                          r={4}
                          fill={orb === 'melee' ? '#e62e2e' : orb === 'magic' ? '#2f80ff' : '#2ecc40'}
                          fillOpacity={isManticorePrecharged(p.manticoreMode) ? 1 : 0.45}
                          stroke="#000000"
                          strokeWidth="1"
                        />
                      ))}
                      {/* Pre-charged Manticore badge (only when explicitly toggled on) */}
                      {p.kind === 'manticore' && isManticorePrecharged(p.manticoreMode) && (
                        <g>
                          <rect
                            x={gx + 0.5}
                            y={gy + ((p.spawnDelayTicks ?? 0) > 0 ? 10.5 : 0.5)}
                            width={22}
                            height={9.5}
                            rx={1}
                            fill="#261238"
                            stroke="#b854ff"
                            strokeWidth="0.6"
                          />
                          <text
                            x={gx + 11.5}
                            y={gy + ((p.spawnDelayTicks ?? 0) > 0 ? 17.6 : 7.6)}
                            textAnchor="middle"
                            fontSize="6.5"
                            fontWeight="700"
                            fill="#e1b2ff"
                          >
                            CHG
                          </text>
                        </g>
                      )}
                      {/* Delayed spawn badge (+Xt) */}
                      {(p.spawnDelayTicks ?? 0) > 0 && (
                        <g>
                          <rect
                            x={gx + 0.5}
                            y={gy + 0.5}
                            width={size === 1 ? 16 : 22}
                            height={9.5}
                            rx={1}
                            fill="#141414"
                            stroke="#dc8a00"
                            strokeWidth="0.6"
                          />
                          <text
                            x={gx + (size === 1 ? 8.5 : 11.5)}
                            y={gy + 7.6}
                            textAnchor="middle"
                            fontSize={size === 1 ? '6' : '7'}
                            fontWeight="700"
                            fill="#f0b84c"
                          >
                            +{p.spawnDelayTicks}t
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Selected route over the current tick, without stale spawn positions. */}
                {sideTab === 'solver' && activeSolvePlan && (
                  <g pointerEvents="none">
                    {activeSolvePlan.pull && (
                      <polyline
                        fill="none"
                        stroke="#cc4b00"
                        strokeWidth="2.5"
                        points={[activeSolvePlan.start, ...activeSolvePlan.frames]
                          .flatMap((f) => {
                            const n = f.npcs.find((n) => n.id === activeSolvePlan.pull?.actorId);
                            return n
                              ? [`${(n.x - spec.minX + 0.5) * TILE_PX},${(spec.maxY - n.y + 0.5) * TILE_PX}`]
                              : [];
                          })
                          .join(' ')}
                      />
                    )}
                    {/* Player walk path */}
                    {activeSolvePlan.playerPath.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#00e5ff"
                        strokeWidth="2.2"
                        strokeDasharray="4 2"
                        points={activeSolvePlan.playerPath
                          .map(([tx, ty]) => `${(tx - spec.minX + 0.5) * TILE_PX},${(spec.maxY - ty + 0.5) * TILE_PX}`)
                          .join(' ')}
                      />
                    )}
                    {/* Numbered move waypoints */}
                    {activeSolvePlan.waypoints.map((wp, idx) => {
                      if (wp.tickOffset < solver.tick) return null;
                      // A full fight can return to the same face repeatedly. Show the
                      // next visit rather than painting later numbers on top of it.
                      if (
                        activeSolvePlan.fight &&
                        activeSolvePlan.waypoints
                          .slice(0, idx)
                          .some(
                            (earlier) =>
                              earlier.tickOffset >= solver.tick &&
                              earlier.tile[0] === wp.tile[0] &&
                              earlier.tile[1] === wp.tile[1],
                          )
                      )
                        return null;
                      const cx = (wp.tile[0] - spec.minX + 0.5) * TILE_PX;
                      const cy = (spec.maxY - wp.tile[1] + 0.5) * TILE_PX;
                      return (
                        <g key={`wp_${wp.tickOffset}_${wp.tile[0]}_${wp.tile[1]}`}>
                          <circle cx={cx} cy={cy} r={6} fill="#0b2833" stroke="#00e5ff" strokeWidth="1.5" />
                          <text x={cx} y={cy + 2.5} textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#00e5ff">
                            {idx + 1}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Placed Player Tile */}
                <g pointerEvents="none">
                  <rect
                    x={playerGx + 0.5}
                    y={playerGy + 0.5}
                    width={TILE_PX - 1}
                    height={TILE_PX - 1}
                    fill="#d92b2b"
                    stroke={selection?.kind === 'player' ? '#ffcf56' : '#ffffff'}
                    strokeWidth={selection?.kind === 'player' ? '1.8' : '1.1'}
                  />
                  <image
                    href="/assets/scenario-npcs/player.png"
                    x={playerGx + 1}
                    y={playerGy + 1}
                    width={TILE_PX - 2}
                    height={TILE_PX - 2}
                    preserveAspectRatio="xMidYMid meet"
                  />
                </g>

                {/* Live Hover / Drag Footprint Preview */}
                {preview && (
                  <rect
                    x={preview.gx + 0.5}
                    y={preview.gy + 0.5}
                    width={preview.pxSize - 1}
                    height={preview.pxSize - 1}
                    fill={preview.valid ? 'rgba(220, 138, 0, 0.22)' : 'rgba(230, 30, 30, 0.42)'}
                    stroke={preview.valid ? '#dc8a00' : '#ff3b3b'}
                    strokeWidth="1.6"
                    pointerEvents="none"
                  />
                )}
              </svg>
            </div>
            <span className="rl-grid-compass rl-grid-compass--south">South</span>
            <div className="rl-grid-hint">
              {solving ? (
                solver.editing ? (
                  `Choose a tile for T+${solver.moveTick}. Later moves stay in place.`
                ) : (
                  `${solver.tickLabel}  |  ${activeSolvePlan?.pull ? 'Cyan player path · Orange NPC true tile' : 'Cyan path and destinations'}  |  Gold marks attacks  |  ${losCount} in sight`
                )
              ) : (
                <>Drag any mob or Player to move · Right-click to erase · Arrows to nudge · Ctrl+Z undo</>
              )}
            </div>
            {activeSolvePlan &&
              solver.report &&
              activeSolvePlan.reachable.length > 0 &&
              afterTarget(solver.report, activeSolvePlan, activeSolvePlan.reachable[0]!.id) && (
                <div className="rl-solver-followup">
                  <select
                    className="rl-scenario-select"
                    aria-label="Solve remaining stack after a kill"
                    value=""
                    onChange={(e) => {
                      const next = afterTarget(solver.report!, activeSolvePlan, e.target.value);
                      if (!next) return;
                      setActivePresetId(null);
                      commitChange(next);
                    }}
                  >
                    <option value="" disabled>
                      Next stack after a kill...
                    </option>
                    {activeSolvePlan.reachable.map((n) => (
                      <option key={n.id} value={n.id}>
                        Remove {solverNpcLabels[n.kind]} ({n.x},{n.y})
                      </option>
                    ))}
                  </select>
                  <span>Uses end tiles and resets timers. Undo to go back.</span>
                </div>
              )}
          </div>

          {/* Right Inspector / Presets Side */}
          <div className="rl-scenario-side">
            {scenario.arena === 'colosseum' && (
              <div className="rl-side-tabs" role="tablist" aria-label="Scenario side view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'inspector'}
                  className={`rl-side-tab${sideTab === 'inspector' ? ' rl-side-tab--active' : ''}`}
                  onClick={() => setSideTab('inspector')}
                >
                  Inspector
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'presets'}
                  className={`rl-side-tab${sideTab === 'presets' ? ' rl-side-tab--active' : ''}`}
                  onClick={() => setSideTab('presets')}
                >
                  Presets ({COLOSSEUM_SPAWN_PRESETS.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'solver'}
                  className={`rl-side-tab${sideTab === 'solver' ? ' rl-side-tab--active' : ''}`}
                  onClick={() => {
                    setSideTab('solver');
                  }}
                >
                  Solver
                </button>
              </div>
            )}

            {scenario.arena === 'colosseum' && sideTab === 'solver' ? (
              <ColosseumSolverPanel scenario={scenario} solver={solver} onPresets={() => setSideTab('presets')} />
            ) : scenario.arena === 'colosseum' && sideTab === 'presets' ? (
              <div className="rl-card rl-presets-card">
                <div className="rl-card__title">Colosseum Hard Spawns</div>
                <div className="rl-preset-filters">
                  {COLOSSEUM_PRESET_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`rl-preset-filter-btn${presetCategory === cat.id ? ' rl-preset-filter-btn--active' : ''}`}
                      onClick={() => setPresetCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                {activePreset && (
                  <div className="rl-preset-tip">
                    <strong style={{ color: '#f0b84c' }}>{activePreset.name}:</strong> {activePreset.tip}
                  </div>
                )}
                <div className="rl-preset-list rl-preset-list--modal">
                  {filteredPresets.map((preset) => {
                    const isActive = preset.id === activePresetId;
                    return (
                      <div key={preset.id} className={`rl-preset-row${isActive ? ' rl-preset-row--active' : ''}`}>
                        <button
                          type="button"
                          className="rl-preset-row__select"
                          onClick={() => applyPreset(preset)}
                          title={preset.tip}
                        >
                          <div className="rl-preset-row__head">
                            <span className="rl-preset-row__name">{preset.shortName}</span>
                            <span
                              className={`rl-preset-badge rl-preset-badge--${preset.difficulty.toLowerCase().replace(/\s+/g, '-')}`}
                            >
                              {preset.difficulty}
                            </span>
                          </div>
                          <div className="rl-preset-row__summary">{preset.summary}</div>
                        </button>
                        <button
                          type="button"
                          className="rl-btn rl-btn--primary rl-btn--sm"
                          style={{ padding: '2px 7px', alignSelf: 'center' }}
                          title={`Play ${preset.name}`}
                          onClick={() => {
                            applyPreset(preset);
                            onPlay(preset.scenario);
                          }}
                        >
                          ▶
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                <div className="rl-card">
                  <div className="rl-card__title">Scenario Info</div>
                  <div className="rl-info-grid">
                    <div className="rl-info-cell">
                      <span>Player</span>
                      <strong>
                        ({px}, {py})
                      </strong>
                    </div>
                    <div className="rl-info-cell">
                      <span>Mobs</span>
                      <strong>{scenario.placements.length}</strong>
                    </div>
                    {showLos && (
                      <div className="rl-info-cell">
                        <span>In LoS</span>
                        <strong style={{ color: losCount > 0 ? '#f0ad4e' : '#9ee09e' }}>{losCount}</strong>
                      </div>
                    )}
                    {scenario.arena === 'colosseum' && (
                      <div className="rl-info-cell" title="Authentic T0 wave timing">
                        <span>Timing</span>
                        <strong style={{ color: '#9ee09e' }}>Authentic T0</strong>
                      </div>
                    )}
                    {hoverTile && (
                      <div className="rl-info-cell rl-info-cell--wide">
                        <span>Cursor</span>
                        <strong>
                          ({hoverTile[0]}, {hoverTile[1]})
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Selected Actor Inspector (Nudge / Spawn Delay / Cycle Orbs / Duplicate / Remove) */}
                {selection && (
                  <div className="rl-card rl-selected-card">
                    <div className="rl-card__title">
                      {selection.kind === 'player'
                        ? `Selected: Player (${px}, ${py})`
                        : selectedPlacement
                          ? `Selected: ${scenarioNpcCatalogEntry(selectedPlacement.kind, selectedPlacement.manticoreMode).shortLabel} (${selectedPlacement.x}, ${selectedPlacement.y})`
                          : 'Selected'}
                    </div>
                    <div className="rl-nudge-row">
                      <span style={{ fontSize: 10, color: '#a5a5a5' }}>Nudge:</span>
                      <button
                        type="button"
                        className="rl-btn rl-btn--sm"
                        onClick={() => nudgeSelection(-1, 0)}
                        aria-label="Nudge west"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        className="rl-btn rl-btn--sm"
                        onClick={() => nudgeSelection(0, 1)}
                        aria-label="Nudge north"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="rl-btn rl-btn--sm"
                        onClick={() => nudgeSelection(0, -1)}
                        aria-label="Nudge south"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="rl-btn rl-btn--sm"
                        onClick={() => nudgeSelection(1, 0)}
                        aria-label="Nudge east"
                      >
                        →
                      </button>
                    </div>
                    {selectedPlacement && (
                      <>
                        <div className="rl-delay-row">
                          <span style={{ fontSize: 10, color: '#a5a5a5' }}>
                            Spawn:{' '}
                            <strong style={{ color: '#f0b84c' }}>T+{selectedPlacement.spawnDelayTicks ?? 0}</strong>
                          </span>
                          <div className="rl-delay-btns">
                            <button
                              type="button"
                              className="rl-btn rl-btn--sm"
                              style={{ padding: '1px 5px', fontSize: 10 }}
                              disabled={(selectedPlacement.spawnDelayTicks ?? 0) <= 0}
                              onClick={() =>
                                updatePlacementDelay(selectedPlacement.id, (selectedPlacement.spawnDelayTicks ?? 0) - 1)
                              }
                              aria-label="Decrease spawn delay by 1 tick"
                              title="Spawn 1 tick earlier"
                            >
                              −
                            </button>
                            <button
                              type="button"
                              className="rl-btn rl-btn--sm"
                              style={{ padding: '1px 5px', fontSize: 10 }}
                              disabled={(selectedPlacement.spawnDelayTicks ?? 0) >= 200}
                              onClick={() =>
                                updatePlacementDelay(selectedPlacement.id, (selectedPlacement.spawnDelayTicks ?? 0) + 1)
                              }
                              aria-label="Increase spawn delay by 1 tick"
                              title="Spawn 1 tick later"
                            >
                              +
                            </button>
                            {[0, 3, 6, 66].map((ticks) => (
                              <button
                                key={ticks}
                                type="button"
                                className={`rl-btn rl-btn--sm${(selectedPlacement.spawnDelayTicks ?? 0) === ticks ? ' rl-btn--primary' : ''}`}
                                style={{ padding: '1px 5px', fontSize: 10 }}
                                onClick={() => updatePlacementDelay(selectedPlacement.id, ticks)}
                                title={`Spawn at T0+${ticks} ticks`}
                              >
                                +{ticks}
                              </button>
                            ))}
                          </div>
                        </div>
                        {selectedPlacement.kind === 'manticore' && (
                          <label
                            className="rl-check-row rl-manticore-precharge-row"
                            title="Start already charged with 3 orbs hovering (uncheck for an authentic uncharged wave start with a fixed first orb style)"
                          >
                            <input
                              type="checkbox"
                              checked={isManticorePrecharged(selectedPlacement.manticoreMode)}
                              onChange={() => toggleManticorePrecharged(selectedPlacement.id)}
                            />
                            Pre-charged (starts with 3 orbs loaded)
                          </label>
                        )}
                        <div className="rl-btn-row">
                          {selectedPlacement.kind === 'manticore' && (
                            <button
                              type="button"
                              className="rl-btn rl-btn--primary rl-btn--sm"
                              title="Cycle Manticore orb style (R)"
                              onClick={() => cycleManticorePlacement(selectedPlacement.id)}
                            >
                              Cycle Orbs
                            </button>
                          )}
                          <button
                            type="button"
                            className="rl-btn rl-btn--sm"
                            title="Duplicate mob (D)"
                            onClick={() => duplicatePlacement(selectedPlacement.id)}
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            className="rl-btn rl-btn--sm"
                            title="Remove mob (Del)"
                            onClick={() => removePlacement(selectedPlacement.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {scenario.arena === 'inferno' && (
                  <div className="rl-card">
                    <div className="rl-card__title">Inferno Pillars</div>
                    {(['west', 'south', 'northEast'] as const).map((key) => {
                      const intact = isScenarioPillarIntact('inferno', key, scenario.destroyedPillars);
                      return (
                        <div key={key} className="rl-field-row">
                          <span className="rl-field-label">
                            {key === 'west' ? 'West' : key === 'south' ? 'South' : 'North-East'}
                          </span>
                          <button
                            type="button"
                            className={`rl-btn rl-btn--sm${intact ? ' rl-btn--primary' : ''}`}
                            onClick={() => toggleInfernoPillar(key)}
                          >
                            {intact ? 'Intact' : 'Down'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="rl-card" style={{ flex: 1, minHeight: 0 }}>
                  <div className="rl-card__title">Placed Mobs ({scenario.placements.length})</div>
                  {scenario.placements.length === 0 ? (
                    <p className="rl-card__muted">
                      Pick a mob above and click the grid to place it, or open Hard Presets for instant Colosseum
                      solves.
                    </p>
                  ) : (
                    <div className="rl-placed-list">
                      {effectivePlacements.map((p) => {
                        const entry = scenarioNpcCatalogEntry(p.kind, p.manticoreMode);
                        const inLos = placementLosMap.get(p.id) ?? false;
                        const isSelected = selection?.kind === 'npc' && selection.id === p.id;
                        const delay = p.spawnDelayTicks ?? 0;
                        return (
                          <div
                            key={p.id}
                            className={`rl-placed-item${isSelected ? ' rl-placed-item--selected' : ''}`}
                            style={{ borderLeftColor: entry.color }}
                          >
                            <button
                              type="button"
                              className="rl-placed-item__select"
                              onClick={() => setSelection({ kind: 'npc', id: p.id })}
                              title={`Select ${entry.label}`}
                            >
                              <img
                                src={`/assets/scenario-npcs/${p.kind}.png`}
                                alt=""
                                className="rl-placed-item__thumb"
                              />
                              <div className="rl-placed-item__info">
                                <span className="rl-placed-item__name">{entry.label}</span>
                                <span className="rl-placed-item__meta">
                                  ({p.x}, {p.y}){' '}
                                  {delay > 0 ? (
                                    <span className="rl-placed-item__delay">· T+{delay}</span>
                                  ) : inLos ? (
                                    <span className="rl-placed-item__los">· In LoS</span>
                                  ) : (
                                    '· Safespotted'
                                  )}
                                </span>
                              </div>
                            </button>
                            {p.kind === 'manticore' && (
                              <button
                                type="button"
                                className="rl-btn rl-btn--sm rl-placed-icon-btn"
                                title="Cycle Manticore orb style"
                                aria-label="Cycle Manticore orb style"
                                onClick={() => cycleManticorePlacement(p.id)}
                              >
                                ↻
                              </button>
                            )}
                            <button
                              type="button"
                              className="rl-btn rl-btn--sm rl-placed-icon-btn"
                              onClick={() => removePlacement(p.id)}
                              aria-label={`Remove ${entry.label}`}
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="rl-scenario-foot">
          {solving ? (
            <>
              <span className="rl-solver-note">
                {solver.plan
                  ? '3D replays the sample. Play rolls fresh hits, orbs and gate spawns.'
                  : '3D replaces the current run with a paused replay. Play starts manual practice.'}
              </span>
              {onWatchSolve && activeSolvePlan && solver.report && (
                <button
                  className="rl-btn rl-btn--primary rl-solver-watch"
                  type="button"
                  onClick={() => onWatchSolve(solver.report!.scenario, activeSolvePlan, solver.replayFrame)}
                >
                  Watch in 3D{solver.tick >= 0 ? ` from ${solver.tickLabel}` : ''}
                </button>
              )}
            </>
          ) : (
            <div className="rl-scenario-save-row">
              <input
                type="text"
                className="rl-search-input"
                placeholder="Scenario name..."
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
              />
              <button type="button" className="rl-btn rl-btn--sm" onClick={handleSave}>
                Save Preset
              </button>
            </div>
          )}

          <button
            type="button"
            className={solving ? 'rl-btn rl-scenario-play-btn' : 'rl-btn rl-btn--primary rl-scenario-play-btn'}
            onClick={() => onPlay(solver.plan && solver.report ? solver.report.scenario : scenario)}
          >
            ▶ Play Scenario{countdownEnabled ? ' (3s Countdown)' : ''}
          </button>
        </div>
      </div>
    </div>
  );
};
