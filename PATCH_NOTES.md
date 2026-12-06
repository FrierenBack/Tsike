## Tsike! v2.6.0

### New
- **Clear mode, on by default.** Hides everything that is only for fun so the scanner stays out of your way: no secret Tsikes, no falling paws, no pop-up dog, no stinky Tsike, no rating prank, no daily-gift pop-up, no decorative sounds, no snow and no screen companion. Turn it off in Settings -> "Clear mode" to get the full show back.
- **Welcome screen on first launch.** Shows the usage rules (status pings only, scan responsibly, no whitelist bypass) and lets you pick the language.
- **Optional anonymous usage statistics.** Never on by default and never sent without a clear choice: "Agree, no statistics" or "Agree and share statistics". If you share, once a day the app sends only its version, language, system type and a random ID (no IP address, no scan results, no names). Can be switched off any time in Settings, which also forgets the ID. The feature is inactive until the project owner configures a counter address (see STATS.md).

### Changed
- **English is now the default language.** Existing users who already picked a language keep it. Ukrainian is one click away.

### Notes
- Because Clear mode is on by default, fun features (companion, secret Tsikes, snow, pranks) appear only after you switch it off.
- The statistics counter is a small Cloudflare Worker you host yourself; setup steps are in STATS.md.
