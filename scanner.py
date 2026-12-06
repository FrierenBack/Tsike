#!/usr/bin/env python3
"""
Async Minecraft (Java Edition) server scanner.

Scans IPv4 ranges for an open TCP port (default 25565), performs the Minecraft
"Server List Ping" handshake, and stores MOTD / version / player count in
SQLite (and optionally JSON).

Only scan networks you own or have permission to scan.

Emits JSON lines on stdout so the Electron UI can follow along:
  {"type": "progress", "scanned": N, "total": T, "open": O, "found": F, "rate": R}
  {"type": "result", ...server fields...}
  {"type": "done"} / {"type": "error", "message": "..."}
"""
import argparse
import asyncio
import ipaddress
import json
import os
import itertools
import random
import re
import signal
import sqlite3
import struct
import sys
import time

MAX_RESPONSE = 2 * 1024 * 1024  # status JSON incl. favicon is normally < 100 KB
COLOR_RE = re.compile(r"§.")

# Java Edition protocol number -> release name(s). Unknown numbers fall back to "".
PROTOCOLS = {
    4: "1.7.2-1.7.5", 5: "1.7.6-1.7.10", 47: "1.8.x", 107: "1.9", 108: "1.9.1",
    109: "1.9.2", 110: "1.9.3-1.9.4", 210: "1.10.x", 315: "1.11", 316: "1.11.1-1.11.2",
    335: "1.12", 338: "1.12.1", 340: "1.12.2", 393: "1.13", 401: "1.13.1", 404: "1.13.2",
    477: "1.14", 480: "1.14.1", 485: "1.14.2", 490: "1.14.3", 498: "1.14.4",
    573: "1.15", 575: "1.15.1", 578: "1.15.2", 735: "1.16", 736: "1.16.1", 751: "1.16.2",
    753: "1.16.3", 754: "1.16.4-1.16.5", 755: "1.17", 756: "1.17.1", 757: "1.18-1.18.1",
    758: "1.18.2", 759: "1.19", 760: "1.19.1-1.19.2", 761: "1.19.3", 762: "1.19.4",
    763: "1.20-1.20.1", 764: "1.20.2", 765: "1.20.3-1.20.4", 766: "1.20.5-1.20.6",
    767: "1.21-1.21.1", 768: "1.21.2-1.21.3", 769: "1.21.4", 770: "1.21.5", 771: "1.21.6",
    772: "1.21.7-1.21.8", 773: "1.21.9-1.21.10",
}



# ---------------------------------------------------------------- protocol --
def pack_varint(value: int) -> bytes:
    value &= 0xFFFFFFFF
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


async def read_varint(reader: asyncio.StreamReader) -> int:
    result = 0
    for i in range(5):
        b = (await reader.readexactly(1))[0]
        result |= (b & 0x7F) << (7 * i)
        if not b & 0x80:
            return result
    raise ValueError("VarInt too long")


def flatten_motd(desc) -> str:
    """Chat component (str | dict | list) -> plain text."""
    if desc is None:
        return ""
    if isinstance(desc, str):
        return COLOR_RE.sub("", desc)
    if isinstance(desc, list):
        return "".join(flatten_motd(x) for x in desc)
    if isinstance(desc, dict):
        text = COLOR_RE.sub("", str(desc.get("text", "")))
        text += "".join(flatten_motd(x) for x in desc.get("extra", []))
        return text
    return str(desc)


async def query_status(ip: str, port: int, timeout: float, protocol: int) -> dict:
    """Connect, run the status handshake, return parsed server info.
    Raises on any failure (timeout, refused, bad protocol...)."""
    t0 = time.monotonic()
    reader, writer = await asyncio.wait_for(asyncio.open_connection(ip, port), timeout)
    try:
        host = ip.encode()
        data = (
            pack_varint(0x00)
            + pack_varint(protocol)
            + pack_varint(len(host)) + host
            + struct.pack(">H", port)
            + pack_varint(1)  # next state: status
        )
        writer.write(pack_varint(len(data)) + data)
        writer.write(b"\x01\x00")  # status request
        await writer.drain()

        async def read_response():
            length = await read_varint(reader)
            if not 0 < length <= MAX_RESPONSE:
                raise ValueError("bad packet length")
            payload = await reader.readexactly(length)
            return payload

        payload = await asyncio.wait_for(read_response(), timeout)
        latency = int((time.monotonic() - t0) * 1000)

        # payload = varint packet id + varint string length + utf8 json
        pos = 0

        def vi():
            nonlocal pos
            r = 0
            for i in range(5):
                b = payload[pos]
                pos += 1
                r |= (b & 0x7F) << (7 * i)
                if not b & 0x80:
                    return r
            raise ValueError("VarInt too long")

        if vi() != 0x00:
            raise ValueError("unexpected packet id")
        slen = vi()
        info = json.loads(payload[pos:pos + slen].decode("utf-8", "replace"))
    finally:
        writer.close()
        try:
            await asyncio.wait_for(writer.wait_closed(), 1)
        except Exception:
            pass

    players = info.get("players") or {}
    version = info.get("version") or {}
    sample = [p.get("name", "") for p in (players.get("sample") or []) if isinstance(p, dict)]
    favicon = info.get("favicon")
    # Expected shape: "data:image/png;base64,<...>". Keep only if it looks like
    # that and isn't absurdly large, so a malformed/hostile server can't bloat
    # the DB or feed something unexpected to the UI's <img> tag.
    if (not isinstance(favicon, str) or len(favicon) > 100_000
            or not favicon.startswith("data:image/png;base64,")):
        favicon = None
    return {
        "ip": ip,
        "port": port,
        "motd": flatten_motd(info.get("description")).strip(),
        "version": str(version.get("name", "")),
        "protocol": version.get("protocol"),
        "mc_version": PROTOCOLS.get(version.get("protocol"), ""),
        "online": players.get("online"),
        "max": players.get("max"),
        "sample": sample,
        "favicon": favicon,
        "latency_ms": latency,
        "last_seen": int(time.time()),
    }


# ---------------------------------------------------------------- ip ranges --
def parse_ranges(spec: str):
    """'1.2.3.0/24, 5.5.5.1-5.5.5.200, 8.8.8.8' -> list of (start_int, end_int)."""
    out = []
    for part in re.split(r"[,\s;]+", spec.strip()):
        if not part:
            continue
        port = None
        if ":" in part:
            part, p = part.rsplit(":", 1)
            port = int(p)
            if not 1 <= port <= 65535:
                raise ValueError(f"bad port: {p}")
        if "-" in part:
            a, b = part.split("-", 1)
            s, e = int(ipaddress.IPv4Address(a)), int(ipaddress.IPv4Address(b))
        else:
            net = ipaddress.IPv4Network(part, strict=False)
            s, e = int(net.network_address), int(net.broadcast_address)
        if e < s:
            raise ValueError(f"range end before start: {part}")
        out.append((s, e, port))
    if not out:
        raise ValueError("no ranges given")
    return out


def skip_ip(n: int) -> bool:
    ip = ipaddress.IPv4Address(n)
    return ip.is_multicast or ip.is_reserved or ip.is_unspecified


def ip_generator(ranges, skip_reserved: bool):
    for s, e, port in ranges:
        for n in range(s, e + 1):
            if skip_reserved and skip_ip(n):
                continue
            yield str(ipaddress.IPv4Address(n)), port


def random_generator(count: int):
    """Yield `count` random public IPv4 addresses (no private/reserved/multicast)."""
    produced = 0
    while produced < count:
        ip = ipaddress.IPv4Address(random.getrandbits(32))
        if ip.is_global and not ip.is_multicast:
            produced += 1
            yield str(ip), None


# Rough map of which /8 blocks belong to which part of the world (by regional registry).
# Approximate on purpose: it is only used to spread the random probing over different areas.
REGIONS_8 = {
    "eu": [2, 5, 31, 37, 46, 62, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95,
           109, 141, 145, 151, 176, 178, 185, 188, 193, 194, 195, 212, 213, 217],
    "na": [3, 4, 6, 7, 8, 9, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 28, 29, 30, 32, 33, 34, 35, 38,
           40, 44, 45, 47, 48, 50, 52, 54, 55, 56, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 96, 97,
           98, 99, 100, 104, 107, 108, 128, 129, 130, 131, 132, 134, 135, 136, 137, 138, 139, 140, 142, 143, 144,
           146, 147, 148, 149, 150, 152, 153, 155, 156, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168,
           169, 170, 172, 173, 174, 184, 192, 198, 199, 204, 205, 206, 207, 208, 209, 216],
    "asia": [1, 14, 27, 36, 39, 42, 43, 49, 58, 59, 60, 61, 101, 103, 106, 110, 111, 112, 113, 114, 115, 116, 117,
             118, 119, 120, 121, 122, 123, 124, 125, 126, 175, 180, 182, 183, 202, 203, 210, 211, 218, 219, 220,
             221, 222, 223],
    "latam": [177, 179, 181, 186, 187, 189, 190, 191, 200, 201],
    "africa": [41, 102, 105, 197],
}


def parse_regions(text: str):
    return [r for r in (x.strip().lower() for x in (text or "").split(",")) if r in REGIONS_8]


def net16(n: int) -> str:
    return f"{ipaddress.IPv4Address(n & 0xFFFF0000)}/16"


def block_is_skippable(entry, now: float, dead_days: float) -> bool:
    """A /16 we already walked: a dead one (<=1 server) stays off-limits for `dead_days`,
    a good one may be walked again after a day."""
    if not entry:
        return False
    age = (now - float(entry.get("t", 0))) / 86400.0
    return age < (dead_days if int(entry.get("found", 0)) <= 1 else 1.0)


def load_memory(path: str) -> dict:
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        b = d.get("blocks", {}) if isinstance(d, dict) else {}
        return {k: v for k, v in b.items() if isinstance(v, dict)}
    except (OSError, ValueError):
        return {}


def save_memory(path: str, mem: dict):
    if not path:
        return
    if len(mem) > 5000:  # keep the newest 5000 blocks
        for k in sorted(mem, key=lambda k: mem[k].get("t", 0))[: len(mem) - 5000]:
            del mem[k]
    try:
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"v": 1, "blocks": mem}, f)
        os.replace(tmp, path)
    except OSError:
        pass


def hunt_generator(state: dict, rounds: int):
    """"Smart random": probe random public IPs until a worker reports a hit (state["anchor"]),
    then walk that hit's whole /16 once, then go back to random probing. `rounds` = how many
    hit+/16 cycles to do (0 = until stopped). Each yielded item is (ip, None, tag); the tag lets a
    worker know whether its result belongs to the random phase of the current round.
    Optional state keys: regions (list, rotated per round), skip_dead + mem + dead_days + now."""
    done_nets = set()
    mem = state.get("mem") or {}
    skip_dead = state.get("skip_dead", False)
    dead_days = state.get("dead_days", 7)
    now = state.get("now", time.time())
    regions = state.get("regions") or []
    rnd = 0
    while rounds == 0 or rnd < rounds:
        rnd += 1
        region = regions[(rnd - 1) % len(regions)] if regions else ""
        state.update(phase="random", round=rnd, anchor=None, net="", total=0, region=region)
        tag = ("random", rnd)
        while state["anchor"] is None:
            if region:
                n = (random.choice(REGIONS_8[region]) << 24) | random.getrandbits(24)
            else:
                n = random.getrandbits(32)
            ip = ipaddress.IPv4Address(n)
            if ip.is_global and not ip.is_multicast and not (skip_dead and block_is_skippable(mem.get(net16(n)), now, dead_days)):
                yield str(ip), None, tag
            if state.get("stopped"):
                return
        anchor = state["anchor"]
        base = anchor & 0xFFFF0000
        net = net16(base)
        if base in done_nets or (skip_dead and block_is_skippable(mem.get(net), now, dead_days)):
            state["skipped"] = state.get("skipped", 0) + 1
            rnd -= 1  # that /16 was already walked (this run or recently): do not repeat it
            continue
        done_nets.add(base)
        state.setdefault("blocks", {})[net] = 1  # the anchor itself counts as the first server of the block
        state.update(phase="subnet", net=net, nets=len(done_nets),
                     total=state["scanned_ref"]() + 65536)
        for n in range(base, base + 65536):
            if n == anchor or skip_ip(n):
                continue
            yield str(ipaddress.IPv4Address(n)), None, ("subnet", rnd, net)
    state.update(phase="end", total=state["scanned_ref"]())


# ---------------------------------------------------------------- storage ---
class Store:
    def __init__(self, db_path: str, json_path: str | None):
        self.json_path = json_path
        self.results = []
        self.db = sqlite3.connect(db_path)
        self.db.execute(
            """CREATE TABLE IF NOT EXISTS servers (
                ip TEXT NOT NULL, port INTEGER NOT NULL,
                motd TEXT, version TEXT, protocol INTEGER,
                online INTEGER, max_players INTEGER, sample TEXT,
                latency_ms INTEGER, last_seen INTEGER,
                PRIMARY KEY (ip, port))"""
        )
        cols = {row[1] for row in self.db.execute("PRAGMA table_info(servers)")}
        if "mc_version" not in cols:
            self.db.execute("ALTER TABLE servers ADD COLUMN mc_version TEXT")
        if "favicon" not in cols:
            self.db.execute("ALTER TABLE servers ADD COLUMN favicon TEXT")
        self.pending = 0

    def add(self, r: dict):
        self.db.execute(
            """INSERT INTO servers (ip, port, motd, version, protocol, online, max_players,
                                   sample, latency_ms, last_seen, mc_version, favicon)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(ip, port) DO UPDATE SET
                 mc_version=excluded.mc_version, favicon=excluded.favicon,
                 motd=excluded.motd, version=excluded.version, protocol=excluded.protocol,
                 online=excluded.online, max_players=excluded.max_players,
                 sample=excluded.sample, latency_ms=excluded.latency_ms,
                 last_seen=excluded.last_seen""",
            (r["ip"], r["port"], r["motd"], r["version"], r["protocol"], r["online"],
             r["max"], json.dumps(r["sample"]), r["latency_ms"], r["last_seen"], r["mc_version"],
             r["favicon"]),
        )
        self.results.append(r)
        self.pending += 1
        if self.pending >= 25:
            self.flush()

    def flush(self):
        self.db.commit()
        self.pending = 0

    def close(self):
        self.flush()
        if self.json_path:
            with open(self.json_path, "w", encoding="utf-8") as f:
                json.dump(self.results, f, ensure_ascii=False, indent=2)
        self.db.close()


# ---------------------------------------------------------------- scanning --
def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


async def scan(args):
    hunt = {"phase": "", "round": 0, "anchor": None, "net": "", "nets": 0, "total": 0, "stopped": False,
            "region": "", "blocks": {}, "skipped": 0}
    mem_path = getattr(args, "hunt_memory", "") or ""
    mem = load_memory(mem_path) if mem_path else {}
    hunt.update(mem=mem, skip_dead=bool(getattr(args, "skip_dead", False)), dead_days=float(getattr(args, "dead_days", 7) or 7),
                now=time.time(), regions=parse_regions(getattr(args, "hunt_regions", "")))
    extra_ports = []
    for x in str(getattr(args, "extra_ports", "") or "").split(","):
        if x.strip().isdigit() and 0 < int(x) < 65536 and int(x) not in extra_ports:
            extra_ports.append(int(x))
    extra_ports = extra_ports[:12]
    if args.hunt:
        total = 0
        gen = hunt_generator(hunt, args.hunt_rounds)
    elif args.random:
        total = args.random
        gen = random_generator(args.random)
    else:
        ranges = parse_ranges(args.range)
        total = sum(e - s + 1 for s, e, _ in ranges)
        gen = ip_generator(ranges, args.skip_reserved)
        if args.offset > 0:  # resume: skip what an earlier (stopped) run already covered
            gen = itertools.islice(gen, args.offset, None)
    store = Store(args.db, args.json)
    base = args.offset if (args.offset > 0 and not args.random) else 0
    stats = {"scanned": base, "open": 0, "found": 0, "rejected": 0}
    hunt["scanned_ref"] = lambda: stats["scanned"]
    stop = asyncio.Event()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:  # Windows
            signal.signal(sig, lambda *_: loop.call_soon_threadsafe(stop.set))

    wanted = [v.strip().lower() for v in args.versions.split(",") if v.strip()]
    blocked = set()
    if args.blocklist:
        try:
            with open(args.blocklist, encoding="utf-8") as f:
                blocked = {line.strip() for line in f if line.strip()}
        except OSError:
            pass
    queue: asyncio.Queue = asyncio.Queue(maxsize=args.concurrency * 2)

    async def producer():
        for ip in gen:
            if stop.is_set():
                hunt["stopped"] = True
                break
            await queue.put(ip)
        for _ in range(args.concurrency):
            await queue.put(None)

    def note_found(tag):
        if args.hunt and tag and tag[0] == "subnet" and len(tag) > 2 and tag[2] in hunt["blocks"]:
            hunt["blocks"][tag[2]] += 1

    async def probe_extra(ip, base_port, tag):
        """One host often runs several servers: ping its other usual ports too (plain status pings)."""
        async def one(xp):
            if xp == base_port or f"{ip}:{xp}" in blocked:
                return
            try:
                r2 = await query_status(ip, xp, min(args.timeout, 2.0), args.protocol)
            except Exception:
                return
            stats["open"] += 1
            if wanted and not any(w in f"{r2['version']} {r2['mc_version']}".lower() for w in wanted):
                stats["rejected"] += 1
                return
            stats["found"] += 1
            note_found(tag)
            store.add(r2)
            emit({"type": "result", **r2})
        await asyncio.gather(*(one(xp) for xp in extra_ports), return_exceptions=True)

    def remember_blocks():
        if not mem_path:
            return
        t = time.time()
        for net, found in hunt["blocks"].items():
            mem[net] = {"t": t, "found": found}
        save_memory(mem_path, mem)

    def top_blocks():
        merged = {k: int(v.get("found", 0)) for k, v in mem.items()}
        merged.update(hunt["blocks"])
        return [[k, v] for k, v in sorted(merged.items(), key=lambda kv: -kv[1])[:5] if v >= 2]

    async def worker():
        while True:
            item = await queue.get()
            if item is None or stop.is_set():
                return
            ip, port = item[0], item[1]
            tag = item[2] if len(item) > 2 else None
            port = port or args.port
            try:
                if f"{ip}:{port}" in blocked:
                    continue  # blocked with ❌: never even connect (counted as scanned)
                r = await query_status(ip, port, args.timeout, args.protocol)
                stats["open"] += 1
                if wanted and not any(w in f"{r['version']} {r['mc_version']}".lower() for w in wanted):
                    stats["rejected"] += 1
                    continue  # server is up but not a version we want
                stats["found"] += 1
                note_found(tag)
                if args.hunt and tag and tag[0] == "random" and tag[1] == hunt["round"] and hunt["anchor"] is None:
                    hunt["anchor"] = int(ipaddress.IPv4Address(ip))  # a hit: the generator now walks its /16
                store.add(r)
                emit({"type": "result", **r})
                if extra_ports and port == args.port:
                    await probe_extra(ip, port, tag)
            except (asyncio.TimeoutError, TimeoutError, ConnectionError):
                pass  # closed / filtered / dropped
            except OSError as e:
                # Too many open files / no buffer space etc. -> back off briefly
                if getattr(e, "errno", None) in (24, 55, 105, 10055):
                    await asyncio.sleep(0.2)
            except (asyncio.IncompleteReadError, ValueError, KeyError,
                    UnicodeDecodeError, json.JSONDecodeError):
                stats["open"] += 1  # port open but not a (valid) Minecraft server
            except Exception:
                pass
            finally:
                stats["scanned"] += 1

    async def reporter():
        start = time.monotonic()
        ticks = 0
        while not stop.is_set():
            await asyncio.sleep(0.5)
            el = max(time.monotonic() - start, 0.001)
            if args.hunt:
                ticks += 1
                if ticks % 20 == 0:
                    remember_blocks()
                emit({"type": "progress", **stats, "total": hunt["total"], "rate": round((stats["scanned"] - base) / el),
                      "hunt": {**{k: hunt[k] for k in ("phase", "round", "net", "nets", "region", "skipped")},
                               "done": len(hunt["blocks"]), "rich": sum(1 for v in hunt["blocks"].values() if v >= 2),
                               "top": top_blocks()}})
                continue
            emit({"type": "progress", **stats, "total": total,
                  "rate": round((stats["scanned"] - base) / el)})
            if stats["scanned"] >= total:
                return

    workers = [asyncio.create_task(worker()) for _ in range(args.concurrency)]
    prod = asyncio.create_task(producer())
    rep = asyncio.create_task(reporter())
    try:
        await asyncio.gather(prod, *workers)
    finally:
        stop.set()
        rep.cancel()
        if args.hunt:
            remember_blocks()
        store.close()
        emit({"type": "progress", **stats, "total": total, "rate": 0})
        emit({"type": "done"})


async def single_check(args):
    """Re-check one already-known server. Prints exactly one line:
    {"type": "single_result", ...} on success, {"type": "single_error", ...} on failure."""
    spec = args.single
    port = args.port
    if ":" in spec:
        spec, p = spec.rsplit(":", 1)
        port = int(p)
    try:
        r = await query_status(spec, port, args.timeout, args.protocol)
    except Exception as e:
        emit({"type": "single_error", "message": f"{type(e).__name__}: {e}"})
        return
    store = Store(args.db, None)
    store.add(r)
    store.close()
    emit({"type": "single_result", **r})


def main():
    p = argparse.ArgumentParser(description="Async Minecraft server scanner")
    p.add_argument("--range", default="", help="CIDR / a.b.c.d-e.f.g.h, comma separated")
    p.add_argument("--random", type=int, default=0, help="scan N random public IPs instead of --range")
    p.add_argument("--hunt", action="store_true", help="smart random: random IP -> hit -> scan its /16 -> repeat")
    p.add_argument("--extra-ports", default="", help="also ping these ports on every host where a server was found (comma list)")
    p.add_argument("--hunt-memory", default="", help="with --hunt: JSON file that remembers which /16 blocks were walked")
    p.add_argument("--skip-dead", action="store_true", help="with --hunt-memory: do not walk blocks that held <=1 server recently")
    p.add_argument("--dead-days", type=float, default=7, help="how long a dead /16 stays skipped")
    p.add_argument("--hunt-regions", default="", help="with --hunt: rotate random probing over eu,na,asia,latam,africa")
    p.add_argument("--hunt-rounds", type=int, default=0, help="with --hunt: number of hit+/16 cycles (0 = endless)")
    p.add_argument("--single", default="", help="re-check one ip[:port] and print a single result, no scan")
    p.add_argument("--port", type=int, default=25565)
    p.add_argument("--concurrency", type=int, default=1000)
    p.add_argument("--timeout", type=float, default=3.0)
    p.add_argument("--protocol", type=int, default=765, help="protocol number sent in handshake")
    p.add_argument("--versions", default="", help="comma list of version substrings to keep, e.g. 1.20,1.21")
    p.add_argument("--blocklist", default="", help="file with one ip:port per line that must never be contacted")
    p.add_argument("--offset", type=int, default=0, help="skip the first N targets (resume a stopped range scan)")
    p.add_argument("--db", default="servers.db")
    p.add_argument("--json", default=None, help="also write results to this JSON file")
    p.add_argument("--skip-reserved", action="store_true", default=True)
    args = p.parse_args()
    args.concurrency = max(1, min(args.concurrency, 20000))
    if args.single:
        asyncio.run(single_check(args))
        return
    if not args.random and not args.range and not args.hunt:
        p.error("give --range, --random N, --hunt, or --single ip[:port]")
    try:
        asyncio.run(scan(args))
    except ValueError as e:
        emit({"type": "error", "message": str(e)})
        sys.exit(2)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
