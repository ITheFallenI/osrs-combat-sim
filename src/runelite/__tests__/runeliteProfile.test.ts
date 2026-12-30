// @vitest-environment happy-dom

import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetKeybindStoreForTest, loadUnifiedKeybindStore, UNIFIED_KEYBINDS_KEY } from '../../hooks/keybindStore';
import { PERSISTED_SETTINGS_DEFAULTS, type PersistedSettings } from '../../hooks/usePersistedSettings';
import { DEFAULT_TILE_INDICATOR_CONFIG } from '../../types/tileIndicators';
import { applyRuneliteProfile, DEFAULT_RUNELITE_IMPORT_SELECTION } from '../applyRuneliteProfile';
import {
  formatOsrsStackQty,
  formatRuneliteHighlightColor,
  parseRawInventorySetupJson,
} from '../inventorySetups';
import type { ParsedRuneliteProfile, RuneliteInventorySetupEntry, RuneliteShellSettings } from '../types';
import { DEFAULT_RUNELITE_SHELL_SETTINGS } from '../useRuneliteShellSettings';

const require = createRequire(import.meta.url);
const rlProfile = require('../../../electron/runeliteProfile.cjs') as {
  parsePropertiesText: (text: string) => Record<string, string>;
  parseJavaArgbColor: (raw: string) => { hex: string; opacity: number } | null;
  parseRuneliteKeybind: (raw: string) => {
    key: string;
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    meta: boolean;
    display: string;
    scimKey: string;
  } | null;
  extractRuneliteSettings: (props: Record<string, string>, meta?: { name?: string }) => ParsedRuneliteProfile;
  extractInventorySetups: (props: Record<string, string>) => RuneliteInventorySetupEntry[];
};

const keybindsStorage = require('../../../electron/keybindsStorage.cjs') as {
  readKeybindsFile: (filePath: string) => { unified?: Record<string, unknown>; shell?: Record<string, unknown> } | null;
  writeKeybindsFile: (filePath: string, patch: Record<string, unknown>) => boolean;
};

const tempDirs: string[] = [];

afterEach(() => {
  localStorage.clear();
  __resetKeybindStoreForTest();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('RuneLite profile parser (electron/runeliteProfile.cjs)', () => {
  it('parses Java .properties escapes and filters out sensitive keys', () => {
    const props = rlProfile.parsePropertiesText(`
# comment
runelite.gameSize=1558x876
runelite.clientBounds=312\\:116\\:1828\\:1230\\:c
inventorytags.tag_11808={"color"\\:"\\#FFFF0000"}
discord.webhookUrl=https://secret.invalid
runelite.sessionToken=supersecret
    `);
    expect(props['runelite.gameSize']).toBe('1558x876');
    expect(props['runelite.clientBounds']).toBe('312:116:1828:1230:c');
    expect(props['inventorytags.tag_11808']).toBe('{"color":"#FFFF0000"}');
    expect(props['discord.webhookUrl']).toBeUndefined();
    expect(props['runelite.sessionToken']).toBeUndefined();
  });

  it('decodes Java signed 32-bit ARGB integers and #AARRGGBB hex colors', () => {
    expect(rlProfile.parseJavaArgbColor('-1')).toEqual({ hex: '#ffffff', opacity: 1 });
    expect(rlProfile.parseJavaArgbColor('-16777216')).toEqual({ hex: '#000000', opacity: 1 });
    expect(rlProfile.parseJavaArgbColor('0')).toEqual({ hex: '#000000', opacity: 0 });
    expect(rlProfile.parseJavaArgbColor('#FFFF0000')).toEqual({ hex: '#ff0000', opacity: 1 });
  });

  it('decodes RuneLite keyCode:modifiersEx keybinds accurately', () => {
    expect(rlProfile.parseRuneliteKeybind('122:128')).toMatchObject({
      key: 'F11',
      ctrl: true,
      display: 'Ctrl+F11',
      scimKey: 'Ctrl+F11',
    });
    expect(rlProfile.parseRuneliteKeybind('123:128')).toMatchObject({
      key: 'F12',
      ctrl: true,
      display: 'Ctrl+F12',
    });
    expect(rlProfile.parseRuneliteKeybind('0:512')).toMatchObject({
      key: 'Alt',
      alt: true,
      display: 'Alt',
      scimKey: 'Alt',
    });
    expect(rlProfile.parseRuneliteKeybind('87:0')).toMatchObject({
      key: 'w',
      ctrl: false,
      display: 'W',
      scimKey: 'w',
    });
  });

  it('extracts structured settings and applies them to shell, settings, keybinds, and plugins', () => {
    localStorage.removeItem(UNIFIED_KEYBINDS_KEY);
    const props = rlProfile.parsePropertiesText(`
runelite.gameSize=1558x876
runelite.clientBounds=100\\:100\\:1828\\:1230\\:c
runelite.automaticResizeType=KEEP_WINDOW_SIZE
runelite.gameAlwaysOnTop=true
runelite.sidebarSide=LEFT
runelite.sidebarToggleKey=122\\:128
runelite.panelToggleKey=123\\:128
runelite.dragHotkey=0\\:512
runelite.keyremappingplugin=true
keyremapping.cameraRemap=true
keyremapping.fkeyRemap=true
keyremapping.up=87\\:0
keyremapping.down=83\\:0
keyremapping.left=65\\:0
keyremapping.right=68\\:0
keyremapping.f1=49\\:0
keyremapping.f3=51\\:0
runelite.stretchedmodeplugin=true
stretchedmode.scalingFactor=50
stretchedmode.integerScaling=false
stretchedmode.keepAspectRatio=true
runelite.fpsplugin=true
fpscontrol.drawFps=true
fpscontrol.limitFps=true
fpscontrol.maxFps=144
runelite.entityhiderplugin=true
entityhider.hideDeadNpcs=true
runelite.inventorytagsplugin=true
inventorytags.tag_11808={"color"\\:"\\#FFFF0000"}
inventorytags.tag_25884={"color"\\:"\\#FF0AFF00"}
    `);

    const parsed = rlProfile.extractRuneliteSettings(props, { name: 'Main' });
    expect(parsed.window.gameSize).toEqual({ width: 1558, height: 876 });
    expect(parsed.window.sidebarSide).toBe('LEFT');
    expect(parsed.plugins.inventoryTagCount).toBe(2);

    let shell: RuneliteShellSettings = { ...DEFAULT_RUNELITE_SHELL_SETTINGS };
    const settingsUpdates: Partial<PersistedSettings> = {};
    const replaceTileIndicators = vi.fn();
    const replaceAntiDrag = vi.fn();
    const importInventoryTags = vi.fn();

    const summary = applyRuneliteProfile(parsed, DEFAULT_RUNELITE_IMPORT_SELECTION, {
      currentShell: shell,
      updateShell: (patch) => {
        shell = { ...shell, ...patch };
      },
      currentSettings: PERSISTED_SETTINGS_DEFAULTS,
      updateSetting: (key, value) => {
        (settingsUpdates as Record<string, unknown>)[key] = value;
      },
      currentTileIndicators: { enabled: true, config: DEFAULT_TILE_INDICATOR_CONFIG },
      replaceTileIndicators,
      replaceAntiDrag,
      importInventoryTags,
    });

    expect(shell.gameSize).toEqual({ width: 1558, height: 876 });
    expect(shell.sidebarSide).toBe('LEFT');
    expect(shell.gameAlwaysOnTop).toBe(true);
    expect(settingsUpdates.stretchedModePluginEnabled).toBe(true);
    expect(settingsUpdates.uiScale).toBe(1.5);
    expect(settingsUpdates.fixedLayoutScale).toBe('fit');
    expect(settingsUpdates.showFps).toBe(true);
    expect(settingsUpdates.fpsCap).toBe(144);
    expect(settingsUpdates.entityHiderEnabled).toBe(true);
    expect(settingsUpdates.entityHider?.hideDeadNpcs).toBe(true);
    expect(importInventoryTags).toHaveBeenCalledWith({ '11808': '#ff0000', '25884': '#0aff00' }, true);

    const keybinds = loadUnifiedKeybindStore();
    expect(keybinds.camera.orbitTiltUp).toBe('w');
    expect(keybinds.gamePanel.combat).toBe('1');
    expect(keybinds.gamePanel.inventory).toBe('3');
    expect(summary.appliedItems.length).toBeGreaterThan(0);
  });

  it('extracts Inventory Setups from local RuneLite properties in saved order', () => {
    const props = rlProfile.parsePropertiesText(`
inventorysetups.setupsOrderV3_=["hash_b","hash_a"]
inventorysetups.setupsV3_hash_a={"inv":[{"id":12926,"q":1},{"id":391,"q":1}],"eq":[{"id":27717,"q":1}],"rp":[{"id":554,"q":16000}],"name":"Sara","hc":"#FFFF0000","sb":3,"notes":"Kite boss"}
inventorysetups.setupsV3_hash_b={"inv":[{"id":6685,"q":1}],"eq":[{"id":25884,"q":1}],"name":"Colo","hc":"#FF00FF00","sb":1}
    `);
    const setups = rlProfile.extractInventorySetups(props);
    expect(setups.map((s) => s.name)).toEqual(['Colo', 'Sara']);
    expect(setups[0]?.source).toBe('runelite');
    expect(setups[1]?.inv).toHaveLength(28);
    expect(setups[1]?.eq).toHaveLength(14);
    expect(setups[1]?.sb).toBe(3);
    expect(setups[1]?.notes).toBe('Kite boss');
  });

  it('parses a pasted RuneLite Inventory Setups JSON export (Sara setup) into a Scim.GG loadout', () => {
    const saraJson = JSON.stringify({
      setup: {
        inv: [
          { id: 12926 },
          { id: 11942 },
          { id: 23733 },
          { id: 23733 },
          { id: 391 },
          { id: 391 },
          { id: 2434 },
          { id: 23733 },
          { id: 391 },
          { id: 391 },
          { id: 2434 },
          { id: 2434 },
          { id: 391 },
          { id: 391 },
          { id: 2434 },
          { id: 2434 },
          { id: 391 },
          { id: 391 },
          { id: 2434 },
          { id: 2434 },
          { id: 6685 },
          { id: 3024 },
          { id: 25818 },
          { id: 24731 },
          { id: 25932 },
          { id: 8015, q: 225 },
          { id: 27281 },
          { id: 13280 },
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
        fb: true,
        sb: 3,
      },
      layout: [],
    });

    const parsed = parseRawInventorySetupJson(saraJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.entry.name).toBe('Sara');
    expect(parsed.entry.inv).toHaveLength(28);
    expect(parsed.entry.eq).toHaveLength(14);
    expect(parsed.entry.rp).toHaveLength(4);
    expect(parsed.converted.loadout.supplies.spellbook).toBe('arceuus');
    expect(parsed.converted.loadout.equipment.weapon).toBeDefined();
    expect(parsed.converted.loadout.equipment.ring).toBe(25975);
    expect(parsed.converted.loadout.supplies.runePouch?.kind).toBe('divine');
    expect(parsed.converted.loadout.supplies.runePouch?.slots.filter(Boolean)).toHaveLength(4);
    expect(formatRuneliteHighlightColor('#FFFF0000')).toBe('#FF0000');
    expect(formatOsrsStackQty(16000)).toBe('16000');
    expect(formatOsrsStackQty(225)).toBe('225');
    expect(formatOsrsStackQty(1)).toBeNull();
  });

  it('still applies valid F-key and camera remaps when a profile also contains an unsupported dragHotkey', () => {
    const props = rlProfile.parsePropertiesText(`
runelite.dragHotkey=0\\:64
runelite.keyremappingplugin=true
keyremapping.cameraRemap=true
keyremapping.fkeyRemap=true
keyremapping.up=87\\:0
keyremapping.f1=49\\:0
keyremapping.f3=51\\:0
keyremapping.f5=53\\:0
    `);
    const parsed = rlProfile.extractRuneliteSettings(props, { name: 'ShiftDrag' });
    let shell: RuneliteShellSettings = { ...DEFAULT_RUNELITE_SHELL_SETTINGS };
    const summary = applyRuneliteProfile(parsed, DEFAULT_RUNELITE_IMPORT_SELECTION, {
      currentShell: shell,
      updateShell: (patch) => {
        shell = { ...shell, ...patch };
      },
      currentSettings: PERSISTED_SETTINGS_DEFAULTS,
      updateSetting: vi.fn(),
      currentTileIndicators: { enabled: true, config: DEFAULT_TILE_INDICATOR_CONFIG },
      replaceTileIndicators: vi.fn(),
      replaceAntiDrag: vi.fn(),
      importInventoryTags: vi.fn(),
    });

    const keybinds = loadUnifiedKeybindStore();
    expect(keybinds.gamePanel.combat).toBe('1');
    expect(keybinds.gamePanel.inventory).toBe('3');
    expect(keybinds.gamePanel.prayer).toBe('5');
    expect(keybinds.camera.orbitTiltUp).toBe('w');
    expect(summary.appliedItems.some((item) => item.includes('keybind'))).toBe(true);
  });

  it('persists and merges unified and shell keybinds atomically on disk via electron/keybindsStorage.cjs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-keybinds-'));
    tempDirs.push(dir);
    const filePath = path.join(dir, 'keybinds.json');

    expect(keybindsStorage.readKeybindsFile(filePath)).toBeNull();
    expect(
      keybindsStorage.writeKeybindsFile(filePath, {
        unified: { gamePanel: { inventory: '1', prayer: '2' } },
      }),
    ).toBe(true);
    expect(
      keybindsStorage.writeKeybindsFile(filePath, {
        shell: {
          sidebarToggleKey: {
            key: 'F9',
            ctrl: true,
            alt: false,
            shift: false,
            meta: false,
            display: 'Ctrl+F9',
            scimKey: 'Ctrl+F9',
          },
        },
      }),
    ).toBe(true);

    const loaded = keybindsStorage.readKeybindsFile(filePath);
    expect(loaded).toEqual({
      unified: { gamePanel: { inventory: '1', prayer: '2' } },
      shell: {
        sidebarToggleKey: {
          key: 'F9',
          ctrl: true,
          alt: false,
          shift: false,
          meta: false,
          display: 'Ctrl+F9',
          scimKey: 'Ctrl+F9',
        },
      },
    });

    // Corrupt JSON returns null gracefully without throwing.
    fs.writeFileSync(filePath, '{corrupt', 'utf-8');
    expect(keybindsStorage.readKeybindsFile(filePath)).toBeNull();
  });

  beforeEach(() => {
    localStorage.clear();
  });
});
