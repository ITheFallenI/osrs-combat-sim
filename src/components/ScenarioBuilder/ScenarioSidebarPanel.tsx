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

  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Scenario Builder</h2>
        {activeCustomScenario && <span className="rl-panel-header__badge">Active</span>}
      </div>

      <div className="rl-panel-scroll">
        <div className="rl-card">
          <div className="rl-card__title">Arena</div>
          <div className="rl-btn-row">
            <button
              type="button"
              className={`rl-btn rl-btn--sm${scenario.arena === 'colosseum' ? ' rl-btn--primary' : ''}`}
              onClick={() => switchArena('colosseum')}
            >
              Colosseum
            </button>
            <button
              type="button"
              className={`rl-btn rl-btn--sm${scenario.arena === 'inferno' ? ' rl-btn--primary' : ''}`}
              onClick={() => switchArena('inferno')}
            >
              Inferno
            </button>
          </div>

          <p className="rl-card__muted">
            Player: ({scenario.playerTile[0]}, {scenario.playerTile[1]}) ·{' '}
            <strong style={{ color: '#e8e8e8' }}>{scenario.placements.length}</strong> mobs placed
            {scenario.arena === 'colosseum' && scenario.reinforcements && scenario.reinforcements.length > 0 && (
              <>
                <br />
                T+66 Reinforce: <strong style={{ color: '#d4a656' }}>{scenario.reinforcements.length}</strong>
              </>
            )}
          </p>

          <button type="button" className="rl-btn rl-btn--primary rl-btn--full" onClick={onOpenModal}>
            Open Placement Grid
          </button>

          {scenario.arena === 'colosseum' && onSolveWave && (
            <button
              type="button"
              className="rl-btn rl-btn--full"
              style={{ borderColor: '#00b8d4', color: '#64e8ff' }}
              onClick={onSolveWave}
              title="Compare routes for the current scenario"
            >
              Solve in 2D / 3D
            </button>
          )}

          <button
            type="button"
            className="rl-btn rl-btn--full"
            style={{ borderColor: '#dc8a00', color: '#f0b84c' }}
            onClick={() => onPlayScenario(scenario)}
          >
            ▶ Play{(scenario.countdownSeconds ?? 3) > 0 ? ' (3s Countdown)' : ''}
          </button>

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
          <div className="rl-card">
            <div className="rl-card__title">Colosseum Hard Spawns ({filteredPresets.length})</div>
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
          </div>
        )}

        {/* Quick mob summary */}
        {scenario.placements.length > 0 && (
          <div className="rl-card">
            <div className="rl-card__title">Current Placements</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {scenario.placements.map((p) => {
                const entry = scenarioNpcCatalogEntry(p.kind, p.manticoreMode);
                const delay = p.spawnDelayTicks ?? 0;
                return (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 4,
                      fontSize: 11,
                      padding: '2px 5px',
                      background: '#242424',
                      borderLeft: `3px solid ${entry.color}`,
                    }}
                  >
                    <span style={{ color: '#ddd', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.label}
                    </span>
                    <span style={{ color: '#999', flexShrink: 0 }}>
                      {delay > 0 ? `+${delay}t · ` : ''}
                      {p.x},{p.y}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Saved Scenarios */}
        <div className="rl-card">
          <div className="rl-card__title">Saved Scenarios ({savedScenarios.length})</div>
          {savedScenarios.length === 0 ? (
            <p className="rl-card__muted">
              Open the Placement Grid to build a Colosseum or Inferno solve and save it here for 1-click drills.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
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
        </div>
      </div>
    </div>
  );
};
