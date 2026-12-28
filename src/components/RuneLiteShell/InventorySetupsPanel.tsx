import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EQUIPMENT_SLOTS, TAB_ICONS } from '../../resourcePack';
import {
  convertSetupEntryToLoadout,
  formatOsrsStackQty,
  formatRuneliteHighlightColor,
  loadImportedInventorySetups,
  parseRawInventorySetupJson,
  saveImportedInventorySetups,
} from '../../runelite/inventorySetups';
import type { RuneliteInventorySetupEntry, RuneliteInventorySetupItem } from '../../runelite/types';
import { getItemSpriteUrl } from '../../services/ItemSpriteService';
import type { EncounterLoadout } from '../../types/encounterLoadout';
import { KeybindingsContent } from '../GamePanel/KeybindingsContent';

const SPELLBOOK_INFO: Readonly<Record<number, { readonly label: string; readonly icon: string }>> = {
  0: { label: 'Standard', icon: TAB_ICONS.spellbook },
  1: { label: 'Ancient', icon: '/assets/ui/packs/pack-vanilla/tabs/magic_spellbook_ancient_magicks.png' },
  2: { label: 'Lunar', icon: '/assets/ui/packs/pack-vanilla/tabs/magic_spellbook_lunar.png' },
  3: { label: 'Arceuus', icon: '/assets/ui/packs/pack-vanilla/tabs/magic_spellbook_arceuus.png' },
  4: { label: 'Standard', icon: TAB_ICONS.spellbook },
};

/** Exact RuneLite / OSRS Equipment 3x5 diamond layout (index in 14-slot eq array or null for spacer). */
const EQ_DIAMOND_CELLS: readonly (
  | { readonly idx: number; readonly label: string; readonly emptyIcon: string }
  | null
)[] = [
  null,
  { idx: 0, label: 'Head', emptyIcon: EQUIPMENT_SLOTS.head },
  null,
  { idx: 1, label: 'Cape', emptyIcon: EQUIPMENT_SLOTS.cape },
  { idx: 2, label: 'Amulet', emptyIcon: EQUIPMENT_SLOTS.amulet },
  { idx: 13, label: 'Ammo', emptyIcon: EQUIPMENT_SLOTS.ammo },
  { idx: 3, label: 'Weapon', emptyIcon: EQUIPMENT_SLOTS.weapon },
  { idx: 4, label: 'Body', emptyIcon: EQUIPMENT_SLOTS.body },
  { idx: 5, label: 'Shield', emptyIcon: EQUIPMENT_SLOTS.shield },
  null,
  { idx: 7, label: 'Legs', emptyIcon: EQUIPMENT_SLOTS.legs },
  null,
  { idx: 9, label: 'Hands', emptyIcon: EQUIPMENT_SLOTS.hands },
  { idx: 10, label: 'Boots', emptyIcon: EQUIPMENT_SLOTS.boots },
  { idx: 12, label: 'Ring', emptyIcon: EQUIPMENT_SLOTS.ring },
];

export interface InventorySetupsPanelProps {
  readonly isLobby: boolean;
  readonly encounterName: string;
  readonly replaying: boolean;
  readonly onApplyLoadout: (name: string, loadout: EncounterLoadout) => void;
  readonly onOpenLoadoutEditor?: () => void;
  readonly onOpenModifiers?: () => void;
  readonly onExplore: () => void;
  readonly exportEncounterGear?: () => string;
  readonly onNotify: (message: string) => void;
}

function SetupItemSlot({
  item,
  emptyIcon,
  title,
  large = false,
}: {
  readonly item: RuneliteInventorySetupItem | null | undefined;
  readonly emptyIcon?: string;
  readonly title?: string;
  readonly large?: boolean;
}) {
  const qtyText = item ? formatOsrsStackQty(item.q) : null;
  return (
    <div className={`rl-invsetup-slot${large ? ' rl-invsetup-slot--lg' : ''}`} title={item ? `Item #${item.id}${item.q ? ` ×${item.q}` : ''}` : title}>
      {item ? (
        <>
          <img
            src={getItemSpriteUrl(item.id)}
            alt={`Item ${item.id}`}
            className="rl-invsetup-slot__img"
            loading="lazy"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.dataset.fallbackApplied) return;
              img.dataset.fallbackApplied = '1';
              img.src = `https://static.runelite.net/cache/item/icon/${item.id}.png`;
            }}
          />
          {qtyText && <span className="rl-invsetup-slot__qty">{qtyText}</span>}
        </>
      ) : emptyIcon ? (
        <img src={emptyIcon} alt="" className="rl-invsetup-slot__empty" />
      ) : null}
    </div>
  );
}

export const InventorySetupsPanel: React.FC<InventorySetupsPanelProps> = ({
  isLobby,
  encounterName,
  replaying,
  onApplyLoadout,
  onOpenLoadoutEditor,
  onOpenModifiers,
  onExplore,
  exportEncounterGear,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'setups' | 'keys'>('setups');
  const [runeliteSetups, setRuneliteSetups] = useState<readonly RuneliteInventorySetupEntry[]>([]);
  const [profileName, setProfileName] = useState<string | null>(null);
  const [importedSetups, setImportedSetups] = useState<RuneliteInventorySetupEntry[]>(loadImportedInventorySetups);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const loadFromRunelite = useCallback(async () => {
    if (!window.runeliteDesktop?.getRuneliteInventorySetups) return;
    try {
      const res = await window.runeliteDesktop.getRuneliteInventorySetups();
      setProfileName(res.profileName);
      setRuneliteSetups(res.setups ?? []);
    } catch {
      // Ignore if ~/.runelite is unavailable.
    }
  }, []);

  useEffect(() => {
    void loadFromRunelite();
  }, [loadFromRunelite]);

  const allSetups = useMemo(
    () => [...importedSetups, ...runeliteSetups],
    [importedSetups, runeliteSetups],
  );

  const filteredSetups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allSetups;
    return allSetups.filter((s) => s.name.toLowerCase().includes(q));
  }, [allSetups, query]);

  const selectedSetup = useMemo(
    () => (selectedId ? allSetups.find((s) => s.id === selectedId) ?? null : null),
    [allSetups, selectedId],
  );

  const selectedConversion = useMemo(
    () => (selectedSetup ? convertSetupEntryToLoadout(selectedSetup) : null),
    [selectedSetup],
  );

  const handleEquipSetup = useCallback(
    (entry: RuneliteInventorySetupEntry) => {
      if (replaying) {
        onNotify('Exit replay mode to swap gear.');
        return;
      }
      const res = convertSetupEntryToLoadout(entry);
      if (res.kind === 'error') {
        onNotify(res.message);
        return;
      }
      onApplyLoadout(res.name, res.loadout);
    },
    [replaying, onApplyLoadout, onNotify],
  );

  const handleImportSubmit = (raw: string) => {
    const res = parseRawInventorySetupJson(raw);
    if (!res.ok) {
      setImportError(res.message);
      return;
    }
    setImportError(null);
    setImportedSetups((prev) => {
      const next = [res.entry, ...prev];
      saveImportedInventorySetups(next);
      return next;
    });
    setImportText('');
    setImportOpen(false);
    setSelectedId(res.entry.id);
    if (!replaying) {
      onApplyLoadout(res.converted.name, res.converted.loadout);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setImportError('Clipboard is empty.');
        return;
      }
      handleImportSubmit(text);
    } catch {
      setImportOpen(true);
      setImportError('Paste your setup JSON below.');
    }
  };

  const handleDeleteImported = (id: string) => {
    setImportedSetups((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveImportedInventorySetups(next);
      return next;
    });
    if (selectedId === id) setSelectedId(null);
  };

  const handleCopyCurrentGear = () => {
    if (!exportEncounterGear) return;
    const text = exportEncounterGear();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => onNotify('Current setup exported to clipboard.'));
    }
  };

  const handleCopySetupJson = (entry: RuneliteInventorySetupEntry) => {
    const json = JSON.stringify({
      setup: {
        inv: entry.inv,
        eq: entry.eq,
        ...(entry.rp ? { rp: entry.rp } : {}),
        ...(entry.qv ? { qv: entry.qv } : {}),
        name: entry.name,
        hc: entry.hc ?? '#FFFF0000',
        sb: entry.sb ?? 0,
      },
      layout: [],
    });
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).then(() => onNotify(`Copied "${entry.name}" export JSON.`));
    }
  };

  return (
    <div className="rl-panel-wrap">
      <div className="rl-subtabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'setups'}
          className={`rl-subtab${subTab === 'setups' ? ' rl-subtab--active' : ''}`}
          onClick={() => setSubTab('setups')}
        >
          Inv. Setups
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'keys'}
          className={`rl-subtab${subTab === 'keys' ? ' rl-subtab--active' : ''}`}
          onClick={() => setSubTab('keys')}
        >
          Hotkeys
        </button>
      </div>

      {subTab === 'keys' ? (
        <div className="rl-panel-scroll">
          <div className="rl-card">
            <div className="rl-card__title">{isLobby ? 'Loadout' : encounterName}</div>
            {onOpenLoadoutEditor ? (
              <button
                type="button"
                className="rl-btn rl-btn--primary rl-btn--full"
                disabled={replaying}
                onClick={onOpenLoadoutEditor}
              >
                Open Full Gear Editor
              </button>
            ) : (
              <button type="button" className="rl-btn rl-btn--primary rl-btn--full" onClick={onExplore}>
                Choose Encounter
              </button>
            )}
            <div className="rl-btn-row">
              {onOpenModifiers && (
                <button type="button" className="rl-btn rl-btn--sm" disabled={replaying} onClick={onOpenModifiers}>
                  Modifiers
                </button>
              )}
              {exportEncounterGear && (
                <button type="button" className="rl-btn rl-btn--sm" onClick={handleCopyCurrentGear}>
                  Export Gear
                </button>
              )}
            </div>
          </div>
          <div className="rl-card">
            <div className="rl-card__title">Hotkeys</div>
            <KeybindingsContent compact readOnly={replaying} />
          </div>
        </div>
      ) : selectedSetup ? (
        /* ================== DETAIL VIEW (Exact RuneLite Inventory Setups Look) ================== */
        <>
          <div className="rl-invsetup-detail-head">
            <span className="rl-invsetup-detail-head__name" title={selectedSetup.name}>
              {selectedSetup.name}
            </span>
            <div className="rl-invsetup-detail-head__actions">
              <button
                type="button"
                className="rl-titlebar__tool-btn"
                title="Equip this setup now"
                aria-label="Equip setup"
                disabled={replaying}
                onClick={() => handleEquipSetup(selectedSetup)}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.5v3h-3" />
                </svg>
              </button>
              <button
                type="button"
                className="rl-titlebar__tool-btn"
                title="Back to Inventory Setups"
                aria-label="Back to setups list"
                onClick={() => setSelectedId(null)}
              >
                <img src="/assets/runelite/config_back_icon.png" alt="" />
              </button>
            </div>
          </div>

          <div className="rl-panel-scroll rl-invsetup-detail-body">
            <button
              type="button"
              className="rl-btn rl-btn--primary rl-btn--full"
              disabled={replaying}
              onClick={() => handleEquipSetup(selectedSetup)}
            >
              Equip &ldquo;{selectedSetup.name}&rdquo; Now
            </button>

            {/* Inventory 4x7 Grid */}
            <div className="rl-invsetup-section">
              <div className="rl-invsetup-section__title">Inventory</div>
              <div className="rl-invsetup-inv-grid">
                {Array.from({ length: 28 }, (_, idx) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed 28-slot OSRS inventory grid
                  <SetupItemSlot key={`inv_${idx}`} item={selectedSetup.inv[idx]} />
                ))}
              </div>
            </div>

            {/* Rune Pouch (3 or 4 slots) */}
            {selectedSetup.rp?.some(Boolean) && (
              <div className="rl-invsetup-section">
                <div className="rl-invsetup-section__title">Rune Pouch</div>
                <div className="rl-invsetup-pouch-row">
                  {selectedSetup.rp.map((item, idx) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed 4-slot rune pouch
                    <SetupItemSlot key={`rp_${idx}`} item={item} />
                  ))}
                </div>
              </div>
            )}

            {/* Quiver (when populated) */}
            {selectedSetup.qv?.some(Boolean) && (
              <div className="rl-invsetup-section">
                <div className="rl-invsetup-section__title">Quiver</div>
                <div className="rl-invsetup-pouch-row">
                  {selectedSetup.qv.map((item, idx) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed quiver slots
                    <SetupItemSlot key={`qv_${idx}`} item={item} />
                  ))}
                </div>
              </div>
            )}

            {/* Equipment Diamond 3x5 Grid */}
            <div className="rl-invsetup-section">
              <div className="rl-invsetup-section__title">Equipment</div>
              <div className="rl-invsetup-eq-grid">
                {EQ_DIAMOND_CELLS.map((cell, idx) =>
                  cell ? (
                    <SetupItemSlot
                      key={cell.label}
                      item={selectedSetup.eq[cell.idx]}
                      emptyIcon={cell.emptyIcon}
                      title={cell.label}
                      large
                    />
                  ) : (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed 3x5 diamond spacers
                    <div key={`spacer_${idx}`} className="rl-invsetup-eq-spacer" />
                  ),
                )}
              </div>
            </div>

            {/* Spellbook */}
            <div className="rl-invsetup-section">
              <div className="rl-invsetup-section__title">Spellbook</div>
              {(() => {
                const sb = SPELLBOOK_INFO[selectedSetup.sb ?? 0] ?? SPELLBOOK_INFO[0]!;
                return (
                  <div className="rl-invsetup-spellbook-box" title={`${sb.label} Spellbook`}>
                    <img src={sb.icon} alt={sb.label} />
                    <span>{sb.label}</span>
                  </div>
                );
              })()}
            </div>

            {/* Notes */}
            {selectedSetup.notes && (
              <div className="rl-invsetup-section">
                <div className="rl-invsetup-section__title">Notes</div>
                <div className="rl-invsetup-notes">{selectedSetup.notes}</div>
              </div>
            )}

            {/* Verification / unsupported item info */}
            {selectedConversion?.kind === 'success' && selectedConversion.unsupportedEquipmentIds.length > 0 && (
              <div className="rl-import-summary">
                <strong>Note:</strong> {selectedConversion.unsupportedEquipmentIds.length} worn item ID(s) not in sim
                gear catalog ({selectedConversion.unsupportedEquipmentIds.join(', ')}) will be skipped; all other gear,
                inventory, runes, and spellbook apply cleanly.
              </div>
            )}

            <div className="rl-btn-row">
              <button
                type="button"
                className="rl-btn rl-btn--sm"
                onClick={() => handleCopySetupJson(selectedSetup)}
              >
                Copy JSON
              </button>
              {onOpenLoadoutEditor && (
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  disabled={replaying}
                  onClick={onOpenLoadoutEditor}
                >
                  Gear Editor
                </button>
              )}
              {selectedSetup.source === 'imported' && (
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  onClick={() => handleDeleteImported(selectedSetup.id)}
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        /* ================== LIST VIEW (All Local RuneLite + Imported Setups) ================== */
        <div className="rl-panel-scroll">
          <div className="rl-btn-row">
            <button
              type="button"
              className="rl-btn rl-btn--primary rl-btn--sm"
              title="Paste a RuneLite Inventory Setups JSON export from your clipboard and equip it"
              onClick={() => void handlePasteClipboard()}
            >
              Paste Setup
            </button>
            <button
              type="button"
              className="rl-btn rl-btn--sm"
              onClick={() => {
                setImportOpen((o) => !o);
                setImportError(null);
              }}
            >
              + JSON
            </button>
            {window.runeliteDesktop && (
              <button
                type="button"
                className="rl-btn rl-btn--sm"
                style={{ flex: '0 0 auto' }}
                title="Reload Inventory Setups from ~/.runelite"
                onClick={() => {
                  void loadFromRunelite().then(() => onNotify('Reloaded Inventory Setups from RuneLite.'));
                }}
              >
                ↻
              </button>
            )}
          </div>

          {importOpen && (
            <div className="rl-card">
              <div className="rl-card__title">Import Setup JSON</div>
              <textarea
                className="rl-search-input"
                rows={3}
                placeholder='{"setup":{"inv":[...],"eq":[...],"name":"Sara"...}}'
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                style={{ resize: 'vertical', fontSize: 10 }}
              />
              {importError && <div style={{ color: '#e65050', fontSize: 11 }}>{importError}</div>}
              <button
                type="button"
                className="rl-btn rl-btn--primary rl-btn--sm rl-btn--full"
                onClick={() => handleImportSubmit(importText)}
              >
                Import &amp; Equip
              </button>
            </div>
          )}

          <input
            type="search"
            className="rl-search-input"
            placeholder="Search setups..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {profileName && runeliteSetups.length > 0 && (
            <div style={{ fontSize: 10, color: '#8f8f8f', padding: '0 2px' }}>
              Synced {runeliteSetups.length} setup(s) from RuneLite ({profileName})
            </div>
          )}

          {filteredSetups.length === 0 ? (
            <div className="rl-card">
              <p className="rl-card__muted">
                No Inventory Setups found yet. Click <strong>Paste Setup</strong> to import a RuneLite Inventory Setups
                JSON export.
              </p>
            </div>
          ) : (
            <div className="rl-encounter-list">
              {filteredSetups.map((setup) => {
                const accent = formatRuneliteHighlightColor(setup.hc);
                const sb = SPELLBOOK_INFO[setup.sb ?? 0] ?? SPELLBOOK_INFO[0]!;
                return (
                  <div
                    key={setup.id}
                    className="rl-invsetup-list-row"
                    style={{ borderLeftColor: accent }}
                  >
                    <button
                      type="button"
                      className="rl-invsetup-list-row__main"
                      onClick={() => setSelectedId(setup.id)}
                      title={`View ${setup.name}`}
                    >
                      <img src={sb.icon} alt="" className="rl-invsetup-list-row__sb" />
                      <span className="rl-invsetup-list-row__name">{setup.name}</span>
                    </button>
                    <button
                      type="button"
                      className="rl-btn rl-btn--primary rl-btn--sm"
                      disabled={replaying}
                      title={`Equip ${setup.name} immediately`}
                      onClick={() => handleEquipSetup(setup)}
                    >
                      Equip
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {onOpenLoadoutEditor && (
            <button
              type="button"
              className="rl-btn rl-btn--sm rl-btn--full"
              disabled={replaying}
              onClick={onOpenLoadoutEditor}
            >
              Open Full Gear Editor
            </button>
          )}
        </div>
      )}
    </div>
  );
};
