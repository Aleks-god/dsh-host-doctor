# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
this project adheres to [Semantic Versioning](https://semver.org/).

## [0.4.0] - 2026-12-31

### Added

- Opt-in repair engine: `--repair` prints a repair plan without changing anything, `--apply` performs the planned safe repairs, verifies the result with a fresh diagnostic run and re-checks the exit code, and `--only <ids>` limits the action set. JSON output gains a `repairs` block (`mode`, `plan`, `notApplicable`, `execution`, `verification`); text and Markdown render a repair block.
- Repair actions:
  - `bundles.dedupe`, `bundles.remove-nonstring` — clean `dsh.profile.bundles`;
  - `bundles.disable-broken` — removes enabled bundle entries whose package is missing, has no `dsh.bundle` manifest or lacks a patch file (the dependency stays declared);
  - `bundles.remove-unknown` — removes enabled bundle names that neither the profile nor the DSH installation provides;
  - `exemptions.fix-malformed`, `exemptions.remove-stale`, `exemptions.reset` — repair `compatibility.json`;
  - `sessions.quarantine-tmp`, `sessions.quarantine-empty` — move leftover `*.tmp` and zero-byte `*.jsonl.zstd` files out of the session store.
- Safety: files edited by a repair are copied to `<home>/doctor-backups/<stamp>/<relative path>` first; session files are moved to `<home>/doctor-quarantine/<stamp>/` instead of being deleted; JSON writes are atomic; only files under the DSH home are touched.
- Inside DSH: `/doctor repair [ids...]` previews the plan and `/doctor apply [ids...]` applies it; the `dsh_doctor` tool gains `repair: "plan" | "apply"` and `repairIds`.
- Shared helpers `src/core/bundles.js` and `src/core/sessions-scan.js`; repair tests in `tests/repair.test.mjs`.

### Changed

- The read-only promise is refined: diagnosis is read-only by default; repair runs only when explicitly requested. README (en/ru/zh), SECURITY, locale descriptions and the issue template now document the repair contract.
- With `--apply`, the report, exit code and `--baseline` comparison describe the post-repair state.
- npm publishing now uses **Trusted Publishing (OIDC)** instead of the `NPM_TOKEN` secret: the publish workflow keeps `id-token: write`, verifies that npm is at least 11.5.1, runs the tests and publishes with `npm publish --access public`. npm auto-generates the provenance attestation for trusted publishing; no token is stored in the repository. The trusted publisher connection on npmjs.com is `Aleks-god/dsh-host-doctor`, workflow `publish.yml`, permissions `npm publish` and `npm stage publish`. After the first successful OIDC publish, the package's publishing access was restricted to "Require two-factor authentication and disallow bypass 2fa tokens", the `NPM_TOKEN` repository secret was deleted and the obsolete npm automation token was revoked.

### Fixed

- Nothing functional beyond the repair engine; the 0.3.0 diagnostics remain unchanged.

## [0.3.0] - 2026-12-31

### Added

- Report views: `--brief` (show only warnings and failures) works for text and Markdown; `--format text|json|markdown` selects the output format (`--markdown` is an alias). The `dsh_doctor` tool accepts `brief` and `redact`; `/doctor` accepts `brief` (or `problems`) and `redact` tokens.
- `--redact`: replaces the DSH home, profile, workspace and installation paths with placeholders (`<home>`, `<profile>`, `<workspace>`, `<install>`), masks user names in any other home-directory path, and marks the report `redacted: true`. Applies to text, JSON and Markdown.
- `--baseline <report.json>`: compares the run with a previous `--json` report and lists fixed checks, new problems, status changes, added and removed checks (a `changes` block in JSON; a "Changes since baseline" block in text and Markdown).
- Deeper profile checks:
  - installed dependency version must satisfy the declared semver range (link/file/alias/tag specs are skipped);
  - every `dsh.bundle.patch` file (string or array) must exist — FAIL when the bundle is enabled, WARN otherwise;
  - an enabled bundle whose package has no `dsh.bundle` manifest is flagged;
  - enabled bundle names that are neither a profile dependency nor part of the DSH installation are flagged;
  - stale and malformed `compatibility.json` exemptions are reported;
  - other profiles under `<home>/profiles` are listed as not inspected;
  - a malformed `dependencies` field is reported instead of being silently ignored.
- The session store check warns when the store root or individual folders cannot be read.

### Fixed

- `exitCode` in the JSON report now reflects `--strict` (it previously stayed `0` while the process exited with `1` on warnings).
- An unreadable session store is no longer reported as an empty `PASS`.
- `dsh_doctor`'s description now mentions bundle manifests.

### Changed

- Version bump to 0.3.0; `schemaVersion` stays `1` — `redacted` and `changes` are additive fields.
- `profile.dependencies` now also verifies declared ranges and bundle manifests, and its PASS message says so.

## [0.2.0] - 2026-12-31

### Added

- Chinese localization: `locale/zh.json`, `README.zh-CN.md` and `docs/DETAIL.zh.md`; language switcher links in all three READMEs.
- GitHub issue templates (bug report asks for the `--json` report; feature request) and `docs/EXAMPLE-REPORT.md` with a sample broken-profile report and a next-steps table for common findings.

### Changed

- Version bump; no code or API changes since 0.1.2.

## [0.1.2] - 2026-12-31

### Fixed

- The publish workflow now runs `npm publish --access public --provenance`, so releases published from GitHub Actions carry a provenance attestation (0.1.1 was published without one).
- Restored the publishing notes in README (en/ru) to describe the actual token-based flow and provenance flag.

### Changed

- Version bump only; no functional or API changes since 0.1.0.

## [0.1.1] - 2026-12-31

### Added

- GitHub Actions publish workflow (`.github/workflows/publish.yml`): pushing a `v*` tag runs the tests and publishes the package to npm using the repository secret `NPM_TOKEN` (a granular npm token with publish permission and Bypass 2FA). No npm token is stored in the repository files.

### Changed

- Version bump only; no functional or API changes since 0.1.0.

## [0.1.0] - 2026-12-31

### Added

- DSH 0.4 host plugin `dsh-host-doctor`:
  - `/doctor` slash command with optional section list (`/doctor host,profile,...`) and help;
  - `dsh_doctor` agent tool (`workspace`, `sections`; returns report text plus `ok`, `exitCode`, `summary`);
  - localized display metadata (English, Russian), icon and illustration.
- Zero-dependency CLI `dsh-host-doctor` with `--json`, `--strict`, `--sections`, `--profile`, `--home`, `--workspace`, `--install-dir`, `--runtime-version`, `--no-color`.
- Diagnostic sections:
  - `host`: DSH runtime and version source, Node vs `engines.node`, DSH home writability, free disk space;
  - `profile`: manifest, installed dependencies, `link:`/`file:` targets, enabled bundles, `cordis.patch.yml`, lockfile, `compatibility.json`;
  - `compatibility`: every installed package against the running DSH via DSH's own `evaluatePluginCompatibility` (in-process inside the Host, Electron child process from a plain-Node CLI on ASAR installs) with a clearly labelled built-in fallback evaluator;
  - `live`: enabled plugin rows in `failed`/`pending` with diagnostics, missing/broken bundles, active exemptions (pluginManager);
  - `filesystem`: workspace access, Windows write access, AppContainer package ACE heuristic, informational sandbox-grant/deny counts, non-ASCII path warning;
  - `sessions`: store inventory, zero-byte session files, leftover `*.tmp`, `storages/`.
- Automatic re-exec of the CLI through the bundled Electron binary as Node (`ELECTRON_RUN_AS_NODE=1`) when the DSH installation lives inside `app.asar`.
- Stable JSON report schema (`schemaVersion: 1`), exit codes `0/1/2`.
- Test suite on `node:test` covering the range evaluator, compatibility rules, report generation, fixture profiles (healthy and broken), live plugin phases, ACL parsing, CLI exit codes and package metadata.
- Repository scaffolding: README (English, Russian), CHANGELOG, MIT license, SECURITY, CONTRIBUTING, GitHub Actions CI, SVG icon and preview.

### Verified

- DSH `0.4.0-rc.1` Desktop on Windows 11 with Node 24.22.3 (Electron 44.11.5) and Node 26.14.0.

### Known limitations

- The ACL check is read-only heuristics: it flags foreign AppContainer package ACEs and reports effective access; it does not repair permissions and does not prove causality for every sandbox denial. For repairs use the `diagnose-windows-sandbox-acl` skill.
- The fallback compatibility evaluator approximates SemVer range semantics; it is never used inside DSH and is always labelled in the report.
- No network checks (latest versions, registry reachability) in this release.
