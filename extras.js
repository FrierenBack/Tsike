'use strict';
// Extras that sit on top of renderer.js (classic scripts share their top-level let/const/function names):
// filters, CSV, nick watch, hotkeys, quiet mode, daily gift, bone shop, album, bone-catch game, backup, updates.

// ---- extra filters: minimum version + software kind + "best score" ordering ------------------------
let fMinVer = null, fMods = '', prevSort = null;
const verCmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
function extraFilter(r) {
  if (fMinVer) { const v = parseVer(r.mc_version || r.version); if (!v || verCmp(v, fMinVer) < 0) return false; }
  if (fMods && modKind(r) !== fMods) return false;
  return true;
}
$('f-minver').oninput = () => { const t = $('f-minver').value.trim(); fMinVer = t ? parseVer(/^\d+$/.test(t) ? '1.' + t : t) : null; renderAll(); };
$('f-mods').onchange = () => { fMods = $('f-mods').value; renderAll(); };
$('sort-mode').onchange = () => {
  if ($('sort-mode').value === 'score') { prevSort = [sortKey, sortDir]; sortKey = '_score'; sortDir = -1; }
  else { [sortKey, sortDir] = prevSort || ['online', -1]; }
  renderAll();
};

// ---- CSV export (cells starting with = + - @ are neutralised: MOTDs are untrusted) ----------------------
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
function toCsv(rows) {
  const head = ['ip', 'port', 'motd', 'mc_version', 'software', 'online', 'max', 'ping_ms', 'score', 'players', 'tags', 'note', 'group'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const m = metaOf(r);
    lines.push([r.ip, r.port, r.motd, r.mc_version, r.version, r.online, r.max, r.latency_ms, scoreOf(r), (r.sample || []).join(' | '), (m.tags || []).join(' '), m.note, m.group].map(csvCell).join(','));
  }
  return lines.join('\r\n');
}
$('export-csv').onclick = async () => {
  const p = await window.scanner.saveText('minecraft-servers', 'csv', '﻿' + toCsv(visibleRows));
  if (p) note('📄 ' + T('Saved') + ': ' + p);
};

// ---- watch for player nicknames --------------------------------------------------------------------
const nickSeen = new Map();
const nicksList = () => { try { return (localStorage.getItem('tsike-nicks') || '').split(/[,;\s]+/).filter(Boolean).map((x) => x.toLowerCase()); } catch { return []; } };
function watchNicksIn(r) {
  const list = nicksList();
  if (!list.length || !r || !Array.isArray(r.sample)) return;
  for (const name of r.sample) {
    const n = String(name).toLowerCase();
    if (!list.includes(n)) continue;
    const k = keyOf(r) + '|' + n, t = Date.now();
    if (nickSeen.get(k) && t - nickSeen.get(k) < 30 * 60000) continue; // one alert per player+server per 30 min
    nickSeen.set(k, t);
    beep();
    note(`👀 ${name} is on ${keyOf(r)}`, 20000);
    try { new Notification('Player spotted', { body: `${name} → ${keyOf(r)}` }); } catch { /* notifications unavailable */ }
  }
}

// ---- quiet mode -----------------------------------------------------------------------------------
function setQuiet(on) {
  try { localStorage.setItem('tsike-quiet', on ? '1' : '0'); } catch { /* ignore */ }
  document.body.classList.toggle('quiet', on);
  if (radio) { radio.muted = on; if (on) radio.pause(); }
  if (stinkyAudio) stinkyAudio.muted = on;
  if (salutAudio) salutAudio.muted = on;
  $('quiet-btn').textContent = on ? '🔇' : '🔊';
  $('set-quiet').checked = on;
}
$('quiet-btn').onclick = () => setQuiet(!isQuiet());

// ---- hotkeys ----------------------------------------------------------------------------------------
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.code === 'KeyF') { e.preventDefault(); $('filter').focus(); $('filter').select(); return; }
  if (e.ctrlKey && e.code === 'Enter') { e.preventDefault(); (running ? $('stop') : $('start')).click(); return; }
  if (!e.altKey || e.ctrlKey || e.shiftKey) return;
  const map = { KeyR: radioToggle, KeyA: () => $('ach-btn').click(), KeyW: openWheel, KeyS: () => openShop(), KeyB: () => openAlbum(), KeyG: () => openGame(), KeyQ: () => setQuiet(!isQuiet()), KeyD: () => openRecap() };
  if (map[e.code]) { e.preventDefault(); map[e.code](); }
});
var DLGS = ['daily', 'shop', 'album', 'game'];
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  for (const id of DLGS) if ($(id).classList.contains('open') && id !== 'daily') { if (id === 'game') closeGame(); else $(id).classList.remove('open'); }
});

// ---- daily gift --------------------------------------------------------------------------------------
const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterdayKey = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dateKey(d); };
const dailyReady = () => P.lastDaily !== dateKey();
function dailyPlan() {
  const streak = P.lastDaily === yesterdayKey() ? (P.streak || 0) + 1 : 1;
  return { streak, bones: 20 + 10 * Math.min(streak, 10), spin: streak % 7 === 0 };
}
function openDaily() {
  const plan = dailyPlan();
  $('daily-text').textContent = `🦴 +${plan.bones}` + (plan.spin ? '  🎡 +1' : '');
  $('daily-streak').textContent = '🔥 ' + T('Day streak') + ': ' + plan.streak;
  $('daily-claim').disabled = !dailyReady();
  $('daily').classList.add('open');
}
$('daily-claim').onclick = () => {
  if (!dailyReady()) return;
  const plan = dailyPlan();
  P.streak = plan.streak; P.lastDaily = dateKey();
  P.bones = Math.min(BONES_MAX, P.bones + plan.bones);
  if (plan.spin) P.freeSpins = (P.freeSpins || 0) + 1;
  saveLife(); petUI(); pawRain(30); bark();
  if (plan.streak >= 7) unlock('streak7');
  $('daily').classList.remove('open');
  toast('🎁 +' + plan.bones + ' 🦴', 2);
};
$('daily').onclick = (e) => { if (e.target === $('daily')) $('daily').classList.remove('open'); };

// ---- bone shop ------------------------------------------------------------------------------------
const SHOP = [
  { id: 'bg-sunset', kind: 'bg', name: 'Sunset panel', price: 150, css: 'linear-gradient(160deg,#ff9a5a,#c2417c 55%,#3b2a73)' },
  { id: 'bg-neon', kind: 'bg', name: 'Neon night', price: 200, css: 'linear-gradient(160deg,#0f0c29,#302b63 50%,#24c6dc)' },
  { id: 'bg-forest', kind: 'bg', name: 'Forest', price: 200, css: 'linear-gradient(160deg,#134e5e,#3a8d5a 60%,#a8e063)' },
  { id: 'bg-space', kind: 'bg', name: 'Deep space', price: 300, css: 'radial-gradient(circle at 30% 20%,#5b3fa0,#0a0a23 60%)' },
  { id: 'ac-pink', kind: 'accent', name: 'Pink accent', price: 120, color: '#e0589a' },
  { id: 'ac-green', kind: 'accent', name: 'Green accent', price: 120, color: '#2fa37a' },
  { id: 'ac-orange', kind: 'accent', name: 'Orange accent', price: 120, color: '#e0902f' },
  { id: 'ac-violet', kind: 'accent', name: 'Violet accent', price: 120, color: '#8c5be0' },
  { id: 'bark-low', kind: 'bark', name: 'Deep woof', price: 100, mul: 0.55, wave: 'sawtooth' },
  { id: 'bark-high', kind: 'bark', name: 'Squeaky bark', price: 100, mul: 1.7, wave: 'triangle' },
  { id: 'bark-robo', kind: 'bark', name: 'Robo bark', price: 250, mul: 0.9, wave: 'square' },
];
const KIND_TITLE = { bg: 'Panel background', accent: 'Accent colour', bark: 'Bark voice' };
P.shop = P.shop || { owned: {}, eq: {} };
function applyShop() {
  const eq = P.shop.eq || {};
  const bg = SHOP.find((i) => i.id === eq.bg), ac = SHOP.find((i) => i.id === eq.accent), bk = SHOP.find((i) => i.id === eq.bark);
  $('mascot').style.background = bg ? bg.css : '';
  if (ac) document.documentElement.style.setProperty('--prim', ac.color); else document.documentElement.style.removeProperty('--prim');
  barkMul = bk ? bk.mul : 1; barkType = bk ? bk.wave : 'sawtooth';
}
function openShop() { renderShop(); $('shop').classList.add('open'); }
function renderShop() {
  $('shop-bones').textContent = '🦴 ' + P.bones.toLocaleString();
  const rows = [];
  for (const kind of ['bg', 'accent', 'bark']) {
    const h = el('div', 'hint', T(KIND_TITLE[kind])); h.style.margin = '10px 0 4px'; rows.push(h);
    for (const it of SHOP.filter((i) => i.kind === kind)) {
      const owned = !!P.shop.owned[it.id], on = P.shop.eq[kind] === it.id;
      const r = el('div', 'shoprow' + (on ? ' equipped' : ''));
      const sw = el('div', 'sw'); sw.style.background = it.css || it.color || '#5a6390'; if (kind === 'bark') sw.textContent = '🔊'; r.appendChild(sw);
      const t = el('div', 'st'); t.appendChild(el('div', 'sn', T(it.name))); t.appendChild(el('div', 'sd', owned ? (on ? T('Equipped') : T('Owned')) : '🦴 ' + it.price)); r.appendChild(t);
      const b = el('button', owned ? 'sec' : '', owned ? (on ? T('Take off') : T('Equip')) : T('Buy'));
      b.type = 'button';
      b.disabled = !owned && P.bones < it.price;
      b.onclick = () => shopAct(it);
      r.appendChild(b); rows.push(r);
    }
  }
  $('shop-list').replaceChildren(...rows);
}
function shopAct(it) {
  if (!P.shop.owned[it.id]) {
    if (P.bones < it.price) return;
    P.bones -= it.price; P.shop.owned[it.id] = 1; P.shop.eq[it.kind] = it.id;
    unlock('shop'); pawRain(14);
  } else if (P.shop.eq[it.kind] === it.id) delete P.shop.eq[it.kind];
  else P.shop.eq[it.kind] = it.id;
  saveLife(); applyShop(); petUI(); renderShop();
  if (it.kind === 'bark') bark();
}
$('shop-btn').onclick = openShop;
$('shop-close').onclick = () => $('shop').classList.remove('open');
$('shop').onclick = (e) => { if (e.target === $('shop')) $('shop').classList.remove('open'); };

// ---- album ----------------------------------------------------------------------------------------
function albumSections() {
  const fileName = (u) => u.replace(/^assets\//, '').replace(/\.png$/, '');
  return [
    ['Tsikes', REGULAR.map((u, i) => [u, 'Tsike #' + (i + 1)])],
    ['Secret Tsikes', Object.keys(SECRET_FILES).map((k) => [`assets/${SECRET_FILES[k]}.png`, SECRET_NAMES[k]])],
    ['Moods and events', [['assets/sad_tsike.png', 'Sad Tsike'], ['assets/happy_tsike.png', 'Happy Tsike'], ['assets/exe_tsike.png', 'Angry Tsike'], ['assets/tsike-stinky-dog.png', 'Stinky Tsike'], ['assets/radio_tsike.png', 'Radio Tsike']]],
    ['Santa Tsikes', SANTA.map((u, i) => [u, 'Santa #' + (i + 1)])],
  ].map(([h, list]) => [h, list.map(([u, n]) => [u, n, fileName(u)])]);
}
function openAlbum() {
  markSeen('assets/radio_tsike.png');
  const seen = P.seen || {}, secs = albumSections();
  let got = 0, all = 0; const nodes = [];
  for (const [h, list] of secs) {
    const h4 = el('h4', '', T(h)); nodes.push(h4);
    let hg = 0;
    for (const [u, n] of list) {
      const ok = !!seen[u]; hg += ok ? 1 : 0;
      const c = el('div', 'acell' + (ok ? '' : ' unseen')); const im = el('img'); im.src = u; im.alt = ''; c.appendChild(im);
      c.appendChild(el('div', '', ok ? T(n) : '???')); nodes.push(c);
    }
    h4.textContent = `${T(h)} ${hg}/${list.length}`;
    if (h !== 'Santa Tsikes') { got += hg; all += list.length; }
  }
  $('album-count').textContent = `${got}/${all}`;
  $('album-grid').replaceChildren(...nodes);
  $('album').classList.add('open');
}
$('album-btn').onclick = openAlbum;
$('album-close').onclick = () => $('album').classList.remove('open');
$('album').onclick = (e) => { if (e.target === $('album')) $('album').classList.remove('open'); };

// ---- mini-game: catch the bones ---------------------------------------------------------------------
const G = { on: false, t: 0, score: 0, x: 200, items: [], raf: 0, last: 0, spawn: 0, face: null };
const GAME_SECONDS = 30;
function openGame() { $('game').classList.add('open'); $('g-info').textContent = (P.best ? T('Best') + ': ' + P.best : ''); gameDraw(); }
function closeGame() { gameStop(); $('game').classList.remove('open'); }
function gameStart() {
  gameStop();
  Object.assign(G, { on: true, t: GAME_SECONDS, score: 0, items: [], spawn: 0, last: performance.now() });
  if (!G.face) { G.face = new Image(); G.face.src = 'assets/tsike-face.png'; }
  $('g-start').disabled = true;
  G.raf = requestAnimationFrame(gameFrame);
}
function gameStop() { cancelAnimationFrame(G.raf); G.on = false; $('g-start').disabled = false; }
function gameFrame(now) {
  if (!G.on) return;
  const dt = Math.min(0.05, (now - G.last) / 1000); G.last = now;
  G.t -= dt;
  G.spawn -= dt;
  if (G.spawn <= 0) {
    const el_ = GAME_SECONDS - G.t, r = Math.random();
    G.items.push({ x: 20 + Math.random() * 360, y: -20, vy: 120 + el_ * 5 + Math.random() * 60, k: r < 0.15 ? 'meat' : r < 0.35 ? 'chilli' : 'bone' });
    G.spawn = Math.max(0.28, 0.7 - el_ * 0.012);
  }
  const py = 440;
  for (let i = G.items.length - 1; i >= 0; i--) {
    const it = G.items[i];
    it.y += it.vy * dt;
    if (it.y > py - 22 && it.y < py + 30 && Math.abs(it.x - G.x) < 34) {
      G.score = Math.max(0, G.score + (it.k === 'meat' ? 5 : it.k === 'chilli' ? -3 : 1));
      if (it.k === 'meat') bark();
      G.items.splice(i, 1);
    } else if (it.y > 520) G.items.splice(i, 1);
  }
  gameDraw();
  if (G.t <= 0) { gameEnd(); return; }
  G.raf = requestAnimationFrame(gameFrame);
}
function gameDraw() {
  const cv = $('g-cv'), c = cv.getContext('2d');
  c.clearRect(0, 0, 400, 480);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '28px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
  for (const it of G.items) c.fillText(it.k === 'meat' ? '🍖' : it.k === 'chilli' ? '🌶️' : '🦴', it.x, it.y);
  if (G.face && G.face.complete && G.face.naturalWidth) c.drawImage(G.face, G.x - 30, 412, 60, 60);
  else c.fillText('🐶', G.x, 440);
  c.fillStyle = '#fff'; c.font = 'bold 16px "Segoe UI",sans-serif'; c.textAlign = 'left';
  c.fillText(`${T('Score')}: ${G.score}`, 10, 18); c.textAlign = 'right';
  c.fillText(`${Math.max(0, Math.ceil(G.t))} s`, 390, 18);
}
function gameEnd() {
  G.on = false; $('g-start').disabled = false;
  const reward = Math.min(200, G.score);
  P.bones = Math.min(BONES_MAX, P.bones + reward);
  const rec = G.score > (P.best || 0);
  if (rec) P.best = G.score;
  saveLife(); petUI();
  if (G.score >= 30) unlock('game');
  $('g-info').textContent = `${T('Score')}: ${G.score} · 🦴 +${reward}` + (rec ? ' · ' + T('New record!') : '');
  if (rec && G.score > 0) pawRain(20);
}
$('g-cv').addEventListener('mousemove', (e) => { const r = $('g-cv').getBoundingClientRect(); G.x = Math.max(30, Math.min(370, ((e.clientX - r.left) / r.width) * 400)); });
document.addEventListener('keydown', (e) => {
  if (!$('game').classList.contains('open')) return;
  if (e.key === 'ArrowLeft' || e.code === 'KeyA') G.x = Math.max(30, G.x - 26);
  if (e.key === 'ArrowRight' || e.code === 'KeyD') G.x = Math.min(370, G.x + 26);
});
$('g-start').onclick = gameStart;
$('g-close').onclick = closeGame;
$('game-btn').onclick = openGame;
$('game').onclick = (e) => { if (e.target === $('game')) closeGame(); };

// ---- backup / restore ------------------------------------------------------------------------------
function localSnapshot() {
  const out = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^tsike-/.test(k)) out[k] = localStorage.getItem(k); } } catch { /* ignore */ }
  return out;
}
$('set-bk-export').onclick = async () => {
  flushLife();
  const res = await window.scanner.dataExport(localSnapshot());
  $('settings-msg').textContent = res && res.ok ? T('Backup saved') + ': ' + res.path + '  (' + T('the bot token is not included') + ')' : (res && res.canceled ? '' : T('Could not save the backup.'));
};
$('set-bk-import').onclick = async () => {
  if (!confirm(T('Restore a backup? Your current saved servers, tags, history and progress will be replaced. The bot token stays as it is. The app will restart.'))) return;
  const res = await window.scanner.dataImport();
  if (!res || !res.ok) { $('settings-msg').textContent = res && res.message ? res.message : ''; return; }
  try { for (const [k, v] of Object.entries(res.local || {})) localStorage.setItem(k, v); } catch { /* ignore */ }
  window.scanner.relaunch();
};

// ---- updates from GitHub ---------------------------------------------------------------------------
let updUrl = '', updBusy = false;
const mb = (n) => (n / 1048576).toFixed(1);
function showUpdate(m) {
  updUrl = m.url || '';
  updBusy = false;
  $('upd-text').textContent = `🆕 ${T('New version')} ${m.latest} (${T('you have')} ${m.current})`;
  $('upd-bar').classList.add('hidden');
  $('upd-go').classList.toggle('hidden', !m.canSelfUpdate);
  $('upd-go').disabled = false;
  $('upd-go').textContent = T('Update now');
  $('upd-open').classList.remove('hidden');
  $('upd').classList.remove('hidden');
}
$('upd-open').onclick = () => { if (updUrl) window.scanner.openExternal(updUrl); };
$('upd-go').onclick = async () => {
  if (updBusy) return;
  updBusy = true;
  $('upd-go').disabled = true; $('upd-open').classList.add('hidden'); $('upd-x').classList.add('hidden');
  $('upd-bar').classList.remove('hidden'); $('upd-bar').value = 0;
  $('upd-text').textContent = '⬇️ ' + T('Downloading update…');
  const d = await window.scanner.downloadUpdate();
  if (!d || !d.ok) {
    updBusy = false; $('upd-x').classList.remove('hidden'); $('upd-open').classList.remove('hidden');
    $('upd-bar').classList.add('hidden'); $('upd-go').disabled = false;
    $('upd-text').textContent = '⚠️ ' + (d && d.message ? d.message : T('Update failed'));
    return;
  }
  $('upd-text').textContent = '✅ ' + T('Restarting to install…');
  const r = await window.scanner.installUpdate();
  if (!r || !r.ok) {
    updBusy = false; $('upd-x').classList.remove('hidden'); $('upd-open').classList.remove('hidden'); $('upd-go').disabled = false;
    $('upd-text').textContent = '⚠️ ' + (r && r.message ? r.message : T('Update failed'));
  }
};
function updProgress(m) {
  if (!updBusy) return;
  const pct = m.total ? Math.min(100, Math.round((m.received / m.total) * 100)) : 0;
  $('upd-bar').value = pct;
  $('upd-text').textContent = `⬇️ ${T('Downloading update…')} ${m.total ? pct + '% (' + mb(m.received) + ' / ' + mb(m.total) + ' MB)' : mb(m.received) + ' MB'}`;
}
$('upd-x').onclick = () => $('upd').classList.add('hidden');
$('set-updnow').onclick = async () => {
  $('settings-msg').textContent = T('Checking…');
  const r = await window.scanner.checkUpdate();
  if (!r.ok) { $('settings-msg').textContent = r.message; return; }
  if (r.newer) { showUpdate(r); $('settings-msg').textContent = `${T('New version')} ${r.latest}`; }
  else $('settings-msg').textContent = T('You have the latest version') + ' (' + r.current + ')';
};

// ---- settings form glue (local-only options) -------------------------------------------------------
{
  const fill = fillSettingsForm;
  fillSettingsForm = function () {
    fill();
    try { $('set-nicks').value = localStorage.getItem('tsike-nicks') || ''; $('set-bday').value = localStorage.getItem('tsike-bday') || ''; } catch { /* ignore */ }
    $('set-quiet').checked = isQuiet();
  };
  const save = saveForm;
  saveForm = async function () {
    try {
      localStorage.setItem('tsike-nicks', $('set-nicks').value);
      const bd = $('set-bday').value.trim();
      localStorage.setItem('tsike-bday', /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(bd) ? bd : '');
    } catch { /* ignore */ }
    setQuiet($('set-quiet').checked);
    refreshSeason();
    return save();
  };
}

// ---- dev menu additions ----------------------------------------------------------------------------
{
  const orig = openDev;
  openDev = function () {
    const first = !$('dev-events').childNodes.length;
    orig();
    if (!first) return;
    devBtn($('dev-events'), 'Daily gift', () => { P.lastDaily = ''; closeDev(); openDaily(); });
    devBtn($('dev-events'), 'Bone shop', () => { closeDev(); openShop(); });
    devBtn($('dev-events'), 'Album', () => { closeDev(); openAlbum(); });
    devBtn($('dev-events'), 'Bone catch game', () => { closeDev(); openGame(); });
    devBtn($('dev-events'), 'Welcome screen', () => { closeDev(); openWelcome({ statsAvailable: true }); });
    devBtn($('dev-events'), 'Update banner', () => showUpdate({ latest: '9.9.9', current: '2.0.0', url: '' }));
    devBtn($('dev-cheats'), 'Make streak 6', () => { P.streak = 6; P.lastDaily = yesterdayKey(); saveLife(); });
  };
}

// ---- birthday + startup -----------------------------------------------------------------------------
function birthdayCheck() {
  let bd = ''; try { bd = localStorage.getItem('tsike-bday') || ''; } catch { /* ignore */ }
  const d = new Date(), today = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  if (bd && bd === today && P.bdayYear !== d.getFullYear()) {
    P.bdayYear = d.getFullYear(); P.bones = Math.min(BONES_MAX, P.bones + 100); saveLife();
    setTimeout(() => { toast('🎂 ' + T('Happy birthday, Tsike! +100 bones'), 2); pawRain(70); bark(); }, 2500);
  }
}
setQuiet(isQuiet());
applyShop();
refreshSeason();
birthdayCheck();
setTimeout(() => { if (!isClear() && dailyReady() && !document.querySelector('.dlg.open, #rate.open, #scream.show')) openDaily(); }, 3500);

// ---- per-day stats (found, best server, bones earned) ------------------------------------------------
const DAYS_KEEP = 30;
function dayRec(key = dateKey()) {
  P.days = P.days || {};
  if (!P.days[key]) {
    P.days[key] = { found: 0, bones: 0, best: null };
    const ks = Object.keys(P.days).sort();
    while (ks.length > DAYS_KEEP) delete P.days[ks.shift()];
  }
  return P.days[key];
}
function dayStat(m) {
  const d = dayRec();
  d.found++;
  const sc = typeof scoreOf === 'function' ? scoreOf(m) : 0;
  const entry = { ip: m.ip, port: m.port, motd: String(m.motd || '').replace(/§./g, '').slice(0, 80), version: String(m.version || '').slice(0, 40), online: +m.online || 0, max: +m.max || 0, score: sc };
  d.top = (d.top || []).filter((x) => !(x.ip === m.ip && x.port === m.port));
  d.top.push(entry); d.top.sort((a, b) => b.score - a.score); d.top = d.top.slice(0, 5);
  if (!d.best || sc > d.best.score) d.best = { ip: m.ip, port: m.port, motd: String(m.motd || '').replace(/§./g, '').slice(0, 80), version: String(m.version || '').slice(0, 40), online: +m.online || 0, max: +m.max || 0, score: sc };
}
// bones come from many places (finds, daily gift, wheel, birthday...): count every increase seen at a save
let lastBonesSeen = P.bones;
{
  const save = saveLife;
  saveLife = function () {
    const dlt = P.bones - lastBonesSeen;
    lastBonesSeen = P.bones;
    if (dlt > 0) dayRec().bones += dlt;
    return save();
  };
}

// ---- scanner features (each one can be switched off in Settings; the defaults are the useful ones) -------
const FEAT_KEYS = ['neighborPorts', 'blockStats', 'deadMemory', 'regions', 'rejected', 'topFive'];
const FEAT_RECO = { neighborPorts: true, ports: '25566,25567,25568,25569,25570,25575', blockStats: true, deadMemory: true, deadDays: 7,
  regions: true, regionList: 'eu,na,asia', rejected: true, topFive: true };
let FEAT = (() => {
  try { const s = JSON.parse(localStorage.getItem('tsike-feat')); if (s && typeof s === 'object') return { ...FEAT_RECO, ...s }; } catch { /* first run */ }
  return { ...FEAT_RECO };
})();
function saveFeat() { try { localStorage.setItem('tsike-feat', JSON.stringify(FEAT)); } catch { /* ignore */ } }
function featToForm(f) {
  for (const k of FEAT_KEYS) $('ft-' + k).checked = !!f[k];
  $('ft-ports').value = f.ports; $('ft-deadDays').value = f.deadDays; $('ft-regionList').value = f.regionList;
}
function featFromForm() {
  const f = { ...FEAT };
  for (const k of FEAT_KEYS) f[k] = $('ft-' + k).checked;
  f.ports = $('ft-ports').value.replace(/[^0-9,\s]/g, '').trim() || FEAT_RECO.ports;
  f.deadDays = Math.min(90, Math.max(1, parseInt($('ft-deadDays').value, 10) || 7));
  f.regionList = $('ft-regionList').value.toLowerCase().replace(/[^a-z,\s]/g, '').trim() || FEAT_RECO.regionList;
  return f;
}
$('ft-reco').onclick = () => featToForm(FEAT_RECO);
$('ft-off').onclick = () => featToForm({ ...FEAT_RECO, ...Object.fromEntries(FEAT_KEYS.map((k) => [k, false])) });
$('ft-clear').onclick = async () => { await window.scanner.clearHuntMemory(); $('settings-msg').textContent = T('Block memory cleared.'); };
{
  const fill = fillSettingsForm;
  fillSettingsForm = function () { fill(); featToForm(FEAT); };
  const save = saveForm;
  saveForm = async function () { FEAT = featFromForm(); saveFeat(); updateRejVisibility(); return save(); };
  const sj = startJob;
  startJob = function (cfg) { return sj({ ...cfg, features: { ...FEAT } }); };
}
function updateRejVisibility() {
  $('rej-wrap').classList.toggle('hidden', !(FEAT.rejected && $('ver').value.trim()));
}
$('ver').addEventListener('input', updateRejVisibility);
updateRejVisibility();
function featProgress(m) {
  if (typeof m.rejected === 'number') { $('s-rej').textContent = m.rejected.toLocaleString(); updateRejVisibility(); }
  const hi = $('hunt-info');
  if (!m.hunt) return;
  const h = m.hunt;
  hi.classList.remove('hidden');
  let t = h.phase === 'subnet' ? `🎯 ${T('Round')} ${h.round}: ${T('scanning')} ${h.net}`
    : h.phase === 'random' ? `🎲 ${T('Round')} ${h.round}: ${T('looking for a random server…')}` : '';
  if (h.region && FEAT.regions) t += ` · 🌍 ${String(h.region).toUpperCase()}`;
  if (FEAT.blockStats) {
    t += ` — ${T('blocks done')}: ${h.done || 0}, ${T('with 2+ servers')}: ${h.rich || 0}`;
    if (h.top && h.top.length) t += ` · ${T('densest')}: ` + h.top.map(([n, c]) => `${n} (${c})`).join(', ');
  }
  if (FEAT.deadMemory && h.skipped) t += ` · ${T('skipped')}: ${h.skipped}`;
  hi.textContent = t;
}

// ---- daily recap card --------------------------------------------------------------------------------
let recapKey = dateKey(), recapImg = null;
const maskIp = (ip) => String(ip || '').replace(/^(\d+\.\d+\.\d+)\.\d+$/, '$1.x');
function recapData(key) {
  const d = (P.days && P.days[key]) || { found: 0, bones: 0, best: null };
  return { key, ...d };
}
function recapText(r) {
  const lines = [`🐶 Tsike! — ${r.key}`, `🔎 ${T('Servers found')}: ${r.found}`, `🦴 ${T('Bones earned')}: ${r.bones}`];
  if (FEAT.topFive && r.top && r.top.length) lines.push(`🏅 ${T('Top servers of the day')}:`, ...r.top.map((s, i) => `${i + 1}. ${maskIp(s.ip)}:${s.port} (${s.online}/${s.max}, ${s.version}, ${T('score')} ${s.score})`));
  lines.push(r.best ? `🏆 ${T('Best server')}: ${maskIp(r.best.ip)}:${r.best.port} (${r.best.online}/${r.best.max}, ${r.best.version}, ${T('score')} ${r.best.score})` : `🏆 ${T('Best server')}: —`);
  return lines.join('\n');
}
function drawRecap(withImg) {
  const cv = $('recap-cv'), r = recapData(recapKey);
  const top = FEAT.topFive && Array.isArray(r.top) ? r.top : [];
  cv.width = 640; cv.height = top.length ? 360 + 36 + top.length * 26 + 12 : 360; // resetting the bitmap also clears a "tainted" flag
  const c = cv.getContext('2d'), W = cv.width, H = cv.height;
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#dfe8ff'); g.addColorStop(1, '#f1ddff');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffffff99'; c.beginPath(); c.arc(W - 70, 60, 150, 0, 7); c.fill();
  c.fillStyle = '#2a3f7a'; c.textAlign = 'left';
  c.font = 'bold 34px system-ui, sans-serif'; c.fillText('Tsike! ' + T('Day recap'), 36, 62);
  c.font = '18px system-ui, sans-serif'; c.fillStyle = '#5a6a99'; c.fillText(r.key, 36, 90);
  const stat = (x, icon, val, label) => {
    c.fillStyle = '#ffffffcc'; c.beginPath(); c.roundRect(x, 118, 170, 96, 16); c.fill();
    c.fillStyle = '#2a3f7a'; c.font = 'bold 36px system-ui, sans-serif'; c.fillText(icon + ' ' + val, x + 14, 166);
    c.font = '15px system-ui, sans-serif'; c.fillStyle = '#5a6a99'; c.fillText(label, x + 16, 196);
  };
  stat(36, '🔎', r.found.toLocaleString(), T('Servers found'));
  stat(226, '🦴', r.bones.toLocaleString(), T('Bones earned'));
  c.fillStyle = '#ffffffcc'; c.beginPath(); c.roundRect(36, 236, 360, 88, 16); c.fill();
  c.fillStyle = '#5a6a99'; c.font = '15px system-ui, sans-serif'; c.fillText('🏆 ' + T('Best server'), 52, 262);
  c.fillStyle = '#2a3f7a';
  if (r.best) {
    c.font = 'bold 20px system-ui, sans-serif'; c.fillText(`${maskIp(r.best.ip)}:${r.best.port}`, 52, 288);
    c.font = '15px system-ui, sans-serif';
    const sub = `${r.best.online}/${r.best.max} · ${r.best.version || '?'} · ${T('score')} ${r.best.score}`;
    c.fillText(sub.length > 44 ? sub.slice(0, 43) + '…' : sub, 52, 311);
  } else { c.font = '18px system-ui, sans-serif'; c.fillText(T('Nothing found yet'), 52, 292); }
  if (top.length) {
    c.fillStyle = '#ffffffcc'; c.beginPath(); c.roundRect(36, 340, W - 72, 36 + top.length * 26 + 4, 16); c.fill();
    c.fillStyle = '#5a6a99'; c.font = '15px system-ui, sans-serif'; c.fillText('🏅 ' + T('Top servers of the day'), 52, 364);
    c.fillStyle = '#2a3f7a'; c.font = '15px system-ui, sans-serif';
    top.forEach((s, i) => {
      const line = `${i + 1}. ${maskIp(s.ip)}:${s.port}  ${s.online}/${s.max} · ${s.version || '?'} · ${T('score')} ${s.score}`;
      c.fillText(line.length > 70 ? line.slice(0, 69) + '…' : line, 52, 392 + i * 26);
    });
  }
  if (withImg && recapImg && recapImg.complete && recapImg.naturalWidth) c.drawImage(recapImg, 440, 90, 150, 259);
  else { c.font = '110px serif'; c.textAlign = 'center'; c.fillText('🐶', 520, 260); c.textAlign = 'left'; }
}
function openRecap(key) {
  recapKey = key || dateKey();
  $('recap-today').classList.toggle('on', recapKey === dateKey());
  $('recap-yday').classList.toggle('on', recapKey === yesterdayKey());
  if (!recapImg) { recapImg = new Image(); recapImg.onload = () => { if ($('recap').classList.contains('open')) drawRecap(true); }; recapImg.src = 'assets/tsike-stand.png'; }
  drawRecap(true);
  $('recap').classList.add('open');
}
$('recap-btn').onclick = () => openRecap();
$('recap-today').onclick = () => openRecap(dateKey());
$('recap-yday').onclick = () => openRecap(yesterdayKey());
$('recap-close').onclick = () => $('recap').classList.remove('open');
// the picture may be refused (canvas "tainted" by a local file): then export the card without the photo
function recapBlob() {
  return new Promise((res) => {
    const go = () => { try { $('recap-cv').toBlob((b) => res(b), 'image/png'); } catch { res(null); } };
    try { $('recap-cv').toDataURL(); go(); } catch { drawRecap(false); go(); }
  });
}
$('recap-dl').onclick = async () => {
  const b = await recapBlob(); drawRecap(true);
  if (!b) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `tsike-recap-${recapKey}.png`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
$('recap-copy').onclick = async () => {
  const txt = recapText(recapData(recapKey));
  try { await navigator.clipboard.writeText(txt); $('recap-copy').textContent = T('Copied!'); } catch { $('recap-copy').textContent = '⚠️'; }
  setTimeout(() => { $('recap-copy').textContent = T('Copy text'); }, 1500);
};
DLGS.push('recap');

// ---- screen companion: a little Tsike walks along the bottom edge, sleeps when idle, barks at notices -------
const buddyPref = () => { try { return localStorage.getItem('tsike-buddy') !== '0'; } catch { return true; } };
const buddyOn = () => buddyPref() && !isClear();   // Clear mode hides the companion whatever its own switch says
const BUDDY_IDLE_MS = 90000, BUDDY_MIN_X = 140;
const buddy = { x: BUDDY_MIN_X + 60, dir: 1, pause: 0, lastAct: Date.now(), sleeping: false, lastBark: 0, el: null };
function buddyBuild() {
  const b = el('div', 'buddy'); b.innerHTML = '<img src="assets/tsike-stand.png" alt="" draggable="false"><span class="zzz">💤</span>';
  document.body.appendChild(b); buddy.el = b; buddyPlace();
}
function buddyPlace() { buddy.el.style.left = Math.round(buddy.x) + 'px'; buddy.el.classList.toggle('flip', buddy.dir < 0); }
function buddyWake() { buddy.lastAct = Date.now(); if (buddy.sleeping) { buddy.sleeping = false; buddy.el.classList.remove('sleep'); } }
function buddyBark(force) {
  if (!buddy.el || !buddyOn()) return;
  const now = Date.now();
  if (!force && now - buddy.lastBark < 4000) return;
  buddy.lastBark = now; buddyWake(); buddy.pause = 14;
  buddy.el.classList.remove('bark'); void buddy.el.offsetWidth; buddy.el.classList.add('bark');
  setTimeout(() => buddy.el && buddy.el.classList.remove('bark'), 800);
  bark(); // silent in quiet mode
}
function buddyTick() {
  if (!buddy.el) return;
  if (!buddy.sleeping && Date.now() - buddy.lastAct > BUDDY_IDLE_MS) { buddy.sleeping = true; buddy.el.classList.add('sleep'); }
  if (buddy.sleeping || isQuiet() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (buddy.pause > 0) { buddy.pause--; return; }
  const max = window.innerWidth - 52 - 8;
  buddy.x += buddy.dir * 2;
  if (buddy.x >= max) { buddy.x = max; buddy.dir = -1; } else if (buddy.x <= BUDDY_MIN_X) { buddy.x = BUDDY_MIN_X; buddy.dir = 1; }
  if (Math.random() < 0.004) buddy.dir *= -1;
  if (Math.random() < 0.006) buddy.pause = 20 + Math.floor(Math.random() * 40);
  buddyPlace();
}
function buddySetOn(on) {
  try { localStorage.setItem('tsike-buddy', on ? '1' : '0'); } catch { /* ignore */ }
  document.body.classList.toggle('no-buddy', !buddyOn());
  if (buddyOn()) buddyWake();
}
{
  buddyBuild(); buddySetOn(buddyPref());
  setInterval(buddyTick, 60);
  for (const ev of ['mousemove', 'keydown', 'mousedown', 'wheel']) document.addEventListener(ev, buddyWake, { passive: true });
  // clicking on empty space where the dog stands makes it bark
  document.addEventListener('click', (e) => {
    if (!buddyOn() || e.target.closest('button, input, select, a, label, .dlg')) return;
    const r = buddy.el.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top) buddyBark(true);
  });
  // notices: the one-line info bar, toasts and the update banner
  const n0 = note; note = function (text, ms) { buddyBark(); return n0(text, ms); };
  const t0 = toast; toast = function (text, pose) { buddyBark(); return t0(text, pose); };
  const su = showUpdate; showUpdate = function (m) { buddyBark(true); return su(m); };
}
{
  const fill = fillSettingsForm;
  fillSettingsForm = function () { fill(); $('set-buddy').checked = buddyPref(); $('set-clear').checked = isClear(); };
  const save = saveForm;
  saveForm = async function () { buddySetOn($('set-buddy').checked); setClear($('set-clear').checked); return save(); };
}

// ---- Clear mode ----------------------------------------------------------------------------------------
function setClear(on) {
  try { localStorage.setItem('tsike-clear', on ? '1' : '0'); } catch { /* ignore */ }
  document.body.classList.toggle('clear', on);
  document.body.classList.toggle('no-buddy', !buddyOn());
  refreshSeason();   // snow follows it
  if (buddyOn() && buddy.el) buddyWake();
  $('set-clear').checked = on;
}
document.body.classList.toggle('clear', isClear());
document.body.classList.toggle('no-buddy', !buddyOn());
refreshSeason();

// ---- first-run welcome: rules + optional anonymous statistics -----------------------------------------------------
let welcomeStats = false;
function openWelcome(s) {
  welcomeStats = !!(s && s.statsAvailable);
  $('wl-lang').value = window.I18N.lang;
  $('wl-stats').classList.toggle('hidden', !welcomeStats);
  $('wl-yes').classList.toggle('hidden', !welcomeStats);
  $('wl-no').textContent = T(welcomeStats ? 'Agree, no statistics' : 'I agree');
  $('welcome').classList.add('open');
}
$('wl-lang').onchange = () => window.I18N.set($('wl-lang').value);   // reloads in that language; the welcome comes back
async function acceptWelcome(stats) {
  const r = await window.scanner.acceptTerms({ stats, lang: window.I18N.lang });
  $('welcome').classList.remove('open');
  if (r && r.settings) settings = r.settings;
}
$('wl-no').onclick = () => acceptWelcome(false);
$('wl-yes').onclick = () => acceptWelcome(true);
window.scanner.getSettings().then((s) => {
  s = s || {};
  $('set-stats-wrap').classList.toggle('hidden', !s.statsAvailable);
  if (!s.termsAccepted) openWelcome(s);
  window.__statsOn = !!s.statsConsent;
});
{
  const fill = fillSettingsForm;
  fillSettingsForm = function () { fill(); $('set-stats').checked = !!(settings && settings.statsConsent); $('set-stats-wrap').classList.toggle('hidden', !(settings && settings.statsAvailable)); };
  const save = saveForm;
  saveForm = async function () {
    const r = await save();
    if (settings && settings.statsAvailable) { const x = await window.scanner.setSettings({ statsConsent: $('set-stats').checked }); if (x && x.settings) settings = x.settings; }
    return r;
  };
}

window.__tsike2 = { openDaily, openShop, openAlbum, openGame, gameStart, G, SHOP, setQuiet, toCsv, extraFilter, watchNicksIn, dailyPlan, showUpdate, updProgress, albumSections, openRecap, openWelcome, setClear, dayStat, dayRec, buddy, buddyBark, buddyTick, recapText };
