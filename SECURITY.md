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

Text and JSON reports include absolute paths (DSH home, profile, workspace, install directory) and package names/versions. Review a report before pasting it into an issue or chat. There is no automatic redaction in `0.1.0`.

## Reporting a vulnerability

Please open a private GitHub security advisory for the repository (Security -> Report a vulnerability) instead of a public issue. Include the version, the command or tool call, and what you observed. If the advisory is unavailable, open an issue that asks for a private channel and do not include sensitive details.
