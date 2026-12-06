## Tsike! v2.5.0

### New
- **Neighbouring ports.** For every server found, Tsike! now also pings the other usual ports on the same host (default: 25566-25570, 25575), because one machine often runs several servers. Works in every scan mode; the port list is editable.
- **Smart random: block statistics.** The status line shows how many /16 blocks are done, how many held 2+ servers, and the densest blocks, so you can see where servers cluster.
- **Smart random: dead-block memory.** Blocks that held at most one server are remembered and skipped for a number of days (default 7). Good blocks are not repeated within a day. The memory survives restarts and can be cleared in Settings.
- **Smart random: region rotation.** Random probing rotates between regions (EU, NA, Asia, LatAm, Africa) instead of staying in one part of the internet. Regions are approximate (by address block).
- **Rejected-by-version counter.** Shows how many servers answered but did not match your version filter, so you can tell if the filter is too strict.
- **Top 5 of the day** on the Day recap card (picture and text), ranked by server score.
- **Settings -> Scanner features:** every feature above has its own on/off switch. The recommended preset is on by default; "Recommended" and "All off" buttons restore either state.

### Notes
- Like every scan in Tsike!, all of this only sends normal server-status pings.
- Block memory is stored in `hunt-memory.json` in the app data folder (not included in backups).
