# DSH Host Doctor

English | [Русский](README.ru.md) | [中文](README.zh-CN.md)

[![npm version](https://img.shields.io/npm/v/dsh-host-doctor)](https://www.npmjs.com/package/dsh-host-doctor)
[![ci](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D24.9-339933)](package.json)
[![DSH](https://img.shields.io/badge/DSH-%5E0.4.0--rc.1-4b6bfb)](package.json)

Read-only host and environment diagnostics for **DeepSeek Harness (DSH)**. One report tells you why DSH or one of its plugins is not working: runtime versions, profile dependencies, plugin compatibility, live plugin row phases, Windows ACL and path pitfalls, disk space and session storage.

- **Inside DSH** — the `/doctor` slash command (`/doctor brief`, `/doctor redact`), the `dsh_doctor` agent tool and plugin-page metadata.
- **On the command line** — `npx dsh-host-doctor` runs the same engine: readable text, one JSON document (`--json`) or GitHub-flavoured Markdown (`--markdown`). `--brief` shows only problems, `--redact` makes a report safe to paste, and `--baseline` lists what changed since a previous report.
- **Read-only by design** — it never writes a file, makes no network request, and never reads credentials or session contents.

> **Name note.** [`dsh-doctor`](https://www.npmjs.com/package/dsh-doctor) is a different, older recovery tool, last published on 2026-08-15 and pinned to DSH `0.1.0-rc.6`. `dsh-host-doctor` is a 0.4-native, read-only diagnostic companion: it reports problems and hands you exact hints, but it never rewrites your profile, sessions or checkpoints.

---

## Install

Requirements: DSH `^0.4.0-rc.1` (verified on `0.4.0-rc.1` Desktop, Windows 11); Node `>=24.9` for the CLI.

```bash
# any profile driven by the dsh CLI
dsh plugin --profile web add dsh-host-doctor

# DSH Desktop: Plugins -> Add plugin -> dsh-host-doctor
# or from a local checkout
dsh plugin --profile web add link:/absolute/path/to/dsh-host-doctor
```

After installation, `dsh_doctor` is available to the agent and `/doctor` is listed in the command menu. No restart is needed when DSH's hot module reload is active; otherwise restart DSH.

## Use inside DSH

| Entry point | What it does |
|---|---|
| `/doctor` | Prints the full report directly in the command result (no model tokens). `/doctor help` shows usage. |
| `/doctor host,profile` | Limits the report to the listed sections. |
| `/doctor brief` | Shows only warnings and failures plus the summary (`problems` is an alias). |
| `/doctor redact` | Masks local paths and user names with placeholders before printing. |
| `dsh_doctor` tool | Lets the agent run the same report; optional `workspace`, `sections`, `brief` and `redact` arguments. The tool returns the report text plus `ok`, `exitCode` and `summary`. |
| Plugin page | Shows the localized title, description and illustration (English / Russian). |

The plugin also sees live Host state through DSH's own `pluginManager` service: enabled rows stuck in `pending` (for example waiting for a service this DSH version no longer provides), rows in `failed` with their diagnostic, missing or broken bundles, and active exact-version exemptions.

## CLI

```bash
npx dsh-host-doctor                     # auto-detects the profile (desktop, or the only profile)
npx dsh-host-doctor --profile desktop   # explicit profile
npx dsh-host-doctor --json              # one JSON document on stdout
npx dsh-host-doctor --strict            # warnings make the exit code 1
npx dsh-host-doctor --sections host,profile,compatibility
npx dsh-host-doctor --brief             # only warnings and failures, plus the summary
npx dsh-host-doctor --markdown --redact # safe-to-paste report for an issue
npx dsh-host-doctor --json > before.json
npx dsh-host-doctor --baseline before.json --brief
```

| Option | Meaning |
|---|---|
| `--profile <name\|path>` | Profile name under `<home>/profiles`, or a profile directory |
| `--home <dir>` | DSH home (default `$DSH_HOME` or `~/.dsh`) |
| `--workspace <dir>` | Workspace directory to inspect (default: current directory) |
| `--install-dir <dir>` | DSH installation directory (default `$DSH_INSTALL_DIR`) |
| `--runtime-version <ver>` | Override the detected DSH runtime version |
| `--sections <list>` | Comma-separated: `host`, `profile`, `compatibility`, `live`, `filesystem`, `sessions` |
| `--format <fmt>` | Output format: `text` (default), `json` or `markdown` |
| `--json` | Alias for `--format json` — prints a single JSON document |
| `--markdown` | Alias for `--format markdown` — GitHub-flavoured report for issues and discussions |
| `--brief` | Show only warnings and failures (text and Markdown); the summary still counts everything |
| `--redact` | Replace DSH home/profile/workspace/install paths and user names with placeholders |
| `--baseline <file>` | Compare with a previous `--json` report and list fixed, new, changed, added and removed checks |
| `--strict` | Exit 1 when warnings are present (also reflected in the JSON `exitCode` field) |
| `--no-color` | Disable ANSI colors |
| `--version`, `--help` | Version / usage |

**Exit codes:** `0` — no failures (warnings are allowed unless `--strict`); `1` — at least one FAIL (or a warning with `--strict`); `2` — usage error or internal failure.

**ASAR note.** When DSH Desktop is installed inside `app.asar`, plain Node cannot read the installation. The CLI then re-runs itself through the bundled Electron binary with `ELECTRON_RUN_AS_NODE=1`, which keeps it a Node process but makes the installation manifest and DSH's official `evaluatePluginCompatibility` available. The installation is taken from `--install-dir`, `DSH_INSTALL_DIR`, or—on Windows—the default per-user Desktop location (`%LOCALAPPDATA%\\Programs\\DeepSeek Harness`). If none of that is possible, the built-in range evaluator is used and the report says so (`environment.evaluator: "fallback"`).

### JSON shape

```json
{
  "schemaVersion": 1,
  "generator": { "name": "dsh-host-doctor", "version": "0.3.0" },
  "generatedAt": "2026-12-31T00:00:00.000Z",
  "ok": true,
  "exitCode": 0,
  "summary": { "pass": 23, "warn": 0, "fail": 0, "info": 4 },
  "sections": ["host", "profile", "compatibility", "live", "filesystem", "sessions"],
  "environment": {
    "mode": "dsh-host",
    "home": "C:\\Users\\you\\.dsh",
    "workspace": "C:\\work\\project",
    "profile": { "name": "desktop", "dir": "...", "source": "name", "candidates": [] },
    "runtime": { "version": "0.4.0-rc.1", "source": "install-manifest", "installDir": "..." },
    "node": { "version": "24.22.3", "electron": "44.11.5" },
    "platform": "win32",
    "arch": "x64",
    "release": "10.0.26100",
    "evaluator": "official"
  },
  "checks": [
    {
      "section": "compatibility",
      "id": "compat.godot-bridge",
      "status": "PASS",
      "title": "Plugin compatibility",
      "message": "godot-bridge@0.3.0 accepts DSH 0.4.0-rc.1",
      "hint": "optional"
    }
  ]
}
```

`status` is one of `PASS`, `WARN`, `FAIL`, `INFO`; `summary` counts them; `ok` is `true` when `fail` is `0`. Every check has a stable `id` you can grep for (for example `compat.<package>`, `live.plugin.<entryId>`, `win.acl.<label>`).

Two optional fields are added when the matching option is used and `schemaVersion` stays `1`:

- `redacted: true` when `--redact` was applied — local paths in `environment` and in every check message are replaced by `<home>`, `<profile>`, `<workspace>`, `<install>` or `<user>`;
- `changes: { baseline, counts, fixed[], newProblems[], statusChanged[], added[], removed[] }` when `--baseline` was given — a check that became a problem is listed in `newProblems`, one that stopped being a problem in `fixed`, and severity changes that stay a problem (for example `WARN → FAIL`) in `statusChanged`. The comparison uses only check ids and statuses, so it works across machines and with redacted reports.

## What it checks

| Section | Checks |
|---|---|
| `host` | DSH runtime and where the version came from; Node version against the installation's `engines.node`; DSH home writability; free disk space on the DSH home volume |
| `profile` | profile `package.json`; every declared dependency present in `node_modules` and its installed version satisfying the declared semver range; local `link:`/`file:` targets exist; bundle manifests (`dsh.bundle.patch` file(s) exist; enabled bundles actually declare `dsh.bundle`); enabled bundles that are unknown to the profile and the DSH installation (duplicates, missing packages, non-string entries); `cordis.patch.yml` (missing, empty, tab indentation); `pnpm-lock.yaml`; `compatibility.json` exemptions (matching, stale, malformed); other profiles found but not inspected |
| `compatibility` | every installed package against the running DSH, using DSH's own `evaluatePluginCompatibility` when available (same rules as the Plugin Manager, including exact-version exemptions); issues show the unmet requirements |
| `live` | DSH Host only: enabled plugin rows that are `failed` or `pending` (with the diagnostic), missing or broken bundles, active version exemptions; the CLI explains that live data is unavailable there |
| `filesystem` | workspace exists and is readable; on Windows also effective read/write access, AppContainer package ACEs (`S-1-15-2-*` except the two well-known groups), informational counts of DSH sandbox grants (`S-1-4-*`) and `(DENY)` ACEs, and non-ASCII path pitfalls |
| `sessions` | `sessions/` inventory and size, unreadable store/folders (reported as WARN instead of an empty PASS), zero-byte `*.jsonl.zstd` files, leftover `*.tmp` files, `storages/` presence |

See [docs/EXAMPLE-REPORT.md](docs/EXAMPLE-REPORT.md) for a sample broken-profile report and a next-steps table for common findings.

### What it deliberately does not do

- It does not repair, delete, rename, reset or rewrite anything — no profile edits, no ACL changes, no checkpoint rollback.
- It does not probe the model, run a boot test, or open a listening port.
- It does not read `.env`, `.credentials.yaml`, tokens or session contents. Only `package.json` files, `compatibility.json`, `cordis.patch.yml`, the lockfile name, and directory entries/sizes are read; `icacls <dir>` is executed on Windows to read permissions.
- It makes no network request. `--redact` only masks paths in the printed report; use it before sharing a report.

If you need recovery (restore a checkpoint, reconcile dependencies, quarantine a broken session), use a recovery tool such as `dsh-doctor` (see the name note) or DSH's own plugin manager.

## Requirements and verified matrix

| | Verified | Notes |
|---|---|---|
| DSH | `0.4.0-rc.1` (Desktop, Windows 11) | `engines.dsh: ^0.4.0-rc.1`; older or unknown versions are rejected by the installer, and the CLI still works as a standalone diagnostic |
| Node (CLI) | 24.22.3 (Electron 44.11.5) and 26.14.0 | `>=24.9.0` |
| OS | Windows 11 (ACL checks active) | Linux/macOS: all checks except the Windows-only ones |

## Publishing

Releases are published to npm by GitHub Actions:

- pushing a `v*` tag runs [`.github/workflows/publish.yml`](.github/workflows/publish.yml): tests first, then `npm publish --access public`;
- npm authentication uses the repository secret `NPM_TOKEN` — a granular npm token scoped to this package with the **Bypass 2FA** option enabled (configure it in the repository's **Settings → Secrets and variables → Actions**);
- `npm publish --provenance` (with `id-token: write`) attaches provenance attestations to the published package;
- no npm token is stored in the repository files.

Trusted Publishing (OIDC, no long-lived token) is the planned next step and requires two-factor authentication to be configured on the npm account first.

To cut a release: bump `version` in `package.json` and `src/version.js`, update `CHANGELOG.md`, commit, then `git tag vX.Y.Z && git push origin vX.Y.Z` (optionally create a GitHub Release for that tag).

## Development

No build step and no runtime dependencies; tests use the built-in `node:test`.

```bash
node --test            # or: npm test
npm pack --dry-run     # inspect the published file list
node bin/dsh-host-doctor.mjs --profile desktop --json
```

The core is plain ESM under `src/core`: `semver.js` (fallback range evaluator), `compatibility.js` (fallback compatibility rules), `state.js` (reads the profile), `evaluator.js` (official → Electron child → fallback), `checks/*.js` (one file per section), `report.js` (text, JSON, Markdown), `redact.js` (path masking), `compare.js` (baseline diff) and `run.js`. The plugin entry `index.js` wires `dsh_doctor` and `/doctor` to the same engine, and `bin/dsh-host-doctor.mjs` is the CLI.

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add a check and for the plugin verification steps.

## Privacy and security

Reports contain local paths and package names. `--redact` (or `/doctor redact`) replaces the DSH home, profile, workspace and installation paths with placeholders and masks user names in other home-directory paths; check the output once before posting it. Details are in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
