#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runDoctor, DoctorUsageError } from '../src/core/run.js';
import { formatText, formatJson, formatMarkdown, exitCodeOf } from '../src/core/report.js';
import { ALL_SECTIONS } from '../src/core/sections.js';
import { defaultDesktopInstallDir, findElectronExecutable } from '../src/core/evaluator.js';
import { TOOL_VERSION } from '../src/version.js';

const FORMATS = ['text', 'json', 'markdown'];

const HELP = `Usage: dsh-host-doctor [options]

Read-only host and environment diagnostics for DeepSeek Harness (DSH).
No DSH file is modified, no network request is made, and only the report is
printed to stdout.

Options:
  --profile <name|path>     Profile name under <home>/profiles or a profile directory
  --home <dir>              DSH home (default: $DSH_HOME or ~/.dsh)
  --workspace <dir>         Workspace directory to inspect (default: current directory)
  --install-dir <dir>       DSH installation directory (default: $DSH_INSTALL_DIR)
  --runtime-version <ver>   Override the detected DSH runtime version
  --sections <list>         Comma-separated sections: ${ALL_SECTIONS.join(', ')}
  --format <fmt>            Output format: text (default), json or markdown
  --json                    Alias for --format json
  --markdown                Alias for --format markdown (GitHub-flavoured, paste into an issue)
  --brief                   Show only warnings and failures (text and markdown)
  --redact                  Replace local paths and user names with placeholders (<home>, <workspace>, ...)
  --baseline <file>         Compare with a previous --json report and list what changed
  --strict                  Exit with 1 when warnings are present
  --no-color                Disable ANSI colors
  --version                 Print the version
  --help                    Show this help

Exit codes: 0 healthy (or warnings without --strict), 1 failures found (or warnings with --strict), 2 usage/internal error.

Examples:
  dsh-host-doctor --brief
  dsh-host-doctor --format markdown --redact > doctor.md
  dsh-host-doctor --json > before.json
  dsh-host-doctor --baseline before.json --brief`;

const VALUE_OPTIONS = new Set(['--profile', '--home', '--workspace', '--install-dir', '--runtime-version', '--sections', '--format', '--baseline']);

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
    if (arg === '--markdown') { options.markdown = true; continue; }
    if (arg === '--brief') { options.brief = true; continue; }
    if (arg === '--redact') { options.redact = true; continue; }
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
  const format = String(options.json ? 'json' : options.markdown ? 'markdown' : (options.format || 'text')).toLowerCase();
  if (!FORMATS.includes(format)) {
    process.stderr.write(`unknown format: ${format}; valid formats: ${FORMATS.join(', ')}\n`);
    return 2;
  }
  let baseline;
  if (options.baseline !== undefined) {
    const file = path.resolve(options.baseline);
    try {
      baseline = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      process.stderr.write(`cannot read baseline report ${file}: ${error && error.message ? error.message : String(error)}\n`);
      return 2;
    }
  }
  try {
    const result = await runDoctor({
      home: options.home,
      profile: options.profile,
      workspace: options.workspace,
      workspaceExplicit: Boolean(options.workspace),
      installDir: options.installDir,
      runtimeVersion: options.runtimeVersion,
      sections,
      strict: Boolean(options.strict),
      redact: Boolean(options.redact),
      baseline,
    });
    const color = format === 'text' && options.color && process.stdout.isTTY && !process.env.NO_COLOR;
    let text;
    if (format === 'json') text = formatJson(result);
    else if (format === 'markdown') text = formatMarkdown(result, { brief: Boolean(options.brief) });
    else text = formatText(result, { color, brief: Boolean(options.brief) });
    process.stdout.write(`${text}\n`);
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
