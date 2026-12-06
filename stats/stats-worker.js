// Tsike! anonymous usage counter - a tiny Cloudflare Worker (free plan is enough).
// Setup: see STATS.md. It needs one KV namespace bound as STATS and one secret called STATS_KEY.
//
// POST /ping   body: {"app":"tsike","id":"<random uuid>","v":"2.6.0","lang":"en","os":"win32"}
//   -> remembers: first day seen, last day seen, version, language, os. The IP address is NOT stored.
// GET  /stats?key=<STATS_KEY>  -> totals for you: unique users, active today / 7 days / 30 days, per version, per language.

const DAY = 86400000;
const today = () => new Date().toISOString().slice(0, 10);
const json = (o, status = 200) => new Response(JSON.stringify(o, null, 2), { status, headers: { 'content-type': 'application/json' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (req.method === 'POST' && url.pathname === '/ping') {
      let b;
      try { b = await req.json(); } catch { return new Response('bad request', { status: 400 }); }
      const id = String((b && b.id) || '');
      const v = String((b && b.v) || '');
      if (b.app !== 'tsike' || !/^[0-9a-f-]{36}$/i.test(id) || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v)) return new Response('bad request', { status: 400 });
      const lang = ['en', 'uk'].includes(b.lang) ? b.lang : 'en';
      const os = /^[a-z0-9]{2,10}$/.test(String(b.os || '')) ? String(b.os) : 'other';
      const key = 'u:' + id;
      const old = await env.STATS.getWithMetadata(key);
      const day = today();
      if (old.metadata && old.metadata.last === day && old.metadata.v === v) return new Response('ok');   // already counted today
      await env.STATS.put(key, '1', { metadata: { first: (old.metadata && old.metadata.first) || day, last: day, v, lang, os } });
      return new Response('ok');
    }

    if (req.method === 'GET' && url.pathname === '/stats') {
      if (!env.STATS_KEY || url.searchParams.get('key') !== env.STATS_KEY) return new Response('forbidden', { status: 403 });
      const now = Date.now();
      const since = (n) => new Date(now - n * DAY).toISOString().slice(0, 10);
      const out = { unique_users: 0, active_today: 0, active_7_days: 0, active_30_days: 0, new_last_7_days: 0, versions: {}, languages: {}, systems: {} };
      let cursor;
      do {
        const page = await env.STATS.list({ prefix: 'u:', cursor });
        for (const k of page.keys) {
          const m = k.metadata || {};
          out.unique_users++;
          if (m.last === today()) out.active_today++;
          if (m.last >= since(7)) out.active_7_days++;
          if (m.last >= since(30)) out.active_30_days++;
          if (m.first >= since(7)) out.new_last_7_days++;
          if (m.last >= since(30)) {
            out.versions[m.v] = (out.versions[m.v] || 0) + 1;
            out.languages[m.lang] = (out.languages[m.lang] || 0) + 1;
            out.systems[m.os] = (out.systems[m.os] || 0) + 1;
          }
        }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return json(out);
    }

    return new Response('Tsike! counter', { status: 200 });
  },
};
