const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage, shell, net } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { readNBT, writeNBT } = require('./nbt');
const { DiscordBot, SNOWFLAKE } = require('./bot');
const { DiscordSync } = require('./discordsync');
const { evaluate } = require('./tracker');
const { parseServers, sanitizeServers } = require('./importer');
const { Blocklist } = require('./blocklist');
const { JsonStore, Meta, History } = require('./store');

// Keep using the same data folder as earlier versions (%APPDATA%\mc-scanner), whatever the
// app is called now, so the saved bot token, session, favorites and blocklist carry over.
try { app.setPath('userData', path.join(app.getPath('appData'), 'mc-scanner')); } catch { /* default folder */ }

let win = null;
let tray = null;
let quitting = false;
let proc = null;

// Servers rejected with ❌: blocked for good (see blocklist.js). Created on first use,
// because the user-data folder is only known once the app is ready.
let blocked = null;
function getBlocked() {
  if (!blocked) blocked = new Blocklist(path.join(app.getPath('userData'), 'blocked.json'));
  return blocked;
}

// Tags/notes/groups, online history and the saved queue/scan state (user-data folder).
let meta = null, history = null, appState = null;
const udata = (f) => path.join(app.getPath('userData'), f);
const getMeta = () => meta || (meta = new Meta(udata('meta.json')));
const getHistory = () => history || (history = new History(udata('history.json')));
const getAppState = () => appState || (appState = new JsonStore(udata('appstate.json'), {}));

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 560,
    title: 'Tsike!',
    backgroundColor: '#eee9fb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required', // alert sound must play without a click
      backgroundThrottling: false,                // tracking alerts must work while hidden in the tray
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
  // X hides the window to the tray (scans, tracking and the Discord bot keep running).
  win.on('close', (e) => {
    if (quitting || !getSettings().closeToTray) return;
    e.preventDefault();
    win.hide();
    if (tray && !tray.__told) {
      tray.__told = true;
      try { tray.displayBalloon && tray.displayBalloon({ title: 'Tsike!', content: getSettings().lang !== 'uk' ? 'Still running in the tray. Right-click the icon to quit.' : 'Працює в треї. Права кнопка на іконці, щоб вийти.' }); } catch { /* optional */ }
    }
  });
}

function showWindow() {
  if (!win || win.isDestroyed()) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  if (tray) return;
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: 32, height: 32 });
    tray = new Tray(img);
  } catch { tray = null; return; }
  tray.setToolTip('Tsike! scanner');
  const uk = () => getSettings().lang === 'uk';
  const rebuild = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: uk() ? 'Відкрити Tsike!' : 'Open Tsike!', click: showWindow },
    { label: proc ? (uk() ? 'Пауза скану' : 'Pause scan') : (uk() ? 'Скан не йде' : 'No scan running'), enabled: !!proc, click: () => stopScan() },
    { type: 'separator' },
    { label: uk() ? 'Вийти' : 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
  rebuild();
  tray.on('right-click', rebuild);
  tray.on('click', () => { if (win && win.isVisible() && win.isFocused()) win.hide(); else showWindow(); });
}

function send(msg) {
  if (win && !win.isDestroyed()) win.webContents.send('scan:event', msg);
}

// Events that are not part of a scan: Discord reactions, tracking updates/alerts, errors.
function emitApp(msg) {
  if (win && !win.isDestroyed()) win.webContents.send('app:event', msg);
}

// How to start the scanner: the packaged build ships scanner.exe (no Python, no console);
// a source checkout runs scanner.py with whichever Python is installed.
function launchers(args) {
  if (app.isPackaged) {
    const exe = path.join(process.resourcesPath, process.platform === 'win32' ? 'scanner.exe' : 'scanner');
    return [[exe, args]];
  }
  const script = path.join(__dirname, 'scanner.py');
  return pythonCandidates().map(([cmd, pre]) => [cmd, [...pre, '-u', script, ...args]]);
}

function pythonCandidates() {
  return process.platform === 'win32'
    ? [['python', []], ['py', ['-3']], ['python3', []]]
    : [['python3', []], ['python', []]];
}

// Runs scanner.py with the given args to completion and resolves with its
// stdout/stderr. Used for one-off calls (recheck) as opposed to the long-
// running scan spawned by startScan/stopScan below.
function runPythonOnce(args) {
  return new Promise((resolve, reject) => {
    const candidates = launchers(args);
    const tryNext = (i) => {
      if (i >= candidates.length) {
        reject(new Error('Scanner not found (Python 3 missing, or scanner.exe is not next to the app).'));
        return;
      }
      const [cmd, full] = candidates[i];
      const child = spawn(cmd, full, { windowsHide: true });
      let started = false;
      let out = '';
      let err = '';
      child.on('error', () => { if (!started) tryNext(i + 1); });
      child.on('spawn', () => { started = true; });
      child.stdout.on('data', (d) => { out += d.toString('utf8'); });
      child.stderr.on('data', (d) => { err += d.toString('utf8'); });
      child.on('close', () => { if (started) resolve({ out, err }); });
    };
    tryNext(0);
  });
}

// Optional scanner features (Settings -> Scanner features). Everything is validated here, nothing from the UI is trusted.
const huntMemoryPath = () => path.join(app.getPath('userData'), 'hunt-memory.json');
function featureArgs(cfg) {
  const f = (cfg && cfg.features) || {};
  const out = [];
  if (f.neighborPorts) {
    const ports = [...new Set(String(f.ports || '').split(',').map((x) => parseInt(x, 10)).filter((n) => n > 0 && n < 65536))].slice(0, 12);
    if (ports.length) out.push('--extra-ports', ports.join(','));
  }
  if (cfg && cfg.hunt) {
    if (f.deadMemory || f.blockStats) out.push('--hunt-memory', huntMemoryPath());
    if (f.deadMemory) out.push('--skip-dead', '--dead-days', String(Math.min(90, Math.max(1, Number(f.deadDays) || 7))));
    if (f.regions) {
      const rs = [...new Set(String(f.regionList || '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => ['eu', 'na', 'asia', 'latam', 'africa'].includes(x)))];
      if (rs.length) out.push('--hunt-regions', rs.join(','));
    }
  }
  return out;
}
ipcMain.handle('hunt:clearMemory', () => { try { fs.rmSync(huntMemoryPath(), { force: true }); } catch { /* ignore */ } return true; });

function startScan(cfg) {
  if (proc) return;
  const dbPath = path.join(app.getPath('userData'), 'servers.db');
  // Blocked servers are never contacted: the scanner reads this list of ip:port lines.
  const blockFile = path.join(app.getPath('userData'), 'blocked.txt');
  try { fs.writeFileSync(blockFile, getBlocked().keys().join('\n'), 'utf8'); } catch { /* scan still works */ }
  const offset = Math.max(0, parseInt(cfg.offset, 10) || 0);
  const scanArgs = [
    '--blocklist', blockFile,
    ...(offset && !(cfg.random > 0) && !cfg.hunt ? ['--offset', String(offset)] : []),
    ...(cfg.hunt ? ['--hunt', '--hunt-rounds', String(Math.max(0, Math.min(1e6, parseInt(cfg.huntRounds, 10) || 0)))]
      : cfg.random > 0 ? ['--random', String(parseInt(cfg.random, 10))] : ['--range', String(cfg.range)]),
    '--port', String(parseInt(cfg.port, 10) || 25565),
    '--concurrency', String(parseInt(cfg.concurrency, 10) || 1000),
    '--timeout', String(parseFloat(cfg.timeout) || 3),
    '--versions', String(cfg.versions || ''),
    '--db', dbPath,
    ...featureArgs(cfg),
  ];

  const candidates = launchers(scanArgs);
  scanInfo = { hunt: !!cfg.hunt, cfg: { hunt: !!cfg.hunt, huntRounds: parseInt(cfg.huntRounds, 10) || 0, range: cfg.range, random: cfg.random > 0 ? parseInt(cfg.random, 10) : 0, port: cfg.port, concurrency: cfg.concurrency, timeout: cfg.timeout, versions: cfg.versions || '' }, scanned: offset, total: 0 };
  const tryNext = (i) => {
    if (i >= candidates.length) {
      send({ type: 'error', message: 'Python 3 not found (install it and add it to PATH) - or use the packaged .exe, which needs no Python.' });
      send({ type: 'done' });
      return;
    }
    const [cmd, full] = candidates[i];
    const child = spawn(cmd, full, { windowsHide: true });
    let started = false;
    let buf = '';

    child.on('error', () => { if (!started) tryNext(i + 1); });
    child.on('spawn', () => { started = true; proc = child; send({ type: 'started', db: dbPath }); });
    child.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          const obj = JSON.parse(line);
          // Safety net: a server blocked while this scan was already running.
          if (obj.type === 'result' && getBlocked().has(obj.ip, obj.port)) continue;
          if (obj.type === 'progress') { scanInfo.scanned = obj.scanned; scanInfo.total = obj.total; }
          send(obj);
        } catch { /* ignore non-JSON noise */ }
      }
    });
    child.stderr.on('data', (d) => send({ type: 'log', message: d.toString('utf8') }));
    child.on('close', () => {
      if (proc === child) { proc = null; persistScanState(); }
      if (started) send({ type: 'exit' });
    });
  };
  tryNext(0);
}

// A scan that did not finish (stopped, or the app was closed) can be resumed later.
let scanInfo = null;
function scanStatePath() { return path.join(app.getPath('userData'), 'scanstate.json'); }
function persistScanState() {
  try {
    if (!scanInfo || !scanInfo.total || scanInfo.hunt) return; // a smart-random hunt has no fixed end, so nothing to resume
    if (scanInfo.scanned >= scanInfo.total) { fs.rmSync(scanStatePath(), { force: true }); return; }
    fs.writeFileSync(scanStatePath(), JSON.stringify({ ...scanInfo, savedAt: Date.now() }), 'utf8');
  } catch { /* resuming is a convenience */ }
}
function loadScanState() {
  try {
    const d = JSON.parse(fs.readFileSync(scanStatePath(), 'utf8'));
    if (d && d.cfg && d.total > d.scanned) return d;
  } catch { /* none */ }
  return null;
}

function stopScan() {
  if (!proc) return;
  persistScanState();
  const p = proc;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
  } else {
    p.kill('SIGTERM');
  }
}

ipcMain.handle('scan:start', (_e, cfg) => startScan(cfg));
ipcMain.handle('scan:stop', () => stopScan());
ipcMain.handle('scan:resumeState', () => loadScanState());
ipcMain.handle('scan:clearResume', () => { try { fs.rmSync(scanStatePath(), { force: true }); } catch { /* ignore */ } return true; });
ipcMain.handle('meta:load', () => getMeta().all());
ipcMain.handle('meta:set', (_e, { ip, port, tags, note, group }) => getMeta().set(ip, port, { tags, note, group }));
ipcMain.handle('history:get', (_e, { ip, port }) => getHistory().get(ip, port));
ipcMain.handle('state:load', () => {
  const q = getAppState().data.queue;
  return { queue: Array.isArray(q) ? q : [] };
});
ipcMain.handle('state:save', (_e, { queue }) => {
  const num = (v, d, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || d));
  getAppState().data.queue = (Array.isArray(queue) ? queue : []).slice(0, 50).map((j) => ({
    range: String(j.range || '').slice(0, 300),
    random: num(j.random, 0, 0, 1e7),
    hunt: !!j.hunt,
    huntRounds: num(j.huntRounds, 0, 0, 1e6),
    port: num(j.port, 25565, 1, 65535),
    concurrency: num(j.concurrency, 1000, 1, 20000),
    timeout: num(j.timeout, 3, 0.5, 30),
    versions: String(j.versions || '').slice(0, 100),
  })).filter((j) => j.range || j.random || j.hunt);
  getAppState().save();
  return true;
});
ipcMain.handle('results:export', async (_e, rows) => {
  const { filePath, canceled } = await dialog.showSaveDialog(win, {
    defaultPath: 'minecraft-servers.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePath) return false;
  fs.writeFileSync(filePath, JSON.stringify(rows, null, 2), 'utf8');
  return filePath;
});
ipcMain.handle('results:import', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog(win, {
    title: 'Import servers',
    defaultPath: 'minecraft-servers.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths[0]) return { ok: false, canceled: true };
  try {
    if (fs.statSync(filePaths[0]).size > 200 * 1024 * 1024) throw new Error('File is too large.');
    const parsed = parseServers(fs.readFileSync(filePaths[0], 'utf8'));
    const servers = parsed.servers.filter((s) => !getBlocked().has(s.ip, s.port));
    const skipped = parsed.skipped + (parsed.servers.length - servers.length); // blocked ones count as skipped
    return { ok: true, servers, skipped, file: path.basename(filePaths[0]) };
  } catch (e) {
    return { ok: false, message: 'Import failed: ' + e.message };
  }
});
ipcMain.handle('db:path', () => path.join(app.getPath('userData'), 'servers.db'));

// ---- app settings (stored in settings.json next to the database) ---------
const DEFAULT_SETTINGS = {
  botToken: '',            // secret: stays in the main process, never sent to the UI
  channelId: '',           // your Discord channel ID (Settings -> Discord); empty = Discord posting is off
  roleId: '',              // optional role to ping for tracking alerts
  allowedUsers: '',        // user IDs allowed to use ⭐/❌ (empty = anyone who can react in the channel)
  autoSend: false,
  trackInterval: 60,       // seconds between checks of tracked servers
  trackMinIncrease: 1,     // alert when online grows by at least this much
  trackCooldown: 10,       // minutes before the same server can alert again
  dogMode: 'scan',         // when the dog pops up: 'scan' = first server of each scan, 'once' = only the very first time ever, 'off'
  dogShown: false,         // set once the dog has appeared (used by dogMode 'once')
  lang: 'en',              // interface language: 'en' (default) or 'uk'
  termsAccepted: '',       // set on the first-run welcome screen (date of acceptance)
  statsConsent: false,     // anonymous usage statistics: OFF until the user says yes
  statsId: '',             // random id made only after consent; contains nothing about the person
  statsDay: '',            // last day a statistics ping was sent
  watchAll: false,         // re-check ALL saved servers (not only tracked ones) and report when one goes up/down
  watchDiscord: true,      // post those up/down changes to Discord
  updateCheck: true,       // look for a new release at startup
  closeToTray: true,       // the X button hides to the system tray
  showMascot: true,        // big dog panel on the right side
  mcDir: '',
  port: 25565,
  concurrency: 1000,
  timeout: 3,
};
const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

function getSettings() { return { ...DEFAULT_SETTINGS, ...loadSettings() }; }
function publicSettings() {
  const { botToken, statsId, statsDay, ...rest } = getSettings();
  return { ...rest, botTokenSet: !!botToken, statsAvailable: !!STATS_URL };
}

// ---- anonymous usage statistics (opt-in) ----------------------------------------------------------
// Off until the user agrees on the welcome screen (or later in Settings). What is sent, once a day:
//   { app, id (random, made only after consent), v (version), lang, os }  -- no IP stored, no scan data, no names.
// STATS_URL is the address of your own counter (see STATS.md). Empty = the feature does not exist and nothing is asked.
const STATS_URL = process.env.TSIKE_STATS_URL || 'https://tsike-stats.maksumj510black.workers.dev/ping';
async function sendStats() {
  const s = getSettings();
  if (!STATS_URL || !s.statsConsent || !s.statsId) return false;
  if (!app.isPackaged && !process.env.TSIKE_STATS_URL) return false;   // dev runs never count
  const day = new Date().toISOString().slice(0, 10);
  if (s.statsDay === day) return false;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await net.fetch(STATS_URL, {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'User-Agent': 'tsike-scanner' },
      body: JSON.stringify({ app: 'tsike', id: s.statsId, v: app.getVersion(), lang: s.lang === 'uk' ? 'uk' : 'en', os: process.platform }),
    });
    clearTimeout(t);
    if (!res.ok) return false;
    saveSettings({ ...getSettings(), statsDay: day });
    return true;
  } catch { return false; }
}
ipcMain.handle('terms:accept', (_e, p) => {
  const cur = getSettings();
  const next = { ...cur, termsAccepted: new Date().toISOString().slice(0, 10) + ' v1' };
  if (p && (p.lang === 'uk' || p.lang === 'en')) next.lang = p.lang;
  if (p && p.stats === true && STATS_URL) { next.statsConsent = true; next.statsId = cur.statsId || crypto.randomUUID(); next.statsDay = ''; }
  else { next.statsConsent = false; next.statsId = ''; }
  saveSettings(next);
  setTimeout(() => { sendStats().catch(() => {}); }, 3000);
  return { ok: true, settings: publicSettings() };
});

ipcMain.handle('settings:get', () => publicSettings());
ipcMain.handle('settings:set', (_e, patch) => {
  const cur = getSettings();
  const next = { ...cur };
  if (typeof patch.botToken === 'string' && patch.botToken.trim()) {
    next.botToken = patch.botToken.trim().replace(/^Bot\s+/i, '');
  }
  if (patch.clearBotToken) next.botToken = '';
  for (const key of ['channelId', 'roleId']) {
    if (key in patch) {
      const v = String(patch[key] || '').trim();
      if (v && !SNOWFLAKE.test(v)) return { ok: false, message: `${key === 'channelId' ? 'Channel' : 'Role'} ID must be a number (right-click it in Discord → Copy ID).` };
      next[key] = v;
    }
  }
  if ('allowedUsers' in patch) {
    const ids = String(patch.allowedUsers || '').split(/[\s,;]+/).filter(Boolean);
    if (ids.some((x) => !SNOWFLAKE.test(x))) return { ok: false, message: 'Allowed user IDs must be numbers separated by commas.' };
    next.allowedUsers = ids.join(', ');
  }
  if ('trackInterval' in patch) next.trackInterval = Math.round(clamp(patch.trackInterval, 15, 3600, cur.trackInterval));
  if ('trackMinIncrease' in patch) next.trackMinIncrease = Math.round(clamp(patch.trackMinIncrease, 1, 1000, cur.trackMinIncrease));
  if ('trackCooldown' in patch) next.trackCooldown = clamp(patch.trackCooldown, 0, 1440, cur.trackCooldown);
  if ('autoSend' in patch) next.autoSend = !!patch.autoSend;
  if ('dogMode' in patch) next.dogMode = ['scan', 'once', 'off'].includes(patch.dogMode) ? patch.dogMode : cur.dogMode;
  if ('lang' in patch) next.lang = patch.lang === 'uk' ? 'uk' : 'en';
  if ('statsConsent' in patch && STATS_URL) {
    const on = !!patch.statsConsent;
    next.statsConsent = on; next.statsDay = '';
    next.statsId = on ? (cur.statsId || crypto.randomUUID()) : '';   // turning it off also forgets the id
    if (on) setTimeout(() => { sendStats().catch(() => {}); }, 3000);
  }
  if ('watchAll' in patch) next.watchAll = !!patch.watchAll;
  if ('watchDiscord' in patch) next.watchDiscord = !!patch.watchDiscord;
  if ('updateCheck' in patch) next.updateCheck = !!patch.updateCheck;
  if ('closeToTray' in patch) next.closeToTray = !!patch.closeToTray;
  if ('showMascot' in patch) next.showMascot = !!patch.showMascot;
  if (patch.resetDog) next.dogShown = false; // "Test"/reset: lets mode 'once' fire again
  if ('mcDir' in patch) {
    const d = String(patch.mcDir || '').trim();
    if (d && !fs.existsSync(d)) return { ok: false, message: 'That Minecraft folder does not exist.' };
    next.mcDir = d;
  }
  if ('port' in patch) next.port = Math.round(clamp(patch.port, 1, 65535, cur.port));
  if ('concurrency' in patch) next.concurrency = Math.round(clamp(patch.concurrency, 1, 20000, cur.concurrency));
  if ('timeout' in patch) next.timeout = clamp(patch.timeout, 0.5, 30, cur.timeout);
  saveSettings(next);
  return { ok: true, settings: publicSettings() };
});
ipcMain.handle('settings:pickMcDir', async () => {
  const res = await dialog.showOpenDialog(win, { title: 'Select your .minecraft folder', properties: ['openDirectory'] });
  return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
});

// ---- Discord bot: posts found servers, reacts to ⭐ / ❌ -------------------
let botCache = { sig: '', bot: null };
function getBot() {
  const s = getSettings();
  if (!s.botToken || !s.channelId) return null;
  const sig = [s.botToken, s.channelId, s.roleId].join('|');
  if (botCache.sig !== sig) {
    try { botCache = { sig, bot: new DiscordBot({ token: s.botToken, channelId: s.channelId, roleId: s.roleId }) }; }
    catch { botCache = { sig, bot: null }; }
  }
  return botCache.bot;
}

let sync = null;
function getSync() {
  if (!sync) {
    sync = new DiscordSync({
      storePath: path.join(app.getPath('userData'), 'discord.json'),
      getBot,
      getAllowed: () => String(getSettings().allowedUsers || '').split(/[\s,;]+/).filter(Boolean),
      emit: (e) => emitApp(e),
      onCross: (server) => blockServer(server), // ❌ pressed in Discord
    });
  }
  return sync;
}

// ❌ from either place (Discord reaction or the app's button): block the server for good
// and drop it from favorites/tracking. The UI removes it from every list when it hears this.
function blockServer(server) {
  const entry = getBlocked().add(server);
  try { getMeta().set(server.ip, server.port, {}); getHistory().remove(server.ip, server.port); } catch { /* ignore */ }
  const list = loadBookmarks().filter((b) => !(b.ip === server.ip && b.port === server.port));
  saveBookmarks(list);
  emitApp({ type: 'blocked', entry, bookmarks: list });
  return entry;
}

// App-side ⭐ / ❌ (same actions the bot performs on reactions)
function validServer(s) { return s && typeof s.ip === 'string' && Number.isInteger(s.port); }

ipcMain.handle('server:star', async (_e, server) => {
  if (!validServer(server)) return { ok: false, message: 'Invalid server.' };
  try {
    const r = await getSync().star(server);
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});
ipcMain.handle('server:cross', async (_e, server) => {
  if (!validServer(server)) return { ok: false, message: 'Invalid server.' };
  let warn = '';
  try {
    const r = await getSync().cross(server);
    if (r.error) warn = 'Blocked, but the Discord message could not be deleted: ' + r.error;
  } catch (e) {
    warn = 'Blocked, but Discord cleanup failed: ' + e.message;
  }
  const entry = blockServer(server); // blocking never depends on Discord working
  return { ok: true, entry, warn };
});
ipcMain.handle('blocked:list', () => getBlocked().list());
ipcMain.handle('blocked:remove', (_e, { ip, port }) => {
  getBlocked().remove(ip, port);
  return getBlocked().list();
});
ipcMain.handle('dog:shown', () => {
  saveSettings({ ...loadSettings(), dogShown: true });
  return true;
});

// How many servers still wait in the bot's posting queue (shown in the app).
let outboxTimer = null;
function emitOutbox() {
  if (outboxTimer) return;
  outboxTimer = setTimeout(() => {
    outboxTimer = null;
    const bot = getBot();
    emitApp({ type: 'outbox', pending: bot ? bot.pending() : 0 });
  }, 400);
}
ipcMain.handle('discord:send', async (_e, server) => {
  try {
    const p = getSync().post(server);
    emitOutbox();
    await p;
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message };
  } finally {
    emitOutbox();
  }
});
ipcMain.handle('discord:test', async () => {
  const bot = getBot();
  if (!bot) return { ok: false, message: 'Enter the bot token and channel ID, save, then test.' };
  try {
    const r = await bot.test();
    return { ok: true, message: `Connected as ${r.botName}, channel #${r.channelName}.` };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});
ipcMain.handle('discord:saved', () => getSync().savedServers());

// Reaction polling: every 5 s; errors are reported at most once per distinct message.
let lastBotError = '';
async function pollDiscord(forceSweep = false) {
  try {
    await getSync().poll(forceSweep);
    lastBotError = '';
  } catch (e) {
    if (e.message !== lastBotError) { lastBotError = e.message; emitApp({ type: 'bot-error', message: 'Discord: ' + e.message }); }
  }
}

// ---- recheck a single, already-known server (no new scan) ----------------
async function recheckServer(ip, port, timeout) {
  const dbPath = path.join(app.getPath('userData'), 'servers.db');
  let out;
  try {
    ({ out } = await runPythonOnce([
      '--single', `${ip}:${port}`,
      '--timeout', String(parseFloat(timeout) || 3),
      '--db', dbPath,
    ]));
  } catch (e) {
    return { ok: false, message: e.message };
  }
  for (const line of out.trim().split('\n').reverse()) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.type === 'single_result') {
        try { getHistory().record(ip, port, obj.online, obj.max); } catch { /* history is optional */ }
        return { ok: true, data: obj };
      }
      if (obj.type === 'single_error') return { ok: false, message: obj.message };
    } catch { /* ignore non-JSON noise */ }
  }
  return { ok: false, message: 'No response from the scanner.' };
}
ipcMain.handle('server:recheck', (_e, { ip, port, timeout }) => recheckServer(ip, port, timeout));

// ---- tracking: re-check tracked servers, alert when the online count rises
let trackRunning = false;
async function trackCycle() {
  if (trackRunning) return;
  trackRunning = true;
  try {
    const s = getSettings();
    const targets = loadBookmarks().filter((b) => b.tracked || s.watchAll);
    if (!targets.length) return;

    const results = new Map();
    let next = 0;
    const worker = async () => {
      while (next < targets.length) {
        const t = targets[next++];
        const r = await recheckServer(t.ip, t.port, s.timeout);
        results.set(`${t.ip}:${t.port}`, r.ok ? r.data : null);
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, targets.length) }, worker));

    // Re-read from disk: the user may have changed bookmarks while we were pinging.
    const list = loadBookmarks();
    const alerts = [];
    const flips = [];
    const now = Date.now();
    for (const entry of list) {
      const key = `${entry.ip}:${entry.port}`;
      if (!results.has(key)) continue;
      const { update, alert } = evaluate(entry, results.get(key), now, {
        minIncrease: s.trackMinIncrease,
        cooldownMs: s.trackCooldown * 60000,
      });
      const wasOffline = !!entry.offline, checkedBefore = !!entry.checked;
      Object.assign(entry, update);
      entry.checked = true;
      if (alert && entry.tracked) alerts.push({ server: { ...entry }, ...alert });
      if (checkedBefore && wasOffline !== !!update.offline) flips.push({ server: { ...entry }, up: !update.offline });
    }
    saveBookmarks(list);
    emitApp({ type: 'track-update', bookmarks: list });

    for (const f of flips) {
      emitApp({ type: 'status', server: f.server, up: f.up });
      const bot = getBot();
      if (bot && s.watchDiscord) bot.postStatus(f.server, f.up).catch((e) => emitApp({ type: 'bot-error', message: 'Discord status failed: ' + e.message }));
    }
    for (const a of alerts) {
      emitApp({ type: 'alert', server: a.server, prev: a.prev, now: a.now });
      const bot = getBot();
      if (bot) {
        bot.postAlert(a.server, a.prev, a.now).catch((e) => emitApp({ type: 'bot-error', message: 'Discord alert failed: ' + e.message }));
      }
    }
  } finally {
    trackRunning = false;
  }
}
function scheduleTracking() {
  setTimeout(async () => {
    try { await trackCycle(); } catch (e) { emitApp({ type: 'bot-error', message: 'Tracking: ' + e.message }); }
    scheduleTracking();
  }, Math.max(15, getSettings().trackInterval) * 1000);
}

// ---- bookmarks: saved servers that persist across restarts and new scans -
function bookmarksPath() { return path.join(app.getPath('userData'), 'bookmarks.json'); }
function loadBookmarks() {
  try { return JSON.parse(fs.readFileSync(bookmarksPath(), 'utf8')); } catch { return []; }
}
function writeJsonAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, file);
}
function saveBookmarks(list) { writeJsonAtomic(bookmarksPath(), list); }

ipcMain.handle('bookmarks:load', () => loadBookmarks());
ipcMain.handle('bookmarks:add', (_e, server) => {
  const list = loadBookmarks();
  const idx = list.findIndex((s) => s.ip === server.ip && s.port === server.port);
  if (idx >= 0) {
    // Tracking state is owned by the main process; a stale copy from the UI must not overwrite it.
    const { tracked, lastOnline, lastAlertAt } = list[idx];
    list[idx] = { ...server, tracked: !!tracked, lastOnline, lastAlertAt };
  } else {
    list.unshift({ ...server, tracked: false });
  }
  saveBookmarks(list);
  return list;
});
// "Track" button: saves the server as a favorite (if needed) and turns tracking on/off.
ipcMain.handle('track:set', (_e, { server, on }) => {
  const list = loadBookmarks();
  let idx = list.findIndex((s) => s.ip === server.ip && s.port === server.port);
  if (idx < 0) { list.unshift({ ...server }); idx = 0; }
  list[idx].tracked = !!on;
  if (on) {
    list[idx].lastOnline = typeof server.online === 'number' ? server.online : list[idx].lastOnline; // baseline
    list[idx].lastAlertAt = 0;
  }
  saveBookmarks(list);
  return list;
});
ipcMain.handle('bookmarks:remove', (_e, { ip, port }) => {
  const list = loadBookmarks().filter((s) => !(s.ip === ip && s.port === port));
  saveBookmarks(list);
  return list;
});

// ---- "Add to Minecraft" (writes the server into servers.dat) -------------
function defaultMinecraftDir() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || '', '.minecraft');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'minecraft');
  return path.join(os.homedir(), '.minecraft');
}

function settingsPath() { return path.join(app.getPath('userData'), 'settings.json'); }
function loadSettings() { try { return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch { return {}; } }
function saveSettings(s) { try { fs.writeFileSync(settingsPath(), JSON.stringify(s), { mode: 0o600 }); } catch { /* best effort */ } }

async function resolveMinecraftDir() {
  const settings = loadSettings();
  if (settings.mcDir && fs.existsSync(settings.mcDir)) return settings.mcDir;
  const def = defaultMinecraftDir();
  if (fs.existsSync(def)) return def;
  const res = await dialog.showOpenDialog(win, {
    title: 'Select your .minecraft folder (the one containing saves, mods, servers.dat...)',
    properties: ['openDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  settings.mcDir = res.filePaths[0];
  saveSettings(settings);
  return settings.mcDir;
}

ipcMain.handle('mc:addServer', async (_e, { ip, port, name }) => {
  const dir = await resolveMinecraftDir();
  if (!dir) return { ok: false, message: 'No .minecraft folder selected.' };
  const file = path.join(dir, 'servers.dat');

  let root = { name: '', value: { servers: { type: 9, value: { itemType: 10, items: [] } } } };
  if (fs.existsSync(file)) {
    try {
      root = readNBT(fs.readFileSync(file));
      if (!root.value.servers || root.value.servers.type !== 9) {
        root.value.servers = { type: 9, value: { itemType: 10, items: [] } };
      }
    } catch (e) {
      return { ok: false, message: 'Could not parse the existing servers.dat: ' + e.message };
    }
  }

  const address = `${ip}:${port}`;
  const list = root.value.servers.value;
  list.itemType = 10;
  const dupIdx = list.items.findIndex((c) => c.ip && c.ip.value === address);
  const entry = {
    name: { type: 8, value: (name && String(name).slice(0, 100)) || address },
    ip: { type: 8, value: address },
  };
  if (dupIdx >= 0) list.items[dupIdx] = entry;
  else list.items.unshift(entry);

  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, writeNBT(root.name || '', root.value));
  } catch (e) {
    return { ok: false, message: 'Could not write servers.dat: ' + e.message };
  }
  return { ok: true, path: file };
});

// ---- session: the result list + "copied" marks survive restarts -----------
function sessionPath() { return path.join(app.getPath('userData'), 'session.json'); }
const KEY_RE = /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/;

ipcMain.handle('session:load', () => {
  try {
    const d = JSON.parse(fs.readFileSync(sessionPath(), 'utf8'));
    const servers = sanitizeServers(Array.isArray(d.results) ? d.results : []).servers
      .filter((s) => !getBlocked().has(s.ip, s.port));
    const copied = (Array.isArray(d.copied) ? d.copied : []).filter((k) => typeof k === 'string' && KEY_RE.test(k));
    return { results: servers, copied };
  } catch {
    return { results: [], copied: [] };
  }
});
function saveSession(data) {
  try {
    writeJsonAtomic(sessionPath(), { results: data.results || [], copied: data.copied || [], savedAt: Date.now() });
    return true;
  } catch { return false; }
}
ipcMain.handle('session:save', (_e, data) => saveSession(data));
// Used from the window's "beforeunload" so nothing is lost when the app is closed.
ipcMain.on('session:save-sync', (e, data) => { e.returnValue = saveSession(data); });

// One copy only: starting it again just brings the existing window back.
if (!app.requestSingleInstanceLock()) { app.quit(); }
else app.on('second-instance', showWindow);

// ---- save a text file (CSV export etc.) ------------------------------------
ipcMain.handle('file:saveText', async (_e, { name, ext, text }) => {
  const e = String(ext || 'txt').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'txt';
  const { filePath, canceled } = await dialog.showSaveDialog(win, {
    defaultPath: String(name || 'export').replace(/[\\/:*?"<>|]/g, '_') + '.' + e,
    filters: [{ name: e.toUpperCase(), extensions: [e] }],
  });
  if (canceled || !filePath) return false;
  fs.writeFileSync(filePath, String(text), 'utf8');
  return filePath;
});

// ---- backup of everything (the bot token is NEVER included) ----------------
const BACKUP_FILES = ['bookmarks.json', 'meta.json', 'history.json', 'blocked.json', 'appstate.json', 'session.json', 'settings.json', 'discord.json'];
ipcMain.handle('data:export', async (_e, local) => {
  try { for (const st of [meta, history]) if (st) st.flush(); if (appState) appState.flush(); } catch { /* nothing to flush */ }
  const files = {};
  for (const f of BACKUP_FILES) {
    try {
      const j = JSON.parse(fs.readFileSync(udata(f), 'utf8'));
      if (f === 'settings.json' && j && typeof j === 'object') delete j.botToken;
      files[f] = j;
    } catch { /* file does not exist yet */ }
  }
  const { filePath, canceled } = await dialog.showSaveDialog(win, {
    defaultPath: `tsike-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'Tsike backup', extensions: ['json'] }],
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  fs.writeFileSync(filePath, JSON.stringify({ app: 'tsike-backup', version: 1, savedAt: new Date().toISOString(), files, local: local && typeof local === 'object' ? local : {} }), 'utf8');
  return { ok: true, path: filePath, files: Object.keys(files).length };
});
ipcMain.handle('data:import', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog(win, { title: 'Restore a Tsike backup', filters: [{ name: 'Tsike backup', extensions: ['json'] }], properties: ['openFile'] });
  if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
  let data;
  try { data = JSON.parse(fs.readFileSync(filePaths[0], 'utf8')); } catch { return { ok: false, message: 'That file is not valid JSON.' }; }
  if (!data || data.app !== 'tsike-backup' || typeof data.files !== 'object') return { ok: false, message: 'This is not a Tsike backup file.' };
  stopScan();
  const oldToken = getSettings().botToken;
  for (const f of BACKUP_FILES) {
    if (!(f in data.files)) continue;
    let v = data.files[f];
    if (f === 'settings.json') v = { ...(v || {}), botToken: oldToken };   // keep THIS computer's token
    writeJsonAtomic(udata(f), v);
  }
  const local = {};
  for (const [k, v] of Object.entries(data.local || {})) if (/^tsike-/.test(k) && typeof v === 'string') local[k] = v;
  return { ok: true, local };
});
ipcMain.handle('app:relaunch', () => { app.relaunch(); app.exit(0); });

// ---- update check against GitHub releases -----------------------------------
const verParts = (v) => String(v || '').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
function isNewer(a, b) { const x = verParts(a), y = verParts(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
const GITHUB_REPO = 'FrierenBack/Tsike';   // where releases live (update check + self-update); change it here only
let lastRelease = null;   // the release the UI was told about: downloads only ever use this, never a URL from the renderer
async function checkUpdate() {
  const repo = GITHUB_REPO;
  try {
    const res = await net.fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { 'User-Agent': 'tsike-scanner', Accept: 'application/vnd.github+json' } });
    if (res.status === 404) return { ok: false, message: 'No releases found in that repo yet.' };
    if (!res.ok) return { ok: false, message: 'GitHub answered ' + res.status };
    const j = await res.json();
    const latest = String(j.tag_name || '').replace(/^v/i, '');
    const assets = Array.isArray(j.assets) ? j.assets : [];
    const a = assets.find((x) => x && x.name === 'Tsike-Scanner.exe') || assets.find((x) => x && /\.exe$/i.test(String(x.name)));
    const prefix = `https://github.com/${repo}/releases/download/`;
    const asset = a && typeof a.browser_download_url === 'string' && a.browser_download_url.startsWith(prefix)
      ? { name: String(a.name), size: Number(a.size) || 0, url: a.browser_download_url, digest: typeof a.digest === 'string' ? a.digest : '' } : null;
    const out = {
      ok: true, current: app.getVersion(), latest, newer: isNewer(latest, app.getVersion()),
      url: String(j.html_url || ''), notes: String(j.body || '').slice(0, 4000), title: String(j.name || ''),
      canSelfUpdate: !!process.env.PORTABLE_EXECUTABLE_FILE && !!asset, assetSize: asset ? asset.size : 0,
    };
    lastRelease = { ...out, asset };
    return out;
  } catch (e) { return { ok: false, message: 'Update check failed: ' + e.message }; }
}

// ---- download the release .exe (with progress) and swap it in after the app closes ----
const updDir = () => path.join(os.tmpdir(), 'tsike-update');
let updBusy = false, updFile = null;
ipcMain.handle('update:download', async () => {
  if (updBusy) return { ok: false, message: 'Already downloading.' };
  if (!lastRelease || !lastRelease.asset) { const r = await checkUpdate(); if (!r.ok) return r; }
  const rel = lastRelease;
  if (!rel || !rel.asset) return { ok: false, message: 'This release has no Tsike-Scanner.exe attached.' };
  if (!rel.newer) return { ok: false, message: 'You already have the latest version.' };
  updBusy = true; updFile = null;
  const dir = updDir();
  const part = path.join(dir, `Tsike-Scanner-${rel.latest.replace(/[^0-9A-Za-z.\-]/g, '')}.exe.part`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const res = await net.fetch(rel.asset.url, { headers: { 'User-Agent': 'tsike-scanner', Accept: 'application/octet-stream' } });
    if (!res.ok || !res.body) throw new Error('GitHub answered ' + res.status);
    const total = Number(res.headers.get('content-length')) || rel.asset.size || 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(part);
    let got = 0, lastEmit = 0, head = null;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      if (!head) head = buf.subarray(0, 2).toString('latin1');
      hash.update(buf); got += buf.length;
      if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
      const now = Date.now();
      if (now - lastEmit > 120) { lastEmit = now; emitApp({ type: 'update-progress', received: got, total }); }
    }
    await new Promise((r, j) => { out.once('error', j); out.end(r); });
    emitApp({ type: 'update-progress', received: got, total });
    if (total && got !== total) throw new Error(`Download incomplete (${got} of ${total} bytes).`);
    if (head !== 'MZ') throw new Error('The downloaded file is not a Windows program.');
    const want = /^sha256:([0-9a-f]{64})$/i.exec(rel.asset.digest || '');
    if (want && hash.digest('hex') !== want[1].toLowerCase()) throw new Error('Checksum mismatch: the download is damaged, try again.');
    const done = part.replace(/\.part$/, '');
    fs.renameSync(part, done);
    updFile = done;
    return { ok: true, version: rel.latest, size: got };
  } catch (e) {
    try { fs.rmSync(part, { force: true }); } catch { /* ignore */ }
    return { ok: false, message: 'Update download failed: ' + e.message };
  } finally { updBusy = false; }
});

// ASCII-only helper (paths arrive through environment variables, so Unicode folder names are safe).
// It waits until the app has really exited (the move fails while the exe is running), swaps the file, restarts it.
const UPDATE_BAT = [
  '@echo off', 'setlocal', 'set "LOG=%TEMP%\\tsike-update.log"',
  'echo [%date% %time%] update started> "%LOG%"',
  'copy /y "%TSIKE_NEW%" "%TSIKE_TARGET%.new" >nul 2>>"%LOG%"', 'if errorlevel 1 goto failed',
  'set /a n=0', ':retry', 'set /a n+=1',
  'move /y "%TSIKE_TARGET%.new" "%TSIKE_TARGET%" >nul 2>>"%LOG%"', 'if not errorlevel 1 goto done',
  'if %n% geq 90 goto failed', 'ping -n 2 127.0.0.1 >nul', 'goto retry',
  ':done', 'echo replaced after %n% tries>> "%LOG%"', 'start "" "%TSIKE_TARGET%"', 'del /f /q "%TSIKE_NEW%" >nul 2>&1',
  '(goto) 2>nul & del /f /q "%~f0"',
  ':failed', 'echo FAILED to replace the exe>> "%LOG%"', 'del /f /q "%TSIKE_TARGET%.new" >nul 2>&1', 'start "" "%TSIKE_TARGET%"', 'exit /b 1', '',
].join('\r\n');
ipcMain.handle('update:install', () => {
  if (!updFile || !fs.existsSync(updFile)) return { ok: false, message: 'Download the update first.' };
  const target = process.env.PORTABLE_EXECUTABLE_FILE;
  if (!target) return { ok: false, message: 'Self-update works only in the portable Tsike-Scanner.exe (this is a dev run). Download the file from the release page.' };
  try {
    fs.mkdirSync(updDir(), { recursive: true });
    fs.writeFileSync(path.join(updDir(), 'apply-update.bat'), UPDATE_BAT, 'ascii');
    spawn('cmd.exe', ['/c', 'apply-update.bat'], {
      cwd: updDir(), detached: true, stdio: 'ignore', windowsHide: true,
      env: { ...process.env, TSIKE_NEW: updFile, TSIKE_TARGET: target },
    }).unref();
  } catch (e) { return { ok: false, message: 'Could not start the updater: ' + e.message }; }
  quitting = true;
  try { stopScan(); } catch { /* nothing running */ }
  setTimeout(() => app.quit(), 250);
  return { ok: true };
});
ipcMain.handle('update:check', () => checkUpdate());
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('shell:open', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9_.\/-]+$/.test(url)) { shell.openExternal(url); return true; }
  return false;
});
async function startupUpdateCheck() {
  const s = getSettings();
  if (!s.updateCheck) return;
  const r = await checkUpdate();
  if (r.ok && r.newer) emitApp({ type: 'update', ...r });
}

app.whenReady().then(() => {
  createWindow();
  createTray();
  // Reactions: every 5 s normally. While a big backlog is being posted, once a minute is enough
  // (❌ servers are still deleted during the run, in between posts).
  const loopDiscord = async () => {
    const bot = getBot();
    const busy = !!bot && bot.pending() > 5;
    await pollDiscord(busy);   // busy: a full look through the channel for ❌ every minute
    setTimeout(loopDiscord, busy ? 60000 : 5000);
  };
  setTimeout(loopDiscord, 5000);
  setTimeout(scheduleTracking, 5000);
  setTimeout(() => { startupUpdateCheck().catch(() => {}); }, 9000);
  setTimeout(() => { sendStats().catch(() => {}); }, 20000);
  setInterval(() => { sendStats().catch(() => {}); }, 6 * 3600 * 1000);
});
app.on('before-quit', () => {
  quitting = true;
  stopScan();
  try { if (sync) sync.flush(); } catch { /* nothing to save */ }
  try { for (const st of [meta, history]) if (st) st.flush(); if (appState) appState.flush(); } catch { /* nothing to save */ }
});
app.on('window-all-closed', () => { if (quitting || !tray || !getSettings().closeToTray) { stopScan(); app.quit(); } });
