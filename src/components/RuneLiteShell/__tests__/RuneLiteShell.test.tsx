// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RUNELITE_SHELL_SETTINGS } from '../../../runelite/useRuneliteShellSettings';
import { EscapeMenuModal } from '../EscapeMenuModal';
import { RuneLiteShell } from '../RuneLiteShell';

afterEach(cleanup);

describe('RuneLiteShell', () => {
  it('renders RuneLite titlebar, sidebar tab strip, active panel, and handles Ctrl+F11 / Ctrl+F12', () => {
    const onToggleTab = vi.fn();
    const onToggleSidebarVisible = vi.fn();
    const onToggleLastPanel = vi.fn();
    const onUpdateShellSettings = vi.fn();

    render(
      <RuneLiteShell
        shellSettings={{ ...DEFAULT_RUNELITE_SHELL_SETTINGS, activeTab: 'plugins', sidebarVisible: true }}
        onUpdateShellSettings={onUpdateShellSettings}
        onToggleTab={onToggleTab}
        onToggleSidebarVisible={onToggleSidebarVisible}
        onToggleLastPanel={onToggleLastPanel}
        encounterTitle="TzKal-Zuk"
        hasRecording={false}
        isReplaying={false}
        clientPaneRef={createRef<HTMLDivElement>()}
        renderTabContent={(tab) => <div data-testid="active-panel">Panel: {tab}</div>}
        toastMessage={null}
        onNotify={vi.fn()}
      >
        <div data-testid="game-viewport">Viewport</div>
      </RuneLiteShell>,
    );

    expect(screen.getByText('RuneLite - TzKal-Zuk')).toBeTruthy();
    expect(document.documentElement.classList.contains('rl-shell-active')).toBe(true);
    expect(screen.getByTestId('game-viewport')).toBeTruthy();
    expect(screen.getByTestId('active-panel').textContent).toBe('Panel: plugins');

    // Click Encounters tab
    fireEvent.click(screen.getByRole('button', { name: 'Boss Encounters' }));
    expect(onToggleTab).toHaveBeenCalledWith('encounters');

    // Click Debug tab
    fireEvent.click(screen.getByRole('button', { name: 'Debug (God Mode & Aids)' }));
    expect(onToggleTab).toHaveBeenCalledWith('debug');

    // Ctrl+F11 toggles sidebar visibility
    fireEvent.keyDown(window, { key: 'F11', ctrlKey: true });
    expect(onToggleSidebarVisible).toHaveBeenCalledTimes(1);

    // Ctrl+F12 toggles last active plugin panel
    fireEvent.keyDown(window, { key: 'F12', ctrlKey: true });
    expect(onToggleLastPanel).toHaveBeenCalledTimes(1);
  });

  it('places sidebar on left when sidebarSide is LEFT', () => {
    const { container } = render(
      <RuneLiteShell
        shellSettings={{ ...DEFAULT_RUNELITE_SHELL_SETTINGS, sidebarSide: 'LEFT', sidebarVisible: true }}
        onUpdateShellSettings={vi.fn()}
        onToggleTab={vi.fn()}
        onToggleSidebarVisible={vi.fn()}
        onToggleLastPanel={vi.fn()}
        encounterTitle={null}
        hasRecording={false}
        isReplaying={false}
        clientPaneRef={createRef<HTMLDivElement>()}
        renderTabContent={() => null}
        toastMessage={null}
        onNotify={vi.fn()}
      >
        <div>Game</div>
      </RuneLiteShell>,
    );

    expect(container.querySelector('.rl-body--sidebar-left')).toBeTruthy();
  });

  it('renders EscapeMenuModal with encounter actions, Exit button, and Escape dismissal', () => {
    const onResume = vi.fn();
    const onRestart = vi.fn();
    const onReturnToLobby = vi.fn();
    const onExitApp = vi.fn();

    render(
      <EscapeMenuModal
        open
        isLobby={false}
        encounterName="Fortis Colosseum"
        restartLabel="Retry wave 11"
        replaying={false}
        onResume={onResume}
        onRestart={onRestart}
        onReturnToLobby={onReturnToLobby}
        onOpenEncounters={vi.fn()}
        onOpenScenarioBuilder={vi.fn()}
        onOpenInventorySetups={vi.fn()}
        onOpenSettings={vi.fn()}
        onOpenShortcuts={vi.fn()}
        onExitApp={onExitApp}
      />,
    );

    expect(screen.getByText('PAUSED')).toBeTruthy();
    expect(screen.getByText('Fortis Colosseum')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Retry wave 11/ }));
    expect(onRestart).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Return to Lobby/ }));
    expect(onReturnToLobby).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Exit RuneLite/ }));
    expect(onExitApp).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onResume).toHaveBeenCalledTimes(1);
  });
});
