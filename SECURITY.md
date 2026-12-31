# Security policy

## Design contract

`dsh-host-doctor` is a read-only diagnostic tool.

- It does not write, rename or delete files and does not change ACLs, profiles, sessions or checkpoints.
- It does not make network requests.
- It does not read credentials: `.env`, `.credentials.yaml`, tokens, cookies and similar files are never opened. It does not read session contents.
- Files read: profile `package.json`, `compatibility.json`, `cordis.patch.yml`, `node_modules/*/package.json`, the DSH installation `package.json` (inside `app.asar` when present), and directory entries/sizes under `sessions/`.
- Processes started:
  - `icacls <directory>` on Windows (read permissions of a directory, no `/T`, no modification);
  - optionally the bundled DSH Electron binary with `ELECTRON_RUN_AS_NODE=1` to read the ASAR-packaged installation and call the official compatibility evaluator, or to re-execute the CLI under Electron's Node.

## Reports may contain local information

Text, JSON and Markdown reports include absolute paths (DSH home, profile, workspace, install directory) and package names/versions. Use `--redact` on the CLI (or the `redact` token with `/doctor` and the `dsh_doctor` tool) to replace those roots with `<home>`, `<profile>`, `<workspace>` and `<install>` and to mask the user name in any other home-directory path. Redaction is best-effort string rewriting on the printed report: package names, check ids, diagnostics and non-path data stay visible, so review the output once before posting it.

## Reporting a vulnerability

Please open a private GitHub security advisory for the repository (Security -> Report a vulnerability) instead of a public issue. Include the version, the command or tool call, and what you observed. If the advisory is unavailable, open an issue that asks for a private channel and do not include sensitive details.
