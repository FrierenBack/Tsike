// Parses and sanitizes a minecraft-servers.json file (as written by "Export shown").
// The file is untrusted input: every field is type-checked and clipped here, so
// the UI never receives anything it doesn't expect.

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const FAVICON = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const MAX_ENTRIES = 100000;

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseServers(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (data && !Array.isArray(data) && Array.isArray(data.servers)) data = data.servers;
  if (!Array.isArray(data)) throw new Error('Expected a JSON list of servers.');
  return sanitizeServers(data);
}

// Also used to re-validate the saved session when the app starts.
function sanitizeServers(data) {
  const servers = [];
  const seen = new Set();
  let skipped = 0;
  for (const r of data.slice(0, MAX_ENTRIES)) {
    const port = r && Number.isInteger(r.port) ? r.port : null;
    if (!r || typeof r.ip !== 'string' || !IPV4.test(r.ip) || port === null || port < 1 || port > 65535) {
      skipped++;
      continue;
    }
    const key = `${r.ip}:${port}`;
    if (seen.has(key)) { skipped++; continue; }
    seen.add(key);
    servers.push({
      ip: r.ip,
      port,
      motd: str(r.motd, 2000),
      version: str(r.version, 200),
      protocol: num(r.protocol),
      mc_version: str(r.mc_version, 100),
      online: num(r.online),
      max: num(r.max),
      sample: Array.isArray(r.sample) ? r.sample.filter((x) => typeof x === 'string').slice(0, 50).map((x) => x.slice(0, 64)) : [],
      favicon: typeof r.favicon === 'string' && r.favicon.length < 100000 && FAVICON.test(r.favicon) ? r.favicon : null,
      latency_ms: num(r.latency_ms),
      last_seen: num(r.last_seen),
    });
  }
  skipped += Math.max(0, data.length - MAX_ENTRIES);
  return { servers, skipped };
}

module.exports = { parseServers, sanitizeServers };
