import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EncounterCommand } from '../../core/encounters/commands';
import type { EncounterDescriptor, EncounterModifierSelection } from '../../core/encounters/encounterFactory';
import type { ApplyBossHpPreset, DebugActionInfo, MechanicsToggleInfo } from '../../core/encounters/types';
import type { SimulationEngine } from '../../core/SimulationEngine';
import { encounterRegistry } from '../../encounters/registry';
import { DEFAULT_RUNELITE_IMPORT_SELECTION } from '../../runelite/applyRuneliteProfile';
import type {
  ElectronUpdateState,
  ParsedRuneliteProfile,
  RuneliteContainMode,
  RuneliteExpandResizeType,
  RuneliteImportSelection,
  RuneliteKeybind,
  RuneliteProfileEntry,
  RuneliteShellSettings,
  RuneliteSidebarSide,
} from '../../runelite/types';
import {
  computeSidebarWidth,
  keybindFromKeyboardEvent,
  RUNELITE_TITLEBAR_HEIGHT,
} from '../../runelite/useRuneliteShellSettings';
import type { ReplayPracticeControls } from '../../types/replayPractice';
import type { SetupContextControls } from '../../types/setupContext';
import type { MechanicsConfig, SimulationState } from '../../types/simulation';
import { encounterRailDescriptors } from '../EncounterPicker';
import { KeybindingsContent } from '../GamePanel/KeybindingsContent';
import { usePracticeControls } from '../hudModel';
import { PracticePane, type PracticeTab } from '../launcher/PracticePane';
import { LiveColosseumModifiersCard } from './LiveColosseumModifiersCard';

const GAME_SIZE_PRESETS = [
  { label: 'Fixed (765×503)', width: 765, height: 503 },
  { label: '720p (1280×720)', width: 1280, height: 720 },
  { label: '1558×876', width: 1558, height: 876 },
  { label: '1080p (1920×1080)', width: 1920, height: 1080 },
] as const;

/* ============================================================================
   1. Encounters Sidebar Panel
   ============================================================================ */

export interface EncountersSidebarPanelProps {
  readonly activeEncounterKind: string;
  readonly activeDisplayName: string;
  readonly isLobby: boolean;
  readonly onExplore: () => void;
  readonly onQuickSearch: () => void;
  readonly onReturnToLobby: () => void;
  readonly onEnterEncounter: (kind: string) => void;
  readonly onConfigureEncounter: (kind: string, displayName: string, description: string) => void;
  readonly onOpenLessons?: () => void;
}

export const EncountersSidebarPanel: React.FC<EncountersSidebarPanelProps> = ({
  activeEncounterKind,
  activeDisplayName,
  isLobby,
  onExplore,
  onQuickSearch,
  onReturnToLobby,
  onEnterEncounter,
  onConfigureEncounter,
  onOpenLessons,
}) => {
  const [query, setQuery] = useState('');

  const descriptors = useMemo<readonly EncounterDescriptor[]>(() => encounterRailDescriptors(encounterRegistry), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return descriptors;
    return descriptors.filter((d) => d.displayName.toLowerCase().includes(q) || d.kind.toLowerCase().includes(q));
  }, [descriptors, query]);

  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Encounters</h2>
        <span className="rl-panel-header__badge">{descriptors.length}</span>
      </div>
      <div className="rl-panel-scroll">
        <div className="rl-card">
          <div className="rl-card__title">{isLobby ? 'Lobby' : 'Active Fight'}</div>
          <div className="rl-encounter-row__name">{isLobby ? 'Practice Arena Lobby' : activeDisplayName}</div>
          <div className="rl-btn-row">
            <button type="button" className="rl-btn rl-btn--primary rl-btn--sm" onClick={onExplore}>
              Gallery
            </button>
            <button type="button" className="rl-btn rl-btn--sm" onClick={onQuickSearch} title="Quick search (Ctrl+K)">
              Search
            </button>
            {!isLobby && (
              <button type="button" className="rl-btn rl-btn--sm" onClick={onReturnToLobby}>
                Lobby
              </button>
            )}
          </div>
          {onOpenLessons && (
            <button type="button" className="rl-btn rl-btn--sm rl-btn--full" onClick={onOpenLessons}>
              Guided Lessons &amp; Tours
            </button>
          )}
        </div>

        <input
          type="search"
          className="rl-search-input"
          placeholder="Filter bosses..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className="rl-encounter-list">
          {filtered.map((desc) => {
            const isActive =
              activeEncounterKind === desc.kind ||
              Boolean(desc.variants?.some((v) => v.encounterKind === activeEncounterKind));
            return (
              <div key={desc.kind} className={`rl-encounter-row${isActive ? ' rl-encounter-row--active' : ''}`}>
                <div className="rl-encounter-row__meta">
                  <span className="rl-encounter-row__name" title={desc.displayName}>
                    {desc.displayName}
                  </span>
                  <span className="rl-encounter-row__sub">
                    {desc.isWorkInProgress ? 'Beta' : 'Boss'}
                    {desc.variants && desc.variants.length > 1 ? ` · ${desc.variants.length} modes` : ''}
                  </span>
                </div>
                <div className="rl-encounter-row__actions">
                  <button
                    type="button"
                    className="rl-btn rl-btn--sm"
                    title={`Configure ${desc.displayName}`}
                    onClick={() => onConfigureEncounter(desc.kind, desc.displayName, desc.description)}
                  >
                    Gear
                  </button>
                  <button
                    type="button"
                    className="rl-btn rl-btn--primary rl-btn--sm"
                    title={`Start ${desc.displayName}`}
                    onClick={() => onEnterEncounter(desc.kind)}
                  >
                    Fight
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   2. Practice & Actions Sidebar Panel
   ============================================================================ */

export interface PracticeSidebarPanelProps {
  readonly isLobby: boolean;
  readonly onRestart?: () => void;
  readonly restartShortcutTargetsSession?: boolean;
  readonly replaying: boolean;
  readonly engine?: SimulationEngine;
  readonly simulationState: SimulationState;
  readonly mechanicsConfig: MechanicsConfig;
  readonly onMechanicsConfigChange: (config: MechanicsConfig) => void;
  readonly setupContext?: SetupContextControls;
  readonly mechanicsToggles: readonly MechanicsToggleInfo[];
  readonly debugActions: readonly DebugActionInfo[];
  readonly onExecuteEncounterCommand: (command: EncounterCommand) => void;
  readonly onSetBossHp: (hp: number) => void;
  readonly onApplyBossHpPreset?: ApplyBossHpPreset;
  readonly onOpenModifiers?: () => void;
  readonly onOpenLessons?: () => void;
  readonly onExplore: () => void;
  readonly liveColosseumModifiers?: {
    readonly modifiers: EncounterModifierSelection;
    readonly doomStacks: number;
    readonly onChange: (next: EncounterModifierSelection) => void;
    readonly onResetDoom: () => void;
  };
}

export const PracticeSidebarPanel: React.FC<PracticeSidebarPanelProps> = ({
  isLobby,
  onRestart,
  restartShortcutTargetsSession,
  replaying,
  engine,
  simulationState,
  mechanicsConfig,
  onMechanicsConfigChange,
  setupContext,
  mechanicsToggles,
  debugActions,
  onExecuteEncounterCommand,
  onSetBossHp,
  onApplyBossHpPreset,
  onOpenModifiers,
  onOpenLessons,
  onExplore,
  liveColosseumModifiers,
}) => {
  const [practiceTab, setPracticeTab] = useState<PracticeTab>('setup');
  const practice = usePracticeControls({ engine, mechanicsToggles, simulationState });

  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Practice</h2>
        {replaying && <span className="rl-panel-header__badge">Replay</span>}
      </div>

      {isLobby ? (
        <div className="rl-panel-scroll">
          <div className="rl-card">
            <div className="rl-card__title">No Active Fight</div>
            <p className="rl-card__muted">
              Enter a boss encounter from the Encounters tab or click a statue in the lobby to adjust mechanics, boss
              HP, and live DPS readouts.
            </p>
            <button type="button" className="rl-btn rl-btn--primary rl-btn--full" onClick={onExplore}>
              Explore Encounters
            </button>
          </div>
        </div>
      ) : (
        <div className="rl-practice-host">
          <PracticePane
            tab={practiceTab}
            onTabChange={setPracticeTab}
            replaying={replaying}
            engine={engine}
            simulationState={simulationState}
            practice={practice}
            mechanicsConfig={mechanicsConfig}
            onMechanicsConfigChange={onMechanicsConfigChange}
            setupContext={setupContext}
            onSetBossHp={onSetBossHp}
            onApplyBossHpPreset={onApplyBossHpPreset}
            onExecuteEncounterCommand={onExecuteEncounterCommand}
            onRestart={onRestart}
            restartShortcutTargetsSession={restartShortcutTargetsSession}
          />
          {!replaying && liveColosseumModifiers && (
            <div style={{ padding: '6px', borderTop: '1px solid #171717', background: '#1e1e1e' }}>
              <LiveColosseumModifiersCard
                mode="live"
                defaultExpanded={false}
                autoExpandOnLive={false}
                modifiers={liveColosseumModifiers.modifiers}
                doomStacks={liveColosseumModifiers.doomStacks}
                onChange={liveColosseumModifiers.onChange}
                onResetDoom={liveColosseumModifiers.onResetDoom}
              />
            </div>
          )}
          {!replaying && (debugActions.length > 0 || onOpenModifiers || onOpenLessons) && (
            <div
              style={{
                padding: '6px',
                borderTop: '1px solid #171717',
                background: '#1e1e1e',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {debugActions.length > 0 && (
                <>
                  <div className="rl-card__title">Encounter Actions</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {debugActions.map((action) => (
                      <button
                        key={JSON.stringify(action.command)}
                        type="button"
                        className="rl-btn rl-btn--sm"
                        title={action.label}
                        onClick={() => onExecuteEncounterCommand(action.command)}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {(onOpenModifiers || onOpenLessons) && (
                <div className="rl-btn-row">
                  {onOpenModifiers && (
                    <button type="button" className="rl-btn rl-btn--sm" onClick={onOpenModifiers}>
                      Modifiers
                    </button>
                  )}
                  {onOpenLessons && (
                    <button type="button" className="rl-btn rl-btn--sm" onClick={onOpenLessons}>
                      Lessons
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   3. Loadout & Keybinds Sidebar Panel
   ============================================================================ */

export interface LoadoutSidebarPanelProps {
  readonly isLobby: boolean;
  readonly encounterName: string;
  readonly replaying: boolean;
  readonly onOpenLoadout?: () => void;
  readonly onOpenModifiers?: () => void;
  readonly onExplore: () => void;
  readonly exportEncounterGear?: () => string;
  readonly onNotify: (message: string) => void;
}

export const LoadoutSidebarPanel: React.FC<LoadoutSidebarPanelProps> = ({
  isLobby,
  encounterName,
  replaying,
  onOpenLoadout,
  onOpenModifiers,
  onExplore,
  exportEncounterGear,
  onNotify,
}) => {
  const handleCopyGear = useCallback(() => {
    if (!exportEncounterGear) return;
    const text = exportEncounterGear();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => onNotify('Gear setup copied to clipboard.'));
    }
  }, [exportEncounterGear, onNotify]);

  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Loadout &amp; Keys</h2>
      </div>
      <div className="rl-panel-scroll">
        <div className="rl-card">
          <div className="rl-card__title">{isLobby ? 'Setup' : encounterName}</div>
          {onOpenLoadout ? (
            <button
              type="button"
              className="rl-btn rl-btn--primary rl-btn--full"
              disabled={replaying}
              onClick={onOpenLoadout}
            >
              Edit Gear &amp; Inventory
            </button>
          ) : (
            <button type="button" className="rl-btn rl-btn--primary rl-btn--full" onClick={onExplore}>
              Choose Encounter Setup
            </button>
          )}
          <div className="rl-btn-row">
            {onOpenModifiers && (
              <button type="button" className="rl-btn rl-btn--sm" disabled={replaying} onClick={onOpenModifiers}>
                Modifiers
              </button>
            )}
            {exportEncounterGear && (
              <button type="button" className="rl-btn rl-btn--sm" onClick={handleCopyGear}>
                Copy Gear
              </button>
            )}
          </div>
          {replaying && <p className="rl-card__muted">Exit replay mode to edit loadout or modifiers.</p>}
        </div>

        <div className="rl-card">
          <div className="rl-card__title">Hotkeys</div>
          <KeybindingsContent compact readOnly={replaying} />
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   4. Replays Sidebar Panel
   ============================================================================ */

export interface ReplaysSidebarPanelProps {
  readonly hasRecording: boolean;
  readonly isReplaying: boolean;
  readonly notice: string | null;
  readonly onEnterReplay: () => void;
  readonly onExitReplay: () => void;
  readonly replayPractice: ReplayPracticeControls;
}

export const ReplaysSidebarPanel: React.FC<ReplaysSidebarPanelProps> = ({
  hasRecording,
  isReplaying,
  notice,
  onEnterReplay,
  onExitReplay,
  replayPractice,
}) => {
  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Replays</h2>
        {isReplaying && <span className="rl-panel-header__badge">Playing</span>}
      </div>
      <div className="rl-panel-scroll">
        <div className="rl-card">
          <div className="rl-card__title">Attempt Recording</div>
          {hasRecording ? (
            <>
              <p className="rl-card__muted">
                {isReplaying
                  ? 'Use the timeline transport at the bottom of the client to scrub tick-by-tick or take over.'
                  : 'Your current fight is recorded locally. Enter Replay to inspect every tick or retry from any moment.'}
              </p>
              <button
                type="button"
                className={`rl-btn rl-btn--full${isReplaying ? '' : ' rl-btn--primary'}`}
                onClick={isReplaying ? onExitReplay : onEnterReplay}
              >
                {isReplaying ? 'Exit Replay' : 'Open Replay'}
              </button>
            </>
          ) : (
            <p className="rl-card__muted">
              Start any boss fight to automatically record ticks, clicks, prayers, and movement.
            </p>
          )}
          {notice && (
            <p className="rl-card__muted" style={{ color: '#e6b84c' }}>
              {notice}
            </p>
          )}
        </div>

        {replayPractice.startTick !== null && (
          <div className="rl-card">
            <div className="rl-card__title">Practice Checkpoint</div>
            <p className="rl-card__muted">Practicing from tick {replayPractice.startTick}.</p>
            <div className="rl-btn-row">
              <button type="button" className="rl-btn rl-btn--primary rl-btn--sm" onClick={replayPractice.onRetry}>
                Retry (Ctrl+R)
              </button>
              <button type="button" className="rl-btn rl-btn--sm" onClick={replayPractice.onClearStart}>
                Clear
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   5. RuneLite Settings & Profile Import Panel
   ============================================================================ */

export interface RuneliteSettingsPanelProps {
  readonly shellSettings: RuneliteShellSettings;
  readonly onUpdateShellSettings: (patch: Partial<RuneliteShellSettings>) => void;
  readonly onApplyProfile: (
    profile: ParsedRuneliteProfile,
    selection: RuneliteImportSelection,
    applyWindowBounds: boolean,
  ) => readonly string[];
  readonly simulatorSettingsNode: React.ReactNode;
  readonly initialSubTab?: 'runelite' | 'simulator';
  readonly onNotify: (message: string) => void;
}

function KeybindButton({
  value,
  onChange,
}: {
  readonly value: RuneliteKeybind;
  readonly onChange: (next: RuneliteKeybind) => void;
}) {
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        setRecording(false);
        return;
      }
      const bind = keybindFromKeyboardEvent(e);
      if (bind) {
        onChange(bind);
        setRecording(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, onChange]);

  return (
    <button
      type="button"
      className={`rl-keybind-btn${recording ? ' rl-keybind-btn--recording' : ''}`}
      onClick={() => setRecording((r) => !r)}
      title="Click and press a key combination (Esc to cancel)"
    >
      {recording ? 'Press key...' : value.display}
    </button>
  );
}

export const RuneliteSettingsPanel: React.FC<RuneliteSettingsPanelProps> = ({
  shellSettings,
  onUpdateShellSettings,
  onApplyProfile,
  simulatorSettingsNode,
  initialSubTab = 'runelite',
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'runelite' | 'simulator'>(initialSubTab);
  const [widthInput, setWidthInput] = useState(String(shellSettings.gameSize.width));
  const [heightInput, setHeightInput] = useState(String(shellSettings.gameSize.height));

  // Sync numeric inputs when shellSettings.gameSize changes externally (e.g. profile import).
  useEffect(() => {
    setWidthInput(String(shellSettings.gameSize.width));
    setHeightInput(String(shellSettings.gameSize.height));
  }, [shellSettings.gameSize.width, shellSettings.gameSize.height]);

  // Local RuneLite profiles discovery
  const [profiles, setProfiles] = useState<readonly RuneliteProfileEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [loadedProfile, setLoadedProfile] = useState<ParsedRuneliteProfile | null>(null);
  const [importSelection, setImportSelection] = useState<RuneliteImportSelection>(DEFAULT_RUNELITE_IMPORT_SELECTION);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const isElectron = Boolean(window.runeliteDesktop?.isElectron);

  const refreshProfiles = useCallback(async () => {
    if (!window.runeliteDesktop) return;
    try {
      const result = await window.runeliteDesktop.listRuneliteProfiles();
      setProfiles(result.profiles);
      if (result.profiles.length > 0) {
        const chosen = result.profiles.find((p) => p.active) ?? result.profiles[0];
        setSelectedPath(chosen.path);
        const parsed = await window.runeliteDesktop.readRuneliteProfile(chosen.path, chosen.name);
        setLoadedProfile(parsed);
      }
    } catch {
      // Non-fatal if ~/.runelite is absent.
    }
  }, []);

  useEffect(() => {
    void refreshProfiles();
  }, [refreshProfiles]);

  const handleSelectProfile = async (profilePath: string) => {
    setSelectedPath(profilePath);
    if (!window.runeliteDesktop || !profilePath) return;
    const match = profiles.find((p) => p.path === profilePath);
    try {
      const parsed = await window.runeliteDesktop.readRuneliteProfile(profilePath, match?.name);
      setLoadedProfile(parsed);
      setImportStatus(null);
    } catch {
      setImportStatus('Could not read selected profile.');
    }
  };

  const handleBrowseFile = async () => {
    if (!window.runeliteDesktop) return;
    const parsed = await window.runeliteDesktop.pickRuneliteProfileFile();
    if (parsed) {
      setLoadedProfile(parsed);
      setSelectedPath(parsed.meta.path ?? '');
      setImportStatus(null);
    }
  };

  const handleImport = () => {
    if (!loadedProfile) return;
    const applied = onApplyProfile(loadedProfile, importSelection, true);
    const summary =
      applied.length > 0
        ? `Imported from ${loadedProfile.meta.name ?? 'RuneLite'}: ${applied.join(', ')}.`
        : 'Profile synced (no matching differences found).';
    setImportStatus(summary);
    onNotify(summary);
  };

  const applyGameSize = (w: number, h: number) => {
    const clampedW = Math.max(320, Math.min(7680, Math.round(w)));
    const clampedH = Math.max(240, Math.min(4320, Math.round(h)));
    onUpdateShellSettings({ gameSize: { width: clampedW, height: clampedH } });
    const sidebarW = computeSidebarWidth(shellSettings.sidebarVisible, shellSettings.activeTab);
    void window.runeliteDesktop?.resizeGameViewport({
      gameWidth: clampedW,
      gameHeight: clampedH,
      sidebarWidth: sidebarW,
      titleBarHeight: RUNELITE_TITLEBAR_HEIGHT,
    });
  };

  return (
    <div className="rl-panel-wrap">
      <div className="rl-subtabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'runelite'}
          className={`rl-subtab${subTab === 'runelite' ? ' rl-subtab--active' : ''}`}
          onClick={() => setSubTab('runelite')}
        >
          RuneLite
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'simulator'}
          className={`rl-subtab${subTab === 'simulator' ? ' rl-subtab--active' : ''}`}
          onClick={() => setSubTab('simulator')}
        >
          Simulator
        </button>
      </div>

      {subTab === 'simulator' ? (
        <div className="rl-panel-dock-host">{simulatorSettingsNode}</div>
      ) : (
        <div className="rl-panel-scroll">
          {/* Import from RuneLite Profile */}
          <div className="rl-card">
            <div className="rl-card__title">Import RuneLite Profile</div>
            {isElectron ? (
              <>
                {profiles.length > 0 ? (
                  <select
                    className="rl-select"
                    aria-label="RuneLite profile"
                    value={selectedPath}
                    onChange={(e) => void handleSelectProfile(e.target.value)}
                  >
                    {profiles.map((p) => (
                      <option key={p.path} value={p.path}>
                        {p.name}
                        {p.active ? ' (Active)' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="rl-card__muted">No profiles detected in ~/.runelite/profiles2.</p>
                )}

                <div className="rl-btn-row">
                  <button type="button" className="rl-btn rl-btn--sm" onClick={() => void refreshProfiles()}>
                    Refresh
                  </button>
                  <button type="button" className="rl-btn rl-btn--sm" onClick={() => void handleBrowseFile()}>
                    Browse .properties
                  </button>
                </div>

                {loadedProfile && (
                  <>
                    <div className="rl-import-summary">
                      <strong>{loadedProfile.meta.name ?? 'Selected Profile'}</strong>
                      <br />
                      {loadedProfile.window.gameSize
                        ? `Game: ${loadedProfile.window.gameSize.width}×${loadedProfile.window.gameSize.height}`
                        : 'Game: default'}
                      {loadedProfile.display.scalingFactor !== undefined
                        ? ` · Scale: +${loadedProfile.display.scalingFactor}%`
                        : ''}
                      <br />
                      {loadedProfile.hotkeys.sidebarToggleKey
                        ? `Sidebar: ${loadedProfile.hotkeys.sidebarToggleKey.display}`
                        : ''}
                      {loadedProfile.hotkeys.cameraUp ? ' · WASD camera' : ''}
                      {loadedProfile.plugins.inventoryTagCount > 0
                        ? ` · ${loadedProfile.plugins.inventoryTagCount} inv tags`
                        : ''}
                    </div>

                    <label className="rl-check-row">
                      <input
                        type="checkbox"
                        checked={importSelection.window}
                        onChange={(e) => setImportSelection((s) => ({ ...s, window: e.target.checked }))}
                      />
                      Window size, bounds &amp; chrome
                    </label>
                    <label className="rl-check-row">
                      <input
                        type="checkbox"
                        checked={importSelection.hotkeys}
                        onChange={(e) => setImportSelection((s) => ({ ...s, hotkeys: e.target.checked }))}
                      />
                      Hotkeys &amp; key remapping
                    </label>
                    {importSelection.hotkeys && Object.keys(loadedProfile.hotkeys.fKeys).length > 0 && (
                      <label className="rl-check-row" style={{ paddingLeft: 16 }}>
                        <input
                          type="checkbox"
                          checked={importSelection.forceFkeyRemap || Boolean(loadedProfile.hotkeys.fkeyRemap)}
                          disabled={Boolean(loadedProfile.hotkeys.fkeyRemap)}
                          onChange={(e) => setImportSelection((s) => ({ ...s, forceFkeyRemap: e.target.checked }))}
                        />
                        Remap F1–F12 to number keys
                      </label>
                    )}
                    <label className="rl-check-row">
                      <input
                        type="checkbox"
                        checked={importSelection.display}
                        onChange={(e) => setImportSelection((s) => ({ ...s, display: e.target.checked }))}
                      />
                      Stretched Mode, FPS &amp; smoothing
                    </label>
                    <label className="rl-check-row">
                      <input
                        type="checkbox"
                        checked={importSelection.plugins}
                        onChange={(e) => setImportSelection((s) => ({ ...s, plugins: e.target.checked }))}
                      />
                      Plugins (Tiles, Entity Hider, Camera)
                    </label>
                    {loadedProfile.plugins.inventoryTagCount > 0 && (
                      <label className="rl-check-row">
                        <input
                          type="checkbox"
                          checked={importSelection.inventoryTags}
                          onChange={(e) => setImportSelection((s) => ({ ...s, inventoryTags: e.target.checked }))}
                        />
                        Inventory tags ({loadedProfile.plugins.inventoryTagCount} items)
                      </label>
                    )}

                    <button type="button" className="rl-btn rl-btn--primary rl-btn--full" onClick={handleImport}>
                      Sync Settings from RuneLite
                    </button>
                  </>
                )}
                {importStatus && <div className="rl-import-status">{importStatus}</div>}
              </>
            ) : (
              <p className="rl-card__muted">
                Launch via <code>npm run desktop</code> to read local RuneLite profiles from <code>~/.runelite</code>.
              </p>
            )}
          </div>

          {/* Window Settings (mirroring RuneLiteConfig.java) */}
          <div className="rl-card">
            <div className="rl-card__title">Window Settings</div>

            <div className="rl-field-row">
              <span className="rl-field-label">Game size</span>
              <div className="rl-dim-row">
                <input
                  type="number"
                  className="rl-num-input"
                  aria-label="Game width"
                  min={320}
                  max={7680}
                  value={widthInput}
                  onChange={(e) => setWidthInput(e.target.value)}
                />
                <span className="rl-dim-x">×</span>
                <input
                  type="number"
                  className="rl-num-input"
                  aria-label="Game height"
                  min={240}
                  max={4320}
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                />
              </div>
            </div>

            <div className="rl-btn-row">
              <button
                type="button"
                className="rl-btn rl-btn--primary rl-btn--sm"
                style={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}
                onClick={() => {
                  const w = Number.parseInt(widthInput, 10);
                  const h = Number.parseInt(heightInput, 10);
                  if (Number.isFinite(w) && Number.isFinite(h)) applyGameSize(w, h);
                }}
              >
                Apply
              </button>
              <select
                className="rl-select"
                style={{ flex: 1, minWidth: 0 }}
                aria-label="Game size preset"
                value=""
                onChange={(e) => {
                  const preset = GAME_SIZE_PRESETS.find((p) => p.label === e.target.value);
                  if (preset) applyGameSize(preset.width, preset.height);
                }}
              >
                <option value="">Presets...</option>
                {GAME_SIZE_PRESETS.map((p) => (
                  <option key={p.label} value={p.label}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Resize type</span>
              <select
                className="rl-select"
                style={{ width: 122 }}
                value={shellSettings.automaticResizeType}
                onChange={(e) =>
                  onUpdateShellSettings({ automaticResizeType: e.target.value as RuneliteExpandResizeType })
                }
              >
                <option value="KEEP_GAME_SIZE">Keep game size</option>
                <option value="KEEP_WINDOW_SIZE">Keep window</option>
              </select>
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Sidebar side</span>
              <select
                className="rl-select"
                style={{ width: 96 }}
                value={shellSettings.sidebarSide}
                onChange={(e) => onUpdateShellSettings({ sidebarSide: e.target.value as RuneliteSidebarSide })}
              >
                <option value="RIGHT">Right</option>
                <option value="LEFT">Left</option>
              </select>
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Contain in screen</span>
              <select
                className="rl-select"
                style={{ width: 96 }}
                value={shellSettings.containInScreen}
                onChange={(e) => onUpdateShellSettings({ containInScreen: e.target.value as RuneliteContainMode })}
              >
                <option value="RESIZING">Resizing</option>
                <option value="ALWAYS">Always</option>
                <option value="NEVER">Never</option>
              </select>
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Lock window size</span>
              <button
                type="button"
                role="switch"
                aria-checked={shellSettings.lockWindowSize}
                className={`rl-switch${shellSettings.lockWindowSize ? ' rl-switch--on' : ''}`}
                onClick={() => onUpdateShellSettings({ lockWindowSize: !shellSettings.lockWindowSize })}
              />
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Always on top</span>
              <button
                type="button"
                role="switch"
                aria-checked={shellSettings.gameAlwaysOnTop}
                className={`rl-switch${shellSettings.gameAlwaysOnTop ? ' rl-switch--on' : ''}`}
                onClick={() => onUpdateShellSettings({ gameAlwaysOnTop: !shellSettings.gameAlwaysOnTop })}
              />
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Remember position</span>
              <button
                type="button"
                role="switch"
                aria-checked={shellSettings.rememberScreenBounds}
                className={`rl-switch${shellSettings.rememberScreenBounds ? ' rl-switch--on' : ''}`}
                onClick={() => onUpdateShellSettings({ rememberScreenBounds: !shellSettings.rememberScreenBounds })}
              />
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Encounter in title</span>
              <button
                type="button"
                role="switch"
                aria-checked={shellSettings.showEncounterInTitle}
                className={`rl-switch${shellSettings.showEncounterInTitle ? ' rl-switch--on' : ''}`}
                onClick={() => onUpdateShellSettings({ showEncounterInTitle: !shellSettings.showEncounterInTitle })}
              />
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Opacity ({shellSettings.windowOpacity}%)</span>
              <input
                type="range"
                className="rl-range"
                min={20}
                max={100}
                step={5}
                value={shellSettings.windowOpacity}
                onChange={(e) => onUpdateShellSettings({ windowOpacity: Number(e.target.value) })}
              />
            </div>
          </div>

          {/* Shell Hotkeys */}
          <div className="rl-card">
            <div className="rl-card__title">Sidebar Hotkeys</div>
            <div className="rl-field-row">
              <span className="rl-field-label">Toggle sidebar</span>
              <KeybindButton
                value={shellSettings.sidebarToggleKey}
                onChange={(sidebarToggleKey) => onUpdateShellSettings({ sidebarToggleKey })}
              />
            </div>
            <div className="rl-field-row">
              <span className="rl-field-label">Toggle panel</span>
              <KeybindButton
                value={shellSettings.panelToggleKey}
                onChange={(panelToggleKey) => onUpdateShellSettings({ panelToggleKey })}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   6. RuneLite Info Sidebar Panel
   ============================================================================ */

export interface InfoSidebarPanelProps {
  readonly lastImportedProfileName: string | null;
  readonly onOpenShortcuts: () => void;
  readonly onOpenCredits: () => void;
  readonly onOpenCacheExplorer: () => void;
}

export const InfoSidebarPanel: React.FC<InfoSidebarPanelProps> = ({
  lastImportedProfileName,
  onOpenShortcuts,
  onOpenCredits,
  onOpenCacheExplorer,
}) => {
  const [updateState, setUpdateState] = useState<ElectronUpdateState | null>(null);

  useEffect(() => {
    const desktop = window.runeliteDesktop;
    if (!desktop?.getUpdateState) return;
    let active = true;
    void desktop.getUpdateState().then((s) => {
      if (active && s) setUpdateState(s);
    });
    const unsub = desktop.onUpdateStateChange?.((s) => {
      if (active) setUpdateState(s);
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  const openUrl = (url: string) => {
    if (window.runeliteDesktop) {
      void window.runeliteDesktop.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const updateStatusText = (() => {
    if (!updateState) return null;
    switch (updateState.status) {
      case 'checking':
        return 'Checking GitHub Releases...';
      case 'downloading':
        return `Downloading v${updateState.latestVersion ?? ''} (${updateState.progress}%)...`;
      case 'downloaded':
        return `v${updateState.latestVersion ?? ''} ready — swaps automatically on close or click Restart.`;
      case 'available':
        return `v${updateState.latestVersion ?? ''} available on GitHub Releases.`;
      case 'up-to-date':
        return `Up to date (v${updateState.currentVersion}).`;
      case 'error':
        return updateState.error ?? 'Could not check for updates.';
      default:
        return `Version v${updateState.currentVersion}${updateState.isPortable ? ' (Portable)' : ''}`;
    }
  })();

  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Info</h2>
        {updateState && <span className="rl-panel-header__badge">v{updateState.currentVersion}</span>}
      </div>
      <div className="rl-panel-scroll">
        <div className="rl-card">
          <div className="rl-info-hero">
            <img src="/assets/runelite/app_logo_128.png" alt="RuneLite Combat Sim" />
            <h3 className="rl-info-hero__title">RuneLite Combat Sim</h3>
            <p className="rl-info-hero__sub">Powered by Scim.GG (MIT)</p>
          </div>
          {lastImportedProfileName && (
            <p className="rl-card__muted" style={{ textAlign: 'center' }}>
              Synced profile: <strong style={{ color: '#dc8a00' }}>{lastImportedProfileName}</strong>
            </p>
          )}
          <div className="rl-info-links">
            <button
              type="button"
              className="rl-info-icon-link"
              title="Scim.GG on GitHub"
              onClick={() => openUrl('https://github.com/scimgg/scimgg')}
            >
              <img src="/assets/runelite/github_icon.png" alt="GitHub" />
            </button>
            <button
              type="button"
              className="rl-info-icon-link"
              title="RuneLite on GitHub"
              onClick={() => openUrl('https://github.com/runelite/runelite')}
            >
              <img src="/assets/runelite/runelite_16.png" alt="RuneLite" />
            </button>
            <button
              type="button"
              className="rl-info-icon-link"
              title="OSRS Wiki"
              onClick={() => openUrl('https://oldschool.runescape.wiki/')}
            >
              <img src="/assets/runelite/wiki_icon.png" alt="Wiki" />
            </button>
            <button
              type="button"
              className="rl-info-icon-link"
              title="Scim.GG Discord"
              onClick={() => openUrl('https://discord.gg/ScjNrusYeD')}
            >
              <img src="/assets/runelite/discord_icon.png" alt="Discord" />
            </button>
          </div>
        </div>

        {window.runeliteDesktop?.checkForUpdates && updateState && (
          <div className="rl-card">
            <div className="rl-card__title">Updates</div>
            {updateStatusText && (
              <p
                className="rl-card__muted"
                style={{
                  color:
                    updateState.status === 'downloaded'
                      ? '#7ee08f'
                      : updateState.status === 'error'
                        ? '#ff8a80'
                        : undefined,
                }}
              >
                {updateStatusText}
              </p>
            )}
            <label className="rl-check-row">
              <input
                type="checkbox"
                checked={updateState.autoUpdateEnabled}
                onChange={(e) => void window.runeliteDesktop?.setAutoUpdateEnabled?.(e.target.checked)}
              />
              Auto-update on restart
            </label>
            {updateState.status === 'downloaded' ? (
              <button
                type="button"
                className="rl-btn rl-btn--primary rl-btn--full"
                onClick={() => void window.runeliteDesktop?.installUpdateAndRestart?.()}
              >
                Restart &amp; Update to v{updateState.latestVersion}
              </button>
            ) : updateState.status === 'available' && updateState.releaseUrl ? (
              <button
                type="button"
                className="rl-btn rl-btn--primary rl-btn--full"
                onClick={() => openUrl(updateState.releaseUrl!)}
              >
                Open v{updateState.latestVersion} Release
              </button>
            ) : (
              <button
                type="button"
                className="rl-btn rl-btn--full"
                disabled={updateState.status === 'checking' || updateState.status === 'downloading'}
                onClick={() => void window.runeliteDesktop?.checkForUpdates?.()}
              >
                {updateState.status === 'checking'
                  ? 'Checking...'
                  : updateState.status === 'downloading'
                    ? `Downloading (${updateState.progress}%)...`
                    : 'Check for Updates'}
              </button>
            )}
          </div>
        )}

        <div className="rl-card">
          <div className="rl-card__title">Tools</div>
          <button type="button" className="rl-btn rl-btn--full" onClick={onOpenShortcuts}>
            Keyboard Shortcuts
          </button>
          {window.runeliteDesktop && (
            <button
              type="button"
              className="rl-btn rl-btn--full"
              onClick={() => void window.runeliteDesktop?.openScreenshotsFolder()}
            >
              Open Screenshots Folder
            </button>
          )}
          <button type="button" className="rl-btn rl-btn--full" onClick={onOpenCacheExplorer}>
            Cache Explorer
          </button>
          <button type="button" className="rl-btn rl-btn--full" onClick={onOpenCredits}>
            Credits &amp; Licenses
          </button>
        </div>

        <div className="rl-card">
          <div className="rl-card__title">Attribution</div>
          <p className="rl-card__muted">
            Based on Scim.GG (MIT), with RuneLite UI styling &amp; icons (BSD-2-Clause) and OSRS Wiki data (CC BY-NC-SA
            3.0). Unofficial fan project, not affiliated with Jagex Ltd.
          </p>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   7. Debug (God Mode, Practice Aids & Overlays) Sidebar Panel
   ============================================================================ */

const DEBUG_SPEED_PRESETS = [0.5, 1, 1.5, 2] as const;

export interface DebugSidebarPanelProps {
  readonly isLobby: boolean;
  readonly activeDisplayName: string;
  readonly replaying: boolean;
  readonly simulationState: SimulationState;
  readonly mechanicsConfig: MechanicsConfig;
  readonly onMechanicsConfigChange: (config: MechanicsConfig) => void;
  readonly getEncounterMechanicsConfig: (kind: string) => MechanicsConfig;
  readonly onChangeEncounterMechanicsConfig: (kind: string, config: MechanicsConfig) => void;
  readonly autoAdvance: boolean;
  readonly onToggleAutoAdvance: () => void;
  readonly speedMultiplier: number;
  readonly onSpeedChange: (speed: number) => void;
  readonly onRestart?: () => void;
  readonly debugActions: readonly DebugActionInfo[];
  readonly onExecuteEncounterCommand: (command: EncounterCommand) => void;
  readonly showCoordinates: boolean;
  readonly onToggleCoordinates: () => void;
  readonly showNpcClickbox: boolean;
  readonly onToggleNpcClickbox: () => void;
  readonly showTickTiming: boolean;
  readonly onToggleTickTiming: () => void;
  readonly showFps: boolean;
  readonly onToggleFps: () => void;
  readonly showSoundDebug: boolean;
  readonly onToggleSoundDebug: () => void;
  readonly showCameraDebug: boolean;
  readonly onToggleCameraDebug: () => void;
  readonly showModifierKeys: boolean;
  readonly onToggleModifierKeys: () => void;
  readonly encounterDebugFlags: Readonly<Record<string, boolean | number>>;
  readonly encounterDebugFlagsInfo: readonly { readonly key: string; readonly label: string }[];
  readonly onSetEncounterDebugFlag: (key: string, value: boolean) => void;
  readonly onOpenCacheExplorer: () => void;
}

export const DebugSidebarPanel: React.FC<DebugSidebarPanelProps> = ({
  isLobby,
  activeDisplayName,
  replaying,
  simulationState,
  mechanicsConfig,
  onMechanicsConfigChange,
  getEncounterMechanicsConfig,
  onChangeEncounterMechanicsConfig,
  autoAdvance,
  onToggleAutoAdvance,
  speedMultiplier,
  onSpeedChange,
  onRestart,
  debugActions,
  onExecuteEncounterCommand,
  showCoordinates,
  onToggleCoordinates,
  showNpcClickbox,
  onToggleNpcClickbox,
  showTickTiming,
  onToggleTickTiming,
  showFps,
  onToggleFps,
  showSoundDebug,
  onToggleSoundDebug,
  showCameraDebug,
  onToggleCameraDebug,
  showModifierKeys,
  onToggleModifierKeys,
  encounterDebugFlags,
  encounterDebugFlagsInfo,
  onSetEncounterDebugFlag,
  onOpenCacheExplorer,
}) => {
  const descriptors = useMemo<readonly EncounterDescriptor[]>(() => encounterRailDescriptors(encounterRegistry), []);
  const [lobbyTargetKind, setLobbyTargetKind] = useState<string>(() =>
    descriptors.some((d) => d.kind === 'sol_heredit') ? 'sol_heredit' : (descriptors[0]?.kind ?? 'sol_heredit'),
  );

  const effectiveConfig = isLobby ? getEncounterMechanicsConfig(lobbyTargetKind) : mechanicsConfig;
  const applyConfigPatch = (patch: Partial<MechanicsConfig>) => {
    if (replaying) return;
    const next: MechanicsConfig = { ...effectiveConfig, ...patch };
    if (isLobby) {
      onChangeEncounterMechanicsConfig(lobbyTargetKind, next);
    } else {
      onMechanicsConfigChange(next);
    }
  };

  const godModeOn = effectiveConfig.infiniteHealth === true;
  const infinitePrayerOn = effectiveConfig.infinitePrayer === true;
  const infiniteSpecOn = effectiveConfig.infiniteSpecialAttack === true;
  const infiniteRunOn = effectiveConfig.infiniteStamina === true;
  const alwaysHitOffPrayerOn = effectiveConfig.alwaysHitOffPrayer === true;
  const anyAidOn = godModeOn || infinitePrayerOn || infiniteSpecOn || infiniteRunOn || alwaysHitOffPrayerOn;
  const allAidsOn = godModeOn && infinitePrayerOn && infiniteSpecOn && infiniteRunOn;

  const [px, py] = simulationState.playerPosition;

  return (
    <div className="rl-panel-wrap">
      <div className="rl-panel-header">
        <h2 className="rl-panel-header__title">Debug</h2>
        {godModeOn && <span className="rl-panel-header__badge rl-panel-header__badge--active">God Mode</span>}
      </div>
      <div className="rl-panel-scroll">
        {/* God Mode & Practice Aids */}
        <div className="rl-card">
          <div className="rl-card__title">God Mode &amp; Practice Aids</div>
          {isLobby ? (
            <div className="rl-field-row" style={{ gap: 6 }}>
              <span className="rl-field-label" style={{ flexShrink: 0 }}>
                Boss
              </span>
              <select
                className="rl-select"
                aria-label="Target boss for debug aids"
                value={lobbyTargetKind}
                onChange={(e) => setLobbyTargetKind(e.target.value)}
              >
                {descriptors.map((d) => (
                  <option key={d.kind} value={d.kind}>
                    {d.displayName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p className="rl-card__muted" style={{ color: '#c6c6c6' }}>
              Active: <strong style={{ color: '#dc8a00' }}>{activeDisplayName}</strong>
            </p>
          )}

          <button
            type="button"
            disabled={replaying}
            aria-pressed={godModeOn}
            className={`rl-godmode-btn${godModeOn ? ' rl-godmode-btn--on' : ''}`}
            onClick={() => applyConfigPatch({ infiniteHealth: !godModeOn })}
          >
            <span>God Mode (Infinite HP)</span>
            <span className="rl-godmode-btn__state">{godModeOn ? 'ON' : 'OFF'}</span>
          </button>

          <label className="rl-check-row">
            <input
              type="checkbox"
              disabled={replaying}
              checked={infinitePrayerOn}
              onChange={(e) => applyConfigPatch({ infinitePrayer: e.target.checked })}
            />
            Infinite Prayer
          </label>
          <label className="rl-check-row">
            <input
              type="checkbox"
              disabled={replaying}
              checked={infiniteSpecOn}
              onChange={(e) => applyConfigPatch({ infiniteSpecialAttack: e.target.checked })}
            />
            Infinite Special Attack
          </label>
          <label className="rl-check-row">
            <input
              type="checkbox"
              disabled={replaying}
              checked={infiniteRunOn}
              onChange={(e) => applyConfigPatch({ infiniteStamina: e.target.checked })}
            />
            Infinite Run Energy
          </label>
          <label
            className="rl-check-row"
            title="NPC melee, ranged, and magic attacks bypass accuracy and deal at least 1 damage whenever you miss the right protection prayer."
          >
            <input
              type="checkbox"
              disabled={replaying}
              checked={alwaysHitOffPrayerOn}
              onChange={(e) => applyConfigPatch({ alwaysHitOffPrayer: e.target.checked })}
            />
            100% NPC Hit Off-Prayer
          </label>

          <div className="rl-btn-row">
            <button
              type="button"
              className="rl-btn rl-btn--sm"
              disabled={replaying || allAidsOn}
              onClick={() =>
                applyConfigPatch({
                  infiniteHealth: true,
                  infinitePrayer: true,
                  infiniteSpecialAttack: true,
                  infiniteStamina: true,
                })
              }
            >
              All On
            </button>
            <button
              type="button"
              className="rl-btn rl-btn--sm"
              disabled={replaying || !anyAidOn}
              onClick={() =>
                applyConfigPatch({
                  infiniteHealth: false,
                  infinitePrayer: false,
                  infiniteSpecialAttack: false,
                  infiniteStamina: false,
                  alwaysHitOffPrayer: false,
                })
              }
            >
              All Off
            </button>
          </div>
          {replaying && <p className="rl-card__muted">Exit replay mode to toggle aids.</p>}
        </div>

        {/* Live Fight Controls */}
        {!isLobby && !replaying && (
          <div className="rl-card">
            <div className="rl-card__title">Live Fight</div>
            <div className="rl-debug-stats">
              <div className="rl-debug-stat">
                <span>Tick</span>
                <strong>{simulationState.currentTick}</strong>
              </div>
              <div className="rl-debug-stat">
                <span>Tile</span>
                <strong>
                  {px}, {py}
                </strong>
              </div>
              <div className="rl-debug-stat">
                <span>HP</span>
                <strong>
                  {simulationState.playerHP} / {simulationState.maxHP}
                </strong>
              </div>
              <div className="rl-debug-stat">
                <span>Prayer</span>
                <strong>
                  {Math.floor(simulationState.prayerState.points)} / {simulationState.prayerState.maxPoints}
                </strong>
              </div>
            </div>

            <div className="rl-btn-row">
              <button type="button" className="rl-btn rl-btn--sm" onClick={onToggleAutoAdvance}>
                {autoAdvance ? 'Pause' : 'Resume'}
              </button>
              {onRestart && (
                <button type="button" className="rl-btn rl-btn--primary rl-btn--sm" onClick={onRestart}>
                  Restart (Ctrl+R)
                </button>
              )}
            </div>

            <div className="rl-field-row">
              <span className="rl-field-label">Speed</span>
              <div className="rl-speed-row">
                {DEBUG_SPEED_PRESETS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`rl-btn rl-btn--sm${Math.abs(speedMultiplier - s) < 0.01 ? ' rl-btn--primary' : ''}`}
                    style={{ padding: '2px 5px', fontSize: 10 }}
                    onClick={() => onSpeedChange(s)}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>

            {debugActions.length > 0 && (
              <>
                <div className="rl-card__title" style={{ marginTop: 2 }}>
                  Encounter Triggers
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {debugActions.map((action) => (
                    <button
                      key={JSON.stringify(action.command)}
                      type="button"
                      className="rl-btn rl-btn--sm"
                      onClick={() => onExecuteEncounterCommand(action.command)}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Debug Overlays & Tools */}
        <div className="rl-card">
          <div className="rl-card__title">Debug Overlays</div>
          <label className="rl-check-row">
            <input type="checkbox" checked={showCoordinates} onChange={onToggleCoordinates} />
            Tile Coordinates
          </label>
          <label className="rl-check-row">
            <input type="checkbox" checked={showNpcClickbox} onChange={onToggleNpcClickbox} />
            NPC Clickboxes
          </label>
          <label className="rl-check-row">
            <input type="checkbox" checked={showTickTiming} onChange={onToggleTickTiming} />
            Tick Timing Overlay
          </label>
          <label className="rl-check-row">
            <input type="checkbox" checked={showFps} onChange={onToggleFps} />
            FPS Counter
          </label>
          <label className="rl-check-row">
            <input type="checkbox" checked={showSoundDebug} onChange={onToggleSoundDebug} />
            Sound Debug
          </label>
          <label className="rl-check-row">
            <input type="checkbox" checked={showCameraDebug} onChange={onToggleCameraDebug} />
            Camera Debug
          </label>
          <label className="rl-check-row">
            <input type="checkbox" checked={showModifierKeys} onChange={onToggleModifierKeys} />
            Modifier Keys Overlay
          </label>
          {encounterDebugFlagsInfo.map((flag) => (
            <label key={flag.key} className="rl-check-row">
              <input
                type="checkbox"
                checked={Boolean(encounterDebugFlags[flag.key])}
                onChange={(e) => onSetEncounterDebugFlag(flag.key, e.target.checked)}
              />
              {flag.label}
            </label>
          ))}
          <button type="button" className="rl-btn rl-btn--full" onClick={onOpenCacheExplorer}>
            Cache Explorer
          </button>
        </div>
      </div>
    </div>
  );
};
