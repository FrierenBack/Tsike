## Tsike! v2.2.0

### New
- **One-click self-update.** The update banner now has an **Update now** button: it downloads the new `Tsike-Scanner.exe` from the GitHub release (with a progress bar), closes the app, swaps the file and restarts automatically.
- Download is verified before installing: URL must belong to your repo, SHA-256 digest is checked when GitHub provides one, and the file must be a real Windows executable.
- The **Open** button is still there and opens the release page (also used when self-update is unavailable, e.g. a dev run).

### Fixed
- **Version mismatch:** a freshly downloaded release could still report the old version and show a false "new version available" banner. The version now lives in one place only (`version` in `package.json`).
- Builds now fail early if the git tag and `package.json` version differ (`check-version.js`, also run in the GitHub Actions workflow).

### Notes
- Self-update works only in the portable `Tsike-Scanner.exe` and needs `Tsike-Scanner.exe` attached to the release.
- If a swap ever fails, the old version starts again and the reason is written to `%TEMP%\tsike-update.log`.
