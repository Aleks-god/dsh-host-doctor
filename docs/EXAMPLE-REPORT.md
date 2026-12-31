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
| `profile.dep.<name>` **WARN** | The installed version does not satisfy the semver range declared in the profile `package.json` (link/alias/tag specs are not checked) | Reinstall the dependency so `node_modules` matches the manifest, or update the declared spec |
| `profile.bundle.<name>` **FAIL** / **WARN** | A package declares `dsh.bundle.patch` but a listed patch file does not exist. FAIL when the bundle is enabled, WARN when it is declared but not enabled | Reinstall or update the plugin; disable it if the bundle is currently enabled and cannot be repaired |
| `profile.bundle.<name>.manifest` **WARN** | The package is enabled in `dsh.profile.bundles` but has no `dsh.bundle` manifest, so it cannot provide a bundle | Update the plugin to a DSH 0.4 bundle, or remove it from `dsh.profile.bundles` |
| `profile.bundles` **FAIL** / **WARN** | Enabled bundles whose package is missing/unreadable (FAIL), or duplicate, non-string, or unknown names that neither the profile nor the DSH installation provides (WARN) | Fix the name or install the plugin that provides the bundle |
| `profile.compatibility` **INFO** / **WARN** | `compatibility.json` has exemptions that match no installed package (INFO, stale) or entries that are not arrays of runtime versions (WARN) | Remove stale entries; fix malformed ones (`"name@version": ["0.4.0-rc.1"]`) |
| `profile.others` **INFO** | Other profiles exist under `<home>/profiles` and were not inspected | Run again with `--profile <name>` to inspect one |
| `profile.dependencies` **WARN** | The profile `package.json` has a `dependencies` field that is not an object | Restore the dependencies map |
| `profile.patch` **WARN** | `cordis.patch.yml` is empty or contains tab indentation | Replace tabs with spaces (YAML forbids tabs) |
| `profile.lockfile` **WARN** | `pnpm-lock.yaml` is missing | Install the profile dependencies so pnpm writes a lockfile |
| `host.node` **FAIL** | The Node version is outside the DSH package's `engines.node` | Install a Node.js version accepted by this DSH release |
| `win.acl.<label>` **WARN** | A foreign AppContainer package ACE (`S-1-15-2-*`) is present; it can block sandbox file access | Diagnose and repair with the `diagnose-windows-sandbox-acl` skill, or remove the entries as an administrator |
| `win.access.<label>` **FAIL** | The current user cannot read/write a checked directory | Fix Windows permissions for that directory |
| `win.paths` **WARN** | DSH home, profile or workspace path contains non-ASCII characters | If you hit path-related failures, prefer ASCII-only paths |
| `sessions.empty` / `sessions.tmp` **WARN** | Zero-byte session file or leftover `*.tmp` file | Inspect before removing anything |
| `sessions.store` **WARN** | The session store or some of its folders could not be read; the inventory may be incomplete | Check permissions on the sessions directory |
| `compat.audit` **WARN** | The DSH runtime version could not be determined, so the compatibility audit was skipped | Run inside DSH, or pass `--install-dir` / `--runtime-version` |
| `compat.evaluator` **INFO** | Which evaluator produced the compatibility results | `official` (in-process) or `official-child` (Electron child process) are exact; `fallback` is an approximation used only when the installation cannot be reached |

## Sharing a report

```bash
npx dsh-host-doctor --markdown --redact     # readable report for an issue or discussion
npx dsh-host-doctor --brief --redact        # only warnings and failures, plus the summary
npx dsh-host-doctor --json --redact         # machine-readable document with the environment block
npx dsh-host-doctor --json > before.json    # save a baseline ...
npx dsh-host-doctor --baseline before.json --brief   # ... and list what changed
```

`--redact` replaces the DSH home, profile, workspace and installation paths with `<home>`, `<profile>`, `<workspace>` and `<install>`, and masks the user name in other home-directory paths (`C:\Users\<user>\...`, `/home/<user>/...`). It is best-effort string rewriting on the printed report: package names, check ids and diagnostics remain visible, so review the output once before posting it. The Markdown output is GitHub-flavoured, so it renders as-is in issues and discussions.

## Repairing common findings

Diagnosis never changes anything. Preview the safe automatic repairs, then apply them:

```bash
npx dsh-host-doctor --repair    # plan only
npx dsh-host-doctor --apply     # apply, then re-check
```

The repair ids map to findings on this page: `bundles.dedupe`, `bundles.remove-nonstring`, `bundles.remove-unknown` and `bundles.disable-broken` fix `profile.bundles` / `profile.bundle.<name>` findings; `exemptions.fix-malformed`, `exemptions.remove-stale` and `exemptions.reset` fix `profile.compatibility`; `sessions.quarantine-tmp` and `sessions.quarantine-empty` address `sessions.tmp` / `sessions.empty`. Edited files are backed up under `<home>/doctor-backups/<stamp>/`; moved session files go to `<home>/doctor-quarantine/<stamp>/`. `--apply` finishes with a fresh diagnostic run, and its exit code reflects the final state. Findings with no automatic repair (missing dependencies, version drift, lockfile, Windows ACL, YAML syntax, corrupt profile manifest) still need the manual step from the table above. Inside DSH use `/doctor repair` and `/doctor apply [ids...]`; the `dsh_doctor` tool accepts `repair` and `repairIds`.
