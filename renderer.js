const $ = (id) => document.getElementById(id);
// Clear mode (ON by default): nothing decorative gets in the way - no secret Tsikes, falling paws, pop-up dog, pranks,
// decorative sounds, snow or companion. Turn it off in Settings for the full show.
const isClear = () => { try { return localStorage.getItem('tsike-clear') !== '0'; } catch { return true; } };
const isQuiet = () => { try { return localStorage.getItem('tsike-quiet') === '1'; } catch { return false; } };
{ // Quiet mode: every sound created from now on starts muted
  const NativeAudio = window.Audio;
  const Wrapped = function (src) { const a = new NativeAudio(src); if (isQuiet()) a.muted = true; return a; };
  Wrapped.prototype = NativeAudio.prototype;
  window.Audio = Wrapped;
}

let settings = {};      // loaded from disk at startup (the bot token is never sent here)
let results = [];       // live/imported results; restored from the saved session at startup
let resultIdx = new Map(); // "ip:port" -> index in results
let bookmarks = [];     // ⭐ saved servers (persisted by the main process); may be tracked
let meta = {};          // ip:port -> {tags, note, group} (persisted by the main process)
let queue = [];         // queued scans, each with its own settings
let queueRunning = false;
let running = false;
let tagFilter = '';
const collapsed = new Set();
let blocked = [];       // ❌ permanently blocked servers (persisted by the main process)
let discordSaved = [];  // servers someone marked ⭐ in the Discord channel (persisted)
let copied = new Set(); // addresses whose IP was copied in the app -> shown with a ✓
let visibleRows = [];   // currently filtered+sorted results, kept for "export shown"
let sortKey = 'online';
let sortDir = -1;
let dogArmed = false;   // the dog pops up for the first server of a scan only

const faviconRe = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const keyOf = (r) => `${r.ip}:${r.port}`;
const isSaved = (r) => bookmarks.some((b) => keyOf(b) === keyOf(r));
const isTracked = (r) => bookmarks.some((b) => keyOf(b) === keyOf(r) && b.tracked);

function setRunning(on) {
  const was = running;
  running = on;
  $('start').disabled = on;
  $('stop').disabled = !on;
  if (on) { $('resume').classList.add('hidden'); P.lastScan = Date.now(); saveLife(); moodCheck(); }
  if (was && !on) onScanEnd();
  const p = $('pill-status');
  p.textContent = on ? 'Scanning' : 'Idle';
  p.classList.toggle('busy', on);
  quipOn(on);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function note(text, ms = 8000) {
  $('import-info').textContent = text;
  if (ms) setTimeout(() => { if ($('import-info').textContent === text) $('import-info').textContent = ''; }, ms);
}

// ---- results list helpers -------------------------------------------------
function rebuildIdx() {
  resultIdx = new Map(results.map((r, i) => [keyOf(r), i]));
}
function addResults(list) {
  let added = 0;
  for (const s of list) {
    if (resultIdx.has(keyOf(s))) continue;
    resultIdx.set(keyOf(s), results.length);
    results.push(s);
    added++;
  }
  if (added) markDirty();
  return added;
}

// ---- session autosave -----------------------------------------------------
let dirty = false;
let saveTimer = null;
const sessionData = () => ({ results, copied: [...copied] });
function markDirty() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    if (!dirty) return;
    dirty = false;
    await window.scanner.sessionSave(sessionData());
  }, 3000);
}
window.addEventListener('beforeunload', () => { if (dirty) window.scanner.sessionSaveSync(sessionData()); });


// ---- Tsike's pictures, moods and little jokes ------------------------------
const REGULAR = ['tsike.png', 'tsike-peace.png', 'tsike-wave.png', 'tsike-stand.png', 'tsike-lying.png'].map((f) => 'assets/' + f);
// Santa season: the same five poses, drawn wearing a Santa hat (no hat overlay needed)
const SANTA = ['santa_head.png', 'santa_peace.png', 'santa_wave.png', 'santa_stand.png', 'santa_lying.png'].map((f) => 'assets/' + f);
let POSES = REGULAR;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const FOUND = ['Tsike! Found a server!', 'Woof! A server!', 'Sniffed one out!', 'Good boy found it!', 'Ooh, a server!'];
const CHAT = ['Woof!', 'Pet me again!', 'I smell open ports…', 'Is it treat time?', 'Haircut check: perfect.', 'Nobody is whitelisted from my nose!', 'Scan more, nap later.', 'Bork bork!', 'My bangs are my antenna.'];
const QUIPS = ['Tsike sniffs the ports…', 'Chasing packets…', 'Wagging tail at 1000 connections…', 'Digging for servers…', 'Following the scent of MOTDs…', 'Fetching… still fetching…'];
const EMPTY = {
  rows: ['No servers yet. Press Start!', 0],
  'saved-rows': ['No favorites yet. Tap the ♡', 2],
  'discord-rows': ['Nothing starred yet. Hit ⭐ on a good one', 3],
  'blocked-rows': ['Nothing blocked. Clean list!', 4],
};

let barkMul = 1, barkType = 'sawtooth';   // the bone shop can change the voice
function yip(ctx, t0 = ctx.currentTime) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = barkType;
  o.frequency.setValueAtTime(800 * barkMul, t0);
  o.frequency.exponentialRampToValueAtTime(1600 * barkMul, t0 + 0.07);
  o.frequency.exponentialRampToValueAtTime(700 * barkMul, t0 + 0.18);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + 0.22);
}
function bark() {
  if (isQuiet() || isClear()) return;
  try {
    audioCtx = audioCtx || new AudioContext();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    yip(audioCtx);
  } catch { /* no audio */ }
}

function pawRain(n = 28) {
  if (isQuiet() || isClear() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < n; i++) {
    const p = el('div', 'paw', '🐾');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.animationDuration = 2.4 + Math.random() * 2.2 + 's';
    p.style.animationDelay = Math.random() * 0.9 + 's';
    p.style.fontSize = 18 + Math.random() * 22 + 'px';
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 6000);
  }
}

let toastTimer = null, toastPose = 2, dogPose = 0;
function toast(text, pose = 2) {
  $('toast-text').textContent = text;
  $('toast-img').src = POSES[pose];
  toastPose = pose;
  dress($('toast-pet'), pose);
  const t = $('toast');
  t.classList.remove('show');
  void t.offsetWidth;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

// theme (dark by default, remembered per computer)
function setTheme(dark) {
  document.body.classList.toggle('dark', dark);
  $('theme-btn').textContent = dark ? '🌙' : '☀️';
  try { localStorage.setItem('tsike-theme', dark ? 'dark' : 'light'); } catch { /* storage unavailable */ }
}
try { if (localStorage.getItem('tsike-theme') === 'light') setTheme(false); } catch { /* ignore */ }
$('theme-btn').onclick = () => setTheme(!document.body.classList.contains('dark'));

// pet the dog in the corner: bark + bounce, ten pets make it rain paws
let pets = 0;
$('avatar').onclick = () => {
  const a = $('avatar');
  a.classList.remove('bark'); void a.offsetWidth; a.classList.add('bark');
  bark();
  if (++pets % 10 === 0) { pawRain(40); toast('Best human ever!', 2); }
};

// the big dog on the right: click for another pose and a remark
let poseIdx = 0, sayTimer = null;
function mascotSay(text) {
  const say = $('say');
  say.textContent = text;
  say.classList.add('show');
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => say.classList.remove('show'), 2600);
}
$('mascot-img').onclick = () => {
  const pet = $('mascot-pet');
  const swap = () => { pet.classList.remove('swap'); void pet.offsetWidth; pet.classList.add('swap'); };
  if (pet.dataset.secret === 'golda') { // the golden Tsike hands out a pizza
    setPet('mascot-pet', 'mascot-img', 'pizza'); foundSecret('pizza'); swap(); mascotSay(T('Pizza time!')); bark();
    return;
  }
  const sec = rollSecret();
  if (sec) { setPet('mascot-pet', 'mascot-img', sec); foundSecret(sec); mascotSay(T('Secret Tsike!')); }
  else { poseIdx = (poseIdx + 1) % POSES.length; setPet('mascot-pet', 'mascot-img', poseIdx); mascotSay(pick(CHAT)); }
  swap();
  bark();
};

function markSeen(u) { if (!u) return; P.seen = P.seen || {}; if (!P.seen[u]) { P.seen[u] = 1; saveLife(); } }
// ---- Tsike's life: counters, hunger, mood, achievements (kept in localStorage) ----
const PITY_UNIQUE = 1500;          // picks without the Crown Tsike before it is guaranteed
const STINKY_CHANCE = 0.01;        // per deleted server
const BONES_MAX = 99999;
const FEED_POINTS = 5;             // fullness per bone (0..100)
const FULL_PER_MIN = 100 / (12 * 60); // a full Tsike is hungry again after ~9 hours
const LONELY_MS = 3 * 24 * 3600 * 1000; // sad after 3 days without a scan
const MOOD_FILES = { sad: 'sad_tsike', happy: 'happy_tsike' };
let P = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem('tsike-life') || '{}') || {}; } catch { s = {}; }
  const now = Date.now();
  return { found: 0, bones: 0, full: 80, t: now, lastScan: now, pity: 0, heard: [], ach: {}, deleted: 0, fed: 0, ...s };
})();
let lifeTimer = null;
function flushLife() { clearTimeout(lifeTimer); try { localStorage.setItem('tsike-life', JSON.stringify(P)); } catch { /* storage unavailable */ } }
function saveLife() { clearTimeout(lifeTimer); lifeTimer = setTimeout(flushLife, 800); } // many finds per second -> one write
window.addEventListener('beforeunload', flushLife);
const fullNow = () => Math.max(0, Math.min(100, P.full - ((Date.now() - P.t) / 60000) * FULL_PER_MIN));
function moodState() {
  if (fullNow() < 25) return 'hungry';
  if (Date.now() - P.lastScan > LONELY_MS) return 'lonely';
  return 'ok';
}
let lastFindAt = 0, lastCheer = 0, cheerTimer = null, lastMood = 'ok', petUITimer = null;
function petUI() {
  const f = Math.round(fullNow()), m = moodState();
  $('bone-count').textContent = '🦴 ' + P.bones.toLocaleString();
  $('hfill').style.width = f + '%';
  $('hbar').classList.toggle('low', f < 25);
  $('hbar').title = T('Fullness') + ': ' + f + '%';
  const happy = Date.now() - lastFindAt < 60000;
  $('mood-emoji').textContent = m === 'hungry' ? '😿' : m === 'lonely' ? '🥺' : happy ? '😻' : '😺';
  $('mood-emoji').title = T(m === 'hungry' ? 'Hungry! Feed me a bone' : m === 'lonely' ? 'Lonely: it has been a while since the last scan' : happy ? 'Happy: servers are being found!' : 'Content');
  $('feed-btn').disabled = P.bones < 1 || f >= 100;
  $('pity-count').textContent = `${P.pity || 0}/${PITY_UNIQUE}`;
  wheelUI();
}
// the UI is redrawn at most once per ~0.7 s, however many servers a scan finds per second
function schedulePetUI() { if (!petUITimer) petUITimer = setTimeout(() => { petUITimer = null; petUI(); }, 700); }
function restoreMascot() {
  const pet = $('mascot-pet'), cur = pet.dataset.secret;
  if (cur && SECRET_FILES[cur]) return; // a secret Tsike stays on screen
  if (moodState() !== 'ok') setPet('mascot-pet', 'mascot-img', 'sad');
  else setPet('mascot-pet', 'mascot-img', poseIdx);
}
function moodCheck(first) {
  const m = moodState();
  if (m === lastMood && !first) return;
  lastMood = m;
  restoreMascot();
  petUI();
  if (m === 'hungry') mascotSay(T(P.bones > 0 ? "I'm hungry... feed me a bone!" : 'I am hungry... find some servers, I want bones!'));
  else if (m === 'lonely') mascotSay(T('You have not scanned for ages... I miss you'));
  else if (!first) mascotSay(T('Yay! Thank you!'));
}
// a scan found a NEW server: +1 bone, and Tsike cheers (at most every 25 s)
function onFound() {
  const now = Date.now();
  lastFindAt = now; P.found++; P.lastScan = now;
  P.bones = Math.min(BONES_MAX, P.bones + 1);
  saveLife(); schedulePetUI(); checkAch();
  if (P.found % 100 === 0) toast('🎡 ' + T('+1 spin of the Wheel of Fortune!'), 2);
  if (lastMood !== 'ok') moodCheck();
  if (now - lastCheer > 25000) {
    lastCheer = now;
    const cur = $('mascot-pet').dataset.secret;
    if (!(cur && SECRET_FILES[cur])) {
      setPet('mascot-pet', 'mascot-img', 'happy');
      mascotSay(pick(['Yay, a server!', 'Woof! Found one!', 'Good scan!']));
      clearTimeout(cheerTimer); cheerTimer = setTimeout(restoreMascot, 4000);
    }
  }
}
// one click feeds Tsike until full (or until the bones run out)
function feed() {
  const f = fullNow();
  if (P.bones < 1 || f >= 100) return;
  const use = Math.min(Math.ceil((100 - f) / FEED_POINTS), P.bones);
  P.full = Math.min(100, f + use * FEED_POINTS); P.t = Date.now();
  P.bones -= use; P.fed = (P.fed || 0) + use;
  saveLife();
  setPet('mascot-pet', 'mascot-img', 'happy');
  mascotSay(pick(['Nom nom nom!', 'Yummy bones!', 'Thank you, human!']));
  clearTimeout(cheerTimer); cheerTimer = setTimeout(restoreMascot, 3500);
  bark(); pawRain(12);
  lastMood = moodState();
  petUI(); unlock('feed');
}
$('feed-btn').onclick = feed;

// ---- achievements ----------------------------------------------------------
const RADIO_N = 9;
const ACH = [
  { id: 'found100', icon: '🔎', name: 'Hunter', desc: 'Find 100 servers', prog: () => [P.found, 100] },
  { id: 'found1000', icon: '🎯', name: 'Thousand club', desc: 'Find 1,000 servers', prog: () => [P.found, 1000] },
  { id: 'found10000', icon: '👑', name: 'Scanner legend', desc: 'Find 10,000 servers', prog: () => [P.found, 10000] },
  { id: 'radio', icon: '📻', name: 'Music lover', desc: 'Listen to the whole radio', prog: () => [P.heard.length, RADIO_N] },
  { id: 'secrets', icon: '🗝️', name: 'Collector', desc: 'Find all secret Tsikes', prog: () => [secretsFound().length, Object.keys(SECRET_FILES).length] },
  { id: 'star', icon: '⭐', name: 'First star', desc: 'Mark a server with ⭐' },
  { id: 'block', icon: '🧹', name: 'Janitor', desc: 'Block a server with ❌' },
  { id: 'bulk', icon: '🗑️', name: 'Big clean-up', desc: 'Delete 10+ servers at once' },
  { id: 'feed', icon: '🦴', name: 'Well fed', desc: 'Feed Tsike' },
  { id: 'stinky', icon: '💨', name: 'What a smell!', desc: 'Meet the stinky Tsike' },
  { id: 'wheel', icon: '🎡', name: 'Lucky spin', desc: 'Spin the Wheel of Fortune' },
  { id: 'jackpot', icon: '💎', name: 'Jackpot!', desc: 'Hit the jackpot on the wheel' },
  { id: 'shop', icon: '🛍', name: 'Shopper', desc: 'Buy something in the bone shop' },
  { id: 'streak7', icon: '📅', name: 'Regular', desc: 'Claim the daily gift 7 days in a row' },
  { id: 'game', icon: '🎮', name: 'Bone catcher', desc: 'Score 30 in the bone game' },
  { id: 'rate5', icon: '💖', name: "Tsike's friend", desc: 'Give the app 5 stars' },
];
const PLAT = { id: 'platinum', icon: '🏆', name: 'Platinum Tsike', desc: 'Unlock every achievement' };
const achQueue = []; let achBusy = false;
function achPump() {
  if (achBusy || !achQueue.length) return;
  achBusy = true;
  const a = achQueue.shift();
  toast('🏆 ' + T('Achievement unlocked') + ': ' + T(a.name), 2);
  setTimeout(() => { achBusy = false; achPump(); }, 2900);
}
function applyPlatinum() { document.body.classList.toggle('platinum', !!P.ach.platinum); }
function unlock(id) {
  if (P.ach[id]) return;
  P.ach[id] = Date.now();
  saveLife();
  achQueue.push(ACH.find((a) => a.id === id) || PLAT);
  achPump();
  if (id !== 'platinum' && ACH.every((a) => P.ach[a.id])) unlock('platinum');
  if (id === 'platinum') { applyPlatinum(); pawRain(90); }
  if ($('ach').classList.contains('open')) renderAch();
}
function checkAch() {
  for (const a of ACH) {
    if (!a.prog || P.ach[a.id]) continue;
    const [v, goal] = a.prog();
    if (v >= goal) unlock(a.id);
  }
}
function heardTrack(i) {
  if (P.heard.includes(i)) return;
  P.heard.push(i); saveLife(); checkAch();
}
function renderAch() {
  const done = ACH.filter((a) => P.ach[a.id]).length;
  $('ach-count').textContent = `${done}/${ACH.length}`;
  const row = (a, plat) => {
    const got = P.ach[a.id], r = el('div', 'achrow' + (got ? ' done' : '') + (plat ? ' plat' : ''));
    r.appendChild(el('div', 'ai', a.icon));
    const t = el('div', 'at');
    t.appendChild(el('div', 'an', T(a.name)));
    t.appendChild(el('div', 'ad', T(a.desc)));
    let pr = null;
    if (plat) pr = [done, ACH.length]; else if (a.prog) pr = a.prog();
    if (pr && !(got && !plat)) {
      const bar = el('div', 'ap'), i = el('i');
      i.style.width = Math.min(100, (100 * pr[0]) / pr[1]) + '%';
      bar.appendChild(i); t.appendChild(bar);
      t.appendChild(el('div', 'ad', `${Math.min(pr[0], pr[1]).toLocaleString()} / ${pr[1].toLocaleString()}`));
    }
    r.appendChild(t);
    if (got) r.appendChild(el('div', 'adt', new Date(got).toLocaleDateString()));
    return r;
  };
  $('ach-list').replaceChildren(row(PLAT, true), ...ACH.map((a) => row(a, false)));
}
$('ach-btn').onclick = () => { renderAch(); $('ach').classList.add('open'); };
$('ach-close').onclick = () => $('ach').classList.remove('open');
$('ach').onclick = (e) => { if (e.target === $('ach')) $('ach').classList.remove('open'); };

// ---- the stinky Tsike: 1 % whenever a server is deleted ----------------------
let stinkyAudio = null, stinkyAt = 0, stinkyTimer = null;
function showStinky(force) {
  const now = Date.now();
  if (!force && now - stinkyAt < 8000) return; // a mass delete must not spam it
  stinkyAt = now;
  markSeen('assets/tsike-stinky-dog.png');
  const box = $('stinky');
  box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
  try {
    stinkyAudio = stinkyAudio || new Audio('assets/audio/stinky.mp3');
    stinkyAudio.currentTime = 0; stinkyAudio.volume = 1;
    stinkyAudio.play().catch(() => {});
  } catch { /* no audio */ }
  unlock('stinky');
  clearTimeout(stinkyTimer); stinkyTimer = setTimeout(hideStinky, 4500);
}
function hideStinky() { $('stinky').classList.remove('show'); }
$('stinky').onclick = hideStinky;
function rollStinky() { if (!isClear() && Math.random() < STINKY_CHANCE) showStinky(); }

// ---- multi-select + mass delete ------------------------------------------------
const selected = new Set();
let bulk = null, lastBox = null;
function activeTab() { const t = document.querySelector('.tab.active'); return t ? t.dataset.tab : 'results'; }
function tabRows() {
  const q = $('filter').value.toLowerCase(), tab = activeTab();
  if (tab === 'results') return visibleRows.slice(0, ROW_CAP);
  if (tab === 'saved') return bookmarks.filter((r) => matches(r, q)).slice(0, ROW_CAP);
  if (tab === 'discord') return discordSaved.filter((r) => matches(r, q)).slice(0, ROW_CAP);
  return [];
}
function findServer(k) {
  const i = resultIdx.get(k);
  return (i !== undefined && results[i]) || bookmarks.find((b) => keyOf(b) === k) || discordSaved.find((b) => keyOf(b) === k) || null;
}
function updateSel() {
  $('sel-n').textContent = selected.size.toLocaleString();
  $('selbar').classList.toggle('hidden', selected.size === 0 && !bulk);
  $('sel-del').disabled = !!bulk || selected.size === 0;
  $('sel-all').disabled = !!bulk; $('sel-none').disabled = !!bulk;
  const rows = tabRows(), all = rows.length > 0 && rows.every((r) => selected.has(keyOf(r)));
  const some = rows.some((r) => selected.has(keyOf(r)));
  for (const t of ['results', 'saved', 'discord']) {
    const c = $('sel-all-' + t);
    c.checked = all && activeTab() === t; c.indeterminate = some && !all && activeTab() === t;
  }
}
function setSel(k, on) { on ? selected.add(k) : selected.delete(k); }
function onRowCheck(cb, tr, e) {
  const boxes = [...tr.parentNode.querySelectorAll('input.rowsel')];
  if (e.shiftKey && lastBox && boxes.includes(lastBox)) { // shift-click selects a whole range
    const a = boxes.indexOf(lastBox), b = boxes.indexOf(cb);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
      boxes[i].checked = cb.checked; setSel(boxes[i].dataset.k, cb.checked);
      boxes[i].closest('tr').classList.toggle('selrow', cb.checked);
    }
  } else { setSel(cb.dataset.k, cb.checked); tr.classList.toggle('selrow', cb.checked); }
  lastBox = cb;
  updateSel();
}
function selectShown(on) {
  for (const r of tabRows()) setSel(keyOf(r), on);
  document.querySelectorAll('input.rowsel').forEach((c) => { c.checked = selected.has(c.dataset.k); c.closest('tr').classList.toggle('selrow', c.checked); });
  updateSel();
}
for (const t of ['results', 'saved', 'discord']) $('sel-all-' + t).onclick = (e) => selectShown(e.target.checked);
$('sel-all').onclick = () => selectShown(true);
$('sel-none').onclick = () => { selected.clear(); selectShown(false); };
async function bulkDelete() {
  const list = [...selected].map(findServer).filter(Boolean);
  if (!list.length || bulk) return;
  if (!confirm(T(`Delete ${list.length} servers?\nTheir Discord messages will be deleted (this cannot be undone) and the scanner will never show them again.`))) return;
  bulk = { n: list.length, done: 0, fail: 0, dirty: false };
  updateSel();
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const r = list[i++];
      try {
        const res = await window.scanner.cross(r);
        if (res && res.ok) applyBlock(res.entry || r); else bulk.fail++;
      } catch { bulk.fail++; }
      bulk.done++;
      $('sel-prog').textContent = `${bulk.done} / ${bulk.n}`;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]); // the bot queue keeps Discord's rate limits
  const { n, fail } = bulk;
  bulk = null;
  for (const r of list) selected.delete(keyOf(r));
  $('sel-prog').textContent = '';
  renderAll(); updateSel();
  toast(pick(['Bye-bye, servers!', 'Clean as a whistle!', 'Never again!']), 4);
  note(`❌ ${n - fail} servers deleted` + (fail ? `, ${fail} failed` : ''));
  if (n - fail >= 10) unlock('bulk');
}
$('sel-del').onclick = bulkDelete;

// ---- secret Tsikes: each picture has a small chance to show up instead of a normal pose ----
const SECRET_FILES = { unique: 'secret_unique', golda: 'secret_golda', panther: 'secret_panther', koch: 'secret_koch', pizza: 'secret_pizza', salut: 'tck_tsike-salut' };
const SECRET_NAMES = { unique: 'Crown Tsike', golda: 'Gold Tsike', panther: 'Panther Tsike', koch: 'Koch Tsike', pizza: 'Pizza Tsike', salut: 'Salute Tsike' };
const SECRET_CHANCE = 0.03;   // 3 % every time a picture is picked
const ULTRA_CHANCE = 0.0015;  // 0.15 % for the ultra-secret salute Tsike (checked first)
// pity: every picture pick counts; after PITY_UNIQUE picks without the Crown Tsike it is guaranteed
function rollSecret() {
  if (isClear()) return null;   // Clear mode: secret Tsikes do not appear (and the pity counter does not move)
  P.pity = (P.pity || 0) + 1;
  let key = null;
  if (Math.random() < ULTRA_CHANCE) key = 'salut';
  else if (P.pity >= PITY_UNIQUE) key = 'unique';
  else if (Math.random() < SECRET_CHANCE) key = pick(['unique', 'golda', 'panther', 'koch']);
  if (key === 'unique') P.pity = 0;
  saveLife(); schedulePetUI();
  return key;
}
function secretsFound() { try { return JSON.parse(localStorage.getItem('tsike-secrets') || '[]'); } catch { return []; } }
function updateSecretsUI() {
  const f = secretsFound();
  $('secrets-count').textContent = `${f.length}/${Object.keys(SECRET_FILES).length}`;
  $('secrets-list').textContent = f.map((k) => T(SECRET_NAMES[k])).join(', ');
  $('pity-count').textContent = `${P.pity || 0}/${PITY_UNIQUE}`;
}
function foundSecret(key) {
  const f = secretsFound();
  if (f.includes(key)) return;
  f.push(key);
  try { localStorage.setItem('tsike-secrets', JSON.stringify(f)); } catch { /* storage unavailable */ }
  updateSecretsUI();
  checkAch();
  toast(`Secret found: ${SECRET_NAMES[key]} (${f.length}/${Object.keys(SECRET_FILES).length})`, 2);
  pawRain(30);
}
// show pose number `spec`, or the secret picture named by a string, in a pet wrapper
function setPet(petId, imgId, spec) {
  const pet = $(petId), img = $(imgId);
  if (typeof spec === 'string') {
    pet.dataset.secret = spec;
    img.src = `assets/${SECRET_FILES[spec] || MOOD_FILES[spec]}.png`;
    markSeen(`assets/${SECRET_FILES[spec] || MOOD_FILES[spec]}.png`);
    dress(pet, -1);
    secretFx(spec);
  } else {
    delete pet.dataset.secret;
    img.src = POSES[spec];
    markSeen(POSES[spec]);
    dress(pet, spec);
  }
}

// ---- Santa season: Santa pictures and falling snow --------------------------
const isSanta = () => currentHat() === 'santa';
function snow(on) {
  const box = $('snow');
  box.replaceChildren();
  if (!on) return;
  for (let i = 0; i < 38; i++) {
    const f = el('span', 'flake', Math.random() < 0.7 ? '❄' : '•');
    f.style.left = Math.random() * 100 + 'vw';
    f.style.fontSize = 10 + Math.random() * 16 + 'px';
    f.style.animationDuration = 9 + Math.random() * 10 + 's';
    f.style.animationDelay = -Math.random() * 18 + 's';
    box.appendChild(f);
  }
}
function refreshSeason() {
  const santa = isSanta();
  POSES = santa ? SANTA : REGULAR;
  $('avatar').src = santa ? 'assets/santa_head.png' : 'assets/tsike-face.png';
  const pet = $('mascot-pet');
  if (!pet.dataset.secret) setPet('mascot-pet', 'mascot-img', poseIdx);
  snow(santa && !isClear());
  dressAll();
}

// ---- Tsike Radio -------------------------------------------------------------
const RADIO = Array.from({ length: 9 }, (_, i) => `assets/audio/radio${i + 1}.mp3`);
let radio = null, ridx = 0, seeking = false;
try { ridx = Math.min(RADIO.length - 1, Math.max(0, parseInt(localStorage.getItem('tsike-radio-track'), 10) || 0)); } catch { /* ignore */ }
const fmtTime = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00');
function radioUI() {
  const playing = !!radio && !radio.paused;
  $('r-play').textContent = playing ? '⏸' : '▶';
  $('r-dog').classList.toggle('playing', playing);
  $('r-track').textContent = `Track ${ridx + 1} / ${RADIO.length}`;
}
function radioAudio() {
  if (radio) return radio;
  radio = new Audio();
  radio.preload = 'none';
  let vol = 70;
  try { vol = parseInt(localStorage.getItem('tsike-radio-vol'), 10); if (!(vol >= 0 && vol <= 100)) vol = 70; } catch { vol = 70; }
  radio.volume = vol / 100;
  $('r-vol').value = vol;
  radio.addEventListener('play', radioUI);
  radio.addEventListener('pause', radioUI);
  radio.addEventListener('ended', () => { heardTrack(ridx); radioGo(1, true); });
  radio.addEventListener('loadedmetadata', () => { $('r-dur').textContent = fmtTime(radio.duration); });
  radio.addEventListener('timeupdate', () => {
    $('r-cur').textContent = fmtTime(radio.currentTime);
    if (radio.duration && radio.currentTime > radio.duration * 0.9) heardTrack(ridx);
    if (!seeking && radio.duration) $('r-seek').value = Math.round((radio.currentTime / radio.duration) * 1000);
  });
  return radio;
}
function radioGo(delta, play) {
  const a = radioAudio();
  ridx = (ridx + delta + RADIO.length) % RADIO.length;
  try { localStorage.setItem('tsike-radio-track', String(ridx)); } catch { /* ignore */ }
  a.src = RADIO[ridx];
  $('r-seek').value = 0;
  $('r-cur').textContent = '0:00';
  $('r-dur').textContent = '0:00';
  if (play) a.play().catch(() => {});
  radioUI();
}
function radioToggle() {
  const a = radioAudio();
  $('radio-panel').classList.remove('hidden');
  if (!a.src) { radioGo(0, true); return; }
  if (a.paused) a.play().catch(() => {}); else a.pause();
}
$('r-dog').onclick = radioToggle;
$('r-play').onclick = radioToggle;
$('r-prev').onclick = () => { const a = radioAudio(); if (a.src && a.currentTime > 4) a.currentTime = 0; else radioGo(-1, true); };
$('r-next').onclick = () => radioGo(1, true);
$('r-close').onclick = () => $('radio-panel').classList.add('hidden');
$('r-vol').oninput = () => {
  const v = parseInt($('r-vol').value, 10);
  radioAudio().volume = v / 100;
  try { localStorage.setItem('tsike-radio-vol', String(v)); } catch { /* ignore */ }
};
$('r-seek').oninput = () => { seeking = true; const a = radioAudio(); if (a.duration) a.currentTime = (parseInt($('r-seek').value, 10) / 1000) * a.duration; };
$('r-seek').onchange = () => { seeking = false; };
radioUI();

// ---- "Rate our app" every 30 minutes ----------------------------------------
let rateOpen = false, rateLast = Date.now(), screamAudio = null;
const rateEnabled = () => { try { return localStorage.getItem('tsike-rate') !== 'off'; } catch { return true; } };
function openRate() {
  if (rateOpen) return;
  rateOpen = true;
  rateLast = Date.now();
  $('rate-ask').classList.remove('hidden');
  $('rate-result').classList.add('hidden');
  document.querySelectorAll('#stars button').forEach((b) => b.classList.remove('on'));
  $('rate').classList.add('open');
}
function closeRate() { $('rate').classList.remove('open'); rateOpen = false; }
function rateResult(img, text, ms) {
  markSeen(img);
  $('rate-img').src = img;
  $('rate-msg').textContent = text;
  $('rate-ask').classList.add('hidden');
  $('rate-result').classList.remove('hidden');
  setTimeout(closeRate, ms);
}
function submitRate(n) {
  if (n >= 5) {
    rateResult('assets/happy_tsike.png', 'Thank you! Woohoo!', 3600); pawRain(36); unlock('rate5');
    if (P.lastBad && Date.now() - P.lastBad < 24 * 3600 * 1000) { // 1-2 stars earlier today, now 5: forgiven
      P.lastBad = 0; P.bones = Math.min(BONES_MAX, P.bones + 100); saveLife(); petUI();
      setTimeout(() => toast('🦴 ' + T('Tsike forgave you! +100 bones'), 2), 1200);
    }
  }
  else if (n >= 3) rateResult('assets/sad_tsike.png', 'Oh… we will try harder', 3600);
  else { P.lastBad = Date.now(); saveLife(); closeRate(); prank(); }
}
// 1-2 stars: a 12.5 s glitch (glitch.mp3 plays for 11 s), then the screen goes dark and the angry Tsike screams
const GLITCH_MS = 12500;
let glitchAudio = null, pranking = false;
function prank() {
  if (pranking) return;
  if (isQuiet()) { toast(T('Quiet mode is on: no scare this time 😿'), 4); return; }
  pranking = true;
  if (radio && !radio.paused) radio.pause();
  document.body.classList.add('glitching');
  try { glitchAudio = new Audio('assets/audio/glitch.mp3'); glitchAudio.volume = 1; glitchAudio.play().catch(() => {}); } catch { /* no audio */ }
  setTimeout(() => document.body.classList.add('glitch-hard'), 5000);               // second, harder phase
  setTimeout(() => $('glitch').classList.add('dark'), GLITCH_MS - 1100);            // darkens
  setTimeout(() => {
    document.body.classList.remove('glitching', 'glitch-hard');
    if (glitchAudio) { glitchAudio.pause(); glitchAudio = null; }
    pranking = false;
    scream();
  }, GLITCH_MS);
}
function scream() {
  markSeen('assets/exe_tsike.png');
  if (radio && !radio.paused) radio.pause();
  const a = new Audio('assets/audio/screamer.mp3');
  a.volume = 1;
  screamAudio = a;
  a.addEventListener('ended', endScream);
  $('scream').classList.remove('canclose');
  $('scream').classList.add('show');
  a.play().catch(() => {});
  setTimeout(() => $('scream').classList.add('canclose'), 3500);
}
function endScream() {
  if (screamAudio) { screamAudio.pause(); screamAudio = null; }
  $('scream').classList.remove('show', 'canclose');
  $('glitch').classList.remove('dark');
}
$('scream').onclick = () => { if ($('scream').classList.contains('canclose')) endScream(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('scream').classList.contains('canclose')) endScream(); });
document.querySelectorAll('#stars button').forEach((b) => {
  const n = parseInt(b.dataset.n, 10);
  b.onmouseover = () => document.querySelectorAll('#stars button').forEach((x) => x.classList.toggle('on', parseInt(x.dataset.n, 10) <= n));
  b.onclick = () => submitRate(n);
});
$('stars').onmouseleave = () => document.querySelectorAll('#stars button').forEach((x) => x.classList.remove('on'));
$('rate-later').onclick = closeRate;
function scheduleRating() {
  setInterval(() => {
    if (!rateEnabled() || isQuiet() || isClear() || rateOpen || document.visibilityState !== 'visible') return;
    if (document.querySelector('#modal.open, #detail.open, #dogpop.show, #scream.show')) return;
    if (Date.now() - rateLast >= 30 * 60 * 1000) openRate();
  }, 20000);
}

// ---- ultra-secret salute Tsike: fireworks + the national anthem --------------------
let salutOn = false, salutAudio = null, salutRaf = 0, salutTimer = null, salutRadio = false, salutOpenedAt = 0;
function fireworks(cv) {
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, last = performance.now(), nextLaunch = 0;
  const fit = () => { W = cv.width = window.innerWidth; H = cv.height = window.innerHeight; ctx.fillStyle = '#040a22'; ctx.fillRect(0, 0, W, H); };
  fit();
  const rockets = [], parts = [], cols = ['#0057b7', '#4da3ff', '#ffd700', '#fff3a0', '#ffffff'];
  const stars = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random() * 0.7, p: Math.random() * 6 }));
  const burst = (x, y) => {
    const a = pick([['#0057b7', '#4da3ff'], ['#ffd700', '#fff3a0'], ['#0057b7', '#ffd700']]);
    const n = 70 + Math.floor(Math.random() * 40), v0 = 90 + Math.random() * 130;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + Math.random() * 0.2, v = v0 * (0.55 + Math.random() * 0.5);
      parts.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: 1.1 + Math.random() * 0.9, age: 0, c: a[i % 2], r: 1.6 + Math.random() * 1.6 });
    }
  };
  function frame(t) {
    if (!salutOn) return;
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(4,10,34,.22)'; ctx.fillRect(0, 0, W, H); // fading trails
    for (const s of stars) { ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(t / 400 + s.p)})`; ctx.fillRect(s.x * W, s.y * H, 2, 2); }
    nextLaunch -= dt;
    if (nextLaunch <= 0) {
      nextLaunch = 0.28 + Math.random() * 0.45;
      rockets.push({ x: W * (0.08 + Math.random() * 0.84), y: H, vx: (Math.random() - 0.5) * 60, vy: -(H * (0.75 + Math.random() * 0.35)), ty: H * (0.12 + Math.random() * 0.35), c: pick(cols) });
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx * dt; r.y += r.vy * dt; r.vy += 60 * dt;
      ctx.fillStyle = r.c; ctx.fillRect(r.x - 1.5, r.y - 1.5, 3, 7);
      if (r.y <= r.ty || r.vy > -30) { burst(r.x, r.y); rockets.splice(i, 1); }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age > p.life) { parts.splice(i, 1); continue; }
      p.vy += 150 * dt; p.vx *= 0.992; p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.age / p.life; ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.3); ctx.fill();
    }
    ctx.globalAlpha = 1;
    salutRaf = requestAnimationFrame(frame);
  }
  salutRaf = requestAnimationFrame(frame);
}
function salutShow() {
  if (salutOn) return;
  salutOn = true; salutOpenedAt = Date.now();
  $('salut').classList.add('show');
  salutRadio = !!radio && !radio.paused;
  if (salutRadio) radio.pause();
  try {
    salutAudio = new Audio('assets/audio/ua_hymn.mp3');
    salutAudio.volume = 0.85;
    salutAudio.addEventListener('ended', salutHide);
    salutAudio.play().catch(() => {});
  } catch { /* no audio */ }
  // without the anthem file nothing plays: do not stay on screen forever
  clearTimeout(salutTimer);
  salutTimer = setTimeout(() => { if (!salutAudio || salutAudio.error || salutAudio.paused) salutHide(); }, 20000);
  fireworks($('salut-cv'));
}
function salutHide() {
  if (!salutOn) return;
  salutOn = false;
  cancelAnimationFrame(salutRaf); clearTimeout(salutTimer);
  if (salutAudio) { salutAudio.pause(); salutAudio = null; }
  $('salut').classList.remove('show');
  if (salutRadio && radio) radio.play().catch(() => {});
  salutRadio = false;
}
$('salut').onclick = () => { if (Date.now() - salutOpenedAt > 1200) salutHide(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { salutHide(); closeWheel(); closeDev(); } });

// ---- Koch Tsike has a sound of his own ----------------------------------------------
let kochAudio = null;
function playKoch() {
  try {
    if (kochAudio) kochAudio.pause();
    kochAudio = new Audio('assets/audio/koch.mp3');
    kochAudio.volume = 0.9;
    kochAudio.play().catch(() => {});
  } catch { /* no audio */ }
}
// every time a special picture is put on screen
function secretFx(spec) {
  if (spec === 'koch') playKoch();
  else if (spec === 'salut') salutShow();
}

// ---- Wheel of Fortune: one spin per 100 servers found --------------------------------
const WHEEL_MS = 5000;
const WHEEL = [
  { id: 'b10', icon: '🦴', label: '+10', w: 30, color: '#3b86e8', bones: 10 },
  { id: 'empty', icon: '💨', label: 'Nothing', w: 20, color: '#5a6390' },
  { id: 'b50', icon: '🦴', label: '+50', w: 22, color: '#2fa37a', bones: 50 },
  { id: 'pity', icon: '🎯', label: 'Pity +100', w: 10, color: '#c05bd6' },
  { id: 'b200', icon: '🦴', label: '+200', w: 8, color: '#e0902f', bones: 200 },
  { id: 'party', icon: '🎉', label: 'Party!', w: 8, color: '#d9453d' },
  { id: 'jackpot', icon: '💎', label: 'JACKPOT', w: 2, color: '#ffd23f', bones: 1000 },
];
const WHEEL_TOTAL = WHEEL.reduce((a, s) => a + s.w, 0);
let wheelBusy = false, wheelRot = 0, wheelDrawn = false, lootAudio = null;
const spinsLeft = () => Math.max(0, Math.floor((P.found || 0) / 100) + (P.freeSpins || 0) - (P.spinsUsed || 0));
function drawWheel() {
  const cv = $('w-cv'), ctx = cv.getContext('2d'), S = cv.width, c = S / 2, R = c - 8;
  ctx.clearRect(0, 0, S, S);
  let a0 = -Math.PI / 2;
  for (const seg of WHEEL) {
    const ang = (seg.w / WHEEL_TOTAL) * Math.PI * 2, mid = a0 + ang / 2;
    ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, R, a0, a0 + ang); ctx.closePath();
    ctx.fillStyle = seg.color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#0b1020'; ctx.stroke();
    ctx.save(); ctx.translate(c, c); ctx.rotate(mid);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (seg.w >= 8) {
      ctx.font = '44px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; ctx.fillText(seg.icon, R * 0.7, -2);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 26px "Segoe UI",sans-serif'; ctx.fillText(seg.label, R * 0.4, 0);
    } else { ctx.font = '26px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; ctx.fillText(seg.icon, R * 0.82, 0); }
    ctx.restore();
    a0 += ang;
  }
  ctx.beginPath(); ctx.arc(c, c, 26, 0, 6.3); ctx.fillStyle = '#0b1020'; ctx.fill();
  ctx.beginPath(); ctx.arc(c, c, 14, 0, 6.3); ctx.fillStyle = '#ffd23f'; ctx.fill();
  wheelDrawn = true;
}
function wheelUI() {
  const n = spinsLeft();
  $('w-left').textContent = n;
  $('w-spin').disabled = wheelBusy || n < 1;
  const b = $('wheel-n'); b.textContent = n; b.classList.toggle('zero', n < 1);
}
function openWheel() {
  if (!wheelDrawn) {
    drawWheel();
    $('w-legend').replaceChildren(...WHEEL.map((s) => { const e = el('span', '', `${s.icon} ${T(s.label)} · ${s.w}%`); e.style.setProperty('--c', s.color); return e; }));
  }
  $('w-res').textContent = '';
  wheelUI();
  $('wheel').classList.add('open');
}
function closeWheel() { if (!wheelBusy) $('wheel').classList.remove('open'); }
function wheelResult(seg) {
  const r = $('w-res');
  r.classList.toggle('jack', seg.id === 'jackpot');
  if (seg.bones) { P.bones = Math.min(BONES_MAX, P.bones + seg.bones); r.textContent = `🦴 +${seg.bones}`; }
  else if (seg.id === 'pity') { P.pity = Math.min(PITY_UNIQUE - 1, (P.pity || 0) + 100); r.textContent = '🎯 ' + T('Pity +100'); }
  else if (seg.id === 'party') { r.textContent = '🎉 ' + T('Party!'); pawRain(80); bark(); dogSound(); }
  else r.textContent = '💨 ' + T('Nothing this time…');
  if (seg.id === 'jackpot') {
    r.textContent = '💎 ' + T('JACKPOT') + '! 🦴 +' + seg.bones;
    pawRain(140);
    try { if (lootAudio) lootAudio.pause(); lootAudio = new Audio('assets/audio/lootka.mp3'); lootAudio.volume = 1; lootAudio.play().catch(() => {}); } catch { /* no audio */ }
    document.body.classList.add('jackpot'); setTimeout(() => document.body.classList.remove('jackpot'), 3200);
    unlock('jackpot');
  }
  unlock('wheel');
  saveLife(); petUI(); updateSecretsUI();
}
// force = a prize id (dev menu); otherwise spends one spin
function wheelSpin(force) {
  if (wheelBusy) return;
  if (!force) { if (spinsLeft() < 1) return; P.spinsUsed = (P.spinsUsed || 0) + 1; saveLife(); }
  if (!$('wheel').classList.contains('open')) openWheel();
  wheelBusy = true; wheelUI();
  $('w-res').textContent = '…'; $('w-res').classList.remove('jack');
  let seg = WHEEL.find((s) => s.id === force);
  if (!seg) { let x = Math.random() * WHEEL_TOTAL; seg = WHEEL.find((s) => (x -= s.w) < 0) || WHEEL[0]; }
  let acc = 0;
  for (const s of WHEEL) { if (s === seg) break; acc += s.w; }
  const segDeg = (seg.w / WHEEL_TOTAL) * 360, center = acc * (360 / WHEEL_TOTAL) + segDeg / 2;
  const jit = (Math.random() - 0.5) * segDeg * 0.7;
  wheelRot += 360 * 5 + ((((-(center + jit) - wheelRot) % 360) + 360) % 360);
  $('w-cv').style.transform = `rotate(${wheelRot}deg)`;
  setTimeout(() => { wheelBusy = false; wheelResult(seg); wheelUI(); }, WHEEL_MS + 150);
}
$('wheel-btn').onclick = openWheel;
$('w-spin').onclick = () => wheelSpin();
$('w-close').onclick = closeWheel;
$('wheel').onclick = (e) => { if (e.target === $('wheel')) closeWheel(); };

// ---- developer menu: press the RIGHT Shift three times ---------------------------------
let shiftTaps = [];
document.addEventListener('keydown', (e) => {
  if (e.code !== 'ShiftRight' || e.repeat) return;
  const now = Date.now();
  shiftTaps = shiftTaps.filter((t) => now - t < 1500);
  shiftTaps.push(now);
  if (shiftTaps.length >= 3) { shiftTaps = []; $('dev').classList.contains('open') ? closeDev() : openDev(); }
});
function closeDev() { $('dev').classList.remove('open'); }
function devInfo() {
  const f = secretsFound(), m = moodState();
  const rows = [
    ['Servers found', (P.found || 0).toLocaleString()], ['Spins left / used', `${spinsLeft()} / ${P.spinsUsed || 0}`],
    ['Bones', P.bones.toLocaleString()], ['Fullness', Math.round(fullNow()) + '%'],
    ['Mood', m], ['Pity (Crown)', `${P.pity || 0}/${PITY_UNIQUE}`],
    ['Secrets', `${f.length}/${Object.keys(SECRET_FILES).length}`], ['Achievements', `${ACH.filter((a) => P.ach[a.id]).length}/${ACH.length}`],
    ['Secret chance', `${SECRET_CHANCE * 100}% (+ Crown pity)`], ['Ultra-secret chance', `${ULTRA_CHANCE * 100}%`],
    ['Stinky chance', `${STINKY_CHANCE * 100}%`], ['Jackpot chance', `${WHEEL.find((s) => s.id === 'jackpot').w}%`],
  ];
  $('dev-info').replaceChildren(...rows.map(([k, v]) => { const d = el('div'); d.appendChild(el('span', '', T(k) + ': ')); d.appendChild(el('b', '', String(v))); return d; }));
}
// show a picture on the mascot or in the centre popup, guaranteed
function devSpawn(spec) {
  if ($('dev-where').value === 'popup') showDog('dev', spec);
  else { setPet('mascot-pet', 'mascot-img', spec); if (SECRET_FILES[spec]) foundSecret(spec); }
  devInfo();
}
function devBtn(box, text, fn) { const b = el('button', 'sec', T(text)); b.type = 'button'; b.onclick = () => { fn(); devInfo(); petUI(); }; box.appendChild(b); }
function openDev() {
  const sp = $('dev-spawn'), ev = $('dev-events'), ch = $('dev-cheats');
  if (!sp.childNodes.length) {
    for (const k of Object.keys(SECRET_FILES)) devBtn(sp, SECRET_NAMES[k], () => devSpawn(k));
    devBtn(sp, 'Sad Tsike', () => devSpawn('sad'));
    devBtn(sp, 'Happy Tsike', () => devSpawn('happy'));
    devBtn(sp, 'Normal pose', () => { setPet('mascot-pet', 'mascot-img', Math.floor(Math.random() * POSES.length)); });
    devBtn(ev, 'Stinky Tsike', () => showStinky(true));
    devBtn(ev, 'Salute + anthem', () => salutShow());
    devBtn(ev, 'Koch sound', () => playKoch());
    devBtn(ev, 'Rating window', () => { closeDev(); openRate(); });
    devBtn(ev, '1★ glitch + scream', () => { closeDev(); rateOpen = false; prank(); });
    devBtn(ev, '3★ sad', () => { closeDev(); openRate(); submitRate(3); });
    devBtn(ev, '5★ happy', () => { closeDev(); openRate(); submitRate(5); });
    devBtn(ev, 'Wheel of Fortune', () => { closeDev(); openWheel(); });
    devBtn(ev, 'Force JACKPOT', () => { closeDev(); wheelSpin('jackpot'); });
    devBtn(ev, 'Achievement toast', () => { achQueue.push(ACH[0]); achPump(); });
    devBtn(ch, '+100 servers', () => { P.found += 100; saveLife(); checkAch(); });
    devBtn(ch, '+1 free spin', () => { P.freeSpins = (P.freeSpins || 0) + 1; saveLife(); });
    devBtn(ch, '+1000 bones', () => { P.bones = Math.min(BONES_MAX, P.bones + 1000); saveLife(); });
    devBtn(ch, 'Pity → 1499', () => { P.pity = PITY_UNIQUE - 1; saveLife(); updateSecretsUI(); });
    devBtn(ch, 'Make Tsike hungry', () => { P.full = 5; P.t = Date.now(); saveLife(); moodCheck(); });
    devBtn(ch, 'Make Tsike lonely', () => { P.full = 100; P.t = Date.now(); P.lastScan = Date.now() - 4 * 864e5; saveLife(); moodCheck(); });
    devBtn(ch, 'Cheer Tsike up', () => { P.full = 100; P.t = Date.now(); P.lastScan = Date.now(); saveLife(); moodCheck(); });
    devBtn(ch, 'Unlock all achievements', () => { for (const a of ACH) unlock(a.id); });
    devBtn(ch, 'Reset ALL progress', () => {
      if (!confirm(T('Reset all progress (counters, achievements, secrets)?'))) return;
      try { localStorage.removeItem('tsike-life'); localStorage.removeItem('tsike-secrets'); } catch { /* ignore */ }
      location.reload();
    });
  }
  devInfo();
  $('dev').classList.add('open');
}
$('dev-close').onclick = closeDev;

// funny status line while a scan runs
let quipTimer = null;
function quipOn(on) {
  clearInterval(quipTimer);
  const q = $('quip');
  if (!on) { q.textContent = ''; return; }
  q.textContent = pick(QUIPS);
  quipTimer = setInterval(() => { q.textContent = pick(QUIPS); }, 4500);
}

function emptyRow(tbodyId) {
  const [text, pose] = EMPTY[tbodyId];
  const tr = el('tr'), td = el('td');
  td.colSpan = 10;
  td.className = 'empty';
  const img = el('img');
  img.src = POSES[pose];
  img.alt = '';
  td.append(img, el('div', 'bubble', text));
  tr.appendChild(td);
  return tr;
}
function fillBody(id, rows) {
  $(id).replaceChildren(...(rows.length ? rows : [emptyRow(id)]));
}


// ---- hats: Tsike dresses up for the holidays ------------------------------
// per pose: [width/height, head centre x, head top y, head width] (fractions of the picture)
const ANCHORS = [[0.998, 0.543, 0.08, 0.545], [0.6316, 0.49, 0.003, 0.738], [0.5882, 0.516, 0.005, 0.732], [0.5789, 0.47, 0.003, 0.755], [0.9903, 0.695, 0.0, 0.423]];
const HATS = {
  santa: ['0 0 100 88', "<path d='M8 70 C14 30 40 6 78 14 C70 24 74 40 92 62 Z' fill='#d8283a'/><path d='M3 62 Q50 82 97 62 L97 78 Q50 96 3 78 Z' fill='#fff'/><circle cx='80' cy='13' r='9' fill='#fff'/>"],
  party: ['0 0 100 100', "<path d='M50 4 L84 92 L16 92 Z' fill='#ff6fa5'/><path d='M36 46 L64 46 L70 62 L30 62 Z' fill='#ffd45e'/><path d='M24 78 L76 78 L80 92 L20 92 Z' fill='#6fd3ff'/><circle cx='50' cy='6' r='7' fill='#ffd45e'/>"],
  witch: ['0 0 120 100', "<path d='M60 2 L82 70 L38 70 Z' fill='#2b2540'/><path d='M62 4 Q80 8 88 22 Q72 14 62 12 Z' fill='#2b2540'/><ellipse cx='60' cy='76' rx='56' ry='12' fill='#2b2540'/><path d='M40 66 L80 66 L82 74 L38 74 Z' fill='#8c5be0'/><rect x='54' y='64' width='12' height='12' rx='2' fill='#f2c14e'/>"],
  flower: ['0 0 100 40', "<path d='M4 30 Q50 6 96 30' fill='none' stroke='#3f9a55' stroke-width='5' stroke-linecap='round'/><g><circle cx='14' cy='26' r='8' fill='#ff7eb6'/><circle cx='14' cy='26' r='3' fill='#ffd45e'/><circle cx='34' cy='15' r='9' fill='#fff'/><circle cx='34' cy='15' r='3.5' fill='#ffd45e'/><circle cx='56' cy='11' r='9' fill='#ffd45e'/><circle cx='56' cy='11' r='3.5' fill='#e0902f'/><circle cx='77' cy='16' r='9' fill='#ff7eb6'/><circle cx='77' cy='16' r='3.5' fill='#ffd45e'/><circle cx='90' cy='28' r='7' fill='#fff'/><circle cx='90' cy='28' r='3' fill='#ffd45e'/></g>"],
  bunny: ['0 0 100 90', "<ellipse cx='30' cy='34' rx='11' ry='32' fill='#f4efe9' stroke='#cfc6bb' stroke-width='2' transform='rotate(-10 30 34)'/><ellipse cx='30' cy='36' rx='5' ry='24' fill='#ffb3c8' transform='rotate(-10 30 36)'/><ellipse cx='70' cy='34' rx='11' ry='32' fill='#f4efe9' stroke='#cfc6bb' stroke-width='2' transform='rotate(10 70 34)'/><ellipse cx='70' cy='36' rx='5' ry='24' fill='#ffb3c8' transform='rotate(10 70 36)'/><rect x='14' y='72' width='72' height='9' rx='4' fill='#ff7eb6'/>"],
  crown: ['0 0 100 70', "<path d='M8 62 L4 14 L30 36 L50 6 L70 36 L96 14 L92 62 Z' fill='#f2c14e' stroke='#b88a14' stroke-width='3'/><circle cx='4' cy='13' r='5' fill='#e5527a'/><circle cx='50' cy='6' r='5' fill='#5ad1ff'/><circle cx='96' cy='13' r='5' fill='#e5527a'/><rect x='10' y='52' width='80' height='7' fill='#e0a92c'/>"],
};
// Orthodox Easter (Julian computus + 13 days, valid 1900-2099)
function orthodoxEaster(y) {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  return new Date(y, month - 1, day + 13);
}
function hatSetting() { try { return localStorage.getItem('tsike-hat') || 'auto'; } catch { return 'auto'; } }
function currentHat(d = new Date()) {
  const pref = hatSetting();
  if (pref === 'none') return '';
  if (pref !== 'auto') return pref;
  const m = d.getMonth() + 1, day = d.getDate();
  let bd = ''; try { bd = localStorage.getItem('tsike-bday') || ''; } catch { /* ignore */ }
  if (bd && bd === String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0')) return 'party';   // Tsike's birthday
  if (m === 12 || (m === 1 && day <= 10)) return 'santa';
  if (m === 3 && day >= 7 && day <= 9) return 'flower';                                                // 8 March
  { const e = orthodoxEaster(d.getFullYear()), diff = Math.round((new Date(d.getFullYear(), m - 1, day) - e) / 864e5); if (diff >= -2 && diff <= 1) return 'bunny'; }
  if ((m === 10 && day >= 24) || (m === 11 && day <= 1)) return 'witch';
  return '';
}
// put the right hat on a pet wrapper that currently shows pose `idx`
function dress(pet, idx) {
  const hat = pet && pet.querySelector('.hat');
  if (!hat) return;
  const kind = currentHat();
  // secret Tsikes and the Santa pictures already have their own outfit
  if (idx < 0 || kind === 'santa' || !kind || !HATS[kind]) { hat.style.display = 'none'; return; }
  const [aspect, cx, top, hw] = ANCHORS[idx] || ANCHORS[0];
  const [vb, art] = HATS[kind];
  const [, , vw, vh] = vb.split(' ').map(Number);
  const wFrac = Math.min(0.95, hw * 0.95);                 // hat width as a share of the picture width
  const hFrac = wFrac * (vh / vw) * aspect;                  // hat height as a share of the picture height
  hat.innerHTML = `<svg viewBox='${vb}' xmlns='http://www.w3.org/2000/svg'>${art}</svg>`;
  hat.style.display = 'block';
  hat.style.width = wFrac * 100 + '%';
  hat.style.height = hFrac * 100 + '%';
  hat.style.left = (cx - wFrac / 2) * 100 + '%';
  hat.style.top = (top - hFrac * 0.72) * 100 + '%';           // the hat covers the top of the bangs
  hat.style.transform = `rotate(${idx === 4 ? -12 : 5}deg)`;
}
function dressAll() {
  dress($('mascot-pet'), poseIdx);
  dress($('dog-pet'), dogPose);
  dress($('toast-pet'), toastPose);
}

// ---- alert sound ----------------------------------------------------------
let audioCtx = null;
function beep() {
  if (isQuiet()) return;
  try {
    audioCtx = audioCtx || new AudioContext();
    const t = audioCtx.currentTime;
    [880, 1175, 1568].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      const s = t + i * 0.18;
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.25, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
      o.connect(g).connect(audioCtx.destination);
      o.start(s);
      o.stop(s + 0.17);
    });
  } catch { /* no audio available */ }
}


// ---- Tsike pops up: a boing, two yips and a little jingle (synthesized, no files) ----
function playDogSound(ctx, t0 = ctx.currentTime) {
  const out = ctx.createGain();
  out.gain.value = 0.6;
  out.connect(ctx.destination);
  const tone = (type, f0, f1, start, dur, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, start);
    o.frequency.exponentialRampToValueAtTime(f1, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(out);
    o.start(start);
    o.stop(start + dur + 0.02);
  };
  tone('sine', 180, 620, t0, 0.28, 0.9);              // boing
  tone('sine', 620, 240, t0 + 0.28, 0.22, 0.5);
  tone('sawtooth', 700, 1500, t0 + 0.55, 0.09, 0.35); // yip!
  tone('sawtooth', 1500, 800, t0 + 0.64, 0.12, 0.3);
  tone('sawtooth', 760, 1650, t0 + 0.84, 0.09, 0.35); // yip!
  tone('sawtooth', 1650, 850, t0 + 0.93, 0.12, 0.3);
  [659, 784, 988, 1319].forEach((f, i) => tone('triangle', f, f, t0 + 1.2 + i * 0.1, 0.16, 0.4)); // jingle
  return t0 + 1.7;
}
function dogSound() {
  if (isQuiet() || isClear()) return;
  try {
    audioCtx = audioCtx || new AudioContext();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    playDogSound(audioCtx);
  } catch { /* no audio available */ }
}
let dogTimer = null;
function showDog(addr, forced) {
  if (isClear() && !forced) return;   // Clear mode: no pop-up dog
  $('dog-addr').textContent = addr || '';
  const sec = forced || rollSecret();
  if (sec) { setPet('dog-pet', 'dog-img', sec); $('dog-title').textContent = T('Secret Tsike!'); if (SECRET_FILES[sec]) foundSecret(sec); }
  else { dogPose = Math.floor(Math.random() * POSES.length); setPet('dog-pet', 'dog-img', dogPose); $('dog-title').textContent = pick(FOUND); }
  pawRain(18);
  const pop = $('dogpop');
  pop.classList.remove('show');
  void pop.offsetWidth; // restart the animation
  pop.classList.add('show');
  dogSound();
  clearTimeout(dogTimer);
  dogTimer = setTimeout(hideDog, 3800);
}
function hideDog() { $('dogpop').classList.remove('show'); }
$('dogpop').style.pointerEvents = 'auto';
$('dogpop').onclick = () => {
  if ($('dog-pet').dataset.secret === 'golda') { // click the golden Tsike -> pizza
    setPet('dog-pet', 'dog-img', 'pizza'); foundSecret('pizza');
    $('dog-title').textContent = T('Pizza time!');
    clearTimeout(dogTimer); dogTimer = setTimeout(hideDog, 3800);
    return;
  }
  hideDog();
};

// called for every server a scan reports; fires at most once per scan (see Start)
function maybeDog(addr) {
  if (!dogArmed) return;
  dogArmed = false;
  const mode = settings.dogMode || 'scan';
  if (mode === 'off') return;
  if (mode === 'once') {
    if (settings.dogShown) return;
    settings.dogShown = true;
    window.scanner.dogShown();
  }
  showDog(addr);
}
window.__tsike = { salutShow, salutHide, playKoch, wheelSpin, openWheel, spinsLeft, prank, openDev, devSpawn, showStinky, unlock, onFound, feed, get P() { return P; }, ACH, playDogSound, maybeDog, showDog, setPet, openRate, submitRate, radioToggle, refreshSeason, secretsFound, get radio() { return radio; }, get screamAudio() { return screamAudio; } };

// ---- keeping every copy of a server up to date ----------------------------
function applyUpdate(fresh) {
  const i = resultIdx.get(keyOf(fresh));
  if (i !== undefined) { results[i] = { ...results[i], ...fresh, offline: false }; markDirty(); }
  const b = bookmarks.find((x) => keyOf(x) === keyOf(fresh));
  if (b) {
    Object.assign(b, fresh, { offline: false });
    window.scanner.bookmarkAdd(b); // main keeps its own tracking fields
  }
}

function markOffline(r) {
  const i = resultIdx.get(keyOf(r));
  if (i !== undefined) results[i].offline = true;
  const b = bookmarks.find((x) => keyOf(x) === keyOf(r));
  if (b) { b.offline = true; window.scanner.bookmarkAdd(b); }
}

async function toggleSave(r) {
  const copy = { ...r };
  delete copy.offline;
  bookmarks = isSaved(r)
    ? await window.scanner.bookmarkRemove(r.ip, r.port)
    : await window.scanner.bookmarkAdd(copy);
  renderAll();
}

async function toggleTrack(r) {
  const copy = { ...r };
  delete copy.offline;
  bookmarks = await window.scanner.trackSet(copy, !isTracked(r));
  renderAll();
}

// blocking: removes a server from every list and remembers it in the Blocked tab
function applyBlock(entry, newBookmarks) {
  const k = keyOf(entry);
  const gone = (x) => keyOf(x) !== k;
  results = results.filter(gone);
  rebuildIdx();
  discordSaved = discordSaved.filter(gone);
  bookmarks = Array.isArray(newBookmarks) ? newBookmarks : bookmarks.filter(gone);
  if (!blocked.some((b) => keyOf(b) === k)) {
    blocked.unshift({ blockedAt: Date.now(), ...entry });
    P.deleted = (P.deleted || 0) + 1; saveLife();
    unlock('block');
    rollStinky();   // 1 % chance, also when the server was deleted from Discord
  }
  selected.delete(k);
  delete meta[k];
  markDirty();
  if (bulk) { bulk.dirty = true; updateSel(); } else { renderAll(); updateSel(); }
}

async function doStar(r, btn) {
  btn.disabled = true;
  const res = await window.scanner.star(r);
  btn.disabled = false;
  if (!res || !res.ok) { $('msg').textContent = (res && res.message) || 'Could not save to Discord.'; return; }
  toast(pick(['Good find! ⭐', 'Verified, good boy!', 'Saved! Woof!']), 2);
  unlock('star');
  if (res.server && !discordSaved.some((s) => keyOf(s) === keyOf(res.server))) discordSaved.unshift(res.server);
  renderAll();
  note(`⭐ ${keyOf(r)} saved` + (res.local ? ' (locally; no bot set)' : res.pinned ? ' and pinned in Discord' : ' (could not pin: ' + (res.pinError || '?') + ')'));
}

async function doCross(r) {
  if (!confirm(T(`Block ${keyOf(r)} for good?\nIts Discord message will be deleted (this cannot be undone) and the scanner will never show it again.`))) return;
  const res = await window.scanner.cross(r);
  if (!res || !res.ok) { $('msg').textContent = (res && res.message) || 'Could not block the server.'; return; }
  applyBlock(res.entry || r);
  toast(pick(['Bye-bye, server!', 'Blocked. Grrr!', 'Never again!']), 4);
  if (res.warn) $('msg').textContent = res.warn;
  else note(`❌ ${keyOf(r)} blocked and removed`);
}

// ---- one table row --------------------------------------------------------
function buildRow(r) {
  const tr = el('tr');
  if (r.offline) tr.style.opacity = '0.5';

  const k0 = keyOf(r);
  const selTd = el('td', 'sel');
  const cb = el('input', 'rowsel');
  cb.type = 'checkbox'; cb.dataset.k = k0; cb.checked = selected.has(k0);
  if (cb.checked) tr.classList.add('selrow');
  cb.onclick = (e) => onRowCheck(cb, tr, e);
  selTd.appendChild(cb);
  tr.appendChild(selTd);

  const iconTd = el('td', 'icon');
  if (r.favicon && faviconRe.test(r.favicon) && r.favicon.length < 100000) {
    const img = el('img');
    img.src = r.favicon;
    img.alt = '';
    img.loading = 'lazy';
    img.onerror = () => img.replaceWith(el('div', 'noicon'));
    iconTd.appendChild(img);
  } else {
    iconTd.appendChild(el('div', 'noicon'));
  }
  tr.appendChild(iconTd);

  const starTd = el('td');
  const star = el('button', 'heart' + (isSaved(r) ? ' on' : ''), isSaved(r) ? '♥' : '♡');
  star.title = isSaved(r) ? 'Remove from favorites' : 'Add to favorites';
  star.onclick = () => toggleSave(r);
  starTd.appendChild(star);
  tr.appendChild(starTd);

  const addr = keyOf(r);
  const cells = [
    addr,
    r.motd,
    r.mc_version || (r.protocol != null ? `protocol ${r.protocol}` : '?'),
    r.version,
    `${r.online ?? '?'} / ${r.max ?? '?'}`,
    r.offline ? 'offline' : `${r.latency_ms ?? '?'} ms`,
  ];
  cells.forEach((v, i) => {
    const td = el('td', i === 1 ? 'motd' : '', String(v)); // textContent: MOTDs are untrusted
    if (i === 4) { const sc = scoreOf(r); const b = el('span', 'score ' + (sc >= 70 ? 'hi' : sc >= 40 ? 'mid' : 'lo'), '⚡' + sc); b.title = T('Server score (0-100)'); td.appendChild(b); }
    if (i === 1) {
      const m = meta[addr];
      if (m && (m.tags.length || m.note)) {
        const chips = el('div', 'chips');
        if (m.note) { const n = el('span', 'chip', '📝 ' + (m.note.length > 40 ? m.note.slice(0, 40) + '…' : m.note)); n.title = m.note; chips.appendChild(n); }
        m.tags.forEach((t) => chips.appendChild(el('span', 'chip', '#' + t)));
        td.appendChild(chips);
      }
    }
    if (i === 0) {
      td.style.cursor = 'pointer';
      td.title = 'Click to copy';
      if (copied.has(addr)) td.appendChild(el('span', 'copied', '✓'));
      td.onclick = () => {
        navigator.clipboard.writeText(addr).then(() => {
          copied.add(addr);
          markDirty();
          renderAll();
        }).catch(() => {});
      };
    }
    tr.appendChild(td);
  });

  const actionTd = el('td', 'actions');

  const recheck = el('button', 'mini', 'Recheck');
  recheck.onclick = async () => {
    recheck.disabled = true;
    recheck.textContent = '...';
    const res = await window.scanner.recheck(r.ip, r.port, $('to').value);
    if (res && res.ok) applyUpdate(res.data);
    else markOffline(r);
    renderAll();
  };
  actionTd.appendChild(recheck);

  const tracked = isTracked(r);
  const track = el('button', 'mini' + (tracked ? ' on' : ''), tracked ? '🔔 Tracking' : '🔔 Track');
  track.title = tracked
    ? 'Stop tracking'
    : 'Save as favorite and alert (sound + Discord, pings the role) when the online count rises';
  track.onclick = () => toggleTrack(r);
  actionTd.appendChild(track);

  const det = el('button', 'mini sx', '✎');
  det.title = 'Tags, note, group and online history';
  det.onclick = () => openDetail(r);
  actionTd.appendChild(det);

  const dOn = discordSaved.some((x) => keyOf(x) === addr);
  const ok = el('button', 'mini sx' + (dOn ? ' on' : ''), '⭐');
  ok.title = 'Verified, works: pin it in Discord and keep it in "Saved on Discord"';
  ok.onclick = () => doStar(r, ok);
  actionTd.appendChild(ok);

  const no = el('button', 'mini sx', '❌');
  no.title = 'Delete the Discord message and block this server for good';
  no.onclick = () => doCross(r);
  actionTd.appendChild(no);

  const hook = el('button', 'mini', 'Discord');
  hook.title = 'Post this server to the Discord channel';
  hook.onclick = async () => {
    hook.disabled = true;
    hook.textContent = '...';
    const res = await window.scanner.sendDiscord(r);
    hook.disabled = false;
    if (res && res.ok) {
      hook.textContent = 'Sent ✓';
    } else {
      hook.textContent = 'Discord';
      $('msg').textContent = (res && res.message) || 'Could not send to Discord.';
    }
  };
  actionTd.appendChild(hook);

  const addBtn = el('button', 'add', 'Add to MC');
  addBtn.onclick = async () => {
    addBtn.disabled = true;
    addBtn.textContent = '...';
    const res = await window.scanner.addServer({ ip: r.ip, port: r.port, name: r.motd || addr });
    if (res && res.ok) {
      addBtn.textContent = 'Added ✓';
      addBtn.classList.add('done');
    } else {
      addBtn.disabled = false;
      addBtn.textContent = 'Add to MC';
      $('msg').textContent = (res && res.message) || 'Could not add server.';
    }
  };
  actionTd.appendChild(addBtn);
  tr.appendChild(actionTd);

  if (r.sample && r.sample.length) tr.title = 'Players: ' + r.sample.join(', ');
  return tr;
}

// ---- rendering ------------------------------------------------------------
const ROW_CAP = 2000;
// "1.20.4" / "Paper 1.20.4" -> [1, 20, 4]
function parseVer(s) { const m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(s || '')); return m ? [+m[1], +m[2], +(m[3] || 0)] : null; }
function modKind(r) {
  const t = `${r.version || ''}`;
  if (/forge|fabric|quilt|neoforge/i.test(t)) return 'mods';
  if (/paper|spigot|bukkit|purpur|folia|pufferfish|velocity|bungee/i.test(t)) return 'plugins';
  return 'vanilla';
}
// 0..100: busy, fast, modern, maintained servers float to the top
function scoreOf(r) {
  const on = +r.online || 0, max = +r.max || 0, lat = +r.latency_ms;
  let s = Math.min(35, Math.log2(on + 1) * 8);
  if (max > 0) s += Math.min(10, (on / max) * 10);
  if (Number.isFinite(lat)) s += lat < 50 ? 20 : lat < 150 ? 14 : lat < 300 ? 7 : 2;
  const v = parseVer(r.mc_version || r.version);
  if (v) s += v[1] >= 20 ? 20 : v[1] >= 16 ? 14 : v[1] >= 12 ? 8 : 3;
  if (modKind(r) !== 'vanilla') s += 8;
  if (r.favicon) s += 5;
  if (r.offline) s = Math.min(s, 10);
  return Math.round(Math.min(100, s));
}
const metaOf = (r) => meta[keyOf(r)] || { tags: [], note: '', group: '' };
const matches = (r, q) => {
  const m = metaOf(r);
  if (tagFilter && !m.tags.includes(tagFilter)) return false;
  if (typeof extraFilter === 'function' && !extraFilter(r)) return false;
  return !q || `${r.ip} ${r.motd} ${r.version} ${r.mc_version} ${m.tags.join(' ')} ${m.note} ${m.group}`.toLowerCase().includes(q);
};

function render() {
  const q = $('filter').value.toLowerCase();
  const rows = results
    .filter((r) => matches(r, q))
    .sort((a, b) => {
      const x = sortKey === '_score' ? scoreOf(a) : (a[sortKey] ?? ''), y = sortKey === '_score' ? scoreOf(b) : (b[sortKey] ?? '');
      return (x > y ? 1 : x < y ? -1 : 0) * sortDir;
    });
  visibleRows = rows;
  $('export-count').textContent = rows.length.toLocaleString();
  $('results-count').textContent = results.length.toLocaleString();
  $('pill-found').textContent = results.length.toLocaleString();
  fillBody('rows', rows.slice(0, ROW_CAP).map(buildRow));
}

function renderSaved() {
  const q = $('filter').value.toLowerCase();
  $('saved-count').textContent = bookmarks.length.toLocaleString();
  const list = bookmarks.filter((r) => matches(r, q)).slice(0, ROW_CAP);
  const groups = new Map();
  for (const r of list) {
    const g = metaOf(r).group;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(r);
  }
  const names = [...groups.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
  const rows = [];
  const grouped = names.length > 1 || (names.length === 1 && names[0] !== '');
  for (const g of names) {
    const items = groups.get(g);
    if (grouped) {
      const tr = el('tr', 'grouphead');
      const td = el('td', '', `${collapsed.has(g) ? '▸' : '▾'} 📁 ${g || 'Ungrouped'} (${items.length})`);
      td.colSpan = 10;
      td.onclick = () => { collapsed.has(g) ? collapsed.delete(g) : collapsed.add(g); renderSaved(); };
      tr.appendChild(td);
      rows.push(tr);
    }
    if (!collapsed.has(g)) items.forEach((r) => rows.push(buildRow(r)));
  }
  fillBody('saved-rows', rows);
}

function renderDiscord() {
  const q = $('filter').value.toLowerCase();
  $('discord-count').textContent = discordSaved.length.toLocaleString();
  fillBody('discord-rows', discordSaved.filter((r) => matches(r, q)).slice(0, ROW_CAP).map(buildRow));
}

function renderBlocked() {
  $('blocked-count').textContent = blocked.length.toLocaleString();
  const rows = blocked.slice(0, ROW_CAP).map((b) => {
    const tr = el('tr');
    tr.appendChild(el('td', 'icon')).appendChild(el('div', 'noicon'));
    tr.appendChild(el('td', '', keyOf(b)));
    tr.appendChild(el('td', 'motd', b.motd || ''));
    tr.appendChild(el('td', '', b.version || ''));
    tr.appendChild(el('td', '', b.blockedAt ? new Date(b.blockedAt).toLocaleString() : ''));
    const td = el('td', 'actions');
    const un = el('button', 'mini', 'Unblock');
    un.onclick = async () => {
      const list = await window.scanner.unblock(b.ip, b.port);
      blocked = Array.isArray(list) ? list : blocked.filter((x) => keyOf(x) !== keyOf(b));
      renderBlocked();
      note(`${keyOf(b)} unblocked`);
    };
    td.appendChild(un);
    tr.appendChild(td);
    return tr;
  });
  fillBody('blocked-rows', rows);
}

function renderAll() {
  refreshTagFilter();
  renderStats();
  render();
  renderSaved();
  renderDiscord();
  renderBlocked();
}

let renderTimer = null;
function scheduleRender() { // many results can arrive per second; draw at most ~6 times/s
  if (renderTimer) return;
  renderTimer = setTimeout(() => { renderTimer = null; render(); renderStats(); }, 150);
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.onclick = () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    for (const name of ['results', 'saved', 'discord', 'stats', 'blocked']) {
      $('tab-' + name).classList.toggle('hidden', name !== tab.dataset.tab);
    }
    renderStats();
    updateSel();
  };
});

// ---- scan events ----------------------------------------------------------
window.scanner.onEvent((m) => {
  switch (m.type) {
    case 'started':
      $('dbinfo').textContent = 'DB: ' + m.db;
      break;
    case 'progress':
      $('s-scanned').textContent = m.scanned.toLocaleString();
      $('s-total').textContent = m.total.toLocaleString();
      $('s-open').textContent = m.open.toLocaleString();
      $('s-found').textContent = m.found.toLocaleString();
      $('s-rate').textContent = m.rate.toLocaleString();
      $('fill').style.width = (m.total ? (100 * m.scanned) / m.total : 0) + '%';
      if (typeof featProgress === 'function') featProgress(m);
      break;
    case 'result': {
      maybeDog(keyOf(m));
      const i = resultIdx.get(keyOf(m));
      if (i === undefined) {
        addResults([m]);
        onFound();
        if (typeof dayStat === 'function') dayStat(m);
        if (typeof watchNicksIn === 'function') watchNicksIn(m);
        // Only servers new to the list are auto-posted, so rescans never repeat posts.
        if (settings.autoSend && settings.botTokenSet) {
          window.scanner.sendDiscord(m).then((res) => {
            if (res && !res.ok) $('msg').textContent = 'Auto-send failed: ' + res.message;
          });
        }
      } else {
        results[i] = { ...results[i], ...m, offline: false };
        markDirty();
      }
      scheduleRender();
      break;
    }
    case 'error':
      $('msg').textContent = m.message;
      setRunning(false);
      break;
    case 'log':
      if (m.message.trim()) $('msg').textContent = m.message.trim().split('\n').pop();
      break;
    case 'done':
    case 'exit':
      $('hunt-info').classList.add('hidden');
      setRunning(false);
      break;
  }
});

// ---- events from the main process: Discord reactions, tracking ------------
window.scanner.onApp((m) => {
  switch (m.type) {
    case 'discord-saved':
      if (!discordSaved.some((s) => keyOf(s) === keyOf(m.server))) discordSaved.unshift(m.server);
      unlock('star');
      renderDiscord();
      note(`⭐ ${keyOf(m.server)} saved from Discord` + (m.pinned ? ' (pinned)' : ' (could not pin)'));
      break;
    case 'outbox':
      $('outbox').textContent = m.pending > 0 ? `Discord queue: ${m.pending.toLocaleString()} left` : '';
      break;
    case 'discord-removed':
      note(`❌ ${m.ip}:${m.port} removed (deleted from Discord, now blocked)`);
      break;
    case 'blocked': // ❌ from Discord or from the app: block everywhere (idempotent)
      applyBlock(m.entry, m.bookmarks);
      break;
    case 'track-update':
      bookmarks = Array.isArray(m.bookmarks) ? m.bookmarks : bookmarks;
      if (typeof watchNicksIn === 'function') bookmarks.forEach(watchNicksIn);
      renderAll();
      break;
    case 'alert':
      beep();
      note(`📈 ${keyOf(m.server)} online ${m.prev} → ${m.now}`, 15000);
      try {
        new Notification('Online is rising', { body: `${keyOf(m.server)}: ${m.prev} → ${m.now} players` });
      } catch { /* notifications unavailable */ }
      break;
    case 'status':
      beep();
      note((m.up ? '🟢 ' : '🔴 ') + keyOf(m.server) + (m.up ? ' is back online' : ' went offline'), 15000);
      try { new Notification(m.up ? 'Server is back online' : 'Server went offline', { body: keyOf(m.server) }); } catch { /* notifications unavailable */ }
      break;
    case 'update':
      if (typeof showUpdate === 'function') showUpdate(m);
      break;
    case 'update-progress':
      if (typeof updProgress === 'function') updProgress(m);
      break;
    case 'bot-error':
      $('msg').textContent = m.message;
      break;
  }
});

// ---- toolbar --------------------------------------------------------------
const syncScanMode = () => {
  const h = $('hunt').checked;
  $('range').disabled = $('rnd').checked || h; $('rnd').disabled = h; $('cnt').disabled = h;
  $('hunt-n-wrap').classList.toggle('hidden', !h);
};
$('rnd').onchange = syncScanMode;
$('hunt').onchange = syncScanMode;
$('start').onclick = () => {
  // Existing results are kept (they're part of the saved session); use "Clear list" to empty them.
  stoppedByUser = false;
  queueRunning = false;
  startJob(formCfg());
};
$('stop').onclick = () => { stoppedByUser = true; queueRunning = false; window.scanner.stop(); };
$('filter').oninput = renderAll;
$('tagfilter').onchange = () => { tagFilter = $('tagfilter').value; renderAll(); };
$('clear-list').onclick = () => {
  if (results.length && !confirm(T(`Remove all ${results.length} servers from the Results list? (Saved servers are kept.)`))) return;
  results = [];
  selected.clear();
  rebuildIdx();
  markDirty();
  render();
  updateSel();
};
$('save-session').onclick = async () => {
  dirty = false;
  const ok = await window.scanner.sessionSave(sessionData());
  note(ok ? `Session saved ✓ (${results.length} servers)` : 'Could not save the session.', 5000);
};
$('import').onclick = async () => {
  const res = await window.scanner.importJson();
  if (!res || res.canceled) return;
  if (!res.ok) { $('msg').textContent = res.message || 'Import failed.'; return; }
  $('msg').textContent = '';
  const added = addResults(res.servers);
  render();
  const dup = res.servers.length - added;
  note(`Imported ${added} from ${res.file}` + (dup ? `, ${dup} already in the list` : '') + (res.skipped ? `, ${res.skipped} invalid skipped` : ''), 12000);
};
$('export').onclick = () => window.scanner.exportJson(visibleRows);
document.querySelectorAll('th[data-k]').forEach((th) => {
  th.onclick = () => {
    const k = th.dataset.k;
    sortDir = k === sortKey ? -sortDir : 1;
    sortKey = k;
    render();
  };
});

// ---- tags, notes, groups ---------------------------------------------------
function refreshTagFilter() {
  const sel = $('tagfilter');
  const tags = [...new Set(Object.values(meta).flatMap((m) => m.tags))].sort();
  if (tagFilter && !tags.includes(tagFilter)) tagFilter = '';
  const sig = tags.join('|') + '#' + tagFilter;
  if (sel.dataset.sig === sig) return;
  sel.dataset.sig = sig;
  sel.replaceChildren(new Option('All', ''), ...tags.map((t) => new Option('#' + t, t)));
  sel.value = tagFilter;
}

let detailTarget = null;
function drawChart(points) {
  const box = $('d-chart');
  const now = Date.now();
  const pts = points.filter((p) => now - p[0] <= 86400000);
  if (pts.length < 2) {
    box.textContent = 'Not enough data yet. Track the server (🔔) or press Recheck a few times, and the graph fills in.';
    return;
  }
  const W = 300, H = 90, pad = 4;
  const t0 = now - 86400000;
  const maxY = Math.max(1, ...pts.map((p) => p[1]));
  const X = (t) => pad + ((t - t0) / 86400000) * (W - 2 * pad);
  const Y = (v) => H - 14 - (v / maxY) * (H - 26);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const mk = (tag, attrs, text) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; svg.appendChild(e); return e; };
  mk('line', { x1: pad, x2: W - pad, y1: H - 14, y2: H - 14, stroke: '#7a84ad', 'stroke-width': 0.6 });
  const line = pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  mk('polygon', { points: `${X(pts[0][0])},${H - 14} ${line} ${X(pts[pts.length - 1][0])},${H - 14}`, fill: '#4f94ec33' });
  mk('polyline', { points: line, fill: 'none', stroke: '#6db4ff', 'stroke-width': 1.6, 'stroke-linejoin': 'round' });
  const last = pts[pts.length - 1];
  mk('circle', { cx: X(last[0]), cy: Y(last[1]), r: 2.6, fill: '#6db4ff' });
  mk('text', { x: pad, y: 9, fill: '#98a2c8', 'font-size': 8 }, `max ${maxY}`);
  mk('text', { x: W - pad, y: 9, fill: '#98a2c8', 'font-size': 8, 'text-anchor': 'end' }, `now ${last[1]}`);
  mk('text', { x: pad, y: H - 3, fill: '#98a2c8', 'font-size': 8 }, '24 h ago');
  mk('text', { x: W - pad, y: H - 3, fill: '#98a2c8', 'font-size': 8, 'text-anchor': 'end' }, 'now');
  box.replaceChildren(svg);
}
async function openDetail(r) {
  detailTarget = r;
  const m = metaOf(r);
  $('d-title').textContent = keyOf(r);
  $('d-motd').textContent = r.motd || '';
  $('d-tags').value = m.tags.join(', ');
  $('d-group').value = m.group;
  $('d-note').value = m.note;
  const groups = [...new Set(Object.values(meta).map((x) => x.group).filter(Boolean))];
  $('d-groups').replaceChildren(...groups.map((g) => new Option(g)));
  $('d-chart').textContent = 'Loading…';
  $('detail').classList.add('open');
  try { drawChart(await window.scanner.historyGet(r.ip, r.port)); } catch { $('d-chart').textContent = 'No history.'; }
}
$('d-cancel').onclick = () => $('detail').classList.remove('open');
$('detail').onclick = (e) => { if (e.target === $('detail')) $('detail').classList.remove('open'); };
$('d-save').onclick = async () => {
  const r = detailTarget;
  const res = await window.scanner.metaSet(r.ip, r.port, { tags: $('d-tags').value, note: $('d-note').value, group: $('d-group').value });
  if (res && typeof res === 'object') meta = res;
  $('detail').classList.remove('open');
  renderAll();
};

// ---- scan queue + pause / resume ------------------------------------------
function formCfg() {
  return {
    range: $('range').value,
    random: $('rnd').checked && !$('hunt').checked ? (parseInt($('cnt').value, 10) || 0) : 0,
    hunt: $('hunt').checked, huntRounds: parseInt($('hunt-n').value, 10) || 0,
    port: $('port').value, concurrency: $('conc').value, timeout: $('to').value, versions: $('ver').value,
  };
}
const jobLabel = (j) => (j.hunt ? `🎯 smart random${j.huntRounds ? ' ×' + j.huntRounds : ' ∞'}` : j.random ? `${j.random} random IPs` : j.range) + ` · :${j.port}` + (j.versions ? ` · ${j.versions}` : '');
function renderQueue() {
  $('queue-box').classList.toggle('hidden', !queue.length);
  $('queue-run').disabled = running || !queue.length;
  $('queue-list').replaceChildren(...queue.map((j, i) => {
    const c = el('span', 'qjob', jobLabel(j));
    const x = el('button', '', '✕');
    x.title = 'Remove from the queue';
    x.onclick = () => { queue.splice(i, 1); saveQueue(); renderQueue(); };
    c.appendChild(x);
    return c;
  }));
}
function saveQueue() { window.scanner.stateSave(queue); }
function addToQueue(cfg) {
  if (!cfg.range.trim() && !cfg.random && !cfg.hunt) { $('msg').textContent = 'Enter an IP / range first.'; return; }
  queue.push({ ...cfg });
  saveQueue();
  renderQueue();
  note(`Queued: ${jobLabel(cfg)} (${queue.length} in the queue)`);
}
function startJob(cfg) {
  $('msg').textContent = '';
  dogArmed = true;
  setRunning(true);
  window.scanner.start(cfg);
}
function runNext() {
  const job = queue.shift();
  saveQueue();
  renderQueue();
  if (!job) { queueRunning = false; note('Queue finished ✓', 10000); return; }
  note(`Queue: ${jobLabel(job)} (${queue.length} more after this)`, 10000);
  startJob(job);
}
async function refreshResume() {
  let st = null;
  try { st = await window.scanner.resumeState(); } catch { /* none */ }
  resumeInfo = st;
  const b = $('resume');
  if (st && !running) {
    b.textContent = `Resume (${Math.floor((100 * st.scanned) / st.total)}%)`;
    b.title = `${st.scanned.toLocaleString()} / ${st.total.toLocaleString()} already scanned: ${st.cfg.random ? st.cfg.random + ' random IPs' : st.cfg.range}`;
    b.classList.remove('hidden');
  } else {
    b.classList.add('hidden');
  }
}
let resumeInfo = null;
function onScanEnd() {
  if (queueRunning && queue.length >= 0 && !stoppedByUser) { setTimeout(runNext, 400); return; }
  queueRunning = false;
  renderQueue();
  setTimeout(refreshResume, 500);
}
let stoppedByUser = false;
$('queue-add').onclick = () => addToQueue(formCfg());
$('queue-clear').onclick = () => { queue = []; saveQueue(); renderQueue(); };
$('queue-run').onclick = () => { if (running || !queue.length) return; stoppedByUser = false; queueRunning = true; runNext(); };
$('resume').onclick = () => {
  const st = resumeInfo;
  if (!st) return;
  stoppedByUser = false;
  const c = st.cfg;
  const cfg = c.random
    ? { ...c, random: Math.max(1, st.total - st.scanned), offset: 0 }
    : { ...c, offset: Math.max(0, st.scanned - (parseInt(c.concurrency, 10) || 1000)) };
  $('range').value = c.range || $('range').value;
  startJob(cfg);
};

// ---- stats: where are the servers? ----------------------------------------
function subnetOf(ip, bits) {
  const p = ip.split('.');
  return bits === 16 ? `${p[0]}.${p[1]}.0.0/16` : `${p[0]}.${p[1]}.${p[2]}.0/24`;
}
function renderStats() {
  if ($('tab-stats').classList.contains('hidden')) return;
  const bits = parseInt($('stats-mask').value, 10) || 24;
  const map = new Map();
  for (const r of results) {
    const k = subnetOf(r.ip, bits);
    const e = map.get(k) || { servers: 0, players: 0 };
    e.servers++;
    e.players += r.online || 0;
    map.set(k, e);
  }
  const top = [...map.entries()].sort((a, b) => b[1].servers - a[1].servers || b[1].players - a[1].players).slice(0, 100);
  $('stats-tip').textContent = top.length
    ? `Busiest ${bits === 24 ? '/24' : '/16'}: ${top[0][0]} with ${top[0][1].servers} server${top[0][1].servers === 1 ? '' : 's'}. ` + (bits === 24 ? 'Hosts keep servers close together, so scanning the whole /16 around a hot spot often finds more.' : '')
    : 'No servers in the list yet. Run a scan first.';
  const rows = top.map(([net, e]) => {
    const tr = el('tr');
    tr.appendChild(el('td', '', net));
    tr.appendChild(el('td', '', String(e.servers)));
    tr.appendChild(el('td', '', String(e.players)));
    const td = el('td', 'actions');
    const mkBtn = (label, range, add) => {
      const b = el('button', 'mini', label);
      b.onclick = () => {
        if (add) { addToQueue({ ...formCfg(), range, random: 0 }); return; }
        if (running) { $('msg').textContent = 'A scan is already running. Use + Queue.'; return; }
        $('rnd').checked = false; $('range').disabled = false; $('range').value = range;
        startJob({ ...formCfg(), range, random: 0 });
      };
      return b;
    };
    td.append(mkBtn('Scan', net, false), mkBtn('Scan its /16', net.split('.').slice(0, 2).join('.') + '.0.0/16', false), mkBtn('+ Queue', net, true));
    tr.appendChild(td);
    return tr;
  });
  $('stats-rows').replaceChildren(...rows);
}
$('stats-mask').onchange = renderStats;

// ---- settings dialog ------------------------------------------------------
function applyScanDefaults() {
  document.body.classList.toggle('no-mascot', settings.showMascot === false);
  if (settings.port) $('port').value = settings.port;
  if (settings.concurrency) $('conc').value = settings.concurrency;
  if (settings.timeout) $('to').value = settings.timeout;
}
function fillSettingsForm() {
  $('set-token').value = '';
  $('token-state').textContent = settings.botTokenSet ? '(saved ✓)' : '(not set)';
  $('set-channel').value = settings.channelId || '';
  $('set-role').value = settings.roleId || '';
  $('set-allowed').value = settings.allowedUsers || '';
  $('set-auto').checked = !!settings.autoSend;
  $('set-tint').value = settings.trackInterval;
  $('set-tinc').value = settings.trackMinIncrease;
  $('set-tcool').value = settings.trackCooldown;
  $('set-mcdir').value = settings.mcDir || '';
  $('set-dog').value = settings.dogMode || 'scan';
  $('set-mascot').checked = settings.showMascot !== false;
  $('set-tray').checked = settings.closeToTray !== false;
  $('set-hat').value = hatSetting();
  $('set-lang').value = window.I18N.lang;
  $('set-rate').checked = rateEnabled();
  $('set-watchall').checked = !!settings.watchAll;
  $('set-watchdc').checked = settings.watchDiscord !== false;
  $('set-updchk').checked = settings.updateCheck !== false;
  updateSecretsUI();
  $('set-port').value = settings.port;
  $('set-conc').value = settings.concurrency;
  $('set-to').value = settings.timeout;
  $('settings-msg').textContent = '';
  $('test-result').textContent = '';
}
async function saveForm() {
  try { localStorage.setItem('tsike-hat', $('set-hat').value); } catch { /* ignore */ }
  try { localStorage.setItem('tsike-rate', $('set-rate').checked ? 'on' : 'off'); } catch { /* ignore */ }
  refreshSeason();
  const res = await window.scanner.setSettings({
    lang: $('set-lang').value,
    botToken: $('set-token').value,
    channelId: $('set-channel').value,
    roleId: $('set-role').value,
    allowedUsers: $('set-allowed').value,
    autoSend: $('set-auto').checked,
    trackInterval: $('set-tint').value,
    trackMinIncrease: $('set-tinc').value,
    trackCooldown: $('set-tcool').value,
    mcDir: $('set-mcdir').value,
    dogMode: $('set-dog').value,
    showMascot: $('set-mascot').checked,
    closeToTray: $('set-tray').checked,
    watchAll: $('set-watchall').checked,
    watchDiscord: $('set-watchdc').checked,
    updateCheck: $('set-updchk').checked,
    port: $('set-port').value,
    concurrency: $('set-conc').value,
    timeout: $('set-to').value,
  });
  if (!res || !res.ok) {
    $('settings-msg').textContent = (res && res.message) || 'Could not save settings.';
    return false;
  }
  settings = res.settings;
  $('set-token').value = '';
  $('token-state').textContent = settings.botTokenSet ? '(saved ✓)' : '(not set)';
  applyScanDefaults();
  if ($('set-lang').value !== window.I18N.lang) window.I18N.set($('set-lang').value);
  return true;
}
$('settings-btn').onclick = () => { fillSettingsForm(); $('modal').classList.add('open'); };
$('set-cancel').onclick = () => $('modal').classList.remove('open');
$('modal').onclick = (e) => { if (e.target === $('modal')) $('modal').classList.remove('open'); };
$('set-mcdir-pick').onclick = async () => {
  const dir = await window.scanner.pickMcDir();
  if (dir) $('set-mcdir').value = dir;
};
$('set-ratenow').onclick = () => { $('modal').classList.remove('open'); openRate(); };
$('set-dogtest').onclick = () => showDog('123.45.67.89:25565');
$('set-test').onclick = async () => {
  const out = $('test-result');
  out.style.color = 'var(--mut)';
  out.textContent = 'Testing…';
  if (!(await saveForm())) { out.textContent = ''; return; }
  const res = await window.scanner.testBot();
  out.style.color = res.ok ? 'var(--acc)' : 'var(--bad)';
  out.textContent = res.message;
};
$('set-save').onclick = async () => {
  if (await saveForm()) $('modal').classList.remove('open');
};

// ---- startup: restore everything saved last time ---------------------------
window.scanner.getSettings().then((s) => { settings = s || {}; applyScanDefaults(); });
window.scanner.bookmarksLoad().then((list) => { bookmarks = Array.isArray(list) ? list : []; renderAll(); });
window.scanner.metaLoad().then((m) => { meta = m && typeof m === 'object' ? m : {}; renderAll(); });
window.scanner.stateLoad().then((st) => { queue = (st && st.queue) || []; renderQueue(); });
refreshResume();
refreshSeason();
{ const s0 = rollSecret(); if (s0) { setPet('mascot-pet', 'mascot-img', s0); foundSecret(s0); } }
scheduleRating();
updateSecretsUI();
applyPlatinum(); checkAch(); moodCheck(true); petUI(); updateSel();
setInterval(() => { moodCheck(); schedulePetUI(); }, 60000);
window.scanner.blockedList().then((list) => { blocked = Array.isArray(list) ? list : []; renderBlocked(); });
window.scanner.discordSaved().then((list) => { discordSaved = Array.isArray(list) ? list : []; renderDiscord(); });
window.scanner.sessionLoad().then((s) => {
  if (s && Array.isArray(s.results)) {
    results = s.results;
    rebuildIdx();
    copied = new Set(s.copied || []);
    renderAll();
    if (results.length) note(`Restored ${results.length} servers from your last session`, 6000);
  }
});
