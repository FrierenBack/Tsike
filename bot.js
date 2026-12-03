// Minimal Discord bot client (REST only, no dependencies, Node 18+ fetch/FormData).
// Used to post found servers into one channel, add ⭐/❌ reactions, pin, delete,
// and post "player count is rising" alerts that ping a role.

const STAR = '⭐';
const CROSS = '❌';
const SNOWFLAKE = /^\d{15,25}$/;
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const FAVICON = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (v, n, empty = '?') => {
  const s = v == null || String(v).trim() === '' ? empty : String(v);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

// Validates a server object coming from the UI before it is put into a message.
function cleanServer(s) {
  if (!s || typeof s.ip !== 'string' || !IPV4.test(s.ip)) throw new Error('Invalid server IP.');
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) throw new Error('Invalid server port.');
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  let favicon = null;
  if (typeof s.favicon === 'string' && s.favicon.length < 100000 && FAVICON.test(s.favicon)) favicon = s.favicon;
  return {
    ip: s.ip,
    port: s.port,
    motd: typeof s.motd === 'string' ? s.motd.slice(0, 2000) : '',
    version: typeof s.version === 'string' ? s.version.slice(0, 200) : '',
    mc_version: typeof s.mc_version === 'string' ? s.mc_version.slice(0, 100) : '',
    online: num(s.online),
    max: num(s.max),
    latency_ms: num(s.latency_ms),
    last_seen: num(s.last_seen),
    favicon,
  };
}

// true if somebody other than the bot itself has added this emoji to the message
function othersReacted(message, emoji) {
  const r = (message && message.reactions || []).find((x) => x.emoji && x.emoji.name === emoji);
  return !!r && r.count - (r.me ? 1 : 0) > 0;
}

class DiscordBot {
  constructor({ token, channelId, roleId = '', apiBase = 'https://discord.com/api/v10', gapMs = 350 }) {
    token = String(token || '').trim().replace(/^Bot\s+/i, '');
    if (!token) throw new Error('Bot token is empty.');
    if (!SNOWFLAKE.test(String(channelId))) throw new Error('Channel ID must be a number (Discord snowflake).');
    if (roleId && !SNOWFLAKE.test(String(roleId))) throw new Error('Role ID must be a number (Discord snowflake).');
    this.token = token;
    this.channelId = String(channelId);
    this.roleId = roleId ? String(roleId) : '';
    this.apiBase = apiBase;
    this.gapMs = gapMs;
    this.high = [];          // reactions, deletes, pins, polling: quick things
    this.low = [];           // posting servers: one whole "post + ⭐ + ❌" unit per entry
    this.running = false;
    this.streak = 0;
    this.postsPending = 0;
  }

  // One request at a time with a small gap (rate limits). Two lanes: a post unit (message, then
  // its ⭐ and ❌) always finishes before the next post starts, and quick jobs such as deleting a
  // ❌ server or checking reactions slip in between posts, so a backlog of 1000 posts never
  // blocks them. After 2 quick jobs in a row one post is let through, so posting never starves.
  _enqueue(fn, lane = 'high') {
    return new Promise((resolve, reject) => {
      (lane === 'low' ? this.low : this.high).push({ fn, resolve, reject });
      this._pump();
    });
  }

  async _pump() {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        let job;
        if (this.high.length && (this.streak < 2 || !this.low.length)) { job = this.high.shift(); this.streak++; }
        else if (this.low.length) { job = this.low.shift(); this.streak = 0; }
        else break;
        try { job.resolve(await job.fn()); } catch (e) { job.reject(e); }
        await sleep(this.gapMs);
      }
    } finally {
      this.running = false;
    }
  }

  // Number of servers still waiting to be posted (including the one being posted now).
  pending() { return this.postsPending; }

  async _call(method, path, { json, form } = {}, attempt = 0) {
    const headers = { Authorization: `Bot ${this.token}`, 'User-Agent': 'DiscordBot (mc-scanner, 1.0)' };
    let body;
    if (form) body = form;
    else if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    const res = await fetch(this.apiBase + path, { method, headers, body, signal: AbortSignal.timeout(15000) });
    if (res.status === 429 && attempt < 3) {
      let wait = 1500;
      try { wait = Math.min(15000, (await res.json()).retry_after * 1000 || 1500); } catch { /* default */ }
      await sleep(wait);
      return this._call(method, path, { json, form }, attempt + 1);
    }
    if (res.status === 204) return null;
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) {
      const err = new Error(`Discord ${res.status}: ${(data && data.message) || text.slice(0, 200) || res.statusText}`);
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }

  api(method, path, opts) { return this._enqueue(() => this._call(method, path, opts)); }

  async test() {
    const me = await this.api('GET', '/users/@me');
    const ch = await this.api('GET', `/channels/${this.channelId}`);
    return { botId: me.id, botName: me.username, channelName: ch.name || String(ch.id) };
  }

  // Sends a message; attaches the server icon as the embed thumbnail when there is one.
  _send(payload, favicon) { return this._enqueue(() => this._sendNow(payload, favicon)); }

  async _sendNow(payload, favicon) {
    if (favicon) {
      const buf = Buffer.from(FAVICON.exec(favicon)[1], 'base64');
      payload.embeds[0].thumbnail = { url: 'attachment://icon.png' };
      payload.attachments = [{ id: 0, filename: 'icon.png' }];
      const form = new FormData();
      form.append('payload_json', JSON.stringify(payload));
      form.append('files[0]', new Blob([buf], { type: 'image/png' }), 'icon.png');
      return this._call('POST', `/channels/${this.channelId}/messages`, { form });
    }
    return this._call('POST', `/channels/${this.channelId}/messages`, { json: payload });
  }

  _embed(s, color) {
    return {
      title: clip(`${s.ip}:${s.port}`, 250),
      description: clip(s.motd, 500, '—'),
      color,
      fields: [
        { name: 'Version', value: clip(s.mc_version || s.version, 100), inline: true },
        { name: 'Players', value: `${s.online ?? '?'} / ${s.max ?? '?'}`, inline: true },
        { name: 'Ping', value: s.latency_ms != null ? `${s.latency_ms} ms` : '?', inline: true },
      ],
    };
  }

  // Posts a found server. The IP sits in a code block, which Discord shows with a copy button.
  async postServer(server) {
    const s = cleanServer(server);
    const payload = {
      content: '```\n' + `${s.ip}:${s.port}` + '\n```',
      allowed_mentions: { parse: [] },
      embeds: [this._embed(s, 0x4ade80)],
    };
    this.postsPending++;
    // 1. send the IP  2. put ⭐ and ❌ on it  3. only then the next server (see _pump)
    return this._enqueue(async () => {
      const msg = await this._sendNow(payload, s.favicon);
      for (const emoji of [STAR, CROSS]) {
        await sleep(this.gapMs);
        try { await this._call('PUT', `/channels/${this.channelId}/messages/${msg.id}/reactions/${encodeURIComponent(emoji)}/@me`); } catch { /* the post itself still worked */ }
      }
      return msg;
    }, 'low').finally(() => { this.postsPending--; });
  }

  // "Players are going up" alert; pings the configured role (and only that role).
  async postAlert(server, prev, now) {
    const s = cleanServer(server);
    const ping = this.roleId ? `<@&${this.roleId}> ` : '';
    const payload = {
      content: `${ping}📈 Online is rising on \`${s.ip}:${s.port}\`: ${Number(prev)} → ${Number(now)}`,
      allowed_mentions: this.roleId ? { roles: [this.roleId] } : { parse: [] },
      embeds: [this._embed(s, 0xfbbf24)],
    };
    return this._send(payload, s.favicon);
  }

  async postStatus(server, up) {
    const s = cleanServer(server);
    const payload = {
      content: `${up ? '🟢 Back online' : '🔴 Went offline'}: \`${s.ip}:${s.port}\``,
      allowed_mentions: { parse: [] },
      embeds: [this._embed(s, up ? 0x34d399 : 0xef4444)],
    };
    return this._send(payload, s.favicon);
  }

  addReaction(messageId, emoji) {
    return this.api('PUT', `/channels/${this.channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`);
  }

  // Newest first. Pass the id of the last message of the previous page as `before` to go further back.
  listRecent(limit = 100, before = '') {
    return this.api('GET', `/channels/${this.channelId}/messages?limit=${limit}${before ? '&before=' + encodeURIComponent(before) : ''}`);
  }

  async listPins() {
    const out = [];
    let before = '';
    for (let page = 0; page < 6; page++) {
      let res;
      try {
        res = await this.api('GET', `/channels/${this.channelId}/messages/pins?limit=50${before ? '&before=' + encodeURIComponent(before) : ''}`);
      } catch (e) {
        if (e.status === 404 && page === 0) return this.api('GET', `/channels/${this.channelId}/pins`); // old API
        throw e;
      }
      const items = (res && res.items) || [];
      for (const it of items) if (it.message) out.push(it.message);
      if (!res || !res.has_more || !items.length) break;
      before = items[items.length - 1].pinned_at;
    }
    return out;
  }

  async pin(messageId) {
    try {
      await this.api('PUT', `/channels/${this.channelId}/messages/pins/${messageId}`);
    } catch (e) {
      if (e.status !== 404) throw e;
      await this.api('PUT', `/channels/${this.channelId}/pins/${messageId}`); // old API
    }
  }

  async deleteMessage(messageId) {
    try {
      await this.api('DELETE', `/channels/${this.channelId}/messages/${messageId}`);
    } catch (e) {
      if (e.status !== 404) throw e; // already gone is fine
    }
  }

  reactors(messageId, emoji) {
    return this.api('GET', `/channels/${this.channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}?limit=100`);
  }
}

module.exports = { DiscordBot, othersReacted, cleanServer, STAR, CROSS, SNOWFLAKE };
