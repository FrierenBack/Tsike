// Decides what to do with a tracked server after a re-check.
//   fresh: the new status (object) or null when the server did not answer
//   entry: the stored bookmark (has lastOnline / lastAlertAt from earlier checks)
// An alert fires when the online count went up by >= minIncrease since the last
// check and the per-server cooldown has passed. The very first check only sets
// the baseline, so tracking a server never alerts immediately.

const FIELDS = ['motd', 'version', 'protocol', 'mc_version', 'online', 'max', 'sample', 'favicon', 'latency_ms', 'last_seen'];

function evaluate(entry, fresh, now, { minIncrease = 1, cooldownMs = 600000 } = {}) {
  if (!fresh) return { update: { offline: true }, alert: null };
  const update = { offline: false };
  for (const f of FIELDS) if (f in fresh) update[f] = fresh[f];
  const prev = entry.lastOnline;
  const cur = fresh.online;
  let alert = null;
  if (typeof cur === 'number') {
    update.lastOnline = cur;
    if (typeof prev === 'number' && cur - prev >= minIncrease && now - (entry.lastAlertAt || 0) >= cooldownMs) {
      alert = { prev, now: cur };
      update.lastAlertAt = now;
    }
  }
  return { update, alert };
}

module.exports = { evaluate };
