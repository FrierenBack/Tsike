// Keeps track of the messages the bot has posted and reacts to ⭐ / ❌ from people
// (in Discord) and from the app's own ⭐ / ❌ buttons.
//   ⭐ -> message is pinned, server goes to "Saved on Discord" (kept across restarts)
//   ❌ -> message is deleted from the channel, server is dropped and blocked for good
// Only messages recorded in the store (i.e. posted by this bot) are ever touched.
//
// Reaction polling scales to thousands of messages: a quick look at the newest 100
// every poll, plus a full sweep (paging back through the channel with `before`) every
// SWEEP_EVERY polls, which goes back as far as the oldest message we still track.

const fs = require('fs');
const { STAR, CROSS, othersReacted, cleanServer } = require('./bot');

const SWEEP_EVERY = 9;      // polls (the app polls every 5 s -> a sweep roughly every 45 s)
const MAX_SWEEP_PAGES = 400; // 400 x 100 = 40,000 channel messages per sweep, at most
const PAGE = 100;

const keyOf = (s) => `${s.ip}:${s.port}`;
const older = (a, b) => (BigInt(a) < BigInt(b) ? a : b);

class DiscordSync {
  // getBot(): DiscordBot | null     getAllowed(): string[] of user IDs (empty = anyone)
  // onCross(server): called whenever a server is rejected with ❌ (from Discord)
  constructor({ storePath, getBot, getAllowed = () => [], emit = () => {}, onCross = () => {} }) {
    this.storePath = storePath;
    this.getBot = getBot;
    this.getAllowed = getAllowed;
    this.emit = emit;
    this.onCross = onCross;
    this.messages = {};
    this.polling = false;
    this.pollCount = 0;
    this.saveTimer = null;
    this._load();
  }

  _load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
      if (d && typeof d.messages === 'object') this.messages = d.messages;
    } catch { this.messages = {}; }
  }

  // Writes are batched (a bulk run can post thousands of messages) and flushed on quit.
  _save() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.flush(); }, 1500);
  }

  flush() {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    const tmp = this.storePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ messages: this.messages }), 'utf8');
    fs.renameSync(tmp, this.storePath);
  }

  find(ip, port) {
    return Object.entries(this.messages).filter(([, m]) => m.server.ip === ip && m.server.port === port);
  }

  savedServers() {
    return Object.entries(this.messages)
      .filter(([, m]) => m.status === 'saved')
      .map(([id, m]) => ({ ...m.server, messageId: m.local ? null : id }));
  }

  async post(server) {
    const bot = this.getBot();
    if (!bot) throw new Error('Set the bot token and channel in Settings first.');
    const msg = await bot.postServer(server);
    this.messages[msg.id] = { server: this._slim(server), status: 'pending', postedAt: Date.now() };
    this._save();
    return msg.id;
  }

  _slim(server) {
    const s = cleanServer(server);
    return s;
  }

  // App-side ⭐ : same effect as someone reacting ⭐ in Discord (pin + "Saved on Discord").
  // A server that was never posted is posted first. Without a bot it is saved locally only.
  async star(server) {
    const s = this._slim(server);
    const bot = this.getBot();
    let [id, rec] = this.find(s.ip, s.port)[0] || [];
    if (rec && rec.local && bot) { delete this.messages[id]; rec = null; } // upgrade a local-only record
    if (!rec) {
      if (bot) {
        id = await this.post(s);
        rec = this.messages[id];
      } else {
        id = 'local:' + keyOf(s);
        rec = this.messages[id] = { server: s, status: 'pending', local: true, postedAt: Date.now() };
      }
    }
    let pinned = !!rec.pinned;
    let pinError = '';
    if (!rec.local && bot && !pinned) {
      try { await bot.pin(id); pinned = true; } catch (e) { pinError = e.message; }
    }
    rec.status = 'saved';
    rec.pinned = pinned;
    this._save();
    return { server: { ...rec.server, messageId: rec.local ? null : id }, pinned, local: !!rec.local, pinError };
  }

  // App-side ❌ : deletes the Discord message(s) for this server and forgets it.
  // The caller blocks the server. A failed delete is reported but does not stop the rest.
  async cross(server) {
    const { ip, port } = this._slim(server);
    const bot = this.getBot();
    let deleted = 0;
    let error = '';
    for (const [id, rec] of this.find(ip, port)) {
      if (!rec.local && bot) {
        try { await bot.deleteMessage(id); deleted++; } catch (e) { error = e.message; }
      }
      delete this.messages[id];
    }
    this._save();
    return { deleted, error };
  }

  async _authorized(bot, messageId, emoji) {
    const allowed = this.getAllowed();
    if (!allowed.length) return true;
    const users = await bot.reactors(messageId, emoji);
    return (users || []).some((u) => !u.bot && allowed.includes(u.id));
  }

  // Applies ⭐ / ❌ found on a batch of channel messages to the ones we track.
  async _handle(bot, msgs) {
    for (const msg of msgs) {
      const rec = this.messages[msg.id];
      if (!rec || rec.local) continue;
      if (othersReacted(msg, CROSS) && await this._authorized(bot, msg.id, CROSS)) {
        await bot.deleteMessage(msg.id);
        delete this.messages[msg.id];
        this._save();
        this.onCross(rec.server);
        this.emit({ type: 'discord-removed', ip: rec.server.ip, port: rec.server.port, messageId: msg.id });
        continue;
      }
      if (rec.status === 'pending' && othersReacted(msg, STAR) && await this._authorized(bot, msg.id, STAR)) {
        let pinned = true;
        try { await bot.pin(msg.id); } catch (e) { pinned = false; this.emit({ type: 'bot-error', message: 'Could not pin: ' + e.message }); }
        rec.status = 'saved';
        rec.pinned = pinned;
        this._save();
        this.emit({ type: 'discord-saved', server: { ...rec.server, messageId: msg.id }, pinned });
      }
    }
  }

  async poll(forceSweep = false) {
    const bot = this.getBot();
    if (!bot || this.polling) return;
    const ids = Object.keys(this.messages).filter((id) => !this.messages[id].local);
    if (!ids.length) return;
    this.polling = true;
    try {
      const sweep = forceSweep || this.pollCount++ % SWEEP_EVERY === 0;
      const oldest = sweep ? ids.reduce(older) : null;
      let before = '';
      for (let page = 0; page < (sweep ? MAX_SWEEP_PAGES : 1); page++) {
        const msgs = await bot.listRecent(PAGE, before);
        if (!msgs.length) break;
        await this._handle(bot, msgs);
        const last = msgs[msgs.length - 1].id; // newest first -> last is the oldest on this page
        if (!sweep || msgs.length < PAGE || BigInt(last) <= BigInt(oldest)) break;
        before = last;
      }
      if (sweep) {
        // Pinned (saved) messages further back than the sweep cap are still reachable via the pin list.
        try { await this._handle(bot, await bot.listPins()); } catch { /* best effort */ }
      }
    } finally {
      this.polling = false;
    }
  }
}

module.exports = { DiscordSync };
