# Contributing to DSH Host Doctor

Thanks for taking a look. The project is small on purpose: plain ESM, zero runtime dependencies, `node:test` only.

## Development loop

```bash
node --test                # full suite (fast, no network)
npm pack --dry-run         # check the published file list
node bin/dsh-host-doctor.mjs --profile desktop --no-color   # try the CLI on a real profile
```

Requirements: Node `>=24.9`.

## Layout

| Path | Purpose |
|---|---|
| `index.js` | DSH host plugin: registers the `dsh_doctor` tool and the `/doctor` command |
| `bin/dsh-host-doctor.mjs` | CLI (argument parsing, Electron re-exec for ASAR installs, exit codes) |
| `src/core/run.js` | Runs sections, builds the report, isolates check failures |
| `src/core/state.js` | Reads the environment once (profile, dependencies, exemptions, runtime) |
| `src/core/evaluator.js`, `src/core/eval-child.mjs` | Picks official / Electron-child / fallback compatibility evaluator |
| `src/core/semver.js`, `src/core/compatibility.js` | Fallback range and compatibility rules |
| `src/core/checks/*.js` | One file per report section |
| `src/core/report.js` | Text, JSON and Markdown rendering, `--brief`, exit codes |
| `src/core/redact.js` | `--redact` path and user-name masking |
| `src/core/compare.js` | `--baseline` report comparison |
| `src/core/repair.js` | Repair planning, applying, backups, quarantine, verification |
| `src/core/bundles.js`, `src/core/sessions-scan.js` | Shared analyzer helpers used by checks and repairs |
| `tests/` | Unit, fixture and CLI tests |

## Adding a check

1. Put the check in the file of its section under `src/core/checks/`; return one row `{ id, status, title, message, hint? }` with `status` in `PASS | WARN | FAIL | INFO`.
2. Keep checks read-only and side-effect free. Anything that mutates belongs to a different tool.
3. Give the check a stable `id` (`section.something`); add tests in `tests/` using `createHealthyFixture`/`createFixture` from `tests/helpers.mjs`.
4. Do not leak credentials or session contents in `message` or `hint`.
5. Update the "What it checks" table in all three README files (English, Russian, Chinese) and add a CHANGELOG entry.

## Adding a repair

1. Add the action in `planRepairs()` in `src/core/repair.js` and register its stable id (`<area>.<verb>`) in `REPAIR_IDS`.
2. Repairs must be curated, minimal and reversible: back up every edited file with `ctx.backupFile()` before writing, use `ctx.writeJson()` (atomic), and move session files with `ctx.moveToQuarantine()` instead of deleting them. Never install packages, touch the network, edit plugin code, change ACLs, read credentials/session contents or write outside the DSH home.
3. Make the action re-read the current file and return `{ changed: false, reason }` when there is nothing left to do, so several actions can safely touch one file and a second run is a no-op.
4. Add tests in `tests/repair.test.mjs` (plan without side effects, apply with backups, partial selection with `only`, remaining problems) and update the Repair tables in all three README files, `SECURITY.md` and `CHANGELOG.md`.

## Verifying the plugin inside DSH

1. Install the directory into a scratch profile or through the Plugin Manager (`install_bundle` with the absolute directory path).
2. Confirm the new plugin row is `active` and both the tool and the command are registered (the live section reports rows and phases).
3. Run `/doctor` in a chat and call `dsh_doctor` once; confirm `summary.fail === 0` on a healthy profile and that a deliberately broken fixture produces a `FAIL` row with a hint.
4. Check the plugin page shows the localized title/description and the icon/illustration.

## Pull requests

- Keep the diff focused; one topic per PR.
- Tests must stay green on Linux, Windows and macOS (CI matrix Node 24 and 26).
- Do not add runtime dependencies without a strong reason; prefer a small module in `src/core`.
