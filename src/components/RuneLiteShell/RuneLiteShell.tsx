import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isCapturingKeybind } from '../../input/keybindCapture';
import type {
  ElectronUpdateState,
  ElectronWindowState,
  RuneliteShellSettings,
  RuneliteSidebarTabId,
} from '../../runelite/types';
import {
  computeSidebarWidth,
  matchesRuneliteKeybind,
  RUNELITE_TITLEBAR_HEIGHT,
} from '../../runelite/useRuneliteShellSettings';
import { RuneLiteTitleBar } from './RuneLiteTitleBar';
import './RuneLiteShell.css';

interface RuneLiteShellProps {
  readonly shellSettings: RuneliteShellSettings;
  readonly onUpdateShellSettings: (patch: Partial<RuneliteShellSettings>) => void;
  readonly onToggleTab: (tab: RuneliteSidebarTabId) => void;
  readonly onToggleSidebarVisible: () => void;
  readonly onToggleLastPanel: () => void;
  readonly encounterTitle: string | null;
  readonly hasRecording: boolean;
  readonly isReplaying: boolean;
  readonly clientPaneRef: React.RefObject<HTMLDivElement | null>;
  readonly renderTabContent: (tab: RuneliteSidebarTabId) => React.ReactNode;
  readonly toastMessage: string | null;
  readonly toastAction?: { readonly label: string; readonly onClick: () => void } | null;
  readonly onNotify: (message: string, action?: { readonly label: string; readonly onClick: () => void } | null) => void;
  readonly children: React.ReactNode;
}

interface SidebarTabMeta {
  readonly id: RuneliteSidebarTabId;
  readonly label: string;
  readonly group: 'top' | 'bottom';
  readonly renderIcon: () => React.ReactNode;
}

const SIDEBAR_TABS: readonly SidebarTabMeta[] = [
  {
    id: 'plugins',
    label: 'Configuration (Plugins)',
    group: 'top',
    renderIcon: () => <img src="/assets/runelite/config_icon.png" alt="" />,
  },
  {
    id: 'encounters',
    label: 'Boss Encounters',
    group: 'top',
    renderIcon: () => (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <path d="M3 13 12.5 3.5M10 3.5h2.5V6M5.5 10.5 3 8M13 13 3.5 3.5M6 3.5H3.5V6M10.5 10.5 13 8" />
      </svg>
    ),
  },
  {
    id: 'scenario',
    label: 'Scenario Builder (Colosseum / Inferno)',
    group: 'top',
    renderIcon: () => (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
        <rect x="2" y="2" width="12" height="12" rx="1" />
        <path d="M6 2v12M10 2v12M2 6h12M2 10h12" />
        <circle cx="8" cy="8" r="1.4" fill="#dc8a00" stroke="none" />
      </svg>
    ),
  },
  {
    id: 'practice',
    label: 'Practice & Actions',
    group: 'top',
    renderIcon: () => <img src="/assets/runelite/watch.png" alt="" />,
  },
  {
    id: 'debug',
    label: 'Debug (God Mode & Aids)',
    group: 'top',
    renderIcon: () => (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
        <ellipse cx="8" cy="9.2" rx="3.4" ry="4.1" />
        <path d="M6.2 5.4a1.8 1.8 0 0 1 3.6 0" />
        <path d="M4.6 7.5H2.2M13.8 7.5h-2.4M4.6 10.5H2.2M13.8 10.5h-2.4M5.3 12.6 3.2 14M10.7 12.6 12.8 14M6.6 4.2 5 2.4M9.4 4.2 11 2.4" />
        <path d="M8 5.4v7.9" />
      </svg>
    ),
  },
  {
    id: 'loadout',
    label: 'Inventory Setups & Hotkeys',
    group: 'top',
    renderIcon: () => (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
        <path d="M5.5 4.5V3.5a2.5 2.5 0 0 1 5 0v1" />
        <rect x="3" y="4.5" width="10" height="9" rx="1.5" />
        <path d="M3 8.5h10M7 8.5v2h2v-2" />
      </svg>
    ),
  },
  {
    id: 'replays',
    label: 'Replays',
    group: 'top',
    renderIcon: () => (
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M4.5 3.2 12.5 8 4.5 12.8Z" />
      </svg>
    ),
  },
  {
    id: 'settings',
    label: 'RuneLite & Client Settings',
    group: 'top',
    renderIcon: () => <img src="/assets/runelite/profile_icon.png" alt="" />,
  },
  {
    id: 'info',
    label: 'Info',
    group: 'bottom',
    renderIcon: () => <img src="/assets/runelite/info_icon.png" alt="" />,
  },
];

export const RuneLiteShell: React.FC<RuneLiteShellProps> = ({
  shellSettings,
  onUpdateShellSettings,
  onToggleTab,
  onToggleSidebarVisible,
  onToggleLastPanel,
  encounterTitle,
  hasRecording,
  isReplaying,
  clientPaneRef,
  renderTabContent,
  toastMessage,
  toastAction,
  onNotify,
  children,
}) => {
  const isElectron = Boolean(window.runeliteDesktop?.isElectron);
  const [winState, setWinState] = useState<ElectronWindowState | null>(null);
  const [updateState, setUpdateState] = useState<ElectronUpdateState | null>(null);
  const notifiedUpdateVersionRef = useRef<string | null>(null);

  // Sync Electron window state (maximized / focused / bounds)
  useEffect(() => {
    if (!window.runeliteDesktop) return;
    let active = true;
    void window.runeliteDesktop.getWindowState().then((s) => {
      if (active && s) setWinState(s);
    });
    const unsubscribe = window.runeliteDesktop.onWindowStateChange((s) => setWinState(s));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Sync Electron auto-updater state and toast once when a new portable build is staged.
  useEffect(() => {
    const desktop = window.runeliteDesktop;
    if (!desktop?.getUpdateState || !desktop.onUpdateStateChange) return;
    let active = true;
    const handleState = (next: ElectronUpdateState | null) => {
      if (!active || !next) return;
      setUpdateState(next);
      if (next.status === 'downloaded' && next.latestVersion && notifiedUpdateVersionRef.current !== next.latestVersion) {
        notifiedUpdateVersionRef.current = next.latestVersion;
        onNotify(`Update v${next.latestVersion} ready — installs on exit.`, {
          label: 'Restart & Update',
          onClick: () => void desktop.installUpdateAndRestart?.(),
        });
      }
    };
    void desktop.getUpdateState().then(handleState);
    const unsubscribe = desktop.onUpdateStateChange(handleState);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [onNotify]);

  const title =
    shellSettings.showEncounterInTitle && encounterTitle ? `RuneLite - ${encounterTitle}` : 'RuneLite';

  // Push RuneLite window config changes to Electron main process
  useEffect(() => {
    document.title = title;
    if (!window.runeliteDesktop) return;
    void window.runeliteDesktop.applyWindowConfig({
      alwaysOnTop: shellSettings.gameAlwaysOnTop,
      lockWindowSize: shellSettings.lockWindowSize,
      windowOpacity: shellSettings.windowOpacity,
      containInScreen: shellSettings.containInScreen,
      rememberScreenBounds: shellSettings.rememberScreenBounds,
      title,
    });
  }, [
    shellSettings.gameAlwaysOnTop,
    shellSettings.lockWindowSize,
    shellSettings.windowOpacity,
    shellSettings.containInScreen,
    shellSettings.rememberScreenBounds,
    title,
  ]);

  // Publish RuneLite chrome insets to :root so Scim.GG modals (including document.body portals
  // like DeathModal and VictoryModal) stay framed strictly inside the gameplay viewport.
  const sidebarWidth = computeSidebarWidth(shellSettings.sidebarVisible, shellSettings.activeTab);
  useLayoutEffect(() => {
    const html = document.documentElement;
    const root = html.style;
    html.classList.add('rl-shell-active');
    root.setProperty('--rl-titlebar-h', `${RUNELITE_TITLEBAR_HEIGHT}px`);
    root.setProperty('--rl-sidebar-left', `${shellSettings.sidebarSide === 'LEFT' ? sidebarWidth : 0}px`);
    root.setProperty('--rl-sidebar-right', `${shellSettings.sidebarSide === 'RIGHT' ? sidebarWidth : 0}px`);
    return () => {
      html.classList.remove('rl-shell-active');
      root.removeProperty('--rl-titlebar-h');
      root.removeProperty('--rl-sidebar-left');
      root.removeProperty('--rl-sidebar-right');
    };
  }, [shellSettings.sidebarSide, sidebarWidth]);

  // Global RuneLite hotkeys (default Ctrl+F11 sidebar toggle, Ctrl+F12 panel toggle)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isCapturingKeybind()) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (matchesRuneliteKeybind(e, shellSettings.sidebarToggleKey)) {
        e.preventDefault();
        e.stopPropagation();
        onToggleSidebarVisible();
      } else if (matchesRuneliteKeybind(e, shellSettings.panelToggleKey)) {
        e.preventDefault();
        e.stopPropagation();
        onToggleLastPanel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [shellSettings.sidebarToggleKey, shellSettings.panelToggleKey, onToggleSidebarVisible, onToggleLastPanel]);

  const handleScreenshot = useCallback(async () => {
    if (window.runeliteDesktop) {
      const rect = clientPaneRef.current?.getBoundingClientRect();
      const res = await window.runeliteDesktop.captureScreenshot(
        rect
          ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
          : undefined,
      );
      if (res.ok) {
        onNotify('Screenshot saved & copied to clipboard.', {
          label: 'Open folder',
          onClick: () => void window.runeliteDesktop?.openScreenshotsFolder(),
        });
      }
      return;
    }
    const canvas = clientPaneRef.current?.querySelector('canvas');
    if (canvas) {
      const link = document.createElement('a');
      link.download = `runelite-sim-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      onNotify('Screenshot downloaded.');
    }
  }, [clientPaneRef, onNotify]);

  const maximized = winState?.maximized ?? false;
  const focused = winState?.focused ?? true;
  const topTabs = SIDEBAR_TABS.filter(
    (t) => t.group === 'top' && (t.id !== 'scenario' || shellSettings.scenarioBuilderPluginEnabled),
  );
  const bottomTabs = SIDEBAR_TABS.filter((t) => t.group === 'bottom');

  return (
    <div className={`rl-window${maximized ? ' rl-window--maximized' : ''}`}>
      <RuneLiteTitleBar
        title={title}
        isElectron={isElectron}
        maximized={maximized}
        focused={focused}
        alwaysOnTop={shellSettings.gameAlwaysOnTop}
        sidebarVisible={shellSettings.sidebarVisible}
        sidebarSide={shellSettings.sidebarSide}
        sidebarToggleHint={shellSettings.sidebarToggleKey.display}
        updateState={updateState}
        onInstallUpdate={() => void window.runeliteDesktop?.installUpdateAndRestart?.()}
        onOpenUpdateRelease={(url) => void window.runeliteDesktop?.openExternal(url)}
        onToggleAlwaysOnTop={() => onUpdateShellSettings({ gameAlwaysOnTop: !shellSettings.gameAlwaysOnTop })}
        onScreenshot={() => void handleScreenshot()}
        onToggleSidebar={onToggleSidebarVisible}
        onMinimize={() => void window.runeliteDesktop?.minimize()}
        onToggleMaximize={() => void window.runeliteDesktop?.toggleMaximize()}
        onClose={() => void window.runeliteDesktop?.close()}
      />

      <div className={`rl-body${shellSettings.sidebarSide === 'LEFT' ? ' rl-body--sidebar-left' : ''}`}>
        <div className="rl-client-pane" ref={clientPaneRef}>
          {children}
        </div>

        {shellSettings.sidebarVisible && (
          <aside className="rl-sidebar" aria-label="RuneLite sidebar">
            {shellSettings.activeTab !== null && (
              <div className="rl-plugin-panel" data-rl-panel={shellSettings.activeTab}>
                {renderTabContent(shellSettings.activeTab)}
              </div>
            )}

            <nav className="rl-tab-strip" aria-label="RuneLite navigation">
              <div className="rl-tab-strip__group">
                {topTabs.map((tab) => {
                  const active = shellSettings.activeTab === tab.id;
                  const showDot = tab.id === 'replays' && (isReplaying || hasRecording);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`rl-tab-btn${active ? ' rl-tab-btn--active' : ''}${showDot ? ' rl-tab-btn--recording' : ''}`}
                      title={tab.label}
                      aria-label={tab.label}
                      aria-pressed={active}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onToggleTab(tab.id)}
                    >
                      {tab.renderIcon()}
                    </button>
                  );
                })}
              </div>

              <div className="rl-tab-strip__group">
                {bottomTabs.map((tab) => {
                  const active = shellSettings.activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`rl-tab-btn${active ? ' rl-tab-btn--active' : ''}`}
                      title={tab.label}
                      aria-label={tab.label}
                      aria-pressed={active}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onToggleTab(tab.id)}
                    >
                      {tab.renderIcon()}
                    </button>
                  );
                })}
              </div>
            </nav>
          </aside>
        )}
      </div>

      {toastMessage && (
        <div className="rl-toast" role="status" aria-live="polite">
          <span>{toastMessage}</span>
          {toastAction && (
            <button type="button" className="rl-toast__action" onClick={toastAction.onClick}>
              {toastAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
