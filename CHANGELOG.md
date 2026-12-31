# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
this project adheres to [Semantic Versioning](https://semver.org/).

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
