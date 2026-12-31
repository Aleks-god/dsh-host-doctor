/**
 * Standalone helper executed with ELECTRON_RUN_AS_NODE=1 by the Electron
 * binary that ships with DSH Desktop. It evaluates every installed package
 * with the real `evaluatePluginCompatibility` and prints one JSON document.
 *
 * argv: <installDir> <profileDir> <runtimeVersion>
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [installDir, profileDir, runtimeArg] = process.argv.slice(2);

async function main() {
  if (!installDir || !profileDir) throw new Error('usage: eval-child.mjs <installDir> <profileDir> <runtimeVersion>');
  const req = createRequire(path.join(installDir, 'package.json'));
  const boot = await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-app-boot')).href);
  if (typeof boot.evaluatePluginCompatibility !== 'function') throw new Error('dsh-app-boot does not export evaluatePluginCompatibility');
  const runtimeVersion = runtimeArg || boot.getDshRuntimeVersion();
  const manifest = JSON.parse(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'));
  let exemptions = {};
  try {
    exemptions = JSON.parse(fs.readFileSync(path.join(profileDir, 'compatibility.json'), 'utf8')) || {};
  } catch {
    exemptions = {};
  }
  const results = [];
  for (const name of Object.keys(manifest.dependencies || {})) {
    const manifestPath = path.join(profileDir, 'node_modules', ...name.split('/'), 'package.json');
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      results.push({ name, missing: true });
      continue;
    }
    try {
      const issue = boot.evaluatePluginCompatibility(pkg, exemptions, runtimeVersion);
      results.push({ name, version: pkg.version, compatible: issue === undefined, issue: issue === undefined ? null : issue });
    } catch (error) {
      results.push({ name, version: pkg.version, error: error && error.message ? error.message : String(error) });
    }
  }
  process.stdout.write(`${JSON.stringify({ runtimeVersion, results })}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error && error.stack ? error.stack : String(error)}\n`);
  process.exit(1);
});
