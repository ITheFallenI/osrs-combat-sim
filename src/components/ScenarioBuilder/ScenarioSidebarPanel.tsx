import type React from 'react';
import { useMemo, useState } from 'react';
import type { EncounterModifierSelection } from '../../core/encounters/encounterFactory';
import {
  COLOSSEUM_PRESET_CATEGORIES,
  COLOSSEUM_SPAWN_PRESETS,
  type ColosseumPresetCategory,
} from '../../scenario/colosseumPresets';
import {
  type CustomScenarioConfig,
  createDefaultScenario,
  generateRandomScenario,
  type SavedScenarioEntry,
  type ScenarioArenaId,
  scenarioNpcCatalogEntry,
} from '../../scenario/customScenario';
import { LiveColosseumModifiersCard } from '../RuneLiteShell/LiveColosseumModifiersCard';
import './ScenarioBuilderModal.css';

export interface ScenarioSidebarPanelProps {
  readonly scenario: CustomScenarioConfig;
  readonly activeCustomScenario: boolean;
  readonly savedScenarios: readonly SavedScenarioEntry[];
  readonly canLoadCurrentFight: boolean;
  readonly onChangeScenario: (next: CustomScenarioConfig) => void;
  readonly onOpenModal: () => void;
  readonly onPlayScenario: (scenario: CustomScenarioConfig) => void;
  readonly onExitCustomScenario: () => void;
  readonly onLoadCurrentFight: () => void;
  readonly onSolveWave?: () => void;
  readonly onDeleteSaved: (id: string) => void;
  readonly liveColosseumModifiers?: {
    readonly modifiers: EncounterModifierSelection;
    readonly doomStacks: number;
    readonly disabled?: boolean;
    readonly onChange: (next: EncounterModifierSelection) => void;
    readonly onResetDoom: () => void;
  };
}

interface CollapsibleSidebarCardProps {
  readonly title: string;
  readonly count?: number;
  readonly defaultExpanded?: boolean;
  readonly children: React.ReactNode;
}

const CollapsibleSidebarCard: React.FC<CollapsibleSidebarCardProps> = ({
  title,
  count,
  defaultExpanded = true,
  children,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <div className="rl-card">
      <div className="rl-live-mods-head">
        <button
          type="button"
          className="rl-live-mods-toggle"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
        >
          <span className="rl-live-mods-caret">{expanded ? '▾' : '▸'}</span>
          <span className="rl-card__title" style={{ margin: 0 }}>
            {title}
            {count !== undefined ? ` (${count})` : ''}
          </span>
        </button>
      </div>
      <div className="rl-card-collapsible-body" hidden={!expanded}>
        {children}
      </div>
    </div>
  );
};

export const ScenarioSidebarPanel: React.FC<ScenarioSidebarPanelProps> = ({
  scenario,
  activeCustomScenario,
  savedScenarios,
  canLoadCurrentFight,
  onChangeScenario,
  onOpenModal,
  onPlayScenario,
  onExitCustomScenario,
  onLoadCurrentFight,
  onSolveWave,
  onDeleteSaved,
  liveColosseumModifiers,
}) => {
  const [presetCategory, setPresetCategory] = useState<'all' | ColosseumPresetCategory>('all');

  const filteredPresets = useMemo(
    () =>
      presetCategory === 'all'
        ? COLOSSEUM_SPAWN_PRESETS
        : COLOSSEUM_SPAWN_PRESETS.filter((preset) => preset.category === presetCategory),
    [presetCategory],
  );

  const switchArena = (arena: ScenarioArenaId) => {
    if (arena === scenario.arena) return;
    onChangeScenario(createDefaultScenario(arena));
  };

  const reinfCount = scenario.arena === 'colosseum' ? (scenario.reinforcements?.length ?? 0) : 0;

  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Scenario Builder</h2>
        {activeCustomScenario && <span className="rl-panel-header__badge">Active</span>}
      </div>

      <div className="rl-panel-scroll">
        <div className="rl-card">
          <div className="rl-arena-header-row">
            <div className="rl-card__title" style={{ margin: 0 }}>
              Arena
            </div>
            <div className="rl-arena-switch">
              <button
                type="button"
                className={`rl-arena-switch__btn${scenario.arena === 'colosseum' ? ' rl-arena-switch__btn--active' : ''}`}
                onClick={() => switchArena('colosseum')}
              >
                Colosseum
              </button>
              <button
                type="button"
                className={`rl-arena-switch__btn${scenario.arena === 'inferno' ? ' rl-arena-switch__btn--active' : ''}`}
                onClick={() => switchArena('inferno')}
              >
                Inferno
              </button>
            </div>
          </div>

          <div className="rl-sidebar-stat-strip">
            <span className="rl-sidebar-stat-chip">
              Player ({scenario.playerTile[0]}, {scenario.playerTile[1]})
            </span>
            <span className="rl-sidebar-stat-chip">
              <strong>{scenario.placements.length}</strong> mobs
            </span>
            {reinfCount > 0 && (
              <span className="rl-sidebar-stat-chip rl-sidebar-stat-chip--warn">+{reinfCount} T+66</span>
            )}
          </div>

          <div className="rl-sidebar-cta-stack">
            <button type="button" className="rl-btn rl-btn--primary rl-btn--full" onClick={onOpenModal}>
              Open Placement Grid
            </button>

            <div className="rl-btn-row">
              {scenario.arena === 'colosseum' && onSolveWave && (
                <button
                  type="button"
                  className="rl-btn rl-btn--solve"
                  onClick={onSolveWave}
                  title="Compare routes for the current scenario"
                >
                  Solve in 2D / 3D
                </button>
              )}
              <button type="button" className="rl-btn rl-btn--play" onClick={() => onPlayScenario(scenario)}>
                ▶ Play{(scenario.countdownSeconds ?? 3) > 0 ? ' (3s Countdown)' : ''}
              </button>
            </div>

            <div className="rl-btn-row">
              <button
                type="button"
                className="rl-btn rl-btn--sm"
                onClick={() => onChangeScenario(generateRandomScenario(scenario.arena))}
              >
                Random Stack
              </button>
              {canLoadCurrentFight && (
                <button type="button" className="rl-btn rl-btn--sm" onClick={onLoadCurrentFight}>
                  Copy Live
                </button>
              )}
            </div>

            {activeCustomScenario && (
              <button type="button" className="rl-btn rl-btn--sm rl-btn--full" onClick={onExitCustomScenario}>
                Return to Normal Waves
              </button>
            )}
          </div>
        </div>

        {/* Live Colosseum Modifiers (edits running fight in real time, or attaches to draft scenario) */}
        {scenario.arena === 'colosseum' && (
          <LiveColosseumModifiersCard
            mode={liveColosseumModifiers ? 'live' : 'draft'}
            modifiers={
              liveColosseumModifiers
                ? liveColosseumModifiers.modifiers
                : {
                    ...(scenario.modifiers ?? {}),
                    ...(scenario.redFlag ? { redFlag: 1 } : {}),
                  }
            }
            doomStacks={liveColosseumModifiers?.doomStacks ?? 0}
            disabled={liveColosseumModifiers?.disabled}
            defaultExpanded={Boolean(liveColosseumModifiers)}
            onChange={(next) => {
              if (liveColosseumModifiers) {
                liveColosseumModifiers.onChange(next);
              } else {
                const { modifiers: _oldMods, ...rest } = scenario;
                onChangeScenario({
                  ...rest,
                  redFlag: Boolean(next.redFlag),
                  ...(Object.keys(next).length > 0 ? { modifiers: next } : {}),
                });
              }
            }}
            onResetDoom={liveColosseumModifiers?.onResetDoom}
          />
        )}

        {/* Curated Fortis Colosseum Hard-Spawn Presets */}
        {scenario.arena === 'colosseum' && (
          <CollapsibleSidebarCard title="Colosseum Hard Spawns" count={filteredPresets.length}>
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
            <div className="rl-preset-list rl-preset-list--sidebar">
              {filteredPresets.map((preset) => (
                <div key={preset.id} className="rl-preset-row">
                  <div className="rl-preset-row__head">
                    <span className="rl-preset-row__name" title={preset.name}>
                      {preset.shortName}
                    </span>
                    <span
                      className={`rl-preset-badge rl-preset-badge--${preset.difficulty.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      {preset.difficulty}
                    </span>
                  </div>
                  <div className="rl-preset-row__summary" title={preset.tip}>
                    {preset.summary}
                  </div>
                  <div className="rl-preset-row__actions">
                    <button
                      type="button"
                      className="rl-btn rl-btn--sm"
                      title={`Inspect ${preset.name} on the placement grid`}
                      onClick={() => {
                        onChangeScenario(preset.scenario);
                        onOpenModal();
                      }}
                    >
                      Grid
                    </button>
                    <button
                      type="button"
                      className="rl-btn rl-btn--primary rl-btn--sm"
                      title={`Play ${preset.name}`}
                      onClick={() => {
                        onChangeScenario(preset.scenario);
                        onPlayScenario(preset.scenario);
                      }}
                    >
                      ▶ Play
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleSidebarCard>
        )}

        {/* Quick mob summary */}
        {scenario.placements.length > 0 && (
          <CollapsibleSidebarCard title="Current Placements" count={scenario.placements.length}>
            <div className="rl-sidebar-placement-list">
              {scenario.placements.map((p) => {
                const entry = scenarioNpcCatalogEntry(p.kind, p.manticoreMode);
                const delay = p.spawnDelayTicks ?? 0;
                return (
                  <div key={p.id} className="rl-sidebar-placement-row" style={{ borderLeftColor: entry.color }}>
                    <span className="rl-sidebar-placement-row__name">{entry.label}</span>
                    <span className="rl-sidebar-placement-row__meta">
                      {delay > 0 ? `+${delay}t · ` : ''}
                      {p.x},{p.y}
                    </span>
                  </div>
                );
              })}
            </div>
          </CollapsibleSidebarCard>
        )}

        {/* Saved Scenarios */}
        <CollapsibleSidebarCard title="Saved Scenarios" count={savedScenarios.length}>
          {savedScenarios.length === 0 ? (
            <p className="rl-card__muted">
              Open the Placement Grid to build a Colosseum or Inferno solve and save it here for 1-click drills.
            </p>
          ) : (
            <div className="rl-sidebar-saved-list">
              {savedScenarios.map((entry) => (
                <div key={entry.id} className="rl-encounter-row">
                  <div className="rl-encounter-row__meta">
                    <span className="rl-encounter-row__name" title={entry.name}>
                      {entry.name}
                    </span>
                    <span className="rl-encounter-row__sub">
                      {entry.scenario.arena === 'colosseum' ? 'Colosseum' : 'Inferno'} ·{' '}
                      {entry.scenario.placements.length} mobs
                    </span>
                  </div>
                  <div className="rl-encounter-row__actions">
                    <button
                      type="button"
                      className="rl-btn rl-btn--sm"
                      title="Edit in grid"
                      onClick={() => {
                        onChangeScenario(entry.scenario);
                        onOpenModal();
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="rl-btn rl-btn--primary rl-btn--sm"
                      title="Play scenario"
                      onClick={() => {
                        onChangeScenario(entry.scenario);
                        onPlayScenario(entry.scenario);
                      }}
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      className="rl-btn rl-btn--sm"
                      title="Delete saved scenario"
                      onClick={() => onDeleteSaved(entry.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CollapsibleSidebarCard>
      </div>
    </div>
  );
};
