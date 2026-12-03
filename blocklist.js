// Servers the user pressed ❌ on. They are blocked for good: never shown again in
// scan results, never pinged by the scanner, dropped from imports / saved sessions.
// The user can still undo it from the "Blocked" tab.

const fs = require('fs');

class Blocklist {
  constructor(file) {
    this.file = file;
    this.map = {};
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (d && typeof d === 'object' && !Array.isArray(d)) this.map = d;
    } catch { /* first run */ }
  }

  _save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.map), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  has(ip, port) { return `${ip}:${port}` in this.map; }

  add(server) {
    const entry = {
      ip: server.ip,
      port: server.port,
      motd: typeof server.motd === 'string' ? server.motd.slice(0, 300) : '',
      version: typeof server.version === 'string' ? server.version.slice(0, 100) : '',
      blockedAt: Date.now(),
    };
    this.map[`${entry.ip}:${entry.port}`] = entry;
    this._save();
    return entry;
  }

  remove(ip, port) {
    delete this.map[`${ip}:${port}`];
    this._save();
  }

  list() { return Object.values(this.map).sort((a, b) => b.blockedAt - a.blockedAt); }
  keys() { return Object.keys(this.map); }
  size() { return Object.keys(this.map).length; }
}

module.exports = { Blocklist };
