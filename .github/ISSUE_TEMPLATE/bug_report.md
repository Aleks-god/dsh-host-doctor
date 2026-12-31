---
name: Bug report
about: dsh-host-doctor crashes, misreports, or a check is wrong
title: ''
labels: bug
assignees: ''
---

## What happened

Describe what you ran (command or `/doctor`) and what you expected to see.

## Environment

- DSH version (for example `0.4.0-rc.1`):
- Operating system:
- Node version (`node --version`):
- dsh-host-doctor version (`npx dsh-host-doctor --version`):

## Report

Paste the output of one of these (the first is easiest to read; the second is machine-readable):

```bash
npx dsh-host-doctor --markdown --redact
npx dsh-host-doctor --json --redact
```

`--redact` replaces the DSH home, profile, workspace and installation paths with placeholders and masks your user name in other home-directory paths. Package names, check ids and diagnostics stay visible — review the report once before posting it.

Inside DSH you can also run `/doctor brief redact` and paste the result.

If the problem is about a repair (`--repair`/`--apply`, `/doctor repair`, `/doctor apply`), include the repair plan/result block and, if possible, the JSON `repairs` object — the backup and quarantine roots are useful, but do not attach the backup files themselves.
