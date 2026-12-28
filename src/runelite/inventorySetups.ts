import { type InventorySetupImportResult, importInventorySetup } from '../data/inventorySetupIO';
import { loadSetting, saveSetting } from '../util/storage';
import type { RuneliteInventorySetupEntry, RuneliteInventorySetupItem } from './types';

const IMPORTED_SETUPS_STORAGE_KEY = 'runelite-imported-inventory-setups:v1';

/**
 * Normalize either a portable RuneLite Inventory Setups export (`{"setup":{...},"layout":[...]}`)
 * OR a raw RuneLite setup object (`{"inv":[...],"eq":[...],"name":"Sara",...}`) into a
 * `RuneliteInventorySetupEntry` ready for both visual rendering and Scim.GG loadout conversion.
 */
export function parseRawInventorySetupJson(rawText: string):
  | {
      readonly ok: true;
      readonly entry: RuneliteInventorySetupEntry;
      readonly converted: Extract<InventorySetupImportResult, { kind: 'success' }>;
    }
  | { readonly ok: false; readonly message: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return { ok: false, message: 'Paste an Inventory Setup JSON string.' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, message: 'Invalid JSON. Export from RuneLite Inventory Setups and paste the full string.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, message: 'Expected a JSON object.' };
  }

  const root = parsed as Record<string, unknown>;
  const setupObj = (root.setup && typeof root.setup === 'object' ? root.setup : root) as Record<string, unknown>;

  if (!Array.isArray(setupObj.inv) || !Array.isArray(setupObj.eq)) {
    return { ok: false, message: 'JSON must include 28-slot "inv" and 14-slot "eq" arrays.' };
  }

  const padSlots = (arr: unknown[], targetLen: number): (RuneliteInventorySetupItem | null)[] => {
    const out: (RuneliteInventorySetupItem | null)[] = [];
    for (let i = 0; i < targetLen; i++) {
      const raw = arr[i];
      if (!raw || typeof raw !== 'object') {
        out.push(null);
        continue;
      }
      const item = raw as Record<string, unknown>;
      const id = Number(item.id);
      if (!Number.isInteger(id) || id <= 0) {
        out.push(null);
        continue;
      }
      const q = Number(item.q);
      out.push(Number.isInteger(q) && q > 0 ? { id, q } : { id });
    }
    return out;
  };

  const sanitizeOptional = (raw: unknown): (RuneliteInventorySetupItem | null)[] | null => {
    if (!Array.isArray(raw)) return null;
    return raw.slice(0, 4).map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const id = Number(item.id);
      if (!Number.isInteger(id) || id <= 0) return null;
      const q = Number(item.q);
      return Number.isInteger(q) && q > 0 ? { id, q } : { id };
    });
  };

  const name = typeof setupObj.name === 'string' && setupObj.name.trim() ? setupObj.name.trim() : 'Imported Setup';
  const entry: RuneliteInventorySetupEntry = {
    id: `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    inv: padSlots(setupObj.inv, 28),
    eq: padSlots(setupObj.eq, 14),
    rp: sanitizeOptional(setupObj.rp),
    qv: sanitizeOptional(setupObj.qv),
    sb: typeof setupObj.sb === 'number' ? setupObj.sb : 0,
    hc: typeof setupObj.hc === 'string' ? setupObj.hc : '#FFFF0000',
    notes: typeof setupObj.notes === 'string' ? setupObj.notes : '',
    source: 'imported',
  };

  const converted = convertSetupEntryToLoadout(entry);
  if (converted.kind === 'error') {
    return { ok: false, message: converted.message };
  }

  return { ok: true, entry, converted };
}

/**
 * Convert a `RuneliteInventorySetupEntry` into a Scim.GG `EncounterLoadout` using Scim.GG's
 * canonical `importInventorySetup` pipeline.
 */
export function convertSetupEntryToLoadout(entry: RuneliteInventorySetupEntry): InventorySetupImportResult {
  const pad = (arr: readonly (RuneliteInventorySetupItem | null)[], len: number) =>
    Array.from({ length: len }, (_, i) => arr[i] ?? null);

  const portableJson = JSON.stringify({
    setup: {
      inv: pad(entry.inv, 28),
      eq: pad(entry.eq, 14),
      ...(entry.rp ? { rp: entry.rp } : {}),
      ...(entry.qv ? { qv: entry.qv } : {}),
      name: entry.name || 'Setup',
      sb: typeof entry.sb === 'number' && entry.sb >= 0 && entry.sb <= 4 ? entry.sb : 0,
    },
    layout: [],
  });
  return importInventorySetup(portableJson);
}

/** Format `#AARRGGBB` (RuneLite Gson format) or `#RRGGBB` into CSS hex `#RRGGBB`. */
export function formatRuneliteHighlightColor(hc?: string): string {
  if (!hc) return '#dc8a00';
  const clean = hc.trim().replace(/^#/, '');
  if (clean.length === 8) return `#${clean.slice(2)}`;
  if (clean.length === 6) return `#${clean}`;
  return '#dc8a00';
}

/** Format OSRS stack quantity (e.g. 16000 -> "16000", 100000 -> "100K"). */
export function formatOsrsStackQty(q?: number): string | null {
  if (!q || q <= 1) return null;
  if (q >= 10_000_000) return `${Math.floor(q / 1_000_000)}M`;
  if (q >= 100_000) return `${Math.floor(q / 1_000)}K`;
  return String(q);
}

export function loadImportedInventorySetups(): RuneliteInventorySetupEntry[] {
  const stored = loadSetting<unknown>(IMPORTED_SETUPS_STORAGE_KEY);
  if (!Array.isArray(stored)) return [];
  return stored.filter((item): item is RuneliteInventorySetupEntry =>
    Boolean(item && typeof item === 'object' && Array.isArray((item as RuneliteInventorySetupEntry).inv)),
  );
}

export function saveImportedInventorySetups(entries: readonly RuneliteInventorySetupEntry[]): void {
  saveSetting(IMPORTED_SETUPS_STORAGE_KEY, entries);
}
