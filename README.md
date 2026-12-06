<p align="center">
  <img src="assets/icon.png" width="120" alt="Tsike!">
</p>

<h1 align="center">Tsike! Scanner</h1>

<p align="center">
  A Minecraft server scanner for Windows, guarded by a Yorkshire terrier. 🐶<br>
  <a href="https://github.com/FrierenBack/Tsike/releases/latest"><b>⬇ Download the latest release</b></a>
</p>

---

## What it does

Tsike! looks for public Minecraft (Java) servers and keeps a nice, searchable list of what it finds.
It only sends the normal **server-status ping**, the same thing the multiplayer menu does. It never logs in to a server.

**Scanning**
- Scan an IP range, N random IPs, or a single address.
- **Smart random:** probe random IPs, and when one is a server, scan its whole /16 network, then go back to random. Repeat.
- Optional extras (each with an on/off switch in Settings): neighbouring ports, remembering dead /16 blocks, region rotation, block statistics, a counter for servers rejected by the version filter.
- Version and mod-kind filters, server scoring, blocklist, a scan queue, pause/resume.

**Your list**
- Favorites, tags, notes, groups, multi-select delete, CSV export.
- Re-check all saved servers and get told when one goes online or offline (optionally posted to Discord).
- Watch for player nicknames.
- Full backup and restore (your Discord bot token is never included).

**Discord**
- Post finds to a channel through your own bot.

**Tsike himself** (switch the fun on in Settings by turning off Clear mode)
- A little companion walks along the bottom of the window, sleeps when you are idle and barks at notifications.
- Bones, a shop, moods and feeding, achievements, a mini-game, a radio, holiday outfits, secret Tsikes.
- A shareable **Day recap** card: servers found, best server, top 5 and bones earned.
- **Clear mode (on by default)** hides everything that is just for fun: secret Tsikes, falling paws, the pop-up dog, pranks, snow and the companion. Turn it off in Settings for the full show.
- Quiet mode turns off every sound and animation. English (default) and Ukrainian interface.

## Install

1. Go to [**Releases**](https://github.com/FrierenBack/Tsike/releases/latest).
2. Download `Tsike-Scanner.exe` (portable, no installer).
3. Run it. When a new version comes out, press **Update now** in the banner: Tsike! downloads it, restarts and replaces itself.

> Windows SmartScreen may warn about an unsigned program. That is normal for small open projects; choose "More info" → "Run anyway" if you trust it.

## Build it yourself

You need Windows, Python 3.10+ and Node.js 18+.

```
build.bat
```

This packs the scanner with PyInstaller, installs the npm packages and builds the portable `.exe` into `dist\`.
GitHub Actions can do the same on a tag push (`.github/workflows/build.yml`).

**Releasing:** the version number lives only in `package.json`. Bump it, commit, then tag it (`git tag v2.5.1`). The build stops if the tag and `package.json` disagree.
Step-by-step instructions (in Ukrainian) are in [`GITHUB.md`](GITHUB.md).

## Responsible use

Tsike! reads public server-status information only. Please scan responsibly: keep the rate reasonable, respect blocklist requests, and do not use the results to bother server owners or to get into servers that are not open to you.
It has no whitelist-bypass or login-testing features, and none will be added.

## Privacy

- Everything stays on your computer. The only network traffic is the scans you start, your own Discord bot (if you set one up) and the GitHub update check.
- Anonymous usage statistics are **optional and off unless you say yes** on the first-run screen (or in Settings). If enabled, once a day Tsike! sends the app version, language, system type and a random ID. No IP address, scan results or names. You can turn it off at any time.
- Your bot token is stored in your user data folder, is never shown again after saving, and is never written into backups or into this repository.

---

<details>
<summary>🇺🇦 Коротко українською</summary>

**Tsike!** — сканер Minecraft-серверів для Windows із мультяшним йоркширським тер'єром. Шукає публічні сервери звичайним статус-пінгом (без входу на сервер), веде список обраних, може писати в Discord, має режим «розумний рандом», картку «Підсумок дня», магазин, ігри та радіо.

Завантажити: [Releases](https://github.com/FrierenBack/Tsike/releases/latest) → `Tsike-Scanner.exe`. Оновлення йде кнопкою **«Оновити»** в самій програмі. Інструкція з публікації версій: [`GITHUB.md`](GITHUB.md).

</details>
