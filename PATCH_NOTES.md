## Tsike! v2.3.0

### New
- **One-click self-update.** The update banner now has an **Update now** button: it downloads the new `Tsike-Scanner.exe` from the GitHub release (with a progress bar), closes the app, swaps the file and restarts automatically.
- Downloads are verified before installing: the URL must belong to the official repo, the SHA-256 digest is checked when GitHub provides one, and the file must be a real Windows executable.
- **Screen companion.** A little Tsike walks along the bottom edge of the window, falls asleep after 90 s of inactivity, wakes on any movement, and barks on notifications. Can be turned off in Settings; stays still in Quiet mode.
- **Day recap card** (📊 button or Alt+D): servers found, best server and bones earned for today or yesterday, as a shareable picture (download as PNG or copy as text). The server IP is shown with the last octet hidden.

### Changed
- The update repository is now built in (`FrierenBack/Tsike`); the "GitHub repo" setting was removed.

### Fixed
- **Version mismatch:** a freshly downloaded release could still report the old version and show a false "new version available" banner. The version now lives in one place only (`version` in `package.json`).
- Builds now fail early if the git tag and `package.json` version differ (`check-version.js`, also run in the GitHub Actions workflow).

### Notes
- Self-update works only in the portable `Tsike-Scanner.exe` and needs `Tsike-Scanner.exe` attached to the release.
- If a swap ever fails, the old version starts again and the reason is written to `%TEMP%\tsike-update.log`.
