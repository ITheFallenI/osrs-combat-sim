'use strict';

const fs = require('node:fs');
const path = require('node:path');

const KEYBINDS_SCHEMA_VERSION = 1;
const MAX_KEYBINDS_FILE_BYTES = 64 * 1024;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Read persisted desktop keybinds (`unified` and/or `shell`) from disk.
 * Returns null if the file is absent, unreadable, or contains no valid sections.
 */
function readKeybindsFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (raw.length > MAX_KEYBINDS_FILE_BYTES) return null;
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return null;

    const out = {};
    if (isPlainObject(parsed.unified)) out.unified = parsed.unified;
    if (isPlainObject(parsed.shell)) out.shell = parsed.shell;
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/**
 * Merge and atomically persist desktop keybinds (`unified` and/or `shell`) to disk.
 * Preserves whichever section was not included in `patch`.
 */
function writeKeybindsFile(filePath, patch) {
  if (!isPlainObject(patch)) return false;
  const hasUnified = isPlainObject(patch.unified);
  const hasShell = isPlainObject(patch.shell);
  if (!hasUnified && !hasShell) return false;

  try {
    const existing = readKeybindsFile(filePath) ?? {};
    const next = {
      version: KEYBINDS_SCHEMA_VERSION,
      ...(hasUnified ? { unified: patch.unified } : existing.unified ? { unified: existing.unified } : {}),
      ...(hasShell ? { shell: patch.shell } : existing.shell ? { shell: existing.shell } : {}),
    };
    const json = JSON.stringify(next, null, 2);
    if (Buffer.byteLength(json, 'utf-8') > MAX_KEYBINDS_FILE_BYTES) return false;

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, json, 'utf-8');
    try {
      fs.renameSync(tmp, filePath);
    } catch {
      // Windows can transiently reject atomic rename when a file is scanned; fall back to copy.
      fs.copyFileSync(tmp, filePath);
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* ignore */
      }
    }
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  KEYBINDS_SCHEMA_VERSION,
  MAX_KEYBINDS_FILE_BYTES,
  readKeybindsFile,
  writeKeybindsFile,
};
