#!/usr/bin/env node
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runDoctor, DoctorUsageError } from '../src/core/run.js';
import { formatText, formatJson, exitCodeOf } from '../src/core/report.js';
import { ALL_SECTIONS } from '../src/core/sections.js';
import { defaultDesktopInstallDir, findElectronExecutable } from '../src/core/evaluator.js';
import { TOOL_VERSION } from '../src/version.js';

const HELP = `Usage: dsh-host-doctor [options]

Read-only host and environment diagnostics for DeepSeek Harness (DSH).
No file is modified and no network request is made.

Options:
  --profile <name|path>     Profile name under <home>/profiles or a profile directory
  --home <dir>              DSH home (default: $DSH_HOME or ~/.dsh)
  --workspace <dir>         Workspace directory to inspect (default: current directory)
  --install-dir <dir>       DSH installation directory (default: $DSH_INSTALL_DIR)
  --runtime-version <ver>   Override the detected DSH runtime version
  --sections <list>         Comma-separated sections: ${ALL_SECTIONS.join(', ')}
  --json                    Print a single JSON document
  --strict                  Exit with 1 when warnings are present
  --no-color                Disable ANSI colors
  --version                 Print the version
  --help                    Show this help

Exit codes: 0 healthy (or warnings without --strict), 1 failures found, 2 usage/internal error.`;

const VALUE_OPTIONS = new Set(['--profile', '--home', '--workspace', '--install-dir', '--runtime-version', '--sections']);

function parseArgs(argv) {
  const options = { color: true };
  for (let i = 0; i < argv.length; i += 1) {
    let arg = argv[i];
    let inlineValue;
    const eq = arg.indexOf('=');
    if (arg.startsWith('--') && eq > 0) {
      inlineValue = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    }
    if (arg === '--help' || arg === '-h') { options.help = true; continue; }
    if (arg === '--version' || arg === '-v') { options.version = true; continue; }
    if (arg === '--json') { options.json = true; continue; }
    if (arg === '--strict') { options.strict = true; continue; }
    if (arg === '--no-color') { options.color = false; continue; }
    if (VALUE_OPTIONS.has(arg)) {
      let value = inlineValue;
      if (value === undefined) {
        i += 1;
        value = argv[i];
      }
      if (value === undefined || value.startsWith('--')) throw new DoctorUsageError(`option ${arg} requires a value`);
      const key = arg.slice(2).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      options[key] = value;
      continue;
    }
    throw new DoctorUsageError(`unknown option: ${arg}`);
  }
  return options;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n\nRun with --help for usage.\n`);
    return 2;
  }
  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${TOOL_VERSION}\n`);
    return 0;
  }
  // A DSH Desktop installation lives inside app.asar, which plain Node cannot
  // read. Re-run the same CLI through the Electron binary as Node so the
  // installation manifest and the official compatibility evaluator are
  // available. ELECTRON_RUN_AS_NODE keeps this a plain Node process.
  const installDir = options.installDir || defaultDesktopInstallDir(process.env, process.platform);
  if (installDir && !options.installDir) options.installDir = installDir;
  if (!process.versions.electron && process.env.DSH_HOST_DOCTOR_REEXEC !== '1' && installDir && installDir.toLowerCase().includes('app.asar')) {
    const executable = findElectronExecutable(installDir, process.env);
    if (executable) {
      const child = spawnSync(executable, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', DSH_HOST_DOCTOR_REEXEC: '1' },
        stdio: 'inherit',
        windowsHide: true,
      });
      process.exit(typeof child.status === 'number' ? child.status : 2);
    }
  }
  const sections = options.sections ? options.sections.split(',').map((item) => item.trim()).filter(Boolean) : undefined;
  try {
    const result = await runDoctor({
      home: options.home,
      profile: options.profile,
      workspace: options.workspace,
      workspaceExplicit: Boolean(options.workspace),
      installDir: options.installDir,
      runtimeVersion: options.runtimeVersion,
      sections,
    });
    const color = options.color && process.stdout.isTTY && !process.env.NO_COLOR && !options.json;
    process.stdout.write(`${options.json ? formatJson(result) : formatText(result, { color })}\n`);
    return exitCodeOf(result, { strict: Boolean(options.strict) });
  } catch (error) {
    if (error instanceof DoctorUsageError) {
      process.stderr.write(`${error.message}\n`);
      return 2;
    }
    process.stderr.write(`dsh-host-doctor: internal error: ${error && error.stack ? error.stack : String(error)}\n`);
    return 2;
  }
}

process.exitCode = await main();
