import type React from 'react';
import { useEffect, useState } from 'react';
import type { EncounterModifierSelection, EncounterModifierTier } from '../../core/encounters/encounterFactory';
import {
  COLOSSEUM_MODIFIERS,
  type ColosseumModifierId,
  SIMULATED_COLOSSEUM_MODIFIER_IDS,
} from '../../encounters/colosseum/modifiers/definitions';

const SIMULATED_DEFINITIONS = SIMULATED_COLOSSEUM_MODIFIER_IDS.map(
  (id) => COLOSSEUM_MODIFIERS.find((def) => def.id === id)!,
);

const TIER_LABELS: readonly string[] = ['I', 'II', 'III'];
const DOOM_LETHAL_STACKS: Readonly<Record<EncounterModifierTier, number>> = { 1: 15, 2: 10, 3: 5 };

export interface LiveColosseumModifiersCardProps {
  /** Whether edits apply immediately to a live Fortis Colosseum fight vs. a draft scenario. */
  readonly mode: 'live' | 'draft';
  readonly modifiers: EncounterModifierSelection;
  readonly doomStacks?: number;
  readonly disabled?: boolean;
  readonly defaultExpanded?: boolean;
  readonly autoExpandOnLive?: boolean;
  readonly onChange: (next: EncounterModifierSelection) => void;
  readonly onResetDoom?: () => void;
}

export const LiveColosseumModifiersCard: React.FC<LiveColosseumModifiersCardProps> = ({
  mode,
  modifiers,
  doomStacks = 0,
  disabled = false,
  defaultExpanded = true,
  autoExpandOnLive = true,
  onChange,
  onResetDoom,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  useEffect(() => {
    if (mode === 'live' && autoExpandOnLive) setExpanded(true);
  }, [mode, autoExpandOnLive]);

  const activeEntries = Object.entries(modifiers).filter(([, tier]) => typeof tier === 'number' && tier > 0);
  const activeCount = activeEntries.length;
  const doomTier = modifiers.doom;

  const setTier = (id: ColosseumModifierId, tier: 0 | EncounterModifierTier) => {
    if (disabled) return;
    const next: Record<string, EncounterModifierTier> = {};
    for (const [key, value] of Object.entries(modifiers)) {
      if (value && key !== id) next[key] = value;
    }
    if (tier !== 0) next[id] = tier;
    onChange(next as EncounterModifierSelection);
  };

  return (
    <div className="rl-card rl-live-mods-card">
      <div className="rl-live-mods-head">
        <button
          type="button"
          className="rl-live-mods-toggle"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
        >
          <span className="rl-live-mods-caret">{expanded ? '▾' : '▸'}</span>
          <span className="rl-card__title" style={{ margin: 0 }}>
            {mode === 'live' ? 'Live Modifiers' : 'Scenario Modifiers'}
          </span>
          {activeCount > 0 && <span className="rl-live-mods-count">{activeCount}</span>}
        </button>
        <div className="rl-live-mods-head__right">
          {mode === 'live' && <span className="rl-live-mods-badge">Live</span>}
          {activeCount > 0 && !disabled && (
            <button
              type="button"
              className="rl-btn rl-btn--sm"
              style={{ padding: '1px 5px', fontSize: 10 }}
              title="Turn off all modifiers"
              onClick={() => onChange({})}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <>
          {mode === 'live' && doomTier && (
            <div className="rl-live-doom-bar">
              <span>
                Doom stacks:{' '}
                <strong style={{ color: doomStacks >= DOOM_LETHAL_STACKS[doomTier] - 2 ? '#ff6b6b' : '#f0b84c' }}>
                  {doomStacks} / {DOOM_LETHAL_STACKS[doomTier]}
                </strong>
              </span>
              {onResetDoom && doomStacks > 0 && !disabled && (
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  style={{ padding: '1px 6px', fontSize: 10 }}
                  onClick={onResetDoom}
                >
                  Reset
                </button>
              )}
            </div>
          )}

          <div className="rl-live-mods-list">
            {SIMULATED_DEFINITIONS.map((def) => {
              const currentTier: number = modifiers[def.id] ?? 0;
              const maxTier = def.tiers.length;
              const tooltip =
                currentTier > 0
                  ? `${def.name} ${TIER_LABELS[currentTier - 1]}: ${def.tiers[currentTier - 1]}`
                  : `${def.name}: ${def.summary}`;

              return (
                <div
                  key={def.id}
                  className={`rl-live-mod-row${currentTier > 0 ? ' rl-live-mod-row--active' : ''}`}
                  title={tooltip}
                >
                  <div className="rl-live-mod-row__info">
                    <img src={def.icon} alt="" className="rl-live-mod-row__icon" />
                    <span className="rl-live-mod-row__name">{def.name}</span>
                  </div>
                  <div className="rl-live-mod-pills" data-modifier-id={def.id}>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`${def.name} Off`}
                      aria-pressed={currentTier === 0}
                      className={`rl-mod-pill${currentTier === 0 ? ' rl-mod-pill--off-active' : ''}`}
                      onClick={() => setTier(def.id, 0)}
                    >
                      Off
                    </button>
                    {maxTier === 1 ? (
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={`${def.name} On`}
                        aria-pressed={currentTier === 1}
                        className={`rl-mod-pill${currentTier === 1 ? ' rl-mod-pill--active' : ''}`}
                        title={def.tiers[0]}
                        onClick={() => setTier(def.id, 1)}
                      >
                        On
                      </button>
                    ) : (
                      ([1, 2, 3] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          disabled={disabled}
                          aria-label={`${def.name} ${TIER_LABELS[tier - 1]}`}
                          aria-pressed={currentTier === tier}
                          className={`rl-mod-pill${currentTier === tier ? ' rl-mod-pill--active' : ''}`}
                          title={def.tiers[tier - 1]}
                          onClick={() => setTier(def.id, tier)}
                        >
                          {TIER_LABELS[tier - 1]}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="rl-live-mods-note">
            {mode === 'live'
              ? 'Applies live without restarting. Quartet spawns live on Sol; Dynamic Duo applies next wave. Mantimayhem is unsimulated.'
              : 'Selected modifiers apply when you Play this Colosseum scenario. Mantimayhem is unsimulated.'}
          </p>
        </>
      )}
    </div>
  );
};
