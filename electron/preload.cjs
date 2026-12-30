'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('runeliteDesktop', {
  isElectron: true,
  platform: process.platform,

  // Window chrome controls
  minimize: () => ipcRenderer.invoke('rl:window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('rl:window:toggleMaximize'),
  close: () => ipcRenderer.invoke('rl:window:close'),
  getWindowState: () => ipcRenderer.invoke('rl:window:getState'),
  onWindowStateChange: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('rl:window:state', listener);
    return () => ipcRenderer.removeListener('rl:window:state', listener);
  },

  // RuneLite window settings
  applyWindowConfig: (config) => ipcRenderer.invoke('rl:window:applyConfig', config),
  resizeGameViewport: (payload) => ipcRenderer.invoke('rl:window:resizeGameViewport', payload),
  adjustForSidebarDelta: (payload) => ipcRenderer.invoke('rl:window:adjustSidebarDelta', payload),

  // Screenshot & external links
  captureScreenshot: (rect) => ipcRenderer.invoke('rl:screenshot:capture', rect),
  openScreenshotsFolder: () => ipcRenderer.invoke('rl:screenshot:openFolder'),
  openExternal: (url) => ipcRenderer.invoke('rl:shell:openExternal', url),

  // RuneLite local profile discovery & import (read-only)
  listRuneliteProfiles: () => ipcRenderer.invoke('rl:profile:list'),
  readRuneliteProfile: (profilePath, nameHint) => ipcRenderer.invoke('rl:profile:read', profilePath, nameHint),
  pickRuneliteProfileFile: () => ipcRenderer.invoke('rl:profile:pickFile'),
  getInitialRuneliteImport: () => ipcRenderer.invoke('rl:profile:getInitial'),
  getRuneliteInventorySetups: () => ipcRenderer.invoke('rl:profile:getInventorySetups'),

  // Durable disk-backed keybind persistence across origins, restarts, and updates
  loadSavedKeybindsSync: () => ipcRenderer.sendSync('rl:keybinds:loadSync'),
  saveKeybinds: (patch) => ipcRenderer.invoke('rl:keybinds:save', patch),

  // Automatic updates (GitHub Releases portable .exe self-updater)
  getUpdateState: () => ipcRenderer.invoke('rl:update:getState'),
  checkForUpdates: () => ipcRenderer.invoke('rl:update:check'),
  setAutoUpdateEnabled: (enabled) => ipcRenderer.invoke('rl:update:setAutoEnabled', enabled),
  installUpdateAndRestart: () => ipcRenderer.invoke('rl:update:installAndRestart'),
  onUpdateStateChange: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('rl:update:state', listener);
    return () => ipcRenderer.removeListener('rl:update:state', listener);
  },
});

contextBridge.exposeInMainWorld('runeliteSetup', {
  getStatus: () => ipcRenderer.invoke('rl:setup:getStatus'),
  start: (options) => ipcRenderer.invoke('rl:setup:start', options),
  cancel: () => ipcRenderer.invoke('rl:setup:cancel'),
  pickLocalZip: () => ipcRenderer.invoke('rl:setup:pickLocalZip'),
  launchApp: () => ipcRenderer.invoke('rl:setup:launchApp'),
  onEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('rl:setup:event', listener);
    return () => ipcRenderer.removeListener('rl:setup:event', listener);
  },
});
