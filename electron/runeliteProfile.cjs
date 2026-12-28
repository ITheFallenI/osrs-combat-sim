'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Keys matching these fragments are never parsed or exposed to the renderer. */
const SENSITIVE_KEY_RE =
  /(?:token|secret|password|passwd|email|session|account|webhook|oauth|cookie|apikey|api_key|bearer|discord\.|jagex)/i;

/**
 * Unescape Java .properties string sequences (\:, \=, \#, \!, \\, \n, \r, \t, \uXXXX).
 */
function unescapeJavaProperty(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\' || i + 1 >= raw.length) {
      out += ch;
      continue;
    }
    const next = raw[++i];
    switch (next) {
      case 'n':
        out += '\n';
        break;
      case 'r':
        out += '\r';
        break;
      case 't':
        out += '\t';
        break;
      case 'f':
        out += '\f';
        break;
      case 'u': {
        const hex = raw.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 4;
        } else {
          out += 'u';
        }
        break;
      }
      default:
        out += next;
        break;
    }
  }
  return out;
}

/**
 * Parse a Java .properties file into a key -> value map, ignoring comments and sensitive keys.
 */
function parsePropertiesText(text) {
  const result = {};
  const lines = text.split(/\r?\n/);
  let logicalLine = '';

  const flush = (line) => {
    const trimmed = line.trimStart();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) return;

    // Locate the first unescaped '=', ':', or whitespace delimiter.
    let sepIndex = -1;
    for (let i = 0; i < trimmed.length; i++) {
      if (trimmed[i] === '\\') {
        i++;
        continue;
      }
      if (trimmed[i] === '=' || trimmed[i] === ':') {
        sepIndex = i;
        break;
      }
    }
    if (sepIndex <= 0) return;

    const rawKey = trimmed.slice(0, sepIndex).trimEnd();
    const rawVal = trimmed.slice(sepIndex + 1).trimStart();
    const key = unescapeJavaProperty(rawKey);
    if (!key || SENSITIVE_KEY_RE.test(key)) return;
    result[key] = unescapeJavaProperty(rawVal);
  };

  for (const rawLine of lines) {
    // Count trailing backslashes for line continuation.
    let trailingSlashes = 0;
    for (let i = rawLine.length - 1; i >= 0 && rawLine[i] === '\\'; i--) {
      trailingSlashes++;
    }
    if (trailingSlashes % 2 === 1) {
      logicalLine += rawLine.slice(0, -1);
    } else {
      logicalLine += rawLine;
      flush(logicalLine);
      logicalLine = '';
    }
  }
  if (logicalLine) flush(logicalLine);

  return result;
}

/**
 * Convert Java AWT signed 32-bit ARGB integer string (e.g. "-1", "-16777216", "838860800")
 * into { hex: "#rrggbb", opacity: 0..1 }.
 */
function parseJavaArgbColor(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('#')) {
    const clean = trimmed.slice(1);
    if (clean.length === 8) {
      const a = Number.parseInt(clean.slice(0, 2), 16);
      const rgb = clean.slice(2).toLowerCase();
      if (!Number.isNaN(a)) return { hex: `#${rgb}`, opacity: Math.round((a / 255) * 100) / 100 };
    } else if (clean.length === 6) {
      return { hex: `#${clean.toLowerCase()}`, opacity: 1 };
    }
    return null;
  }
  const intVal = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(intVal)) return null;
  const u = intVal >>> 0;
  const a = (u >>> 24) & 0xff;
  const r = (u >>> 16) & 0xff;
  const g = (u >>> 8) & 0xff;
  const b = u & 0xff;
  const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  return { hex, opacity: Math.round((a / 255) * 100) / 100 };
}

/** Java AWT KeyEvent VK_* -> browser/Scim.GG key name */
function javaKeyCodeToKey(code) {
  if (code === 0) return '';
  if (code >= 65 && code <= 90) return String.fromCharCode(code).toLowerCase();
  if (code >= 48 && code <= 57) return String.fromCharCode(code);
  if (code >= 112 && code <= 123) return `F${code - 111}`;
  switch (code) {
    case 8:
      return 'Backspace';
    case 9:
      return 'Tab';
    case 10:
      return 'Enter';
    case 16:
      return 'Shift';
    case 17:
      return 'Control';
    case 18:
      return 'Alt';
    case 27:
      return 'Escape';
    case 32:
      return ' ';
    case 33:
      return 'PageUp';
    case 34:
      return 'PageDown';
    case 35:
      return 'End';
    case 36:
      return 'Home';
    case 37:
      return 'ArrowLeft';
    case 38:
      return 'ArrowUp';
    case 39:
      return 'ArrowRight';
    case 40:
      return 'ArrowDown';
    case 44:
      return ',';
    case 45:
      return '-';
    case 46:
      return '.';
    case 47:
      return '/';
    case 59:
      return ';';
    case 61:
      return '=';
    case 91:
      return '[';
    case 92:
      return '\\';
    case 93:
      return ']';
    case 127:
      return 'Delete';
    case 155:
      return 'Insert';
    case 192:
      return '`';
    case 222:
      return "'";
    default:
      return '';
  }
}

/**
 * Decode RuneLite Keybind "keyCode:modifiersEx" (Java AWT InputEvent masks:
 * SHIFT=64, CTRL=128, META=256, ALT=512).
 * Returns:
 *   - chord string like "Ctrl+F11" or "Alt" or "w" or "Escape"
 *   - key / modifiers flags
 */
function parseRuneliteKeybind(raw) {
  if (typeof raw !== 'string') return null;
  const parts = raw.trim().split(':');
  if (parts.length !== 2) return null;
  const keyCode = Number.parseInt(parts[0], 10);
  const modifiers = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(keyCode) || !Number.isFinite(modifiers)) return null;
  if (keyCode === 0 && modifiers === 0)
    return { key: '', ctrl: false, alt: false, shift: false, meta: false, display: 'Not set', scimKey: '' };

  const shift = (modifiers & 64) !== 0;
  const ctrl = (modifiers & 128) !== 0;
  const meta = (modifiers & 256) !== 0;
  const alt = (modifiers & 512) !== 0;
  const key = javaKeyCodeToKey(keyCode);

  // Modifier-only bindings (e.g. dragHotkey=0:512 -> Alt)
  if (!key) {
    if (alt && !ctrl && !shift && !meta) {
      return { key: 'Alt', ctrl: false, alt: true, shift: false, meta: false, display: 'Alt', scimKey: 'Alt' };
    }
    if (ctrl && !alt && !shift && !meta) {
      return { key: 'Control', ctrl: true, alt: false, shift: false, meta: false, display: 'Ctrl', scimKey: 'Control' };
    }
    if (shift && !ctrl && !alt && !meta) {
      return { key: 'Shift', ctrl: false, alt: false, shift: true, meta: false, display: 'Shift', scimKey: 'Shift' };
    }
    return null;
  }

  const mods = [];
  if (ctrl) mods.push('Ctrl');
  if (alt) mods.push('Alt');
  if (shift) mods.push('Shift');
  if (meta) mods.push('Meta');

  const niceKey = key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key;
  const display = mods.length > 0 ? `${mods.join('+')}+${niceKey}` : niceKey;
  const scimKey = mods.length === 0 ? key : `${mods.join('+')}+${key}`;

  return { key, ctrl, alt, shift, meta, display, scimKey };
}

function parseDimension(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d+)\s*x\s*(\d+)$/i);
  if (!m) return null;
  const width = Number.parseInt(m[1], 10);
  const height = Number.parseInt(m[2], 10);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 320 || height < 240) return null;
  return { width, height };
}

function parseClientBounds(raw) {
  if (typeof raw !== 'string') return null;
  const parts = raw.trim().split(':');
  if (parts.length < 4) return null;
  const x = Number.parseInt(parts[0], 10);
  const y = Number.parseInt(parts[1], 10);
  const width = Number.parseInt(parts[2], 10);
  const height = Number.parseInt(parts[3], 10);
  if (![x, y, width, height].every(Number.isFinite)) return null;
  if (width < 400 || height < 300) return null;
  const maximized = parts[4] === 'm' || parts[4] === 'true';
  return { x, y, width, height, maximized };
}

function parseBool(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return undefined;
}

function parseNum(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  const n = Number(raw.trim());
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Extract structured transferable settings from a parsed Java .properties object.
 */
function extractRuneliteSettings(props, meta = {}) {
  const gameSize = parseDimension(props['runelite.gameSize']);
  const clientBounds = parseClientBounds(props['runelite.clientBounds']);
  const sidebarSideRaw = props['runelite.sidebarSide'];
  const sidebarSide = sidebarSideRaw === 'LEFT' ? 'LEFT' : sidebarSideRaw === 'RIGHT' ? 'RIGHT' : undefined;
  const resizeTypeRaw = props['runelite.automaticResizeType'];
  const automaticResizeType =
    resizeTypeRaw === 'KEEP_WINDOW_SIZE'
      ? 'KEEP_WINDOW_SIZE'
      : resizeTypeRaw === 'KEEP_GAME_SIZE'
        ? 'KEEP_GAME_SIZE'
        : undefined;
  const containRaw = props['runelite.containInScreen2'];
  const containInScreen =
    containRaw === 'ALWAYS' || containRaw === 'RESIZING' || containRaw === 'NEVER' ? containRaw : undefined;

  const opacityRaw = parseNum(props['runelite.uiWindowOpacity']);
  const windowOpacity = opacityRaw !== undefined ? Math.max(10, Math.min(100, Math.round(opacityRaw))) : undefined;

  const pinnedPlugins =
    typeof props['runelite.pinnedPlugins'] === 'string' && props['runelite.pinnedPlugins'].trim()
      ? props['runelite.pinnedPlugins']
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  // Hotkeys
  const sidebarToggleKey = parseRuneliteKeybind(props['runelite.sidebarToggleKey']);
  const panelToggleKey = parseRuneliteKeybind(props['runelite.panelToggleKey']);
  const dragHotkey = parseRuneliteKeybind(props['runelite.dragHotkey']);

  const keyRemappingEnabled = parseBool(props['runelite.keyremappingplugin']);
  const cameraRemap = parseBool(props['keyremapping.cameraRemap']);
  const fkeyRemap = parseBool(props['keyremapping.fkeyRemap']);
  const fKeys = {};
  for (let i = 1; i <= 12; i++) {
    const parsed = parseRuneliteKeybind(props[`keyremapping.f${i}`]);
    if (parsed?.key) fKeys[`f${i}`] = parsed;
  }

  // Stretched mode
  const stretchedModeEnabled = parseBool(props['runelite.stretchedmodeplugin']);
  const scalingFactor = parseNum(props['stretchedmode.scalingFactor']);
  const integerScaling = parseBool(props['stretchedmode.integerScaling']);
  const keepAspectRatio = parseBool(props['stretchedmode.keepAspectRatio']);

  // FPS
  const fpsPluginEnabled = parseBool(props['runelite.fpsplugin']);
  const drawFps = parseBool(props['fpscontrol.drawFps']);
  const limitFps = parseBool(props['fpscontrol.limitFps']);
  const maxFps = parseNum(props['fpscontrol.maxFps']);

  // Animation smoothing
  const animationSmoothingEnabled = parseBool(props['runelite.animationsmoothingplugin']);

  // Tile indicators
  const tileIndicatorsEnabled = parseBool(props['runelite.tileindicatorsplugin']);
  const tileIndicators = {
    enabled: tileIndicatorsEnabled,
    highlightCurrentTile: parseBool(props['tileindicators.highlightCurrentTile']),
    currentColor: parseJavaArgbColor(props['tileindicators.highlightCurrentColor']),
    currentWidth: parseNum(props['tileindicators.currentTileBorderWidth']),
    highlightDestinationTile: parseBool(props['tileindicators.highlightDestinationTile']),
    destinationColor: parseJavaArgbColor(props['tileindicators.highlightDestinationColor']),
    destinationWidth: parseNum(props['tileindicators.destinationTileBorderWidth']),
    highlightHoveredTile: parseBool(props['tileindicators.highlightHoveredTile']),
    hoveredColor: parseJavaArgbColor(props['tileindicators.highlightHoveredColor']),
    hoveredWidth: parseNum(props['tileindicators.hoveredTileBorderWidth']),
  };

  // Anti-drag
  const antiDrag = {
    enabled: parseBool(props['runelite.antidragplugin']),
    dragDelay: parseNum(props['antidrag.dragDelay']),
    onShiftOnly: parseBool(props['antidrag.onShiftOnly']),
    disableOnCtrl: parseBool(props['antidrag.disableOnCtrl']),
  };

  // Camera plugin
  const camera = {
    enabled: parseBool(props['runelite.cameraplugin']),
    verticalCamera: parseBool(props['camera.verticalCamera']),
    invertYaw: parseBool(props['camera.invertYaw']),
    invertPitch: parseBool(props['camera.invertPitch']),
    innerLimit: parseNum(props['camera.innerLimit']),
    outerLimit: parseNum(props['camera.outerLimit']),
    zoomIncrement: parseNum(props['camera.zoomIncrement']),
    rightClickMovesCamera: parseBool(props['camera.rightClickMovesCamera']),
    cameraSpeed: parseNum(props['camera.cameraSpeed']),
  };

  // Status bars
  const statusBars = {
    enabled: parseBool(props['runelite.statusbarsplugin']),
    showCounter: parseBool(props['statusbars.enableCounter']),
  };

  // Prayer plugin
  const prayer = {
    enabled: parseBool(props['runelite.prayerplugin']),
    flickAlwaysOn: parseBool(props['prayer.prayerFlickAlwaysOn']),
    flickLocation: props['prayer.prayerFlickLocation'],
  };

  // Metronome
  const metronome = {
    enabled: parseBool(props['runelite.metronomeplugin']),
    tickVolume: parseNum(props['metronome.tickVolume']),
    tockVolume: parseNum(props['metronome.tockVolume']),
  };

  // Visual metronome
  const visualMetronome = {
    enabled: parseBool(props['runelite.visualmetronomeplugin']),
    showTick: parseBool(props['visualmetronome.showTick']),
    tickCount: parseNum(props['visualmetronome.tickCount']),
  };

  // Entity hider
  const entityHider = {
    enabled: parseBool(props['runelite.entityhiderplugin']),
    hideLocalPlayer: parseBool(props['entityhider.hideLocalPlayer']),
    hideLocalPlayer2D: parseBool(props['entityhider.hideLocalPlayer2D']),
    hidePlayers: parseBool(props['entityhider.hidePlayers']),
    hideNpcs: parseBool(props['entityhider.hideNPCs']),
    hideNpcs2D: parseBool(props['entityhider.hideNPCs2D']),
    hideAttackers: parseBool(props['entityhider.hideAttackers']),
    hideDeadNpcs: parseBool(props['entityhider.hideDeadNpcs']),
    hideProjectiles: parseBool(props['entityhider.hideProjectiles']),
    hideThralls: parseBool(props['entityhider.hideThralls']),
  };

  // Inventory tags (inventorytags.tag_<itemId>={"color":"#AARRGGBB"})
  const inventoryTagsEnabled = parseBool(props['runelite.inventorytagsplugin']);
  const inventoryTags = {};
  for (const [k, v] of Object.entries(props)) {
    if (!k.startsWith('inventorytags.tag_')) continue;
    const itemId = k.slice('inventorytags.tag_'.length);
    if (!/^\d+$/.test(itemId)) continue;
    try {
      const parsed = JSON.parse(v);
      const color = parseJavaArgbColor(parsed?.color);
      if (color) inventoryTags[itemId] = color.hex;
    } catch {
      const color = parseJavaArgbColor(v);
      if (color) inventoryTags[itemId] = color.hex;
    }
  }

  // Inventory Setups plugin (inventorysetups.setupsV3_<id> + setupsOrderV3_)
  const inventorySetups = extractInventorySetups(props);

  return {
    meta,
    window: {
      gameSize,
      clientBounds,
      automaticResizeType,
      lockWindowSize: parseBool(props['runelite.lockWindowSize']),
      containInScreen,
      rememberScreenBounds: parseBool(props['runelite.rememberScreenBounds']),
      windowOpacity,
      gameAlwaysOnTop: parseBool(props['runelite.gameAlwaysOnTop']),
      sidebarSide,
      usernameInTitle: parseBool(props['runelite.usernameInTitle']),
      sidebarClosed: parseBool(props['runelite.clientSidebarClosed']),
      pinnedPlugins,
    },
    hotkeys: {
      sidebarToggleKey,
      panelToggleKey,
      dragHotkey,
      keyRemappingEnabled,
      cameraRemap,
      fkeyRemap,
      cameraUp: parseRuneliteKeybind(props['keyremapping.up']),
      cameraDown: parseRuneliteKeybind(props['keyremapping.down']),
      cameraLeft: parseRuneliteKeybind(props['keyremapping.left']),
      cameraRight: parseRuneliteKeybind(props['keyremapping.right']),
      esc: parseRuneliteKeybind(props['keyremapping.esc']),
      fKeys,
    },
    display: {
      stretchedModeEnabled,
      scalingFactor,
      integerScaling,
      keepAspectRatio,
      fpsPluginEnabled,
      drawFps,
      limitFps,
      maxFps,
      animationSmoothingEnabled,
    },
    plugins: {
      tileIndicators,
      antiDrag,
      camera,
      statusBars,
      prayer,
      metronome,
      visualMetronome,
      entityHider,
      inventoryTagsEnabled,
      inventoryTags,
      inventoryTagCount: Object.keys(inventoryTags).length,
      inventorySetups,
    },
  };
}

/**
 * Extract saved RuneLite Inventory Setups (v3 format) in the user's configured order.
 */
function extractInventorySetups(props) {
  let order = [];
  if (typeof props['inventorysetups.setupsOrderV3_'] === 'string') {
    try {
      const parsedOrder = JSON.parse(props['inventorysetups.setupsOrderV3_']);
      if (Array.isArray(parsedOrder)) order = parsedOrder.filter((id) => typeof id === 'string');
    } catch {
      // Ignore malformed order list.
    }
  }

  const map = new Map();
  for (const [k, v] of Object.entries(props)) {
    if (!k.startsWith('inventorysetups.setupsV3_')) continue;
    const id = k.slice('inventorysetups.setupsV3_'.length);
    if (!id) continue;
    try {
      const parsed = JSON.parse(v);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.inv) || !Array.isArray(parsed.eq)) continue;
      const sanitizeItems = (arr, targetLen) => {
        const len = targetLen ?? arr.length;
        const out = [];
        for (let i = 0; i < len; i++) {
          const entry = arr[i];
          if (!entry || typeof entry !== 'object') {
            out.push(null);
            continue;
          }
          const itemId = Number(entry.id);
          if (!Number.isInteger(itemId) || itemId <= 0) {
            out.push(null);
            continue;
          }
          const q = Number(entry.q);
          out.push(Number.isInteger(q) && q > 0 ? { id: itemId, q } : { id: itemId });
        }
        return out;
      };
      map.set(id, {
        id,
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : `Setup ${id.slice(0, 6)}`,
        inv: sanitizeItems(parsed.inv, 28),
        eq: sanitizeItems(parsed.eq, 14),
        rp: Array.isArray(parsed.rp) ? sanitizeItems(parsed.rp.slice(0, 4)) : null,
        qv: Array.isArray(parsed.qv) ? sanitizeItems(parsed.qv.slice(0, 4)) : null,
        sb: typeof parsed.sb === 'number' ? parsed.sb : 0,
        hc: typeof parsed.hc === 'string' ? parsed.hc : '#FFFF0000',
        notes: typeof parsed.notes === 'string' ? parsed.notes : '',
        source: 'runelite',
      });
    } catch {
      // Skip malformed individual setup entry.
    }
  }

  const ordered = [];
  const seen = new Set();
  for (const id of order) {
    const entry = map.get(id);
    if (entry) {
      ordered.push(entry);
      seen.add(id);
    }
  }
  for (const [id, entry] of map.entries()) {
    if (!seen.has(id)) ordered.push(entry);
  }
  return ordered;
}

function readActiveRuneliteInventorySetups() {
  const { profiles } = listRuneliteProfiles();
  if (profiles.length === 0) return { profileName: null, setups: [] };
  const chosen = profiles.find((p) => p.active) ?? profiles[0];
  try {
    const props = parsePropertiesText(fs.readFileSync(chosen.path, 'utf-8'));
    return {
      profileName: chosen.name,
      setups: extractInventorySetups(props),
    };
  } catch {
    return { profileName: chosen.name, setups: [] };
  }
}

function getRuneliteDir() {
  return path.join(os.homedir(), '.runelite');
}

/**
 * Discover available RuneLite profiles on disk (read-only).
 */
function listRuneliteProfiles() {
  const rlDir = getRuneliteDir();
  const profiles = [];
  const seenPaths = new Set();

  const p2Dir = path.join(rlDir, 'profiles2');
  const profilesJsonPath = path.join(p2Dir, 'profiles.json');
  if (fs.existsSync(profilesJsonPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(profilesJsonPath, 'utf-8'));
      for (const entry of data.profiles ?? []) {
        if (!entry || typeof entry.name !== 'string' || entry.name === '$rsprofile') continue;
        const propPath = path.join(p2Dir, `${entry.name}-${entry.id}.properties`);
        if (!fs.existsSync(propPath)) continue;
        const stat = fs.statSync(propPath);
        seenPaths.add(path.resolve(propPath).toLowerCase());
        profiles.push({
          id: String(entry.id),
          name: entry.name,
          active: Boolean(entry.active),
          path: propPath,
          lastModified: stat.mtimeMs,
        });
      }
    } catch {
      // Fall back to directory scan below.
    }
  }

  if (fs.existsSync(p2Dir)) {
    try {
      for (const name of fs.readdirSync(p2Dir)) {
        if (!name.endsWith('.properties') || name.startsWith('$rsprofile')) continue;
        const propPath = path.join(p2Dir, name);
        const key = path.resolve(propPath).toLowerCase();
        if (seenPaths.has(key)) continue;
        const stat = fs.statSync(propPath);
        seenPaths.add(key);
        const base = name.replace(/\.properties$/, '');
        const cleanName = base.replace(/-\d+$/, '');
        profiles.push({
          id: base,
          name: cleanName || base,
          active: false,
          path: propPath,
          lastModified: stat.mtimeMs,
        });
      }
    } catch {
      // Ignore unreadable directory.
    }
  }

  const legacyPath = path.join(rlDir, 'settings.properties');
  if (fs.existsSync(legacyPath)) {
    const stat = fs.statSync(legacyPath);
    profiles.push({
      id: 'legacy-settings',
      name: 'Legacy settings.properties',
      active: profiles.length === 0,
      path: legacyPath,
      lastModified: stat.mtimeMs,
    });
  }

  // Sort active first, then most recently modified.
  profiles.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return b.lastModified - a.lastModified;
  });

  return {
    runeliteDir: rlDir,
    found: profiles.length > 0,
    profiles,
  };
}

function readRuneliteProfile(filePath, nameHint) {
  const text = fs.readFileSync(filePath, 'utf-8');
  const props = parsePropertiesText(text);
  return extractRuneliteSettings(props, {
    name: nameHint || path.basename(filePath, '.properties').replace(/-\d+$/, ''),
    path: filePath,
  });
}

function readActiveRuneliteProfile() {
  const { profiles } = listRuneliteProfiles();
  if (profiles.length === 0) return null;
  const chosen = profiles.find((p) => p.active) ?? profiles[0];
  try {
    return readRuneliteProfile(chosen.path, chosen.name);
  } catch {
    return null;
  }
}

module.exports = {
  parsePropertiesText,
  parseJavaArgbColor,
  parseRuneliteKeybind,
  parseDimension,
  parseClientBounds,
  extractRuneliteSettings,
  extractInventorySetups,
  listRuneliteProfiles,
  readRuneliteProfile,
  readActiveRuneliteProfile,
  readActiveRuneliteInventorySetups,
  getRuneliteDir,
};
