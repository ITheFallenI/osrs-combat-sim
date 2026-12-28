// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InventorySetupsPanel } from '../../components/RuneLiteShell/InventorySetupsPanel';
import { SimulationEngine } from '../../core/SimulationEngine';
import { sanitizeEquipmentAgainstCatalog } from '../../data/equipmentSanitization';
import { InfernoEncounter } from '../../encounters/inferno/InfernoEncounter';
import { LobbyEncounter } from '../../encounters/lobby/LobbyEncounter';
import { SolHereditEncounter } from '../../encounters/solHeredit/SolHereditEncounter';
import { cloneCombatSupplies, type EncounterLoadout, withBlowpipeDart } from '../../types/encounterLoadout';
import { cloneEquipment, cloneInventory } from '../../util/loadoutUtils';
import {
  convertSetupEntryToLoadout,
  formatOsrsStackQty,
  formatRuneliteHighlightColor,
  loadImportedInventorySetups,
  parseRawInventorySetupJson,
} from '../inventorySetups';
import type { RuneliteInventorySetupEntry } from '../types';

const SARA_EXPORT_JSON = JSON.stringify({
  setup: {
    inv: [
      { id: 12926 }, // Toxic blowpipe
      { id: 11942 }, // Ecumenical key (non-combat item)
      { id: 23733 }, // Divine bastion (4)
      { id: 23733 },
      { id: 391 }, // Manta ray
      { id: 391 },
      { id: 2434 }, // Prayer potion (4)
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
      { id: 6685 }, // Saradomin brew (4)
      { id: 3024 }, // Super restore (4)
      { id: 25818 }, // Book of the dead
      { id: 24731 },
      { id: 25932 },
      { id: 8015, q: 225 }, // Teleport to house (non-combat stack)
      { id: 27281 }, // Divine rune pouch
      { id: 13280 }, // Max cape
    ],
    eq: [
      { id: 27717 }, // Crystal helm (Ithell)
      { id: 21898 }, // Ava's assembler
      { id: 33639 }, // Necklace of rupture
      { id: 25884 }, // Bow of faerdhinen (c) (Ithell)
      { id: 27709 }, // Crystal body (Ithell)
      null,
      null,
      { id: 27713 }, // Crystal legs (Ithell)
      null,
      { id: 7462 }, // Barrows gloves
      { id: 31096 }, // Avernic treads
      null,
      { id: 25975 }, // Lightbearer
      { id: 20232 }, // Rada's blessing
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

const COLO_MOCK_SETUP: RuneliteInventorySetupEntry = {
  id: 'rl_colo_1',
  name: 'Colo',
  inv: Array.from({ length: 28 }, (_, i) => (i === 0 ? { id: 6685, q: 1 } : i === 1 ? { id: 3024, q: 1 } : null)),
  eq: [
    { id: 26382 }, // Torva full helm
    { id: 21295 }, // Infernal cape
    { id: 19553 }, // Amulet of torture
    { id: 22325 }, // Scythe of vitur
    { id: 26384 }, // Torva platebody
    null,
    null,
    { id: 26386 }, // Torva platelegs
    null,
    { id: 22981 }, // Ferocious gloves
    { id: 13239 }, // Primordial boots
    null,
    { id: 28307 }, // Ultor ring
    { id: 22947 }, // Rada's blessing 4
  ],
  rp: [
    { id: 565, q: 5000 },
    { id: 560, q: 5000 },
    { id: 555, q: 16000 },
  ],
  qv: [{ id: 11212, q: 5000 }], // Dragon arrows in quiver
  sb: 1, // Ancient
  hc: '#FF00FF00',
  notes: 'Stay north pillar',
  source: 'runelite',
};

function applyLoadoutToEngine(engine: SimulationEngine, loadout: EncounterLoadout): EncounterLoadout {
  const prepared = withBlowpipeDart({
    equipment: sanitizeEquipmentAgainstCatalog(cloneEquipment(loadout.equipment)),
    inventory: cloneInventory(loadout.inventory),
    supplies: cloneCombatSupplies(loadout.supplies),
  });
  engine.setEquipment(cloneEquipment(prepared.equipment));
  engine.setInventory(cloneInventory(prepared.inventory));
  engine.setCombatSupplies(cloneCombatSupplies(prepared.supplies));
  return prepared;
}

describe('RuneLite Inventory Setups parser, converter & live engine gear swaps', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    delete (window as { runeliteDesktop?: unknown }).runeliteDesktop;
    localStorage.clear();
  });

  it('rejects empty, malformed, and schema-invalid setup JSON safely without throwing', () => {
    expect(parseRawInventorySetupJson('').ok).toBe(false);
    expect(parseRawInventorySetupJson('   ').ok).toBe(false);
    expect(parseRawInventorySetupJson('{not-json').ok).toBe(false);
    expect(parseRawInventorySetupJson('42').ok).toBe(false);
    expect(parseRawInventorySetupJson('{}').ok).toBe(false);
    expect(parseRawInventorySetupJson('{"setup":{"inv":"bad","eq":[]}}').ok).toBe(false);
  });

  it('parses both wrapped and bare setup JSON, sanitizes invalid IDs, and maps all 4 spellbooks', () => {
    const bare = JSON.stringify({
      name: '  Custom Bare  ',
      inv: [{ id: -5 }, { id: 0 }, { id: 6685, q: 1 }, 'junk', null],
      eq: [{ id: 21295, q: 1 }, { id: 'bad' }],
      rp: [
        { id: 554, q: 100000 },
        { id: 555, q: 12000000 },
        { id: 556, q: 1 },
      ],
      sb: 2, // Lunar
      notes: 'Veng',
    });
    const parsed = parseRawInventorySetupJson(bare);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.entry.name).toBe('Custom Bare');
    expect(parsed.entry.inv).toHaveLength(28);
    expect(parsed.entry.inv[0]).toBeNull();
    expect(parsed.entry.inv[1]).toBeNull();
    expect(parsed.entry.inv[2]).toEqual({ id: 6685, q: 1 });
    expect(parsed.entry.eq).toHaveLength(14);
    expect(parsed.converted.loadout.supplies.spellbook).toBe('lunar');
    expect(parsed.converted.loadout.supplies.runePouch?.kind).toBe('standard');
    expect(formatOsrsStackQty(100000)).toBe('100K');
    expect(formatOsrsStackQty(12000000)).toBe('12M');
    expect(formatRuneliteHighlightColor('#00FF88')).toBe('#00FF88');
    expect(formatRuneliteHighlightColor(undefined)).toBe('#dc8a00');

    // Standard (0) and Ancient (1) and out-of-range fallback
    for (const [sb, expected] of [
      [0, 'standard'],
      [1, 'ancient'],
      [2, 'lunar'],
      [3, 'arceuus'],
      [99, 'standard'],
    ] as const) {
      const res = convertSetupEntryToLoadout({ ...COLO_MOCK_SETUP, sb });
      expect(res.kind).toBe('success');
      if (res.kind === 'success') {
        expect(res.loadout.supplies.spellbook).toBe(expected);
      }
    }
  });

  it('swaps live setups cleanly inside Lobby, Inferno, and Colosseum SimulationEngines without crashing ticks', () => {
    const sara = parseRawInventorySetupJson(SARA_EXPORT_JSON);
    expect(sara.ok).toBe(true);
    if (!sara.ok) return;

    const colo = convertSetupEntryToLoadout(COLO_MOCK_SETUP);
    expect(colo.kind).toBe('success');
    if (colo.kind !== 'success') return;

    // 1. Lobby engine: equip Sara, verify blowpipe gets dart + Arceuus spellbook + Crystal armor + Bowfa, then walk!
    const lobbyEngine = new SimulationEngine({ encounter: new LobbyEncounter() });
    const preparedSara = applyLoadoutToEngine(lobbyEngine, sara.converted.loadout);
    expect(preparedSara.supplies.blowpipe).not.toBeNull();
    expect(lobbyEngine.getState().playerCombatSupplies.spellbook).toBe('arceuus');
    expect(lobbyEngine.getState().playerEquipment.ring).toBe(25975);
    expect(lobbyEngine.getState().playerEquipment.weapon).toBeDefined();
    const startPos = lobbyEngine.getState().playerPosition;
    expect(() => lobbyEngine.advanceTick([startPos[0] + 1, startPos[1]])).not.toThrow();

    // 2. Inferno engine: swap Sara -> Colo (Ancient + Scythe + Quiver) -> Sara rapidly mid-fight!
    const infernoEngine = new SimulationEngine({ encounter: new InfernoEncounter(42) });
    applyLoadoutToEngine(infernoEngine, sara.converted.loadout);
    expect(infernoEngine.getState().playerCombatSupplies.spellbook).toBe('arceuus');
    infernoEngine.advanceTick(infernoEngine.getState().playerPosition);

    applyLoadoutToEngine(infernoEngine, colo.loadout);
    expect(infernoEngine.getState().playerCombatSupplies.spellbook).toBe('ancient');
    expect(infernoEngine.getState().playerEquipment.weapon).toBe(22325);
    expect(infernoEngine.getState().playerCombatSupplies.quiverAmmo?.id).toBe(11212);
    infernoEngine.advanceTick(infernoEngine.getState().playerPosition);

    applyLoadoutToEngine(infernoEngine, sara.converted.loadout);
    expect(infernoEngine.getState().playerCombatSupplies.spellbook).toBe('arceuus');
    expect(() => infernoEngine.advanceTick(infernoEngine.getState().playerPosition)).not.toThrow();

    // 3. Colosseum engine: swap setups live and verify special attack resets on weapon swap
    const colEngine = new SimulationEngine({ encounter: new SolHereditEncounter(77) });
    applyLoadoutToEngine(colEngine, colo.loadout);
    colEngine.applyAction({ type: 'specialAttackToggle' });
    applyLoadoutToEngine(colEngine, sara.converted.loadout);
    expect(colEngine.getState().isSpecialAttackActive).toBe(false);
    expect(() => colEngine.advanceTick(colEngine.getState().playerPosition)).not.toThrow();
  });

  it('renders local RuneLite setups in InventorySetupsPanel, supports search, detail view, equip, JSON import & delete', async () => {
    const saraParsed = parseRawInventorySetupJson(SARA_EXPORT_JSON);
    if (!saraParsed.ok) throw new Error('Expected valid Sara setup');
    const mockLocalSetups: RuneliteInventorySetupEntry[] = [
      COLO_MOCK_SETUP,
      { ...saraParsed.entry, id: 'rl_sara', source: 'runelite' },
    ];
    (window as { runeliteDesktop?: unknown }).runeliteDesktop = {
      isElectron: true,
      getRuneliteInventorySetups: vi.fn().mockResolvedValue({
        profileName: 'Imported Profile',
        setups: mockLocalSetups,
      }),
    };

    const onApplyLoadout = vi.fn();
    const onNotify = vi.fn();

    render(
      <InventorySetupsPanel
        isLobby={false}
        encounterName="Fortis Colosseum"
        replaying={false}
        onApplyLoadout={onApplyLoadout}
        onExplore={vi.fn()}
        onNotify={onNotify}
      />,
    );

    // Local setups load automatically from Electron IPC
    await waitFor(() => {
      expect(screen.getByText('Colo')).toBeTruthy();
      expect(screen.getByText('Sara')).toBeTruthy();
    });
    expect(screen.getByText(/Synced 2 setup\(s\) from RuneLite \(Imported Profile\)/)).toBeTruthy();

    // Search filter narrows list
    const search = screen.getByPlaceholderText('Search setups...');
    fireEvent.change(search, { target: { value: 'sara' } });
    expect(screen.queryByText('Colo')).toBeNull();
    expect(screen.getByText('Sara')).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });

    // Open "Colo" detail view: shows Inventory (28 slots), Rune Pouch, Quiver, Equipment, Spellbook, Notes
    fireEvent.click(screen.getByTitle('View Colo'));
    expect(screen.getByText('Inventory')).toBeTruthy();
    expect(screen.getByText('Rune Pouch')).toBeTruthy();
    expect(screen.getByText('Quiver')).toBeTruthy();
    expect(screen.getByText('Equipment')).toBeTruthy();
    expect(screen.getByText('Ancient')).toBeTruthy();
    expect(screen.getByText('Stay north pillar')).toBeTruthy();

    // Equip from detail view
    fireEvent.click(screen.getByRole('button', { name: /Equip .*Colo.* Now/ }));
    expect(onApplyLoadout).toHaveBeenCalledTimes(1);
    expect(onApplyLoadout.mock.calls[0]?.[0]).toBe('Colo');

    // Back to list view
    fireEvent.click(screen.getByRole('button', { name: 'Back to setups list' }));
    expect(screen.getByPlaceholderText('Search setups...')).toBeTruthy();

    // Import invalid JSON shows inline error; valid Sara JSON imports, persists, opens detail, and equips
    fireEvent.click(screen.getByRole('button', { name: '+ JSON' }));
    const textarea = screen.getByPlaceholderText(/{"setup"/);
    fireEvent.change(textarea, { target: { value: 'not-valid-json' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import & Equip' }));
    expect(screen.getByText(/Invalid JSON/)).toBeTruthy();

    fireEvent.change(textarea, { target: { value: SARA_EXPORT_JSON } });
    fireEvent.click(screen.getByRole('button', { name: 'Import & Equip' }));
    expect(onApplyLoadout).toHaveBeenCalledTimes(2);
    expect(onApplyLoadout.mock.calls[1]?.[0]).toBe('Sara');
    expect(loadImportedInventorySetups()).toHaveLength(1);

    // Delete imported setup removes it from storage and returns to list
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(loadImportedInventorySetups()).toHaveLength(0);

    // Switch to Hotkeys sub-tab renders KeybindingsContent
    fireEvent.click(screen.getByRole('tab', { name: 'Hotkeys' }));
    expect(screen.getByRole('group', { name: 'Keybindings' })).toBeTruthy();
  });

  it('blocks equipping while replaying', async () => {
    (window as { runeliteDesktop?: unknown }).runeliteDesktop = {
      isElectron: true,
      getRuneliteInventorySetups: vi.fn().mockResolvedValue({
        profileName: 'Main',
        setups: [COLO_MOCK_SETUP],
      }),
    };
    const onApplyLoadout = vi.fn();
    render(
      <InventorySetupsPanel
        isLobby={false}
        encounterName="The Inferno"
        replaying
        onApplyLoadout={onApplyLoadout}
        onExplore={vi.fn()}
        onNotify={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByText('Colo')).toBeTruthy());
    const equipBtn = screen.getByRole('button', { name: 'Equip' }) as HTMLButtonElement;
    expect(equipBtn.disabled).toBe(true);
    fireEvent.click(equipBtn);
    expect(onApplyLoadout).not.toHaveBeenCalled();
  });
});
