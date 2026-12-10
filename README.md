# SKS Plugins

Portable plugin applications and version metadata for SKS LAB, SKS PROZ, and SKS DESIGNZ.

This repository is release-only. Plugin source code stays private. Compatible host applications read `catalog.json` and select the ZIP matching the device's operating system and CPU architecture.

## Catalog

- `catalog.json` is the single source of truth for plugin versions.
- Raw URL: `https://raw.githubusercontent.com/steelx888-afk/SKS-Plugins/main/catalog.json`
- Each plugin has one entry with `products`, `version`, and `platforms`.
- Tabiix is published for `lab` and `proz` only. SKS DESIGNZ does not list it.
- Windows x64 (`win32-x64`) and macOS Apple Silicon (`darwin-arm64`) builds are published for all six plugins. Intel Mac and Linux builds are not published.
- Hosts must select an exact supported platform; they must not fall back to a Windows ZIP on macOS. Older hosts need the platform-selection source update.

## macOS releases

The Apple Silicon builds were built from the corresponding private GitHub sources on Mac mini C. Each ZIP passed extraction, signature integrity and native application startup checks in disposable profiles. SpreadX also passed native XLSX import/export; StudioX passed workflow creation and template checks. Bundles include their product icons.

Download the `darwin-arm64.zip` asset from the matching [release](https://github.com/steelx888-afk/SKS-Plugins/releases). Extract the ZIP and open the contained `.app`. These bundles are ad-hoc signed, not Developer ID signed or Apple-notarized; macOS may require the user's normal security approval.

MeshX 0.1.0 is available as a standalone Mac app. Its existing source does not yet provide the personal-provider/chat protocol required by recent managed hosts, so those hosts may exclude it. Publishing a Mac package does not bypass that requirement. Paid generation and Intel Mac execution were not tested.

## Release a plugin

1. Bump the plugin's `package.json` version in its private source repo.
2. Run from this repository:

```bash
node tools/release-plugin.mjs --app-dir "C:\Users\vinsx\OneDrive\Desktop\SLIDEX Source" --notes "What changed"
```

The tool builds the app, packages a portable Windows x64 folder, creates `<id>-v<version>` on this repo, uploads the ZIP, and updates `catalog.json`.

For SpreadX 0.1.7 and later, reuse its verified `package:windows` output instead of the legacy generic packager: its headless file protocol requires `resources/app/scripts/artifacts.cjs` and real filesystem access to templates and the workbook worker. ZIP the **contents** of the portable directory so `SpreadX.exe` and `resources/` sit at the archive root. Publish the ZIP to this public repository, verify anonymous download and its SHA-256, then update SpreadX's Windows catalog entry. A release in the private SpreadX source repository alone is not discoverable by installed hosts. Verify the upgrade through the actual plugin manager in a disposable profile before reporting it available.

Useful flags:

- `--skip-build` reuse an existing build
- `--dry-run` print the plan without uploading or committing
- `--no-push` write and commit the catalog locally but do not push

## Validate

```bash
npm ci
npm run validate
```

The validation workflow runs on every change to `catalog.json` or the tools.

## Security

- Every ZIP is verified by SHA-256 before a host installs it.
- Windows packages are currently unsigned. Windows SmartScreen may warn. macOS bundles are ad-hoc signed and not notarized.
- Hosts never execute plugin code inside their own process.
