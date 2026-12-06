const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('scanner', {
  start: (cfg) => ipcRenderer.invoke('scan:start', cfg),
  stop: () => ipcRenderer.invoke('scan:stop'),
  exportJson: (rows) => ipcRenderer.invoke('results:export', rows),
  importJson: () => ipcRenderer.invoke('results:import'),
  dbPath: () => ipcRenderer.invoke('db:path'),
  addServer: (server) => ipcRenderer.invoke('mc:addServer', server),
  recheck: (ip, port, timeout) => ipcRenderer.invoke('server:recheck', { ip, port, timeout }),

  // saved servers (bookmarks) + tracking
  bookmarksLoad: () => ipcRenderer.invoke('bookmarks:load'),
  bookmarkAdd: (server) => ipcRenderer.invoke('bookmarks:add', server),
  bookmarkRemove: (ip, port) => ipcRenderer.invoke('bookmarks:remove', { ip, port }),
  trackSet: (server, on) => ipcRenderer.invoke('track:set', { server, on }),

  // settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  pickMcDir: () => ipcRenderer.invoke('settings:pickMcDir'),

  // Discord bot
  sendDiscord: (server) => ipcRenderer.invoke('discord:send', server),
  testBot: () => ipcRenderer.invoke('discord:test'),
  discordSaved: () => ipcRenderer.invoke('discord:saved'),
  star: (server) => ipcRenderer.invoke('server:star', server),
  cross: (server) => ipcRenderer.invoke('server:cross', server),
  blockedList: () => ipcRenderer.invoke('blocked:list'),
  unblock: (ip, port) => ipcRenderer.invoke('blocked:remove', { ip, port }),
  dogShown: () => ipcRenderer.invoke('dog:shown'),

  // tags / notes / groups, online history, queue, resume
  metaLoad: () => ipcRenderer.invoke('meta:load'),
  metaSet: (ip, port, m) => ipcRenderer.invoke('meta:set', { ip, port, ...m }),
  historyGet: (ip, port) => ipcRenderer.invoke('history:get', { ip, port }),
  stateLoad: () => ipcRenderer.invoke('state:load'),
  stateSave: (queue) => ipcRenderer.invoke('state:save', { queue }),
  acceptTerms: (p) => ipcRenderer.invoke('terms:accept', p),
  clearHuntMemory: () => ipcRenderer.invoke('hunt:clearMemory'),
  resumeState: () => ipcRenderer.invoke('scan:resumeState'),
  clearResume: () => ipcRenderer.invoke('scan:clearResume'),

  // session (result list + copied marks)
  sessionLoad: () => ipcRenderer.invoke('session:load'),
  sessionSave: (data) => ipcRenderer.invoke('session:save', data),
  sessionSaveSync: (data) => ipcRenderer.sendSync('session:save-sync', data),

  // extras: files, backup, updates
  saveText: (name, ext, text) => ipcRenderer.invoke('file:saveText', { name, ext, text }),
  dataExport: (local) => ipcRenderer.invoke('data:export', local),
  dataImport: () => ipcRenderer.invoke('data:import'),
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),

  onEvent: (cb) => ipcRenderer.on('scan:event', (_e, msg) => cb(msg)),
  onApp: (cb) => ipcRenderer.on('app:event', (_e, msg) => cb(msg)),
});
