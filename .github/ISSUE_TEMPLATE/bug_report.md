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

Paste the output of:

```bash
npx dsh-host-doctor --json
```

The JSON contains local paths (DSH home, profile, workspace) and package names — review it and redact anything you do not want to share.
