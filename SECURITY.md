# Security policy

## Design contract

`dsh-host-doctor` is a diagnostic tool that is **read-only by default**. It repairs files only when repair is explicitly requested and applied.

### Diagnosis (default)

- It does not write, rename or delete files and does not change ACLs, profiles, sessions or checkpoints.
- It does not make network requests.
- It does not read credentials: `.env`, `.credentials.yaml`, tokens, cookies and similar files are never opened. It does not read session contents — only directory entries and file sizes under `sessions/`.
- Files read: profile `package.json`, `compatibility.json`, `cordis.patch.yml`, `node_modules/*/package.json` (plus existence checks of declared `dsh.bundle.patch` files), the DSH installation `package.json` and its bundled package manifests (inside `app.asar` when present), and directory entries/sizes under `sessions/`.
- Processes started:
  - `icacls <directory>` on Windows (read permissions of a directory, no `/T`, no modification);
  - optionally the bundled DSH Electron binary with `ELECTRON_RUN_AS_NODE=1` to read the ASAR-packaged installation and call the official compatibility evaluator, or to re-execute the CLI under Electron's Node.

### Repair (opt-in)

Repair runs only with `--apply` / `--repair ... --apply` on the CLI, `/doctor apply` inside DSH, or the `dsh_doctor` tool with `repair: "apply"` — which agents should use only on an explicit user request. `--repair` without `--apply` is a preview and writes nothing.

Allowed mutations, all inside the DSH home (`--home`, default `~/.dsh`):

- `profiles/<name>/package.json` — entries are removed from `dsh.profile.bundles` only (duplicates, non-string entries, broken bundles, or names neither the profile nor the DSH installation provides). Dependencies and every other field stay unchanged.
- `profiles/<name>/compatibility.json` — malformed exemption values are normalized, stale exemption keys are removed, or an unreadable JSON file is reset to `{}` (backup kept).
- `sessions/**` — leftover `*.tmp` files and zero-byte `*.jsonl.zstd` files are **moved** to `<home>/doctor-quarantine/<stamp>/`; they are not deleted and can be moved back.
- `<home>/doctor-backups/<stamp>/<relative path>` — copies of every edited file taken before its first edit.
- `<home>/doctor-quarantine/<stamp>/<relative path>` — moved session leftovers.

Guarantees:

- Planning never writes; only an applied repair touches the files above.
- Every edited file is backed up before the edit; JSON writes are atomic (temp file in the same directory, then rename).
- No network requests, no package installation, no ACL changes, no plugin-code edits, no session-content edits or deletions, and no writes outside the DSH home.
- `--redact` masks paths and user names in the printed report, including the repair block; it does not rewrite existing backups or quarantined files.
- Backups and the quarantine contain previous profile contents and session leftovers, may contain local paths and other sensitive data, and are not encrypted. Protect them like the DSH home and remove old folders when they are no longer needed.

## Reports may contain local information

Text, JSON and Markdown reports include absolute paths (DSH home, profile, workspace, install directory) and package names/versions. Use `--redact` on the CLI (or the `redact` token with `/doctor` and the `dsh_doctor` tool) to replace those roots with `<home>`, `<profile>`, `<workspace>` and `<install>` and to mask the user name in any other home-directory path. Redaction is best-effort string rewriting on the printed report: package names, check ids, diagnostics and non-path data stay visible, so review the output once before posting it.

## Reporting a vulnerability

Please open a private GitHub security advisory for the repository (Security -> Report a vulnerability) instead of a public issue. Include the version, the command or tool call, and what you observed. If the advisory is unavailable, open an issue that asks for a private channel and do not include sensitive details.
