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
});
