import type React from 'react';
import {
  type CustomScenarioConfig,
  createDefaultScenario,
  generateRandomScenario,
  type SavedScenarioEntry,
  type ScenarioArenaId,
  scenarioNpcCatalogEntry,
} from '../../scenario/customScenario';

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
  readonly onDeleteSaved: (id: string) => void;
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
  onDeleteSaved,
}) => {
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
          </p>

          <button type="button" className="rl-btn rl-btn--primary rl-btn--full" onClick={onOpenModal}>
            Open Placement Grid
          </button>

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

        {/* Quick mob summary */}
        {scenario.placements.length > 0 && (
          <div className="rl-card">
            <div className="rl-card__title">Current Placements</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {scenario.placements.map((p) => {
                const entry = scenarioNpcCatalogEntry(p.kind, p.manticoreMode);
                return (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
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
