import type React from 'react';
import type { ElectronUpdateState, RuneliteSidebarSide } from '../../runelite/types';

interface RuneLiteTitleBarProps {
  readonly title: string;
  readonly isElectron: boolean;
  readonly maximized: boolean;
  readonly focused: boolean;
  readonly alwaysOnTop: boolean;
  readonly sidebarVisible: boolean;
  readonly sidebarSide: RuneliteSidebarSide;
  readonly sidebarToggleHint: string;
  readonly updateState?: ElectronUpdateState | null;
  readonly onInstallUpdate?: () => void;
  readonly onOpenUpdateRelease?: (url: string) => void;
  readonly onToggleAlwaysOnTop: () => void;
  readonly onScreenshot: () => void;
  readonly onToggleSidebar: () => void;
  readonly onMinimize: () => void;
  readonly onToggleMaximize: () => void;
  readonly onClose: () => void;
}

export const RuneLiteTitleBar: React.FC<RuneLiteTitleBarProps> = ({
  title,
  isElectron,
  maximized,
  focused,
  alwaysOnTop,
  sidebarVisible,
  sidebarSide,
  sidebarToggleHint,
  updateState,
  onInstallUpdate,
  onOpenUpdateRelease,
  onToggleAlwaysOnTop,
  onScreenshot,
  onToggleSidebar,
  onMinimize,
  onToggleMaximize,
  onClose,
}) => {
  // Match RuneLite ClientUI: arrow points outward when sidebar is open, inward when closed.
  const flipArrow = sidebarSide === 'RIGHT' ? !sidebarVisible : sidebarVisible;

  return (
    /* biome-ignore lint/a11y/noStaticElementInteractions: custom Electron frameless window titlebar supports OS double-click maximize */
    <header
      className={`rl-titlebar${focused ? '' : ' rl-titlebar--unfocused'}`}
      onDoubleClick={isElectron ? onToggleMaximize : undefined}
    >
      <div className="rl-titlebar__left">
        <img src="/assets/runelite/app_logo_16.png" alt="" className="rl-titlebar__icon" />
        <span className="rl-titlebar__title">{title}</span>
      </div>

      <div className="rl-titlebar__right">
        {isElectron && updateState?.status === 'downloading' && (
          <span
            className="rl-titlebar__update-pill rl-titlebar__update-pill--progress"
            title={`Downloading v${updateState.latestVersion ?? ''} (${updateState.progress}%)`}
          >
            ↓ {updateState.progress}%
          </span>
        )}
        {isElectron && updateState?.status === 'downloaded' && onInstallUpdate && (
          <button
            type="button"
            className="rl-titlebar__update-pill rl-titlebar__update-pill--ready"
            title={`Update v${updateState.latestVersion ?? ''} ready — click to restart & update (also installs automatically when closed)`}
            onClick={onInstallUpdate}
          >
            ↻ Update v{updateState.latestVersion}
          </button>
        )}
        {isElectron && updateState?.status === 'available' && updateState.releaseUrl && onOpenUpdateRelease && (
          <button
            type="button"
            className="rl-titlebar__update-pill"
            title={`New release v${updateState.latestVersion ?? ''} available on GitHub`}
            onClick={() => onOpenUpdateRelease(updateState.releaseUrl!)}
          >
            ↓ v{updateState.latestVersion}
          </button>
        )}
        <div className="rl-titlebar__toolbar">
          {isElectron && (
            <button
              type="button"
              className={`rl-titlebar__tool-btn${alwaysOnTop ? ' rl-titlebar__tool-btn--active' : ''}`}
              title={alwaysOnTop ? 'Always on top: On (click to disable)' : 'Always on top: Off'}
              aria-label="Toggle always on top"
              aria-pressed={alwaysOnTop}
              onClick={onToggleAlwaysOnTop}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d="M9.8 2.2 13.8 6.2 12.6 7.4 11.7 6.8 9.2 9.3 9.7 11.7 8.5 12.9 5.9 10.3 2.7 13.5 2.5 13.3 5.7 10.1 3.1 7.5 4.3 6.3 6.7 6.8 9.2 4.3 8.6 3.4Z" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="rl-titlebar__tool-btn"
            title="Take screenshot"
            aria-label="Take screenshot"
            onClick={onScreenshot}
          >
            <img src="/assets/runelite/screenshot.png" alt="" />
          </button>
          <button
            type="button"
            className={`rl-titlebar__tool-btn${flipArrow ? ' rl-titlebar__tool-btn--flip' : ''}`}
            title={`${sidebarVisible ? 'Close' : 'Open'} sidebar (${sidebarToggleHint})`}
            aria-label={sidebarVisible ? 'Close sidebar' : 'Open sidebar'}
            aria-pressed={sidebarVisible}
            onClick={onToggleSidebar}
          >
            <img src="/assets/runelite/open.png" alt="" />
          </button>
        </div>

        {isElectron && (
          <>
            <span className="rl-titlebar__sep" aria-hidden="true" />
            <div className="rl-titlebar__win-controls">
              <button
                type="button"
                className="rl-win-btn"
                title="Minimize"
                aria-label="Minimize window"
                onClick={onMinimize}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1" aria-hidden="true">
                  <line x1="1" y1="5.5" x2="9" y2="5.5" />
                </svg>
              </button>
              <button
                type="button"
                className="rl-win-btn"
                title={maximized ? 'Restore' : 'Maximize'}
                aria-label={maximized ? 'Restore window' : 'Maximize window'}
                onClick={onToggleMaximize}
              >
                {maximized ? (
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    aria-hidden="true"
                  >
                    <rect x="1.5" y="3" width="5.5" height="5.5" />
                    <path d="M3 3V1.5H8.5V7H7" />
                  </svg>
                ) : (
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    aria-hidden="true"
                  >
                    <rect x="1.5" y="1.5" width="7" height="7" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className="rl-win-btn rl-win-btn--close"
                title="Close"
                aria-label="Close window"
                onClick={onClose}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
                  <line x1="1.5" y1="1.5" x2="8.5" y2="8.5" />
                  <line x1="8.5" y1="1.5" x2="1.5" y2="8.5" />
                </svg>
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
};
