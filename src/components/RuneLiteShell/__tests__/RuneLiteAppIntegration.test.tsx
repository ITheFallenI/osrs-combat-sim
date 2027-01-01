// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../App';
import type { useSimulationContext } from '../../../contexts/SimulationContext';
import { __resetKeybindStoreForTest, loadUnifiedKeybindStore } from '../../../hooks/keybindStore';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { parseRawInventorySetupJson } from '../../../runelite/inventorySetups';
import type { RuneliteInventorySetupEntry, SavedDesktopKeybinds } from '../../../runelite/types';
import { COLOSSEUM_CUSTOM_SCENARIO_KEY, parseCustomScenario } from '../../../scenario/customScenario';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';

const simProbe = vi.hoisted(() => ({
  current: null as ReturnType<typeof useSimulationContext> | null,
  loader: null as ObjTypeLoader | null,
  sceneOverlay: null as ReactNode,
}));

vi.mock('../../../util/gpuDetection', () => ({
  detectGpuStatus: vi.fn(() => ({
    status: 'hardware',
    renderer: 'Test GPU',
    vendor: 'Test Vendor',
  })),
}));

vi.mock('../../../hooks/useCacheBootstrap', () => ({
  useCacheBootstrap: () => ({
    bootstrapState: {
      cacheDownloadState: { status: 'success' },
      isFullyLoaded: true,
    },
    loaders: {
      animationSystem: null,
      enumTypeLoader: null,
      locModelLoader: null,
      mapLoader: null,
      minimapNpcDotUrl: null,
      modelLoader: null,
      npcModelLoader: null,
      npcTypeLoader: null,
      objTypeLoader: simProbe.loader,
      overlayLoader: null,
      playerModelLoader: null,
      spotAnimLoader: null,
      spotAnimModelLoader: null,
      structTypeLoader: null,
      textureLoader: null,
      underlayLoader: null,
    },
    actions: { handleCacheRetry: vi.fn() },
  }),
}));

vi.mock('../../../components/Grid', async () => {
  const { useEffect } = await import('react');
  const { useSimulationContext } = await import('../../../contexts/SimulationContext');
  return {
    Grid: (props: { sceneOverlay?: ReactNode; onSceneReady?: () => void }) => {
      const simulation = useSimulationContext();
      simProbe.current = simulation;
      simProbe.sceneOverlay = props.sceneOverlay ?? null;
      useEffect(() => {
        (props.onSceneReady ?? simulation?.onSceneReady)?.();
      }, [props.onSceneReady, simulation?.onSceneReady, simulation?.sceneLoadId]);
      return <div data-testid="mock-grid">{props.sceneOverlay}</div>;
    },
  };
});

const SARA_SETUP: RuneliteInventorySetupEntry = (() => {
  const res = parseRawInventorySetupJson(
    JSON.stringify({
      setup: {
        inv: [
          { id: 12926 },
          { id: 11942 },
          { id: 23733 },
          { id: 391 },
          { id: 6685 },
          { id: 3024 },
          { id: 8015, q: 225 },
          { id: 27281 },
        ],
        eq: [
          { id: 27717 },
          { id: 21898 },
          { id: 33639 },
          { id: 25884 },
          { id: 27709 },
          null,
          null,
          { id: 27713 },
          null,
          { id: 7462 },
          { id: 31096 },
          null,
          { id: 25975 },
          { id: 20232 },
        ],
        rp: [
          { id: 554, q: 16000 },
          { id: 566, q: 5000 },
          { id: 565, q: 5000 },
          { id: 564, q: 5000 },
        ],
        name: 'Sara',
        hc: '#FFFF0000',
        sb: 3,
      },
      layout: [],
    }),
  );
  if (!res.ok) throw new Error('Expected Sara setup');
  return { ...res.entry, id: 'rl_sara', source: 'runelite' };
})();

function installMockRuneliteDesktop(options?: {
  diskKeybinds?: SavedDesktopKeybinds | null;
  initialProfile?: unknown;
}) {
  let savedDisk: SavedDesktopKeybinds | null = options?.diskKeybinds ?? null;
  const close = vi.fn().mockResolvedValue(undefined);
  const saveKeybinds = vi.fn(async (patch: SavedDesktopKeybinds) => {
    savedDisk = { ...(savedDisk ?? {}), ...patch };
    return true;
  });
  const loadSavedKeybindsSync = vi.fn(() => savedDisk);
  (window as { runeliteDesktop?: unknown }).runeliteDesktop = {
    isElectron: true,
    minimize: vi.fn().mockResolvedValue(undefined),
    toggleMaximize: vi.fn().mockResolvedValue(false),
    close,
    getWindowState: vi.fn().mockResolvedValue({
      maximized: false,
      focused: true,
      alwaysOnTop: false,
      resizable: true,
      bounds: { x: 0, y: 0, width: 1280, height: 760 },
    }),
    onWindowStateChange: vi.fn(() => () => {}),
    applyWindowConfig: vi.fn().mockResolvedValue(undefined),
    resizeGameViewport: vi.fn().mockResolvedValue(undefined),
    adjustSidebarDelta: vi.fn().mockResolvedValue(undefined),
    captureScreenshot: vi.fn().mockResolvedValue({ ok: true }),
    openScreenshotsFolder: vi.fn().mockResolvedValue(undefined),
    openExternal: vi.fn().mockResolvedValue(undefined),
    listRuneliteProfiles: vi.fn().mockResolvedValue({ dir: '', profiles: [] }),
    readRuneliteProfile: vi.fn().mockResolvedValue(null),
    pickRuneliteProfileFile: vi.fn().mockResolvedValue(null),
    getInitialRuneliteImport: vi.fn().mockResolvedValue(options?.initialProfile ?? null),
    getRuneliteInventorySetups: vi.fn().mockResolvedValue({
      profileName: 'Imported Profile',
      setups: [SARA_SETUP],
    }),
    loadSavedKeybindsSync,
    saveKeybinds,
  };
  return { close, saveKeybinds, loadSavedKeybindsSync, getSavedDisk: () => savedDisk };
}

describe('RuneLite App end-to-end integration (Lobby, Scenario Builder, Inventory Setups, Escape Menu)', () => {
  beforeEach(() => {
    localStorage.clear();
    simProbe.current = null;
    simProbe.sceneOverlay = null;
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    cleanup();
    simProbe.loader = null;
    delete (window as { runeliteDesktop?: unknown }).runeliteDesktop;
    __resetKeybindStoreForTest();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it.skipIf(skipWithoutRealCache('pinned'))(
    'selects a kill from a complete room, steps to its lethal hit in 3D and finishes the room',
    { timeout: REAL_CACHE_TEST_TIMEOUT_MS },
    async () => {
      installMockRuneliteDesktop();
      simProbe.loader = (await loadCacheLoaders('pinned')).objTypeLoader;
      render(<App runeliteShell />);
      await waitFor(() => expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby'));
      fireEvent.keyDown(window, { key: 'Escape' });
      fireEvent.click(await screen.findByRole('button', { name: 'Colosseum Solver' }));
      fireEvent.click(screen.getByRole('tab', { name: /Presets/ }));
      fireEvent.click(screen.getByText('DS: Jav + Mant (W10)'));
      fireEvent.click(screen.getByRole('tab', { name: 'Solver' }));
      const jump = await screen.findByLabelText<HTMLSelectElement>('Jump to kill', {}, { timeout: 40000 });
      expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Solve length' }).value).toBe('0');
      const easyBtn = screen.getByRole('button', { name: /Least effort/ });
      fireEvent.click(easyBtn);
      expect(easyBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /Best solve/ })).toHaveAttribute('aria-pressed', 'false');
      expect(jump.options.length).toBe(10);
      const first = Number(jump.options[1]!.value);
      fireEvent.change(jump, { target: { value: String(first) } });
      fireEvent.click(screen.getByRole('button', { name: `Watch in 3D from T+${first}` }));
      const back = await screen.findByRole('button', { name: 'Back to solver' });
      expect(simProbe.current?.replayControls).toMatchObject({ replayFrameIndex: first + 1, isPlaying: false });
      const kills = () =>
        simProbe.current!.simulationState.damageHistory.filter(
          (h) => h.source === 'PlayerAttack' && h.hpBefore > 0 && h.hpAfter === 0,
        );
      expect(kills()).toHaveLength(1);
      act(() => simProbe.current?.replayControls?.onStepBack());
      expect(kills()).toHaveLength(0);
      act(() => simProbe.current?.replayControls?.onJumpToEnd());
      expect(kills()).toHaveLength(9);
      expect(simProbe.current?.simulationState.encounter).toMatchObject({ state: { run: { stage: 'intermission' } } });
      fireEvent.click(back);
      expect(screen.getByRole('button', { name: /Least effort/, pressed: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Best solve/, pressed: false })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Watch in 3D from T+${first}` })).toBeTruthy();
    },
  );

  it('opens the built-in solver, steps the recorded pull in both directions and returns to the selected plan', {
    timeout: 15000,
  }, async () => {
    installMockRuneliteDesktop();
    render(<App runeliteShell />);
    await waitFor(() => expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby'));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(await screen.findByRole('button', { name: 'Colosseum Solver' }));
    fireEvent.click(screen.getByRole('tab', { name: /Presets/ }));
    fireEvent.click(screen.getByText('Pull the Minotaur'));
    fireEvent.click(screen.getByRole('tab', { name: 'Solver' }));
    await screen.findByText(/^Pull Minotaur · align/, {}, { timeout: 10000 });
    fireEvent.click(screen.getByRole('button', { name: /Pull Minotaur/ }));
    expect(screen.getByText('Start · (23,42)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Watch in 3D' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next plan tick' }));
    expect(screen.getByText('T+0 · (23,44)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Watch in 3D from T+0' })).toBeTruthy();
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Next plan tick' }));
    fireEvent.click(screen.getByRole('button', { name: 'Watch in 3D from T+3' }));
    const back = await screen.findByRole('button', { name: 'Back to solver' });
    expect(simProbe.current?.replayControls).toMatchObject({ replayFrameIndex: 4, isPlaying: false, totalFrames: 29 });
    const before = simProbe.current?.simulationState.playerPosition;
    expect(before).toEqual([23, 46]);
    act(() => simProbe.current?.replayControls?.onStepForward());
    expect(simProbe.current?.simulationState.playerPosition).toEqual([23, 44]);
    act(() => simProbe.current?.replayControls?.onStepBack());
    expect(simProbe.current?.simulationState.playerPosition).toEqual(before);
    act(() => simProbe.current?.replayControls?.onJumpToEnd());
    expect(simProbe.current?.simulationState.npcs.find((n) => n.id.includes('minotaur'))?.position).toEqual([23, 44]);
    fireEvent.click(back);
    expect(screen.getByRole('button', { name: /Pull Minotaur/, pressed: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Watch in 3D from T+3' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Play Scenario/ }));
    await waitFor(() => {
      const state = simProbe.current?.engine?.getState();
      const config = parseCustomScenario(state?.mechanicsConfig[COLOSSEUM_CUSTOM_SCENARIO_KEY]);
      expect(config?.placements).toHaveLength(5);
      expect(config?.colosseumPracticeSeed).toBeUndefined();
      expect(state?.npcs).toHaveLength(5);
      expect(state?.npcs.every((n) => n.spawnTick !== undefined && n.spawnTick < 0)).toBe(true);
    });
  });

  it('launches custom Inferno from Lobby without duplicate-pillar crash, returns to Lobby via Escape, then enters normal Inferno cleanly', async () => {
    installMockRuneliteDesktop();
    render(<App runeliteShell />);

    // Starts cleanly in Lobby
    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby');
    });

    // Open Scenario Builder tab, switch to Inferno, generate Random Stack, click Play (3s Countdown)
    fireEvent.click(screen.getByRole('button', { name: 'Scenario Builder (Colosseum / Inferno)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Inferno' }));
    fireEvent.click(screen.getByRole('button', { name: 'Random Stack' }));
    fireEvent.click(screen.getByRole('button', { name: /Play \(3s Countdown\)/ }));

    // Must enter Inferno cleanly (no duplicate actor id crash!) with intact pillars + placed mobs at tick 0
    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('inferno');
      expect(simProbe.current?.simulationState.npcs.length).toBeGreaterThanOrEqual(4);
      expect(screen.getByText('RuneLite - The Inferno')).toBeTruthy();
    });
    expect(simProbe.current?.simulationState.currentTick).toBe(0);

    // Press Escape -> opens PAUSED · The Inferno menu -> click Return to Lobby
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Game Menu' })).toBeTruthy();
      expect(screen.getByText('PAUSED')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Return to Lobby/ }));
    const fadeOverlay = document.querySelector('.exit-fade-overlay');
    expect(fadeOverlay).not.toBeNull();
    fireEvent.transitionEnd(fadeOverlay!);

    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby');
    });
    expect(screen.getByText('RuneLite')).toBeTruthy();

    // Now click The Inferno -> Fight from Boss Encounters: must clear custom scenario and enter normal Inferno cleanly!
    fireEvent.click(screen.getByRole('button', { name: 'Boss Encounters' }));
    const infernoHeading = screen.getByTitle('The Inferno');
    const infernoRow = infernoHeading.closest('.rl-encounter-row');
    expect(infernoRow).not.toBeNull();
    fireEvent.click(infernoRow!.querySelector('button[title="Start The Inferno"]')!);

    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('inferno');
    });
    // Normal Inferno starts without custom scenario's pre-spawned mobs at tick 0
    expect(simProbe.current?.simulationState.encounter.kind).toBe('inferno');
  });

  it('equips a local RuneLite Inventory Setup live in the Lobby and mid-Colosseum scenario, and Escape menu launches Scenario Builder & Exit', async () => {
    const { close } = installMockRuneliteDesktop();
    render(<App runeliteShell />);

    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby');
    });

    // Open Inventory Setups tab and equip "Sara" while in the Lobby
    fireEvent.click(screen.getByRole('button', { name: 'Inventory Setups & Hotkeys' }));
    await waitFor(() => {
      expect(screen.getByText('Sara')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Equip' }));

    await waitFor(() => {
      expect(simProbe.current?.simulationState.playerCombatSupplies.spellbook).toBe('arceuus');
      expect(simProbe.current?.simulationState.playerEquipment.ring).toBe(25975);
      expect(simProbe.current?.simulationState.playerCombatSupplies.blowpipe).not.toBeNull();
    });
    // Lobby engine remains completely healthy after equipping gear
    expect(() => simProbe.current?.engine?.advanceTick(simProbe.current.simulationState.playerPosition)).not.toThrow();

    // Press Escape in Lobby -> open Scenario Builder directly from Escape Menu
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.getByText('MENU')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Scenario Builder' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Scenario Builder' })).toBeTruthy();
    });

    // Randomise Colosseum spawn and click Play Scenario
    fireEvent.click(screen.getByRole('button', { name: 'Randomise Spawn' }));
    fireEvent.click(screen.getByRole('button', { name: /Play Scenario/ }));

    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('sol_heredit');
      expect(simProbe.current?.simulationState.npcs.length).toBeGreaterThan(0);
    });

    // Equip "Sara" live inside active Colosseum scenario
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Equip' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Equip' }));
    await waitFor(() => {
      expect(simProbe.current?.simulationState.playerCombatSupplies.spellbook).toBe('arceuus');
      expect(simProbe.current?.simulationState.playerEquipment.ring).toBe(25975);
    });

    // Escape Menu -> Exit RuneLite calls desktop close cleanly
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Game Menu' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Exit RuneLite/ }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('toggles God Mode (Infinite Health) and practice aids from the dedicated Debug tab in Lobby and mid-fight', async () => {
    installMockRuneliteDesktop();
    render(<App runeliteShell />);

    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby');
    });

    // Open Debug tab in Lobby (defaults to Fortis Colosseum) and turn on God Mode
    fireEvent.click(screen.getByRole('button', { name: 'Debug (God Mode & Aids)' }));
    const godModeBtn = screen.getByRole('button', { name: /God Mode \(Infinite HP\)/ });
    expect(godModeBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(godModeBtn);
    await waitFor(() => {
      expect(godModeBtn.getAttribute('aria-pressed')).toBe('true');
    });

    // Enter Fortis Colosseum: God Mode (infiniteHealth) must be active on the live engine!
    fireEvent.click(screen.getByRole('button', { name: 'Boss Encounters' }));
    const coloHeading = screen.getByTitle('Fortis Colosseum');
    const coloRow = coloHeading.closest('.rl-encounter-row');
    expect(coloRow).not.toBeNull();
    fireEvent.click(coloRow!.querySelector('button[title="Start Fortis Colosseum"]')!);

    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('sol_heredit');
      expect(simProbe.current?.engine?.getState().mechanicsConfig.infiniteHealth).toBe(true);
    });

    // Switch back to Debug tab mid-fight -> toggle Infinite Prayer, 100% NPC Hit Off-Prayer, and All Off live
    fireEvent.click(screen.getByRole('button', { name: 'Debug (God Mode & Aids)' }));
    const infPrayer = screen.getByLabelText('Infinite Prayer') as HTMLInputElement;
    expect(infPrayer.checked).toBe(false);
    fireEvent.click(infPrayer);
    await waitFor(() => {
      expect(simProbe.current?.engine?.getState().mechanicsConfig.infinitePrayer).toBe(true);
    });

    const alwaysHitOffPrayer = screen.getByLabelText('100% NPC Hit Off-Prayer') as HTMLInputElement;
    expect(alwaysHitOffPrayer.checked).toBe(false);
    fireEvent.click(alwaysHitOffPrayer);
    await waitFor(() => {
      expect(simProbe.current?.engine?.getState().mechanicsConfig.alwaysHitOffPrayer).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'All Off' }));
    await waitFor(() => {
      expect(simProbe.current?.engine?.getState().mechanicsConfig.infiniteHealth).toBe(false);
      expect(simProbe.current?.engine?.getState().mechanicsConfig.infinitePrayer).toBe(false);
      expect(simProbe.current?.engine?.getState().mechanicsConfig.alwaysHitOffPrayer).toBe(false);
    });

    // All On turns on invulnerability aids without enabling 100% NPC Hit Off-Prayer
    fireEvent.click(screen.getByRole('button', { name: 'All On' }));
    await waitFor(() => {
      expect(simProbe.current?.engine?.getState().mechanicsConfig.infiniteHealth).toBe(true);
      expect(simProbe.current?.engine?.getState().mechanicsConfig.infinitePrayer).toBe(true);
      expect(simProbe.current?.engine?.getState().mechanicsConfig.alwaysHitOffPrayer).toBe(false);
    });
  });

  it('persists custom keybinds permanently across boss instances and restores them after localStorage clear without auto-sync clobbering them', async () => {
    const desktop = installMockRuneliteDesktop();
    const first = render(<App runeliteShell />);

    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby');
    });

    // Open Inventory Setups & Hotkeys -> Hotkeys tab and rebind Inventory & Prayer
    fireEvent.click(screen.getByRole('button', { name: 'Inventory Setups & Hotkeys' }));
    await waitFor(() => {
      expect(screen.getByText('Sara')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Hotkeys' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rebind Panel: Inventory' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Record shortcut' }), { key: '1' });
    fireEvent.click(screen.getByRole('button', { name: 'Rebind Panel: Prayer' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Record shortcut' }), { key: '2' });

    expect(loadUnifiedKeybindStore().gamePanel).toMatchObject({ inventory: '1', prayer: '2' });
    expect(desktop.getSavedDisk()?.unified?.gamePanel).toMatchObject({ inventory: '1', prayer: '2' });

    // Switch across multiple boss instances (Fortis Colosseum -> The Inferno -> Yama)
    fireEvent.click(screen.getByRole('button', { name: 'Boss Encounters' }));
    const startBoss = async (title: string, expectedKind: string) => {
      const row = screen.getByTitle(title).closest('.rl-encounter-row');
      expect(row).not.toBeNull();
      fireEvent.click(row!.querySelector(`button[title="Start ${title}"]`)!);
      await waitFor(() => {
        expect(simProbe.current?.engine?.getEncounterKind()).toBe(expectedKind);
      });
      expect(loadUnifiedKeybindStore().gamePanel).toMatchObject({ inventory: '1', prayer: '2' });
    };

    await startBoss('Fortis Colosseum', 'sol_heredit');
    await startBoss('The Inferno', 'inferno');
    await startBoss('Yama - Phase 3', 'yama_p3');

    // Simulate a fresh session/origin where localStorage was wiped, but Electron disk keybinds exist
    // AND a conflicting RuneLite profile is present on startup: saved keybinds must survive intact!
    const savedDisk = desktop.getSavedDisk();
    first.unmount();
    localStorage.clear();
    __resetKeybindStoreForTest();
    window.history.replaceState(null, '', '/');

    installMockRuneliteDesktop({
      diskKeybinds: savedDisk,
      initialProfile: {
        meta: { name: 'Conflicting RuneLite Profile' },
        window: { pinnedPlugins: [] },
        hotkeys: {
          fkeyRemap: true,
          fKeys: {
            f3: { key: '9', ctrl: false, alt: false, shift: false, meta: false, display: '9', scimKey: '9' },
            f5: { key: '8', ctrl: false, alt: false, shift: false, meta: false, display: '8', scimKey: '8' },
          },
        },
        display: {},
        plugins: {
          tileIndicators: {},
          antiDrag: {},
          camera: {},
          statusBars: {},
          prayer: {},
          metronome: {},
          visualMetronome: {},
          entityHider: {},
          inventoryTags: {},
          inventoryTagCount: 0,
        },
      },
    });

    render(<App runeliteShell />);
    await waitFor(() => {
      expect(simProbe.current?.engine?.getEncounterKind()).toBe('lobby');
    });
    // Wait a tick for initialAutoSync promise to resolve and verify it preserved saved keybinds.
    await act(async () => {
      await Promise.resolve();
    });

    expect(loadUnifiedKeybindStore().gamePanel).toMatchObject({ inventory: '1', prayer: '2' });
    fireEvent.click(screen.getByRole('button', { name: 'Inventory Setups & Hotkeys' }));
    await waitFor(() => {
      expect(screen.getByText('Sara')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Hotkeys' }));
    expect(screen.getByRole('button', { name: 'Rebind Panel: Inventory' })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Rebind Panel: Prayer' })).toHaveTextContent('2');
  });
});
