import type React from 'react';
import { ESC_PRIORITY, useEscapeLayer } from '../../hooks/useEscapeLayer';

export interface EscapeMenuModalProps {
  readonly open: boolean;
  readonly isLobby: boolean;
  readonly encounterName: string;
  readonly restartLabel?: string;
  readonly replaying: boolean;
  readonly onResume: () => void;
  readonly onRestart?: () => void;
  readonly onReturnToLobby: () => void;
  readonly onOpenEncounters: () => void;
  readonly onOpenColosseumSolver?: () => void;
  readonly onOpenScenarioBuilder: () => void;
  readonly onOpenInventorySetups: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenShortcuts: () => void;
  readonly onExitApp?: () => void;
}

export const EscapeMenuModal: React.FC<EscapeMenuModalProps> = ({
  open,
  isLobby,
  encounterName,
  restartLabel,
  replaying,
  onResume,
  onRestart,
  onReturnToLobby,
  onOpenEncounters,
  onOpenColosseumSolver,
  onOpenScenarioBuilder,
  onOpenInventorySetups,
  onOpenSettings,
  onOpenShortcuts,
  onExitApp,
}) => {
  useEscapeLayer(ESC_PRIORITY.ENCOUNTER_PICKER, open, onResume);

  if (!open) return null;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is handled by useEscapeLayer
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop dismiss for pointer-driven menu
    <div
      className="rl-esc-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onResume();
      }}
    >
      <div className="rl-esc-dialog" role="dialog" aria-modal="true" aria-label="Game Menu">
        <div className="rl-esc-head">
          <span className="rl-esc-head__eyebrow">{isLobby ? 'MENU' : 'PAUSED'}</span>
          <h2 className="rl-esc-head__title">{isLobby ? 'Practice Arena Lobby' : encounterName}</h2>
        </div>

        <div className="rl-esc-body">
          <button type="button" className="rl-btn rl-btn--primary rl-esc-btn" onClick={onResume}>
            <span>Resume</span>
            <span className="rl-esc-btn__key">Esc</span>
          </button>

          {!isLobby && onRestart && !replaying && (
            <button type="button" className="rl-btn rl-esc-btn" onClick={onRestart}>
              <span>{restartLabel ?? 'Restart Fight'}</span>
              <span className="rl-esc-btn__key">Ctrl+R</span>
            </button>
          )}

          {!isLobby && (
            <button type="button" className="rl-btn rl-esc-btn" onClick={onReturnToLobby}>
              <span>Return to Lobby</span>
            </button>
          )}

          <hr className="rl-esc-sep" />

          <button type="button" className="rl-btn rl-esc-btn" onClick={onOpenEncounters}>
            <span>Switch Encounter</span>
            <span className="rl-esc-btn__key">Ctrl+K</span>
          </button>

          <button type="button" className="rl-btn rl-esc-btn" onClick={onOpenScenarioBuilder}>
            <span>Scenario Builder</span>
          </button>

          {onOpenColosseumSolver && (
            <button type="button" className="rl-btn rl-esc-btn" onClick={onOpenColosseumSolver}>
              <span>Colosseum Solver</span>
            </button>
          )}

          <button type="button" className="rl-btn rl-esc-btn" onClick={onOpenInventorySetups}>
            <span>Inventory Setups</span>
          </button>

          <button type="button" className="rl-btn rl-esc-btn" onClick={onOpenSettings}>
            <span>RuneLite &amp; Settings</span>
          </button>

          <button type="button" className="rl-btn rl-esc-btn" onClick={onOpenShortcuts}>
            <span>Keyboard Shortcuts</span>
          </button>

          {onExitApp && (
            <>
              <hr className="rl-esc-sep" />
              <button type="button" className="rl-btn rl-esc-btn rl-esc-btn--danger" onClick={onExitApp}>
                <span>Exit RuneLite</span>
                <span className="rl-esc-btn__key">Alt+F4</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
