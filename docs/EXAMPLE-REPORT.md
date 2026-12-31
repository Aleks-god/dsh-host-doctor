# Reading a report: common findings and next steps

The check ids are stable — use them to find the explanation below.

## Example: a deliberately broken profile

The excerpt below comes from a test fixture (not a real profile). The fixture declares an incompatible plugin, a missing package, a broken `link:` target, a tab in `cordis.patch.yml`, has no lockfile, and marks an incompatible plugin with an exact-version exemption.

```text
profile
  [FAIL] profile.dep.broken-link — broken-link is declared as link:../does-not-exist but node_modules/broken-link/package.json is missing
      hint: Reinstall the profile dependencies (run the DSH plugin installer or `pnpm install` in the profile).
  [FAIL] profile.dep.missing-package — missing-package is declared as ^1.0.0 but node_modules/missing-package/package.json is missing
      hint: Reinstall the profile dependencies (run the DSH plugin installer or `pnpm install` in the profile).
  [WARN] profile.patch — cordis.patch.yml contains tab indentation (YAML forbids tabs)
      hint: Replace tabs with spaces.
  [WARN] profile.lockfile — pnpm-lock.yaml not found
      hint: Install the profile dependencies so pnpm writes a lockfile.
compatibility
  [FAIL] compat.incompatible-plugin — incompatible-plugin@2.0.0 is incompatible with DSH 0.4.0-rc.1: engines.dsh=^0.3.0
      hint: Update incompatible-plugin to a version that accepts DSH 0.4.0-rc.1, or disable it.
  [WARN] compat.exempted-plugin — exempted-plugin@1.5.0 is incompatible with DSH 0.4.0-rc.1 but runs with an exact-version exemption (engines.dsh=^0.3.0)
      hint: Update the plugin; revoke the exemption once a compatible release exists.

Summary: 12 pass, 3 warn, 3 fail, 6 info — RESULT: PROBLEMS
```

## Common findings

| Check id / status | What it means | Next step |
|---|---|---|
| `compat.<package>` **FAIL** | The package's `engines.dsh` (or DSH peer ranges) does not accept the running DSH version | Update the plugin to a release that supports your DSH; if there is none, disable it until the author ships one |
| `compat.<package>` **WARN** | Incompatible, but an exact-version exemption lets it load | Update the plugin and remove the exemption from `compatibility.json` when a compatible release exists |
| `live.plugin.<id>` **FAIL** | An enabled plugin row is in `failed` with a diagnostic | Read the diagnostic; update, disable or remove that plugin |
| `live.plugin.<id>` **WARN** (pending) | An enabled row is not active; often it waits for a service that a newer DSH renamed or removed | Update the plugin; for local forks check its `inject` list (for example DSH 0.4 renamed `timer` to `std:timer`) |
| `live.bundle.<name>` **FAIL** | A bundle is enabled but missing or broken | Reinstall or disable the bundle in the plugin manager |
| `profile.dep.<name>` **FAIL** | A declared dependency is missing/unreadable in `node_modules`, or a `link:`/`file:` target does not exist | Reinstall the profile dependencies, or fix the path in the profile `package.json` |
| `profile.patch` **WARN** | `cordis.patch.yml` is empty or contains tab indentation | Replace tabs with spaces (YAML forbids tabs) |
| `profile.lockfile` **WARN** | `pnpm-lock.yaml` is missing | Install the profile dependencies so pnpm writes a lockfile |
| `host.node` **FAIL** | The Node version is outside the DSH package's `engines.node` | Install a Node.js version accepted by this DSH release |
| `win.acl.<label>` **WARN** | A foreign AppContainer package ACE (`S-1-15-2-*`) is present; it can block sandbox file access | Diagnose and repair with the `diagnose-windows-sandbox-acl` skill, or remove the entries as an administrator |
| `win.access.<label>` **FAIL** | The current user cannot read/write a checked directory | Fix Windows permissions for that directory |
| `win.paths` **WARN** | DSH home, profile or workspace path contains non-ASCII characters | If you hit path-related failures, prefer ASCII-only paths |
| `sessions.empty` / `sessions.tmp` **WARN** | Zero-byte session file or leftover `*.tmp` file | Inspect before removing anything |
| `compat.audit` **WARN** | The DSH runtime version could not be determined, so the compatibility audit was skipped | Run inside DSH, or pass `--install-dir` / `--runtime-version` |
| `compat.evaluator` **INFO** | Which evaluator produced the compatibility results | `official` (in-process) or `official-child` (Electron child process) are exact; `fallback` is an approximation used only when the installation cannot be reached |

## Sharing a report

`npx dsh-host-doctor --json` produces a single JSON document that includes the environment block, summary and every check. It contains local paths — review it before pasting into an issue (see the bug report template).
