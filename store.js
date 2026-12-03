// Small JSON file store with debounced, atomic writes (tmp + rename).
// Used for tags/notes/groups (meta), online history and app state.
const fs = require('fs');

class JsonStore {
  constructor(file, fallback) {
    this.file = file;
    this.timer = null;
    try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.data = null; }
    if (this.data === null || typeof this.data !== 'object') this.data = fallback;
  }
  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; try { this.flush(); } catch { /* folder gone or disk full: retry on next change */ } }, 2000);
  }
  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data), 'utf8');
    fs.renameSync(tmp, this.file);
  }
}

const KEY = /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/;
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

// ip:port -> { tags: [...], note, group }
class Meta {
  constructor(file) { this.s = new JsonStore(file, {}); }
  all() { return this.s.data; }
  set(ip, port, m) {
    const key = `${ip}:${port}`;
    if (!KEY.test(key)) return this.s.data;
    const tags = [...new Set((Array.isArray(m.tags) ? m.tags : String(m.tags || '').split(','))
      .map((t) => clip(t, 24).toLowerCase()).filter(Boolean))].slice(0, 12);
    const note = clip(m.note, 500);
    const group = clip(m.group, 40);
    if (!tags.length && !note && !group) delete this.s.data[key];
    else this.s.data[key] = { tags, note, group };
    this.s.save();
    return this.s.data;
  }
  remove(ip, port) { delete this.s.data[`${ip}:${port}`]; this.s.save(); }
  flush() { this.s.flush(); }
}

// ip:port -> [[timeMs, online, max], ...]  (kept 7 days, at most MAX points)
const MAX = 700, KEEP_MS = 7 * 86400000, MIN_GAP = 4 * 60000;
class History {
  constructor(file) { this.s = new JsonStore(file, {}); }
  record(ip, port, online, max, now = Date.now()) {
    const key = `${ip}:${port}`;
    if (!KEY.test(key) || !Number.isFinite(online)) return;
    const arr = this.s.data[key] || (this.s.data[key] = []);
    const last = arr[arr.length - 1];
    if (last && now - last[0] < MIN_GAP && last[1] === online) return;
    arr.push([now, online | 0, max | 0]);
    while (arr.length > MAX || (arr.length && now - arr[0][0] > KEEP_MS)) arr.shift();
    this.s.save();
  }
  get(ip, port) { return this.s.data[`${ip}:${port}`] || []; }
  remove(ip, port) { delete this.s.data[`${ip}:${port}`]; this.s.save(); }
  flush() { this.s.flush(); }
}

module.exports = { JsonStore, Meta, History };
