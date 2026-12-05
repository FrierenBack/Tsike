## Tsike! v2.4.0

### New
- **Smart random scan.** A new "Smart random" mode: the scanner probes random public IPs until it hits a Minecraft server, then scans that server's whole /16 network, then goes back to random probing, and repeats. Blocks that were already scanned are never walked twice.
- Set how many cycles to run (0 = endless). The status line shows the current round and which /16 is being scanned.
- Works with the version filter, the blocklist and the scan queue.

### Notes
- Like every scan in Tsike!, it only sends a normal server-status ping.
- A smart-random run has no fixed end, so it cannot be resumed after a pause; just start it again.
