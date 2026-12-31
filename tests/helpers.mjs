import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of ['DSH_HOME', 'DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_INSTALL_DIR', 'DSH_NODE_EXECUTABLE', 'DSH_HOST_DOCTOR_REEXEC']) delete env[key];
  return { ...env, ...extra };
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/**
 * Create a temporary DSH home/profile/install/workspace layout.
 * Nothing outside the temp directory is touched.
 */
export function createFixture({ profileName = 'desktop', installVersion = '0.4.0-rc.1', nodeRange = '>=24.9.0' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-host-doctor-test-'));
  const home = path.join(root, 'home');
  const profileDir = path.join(home, 'profiles', profileName);
  const installDir = path.join(root, 'install');
  const workspace = path.join(root, 'workspace');
  fs.mkdirSync(profileDir, { recursive: true });
  fs.mkdirSync(installDir, { recursive: true });
  fs.mkdirSync(workspace, { recursive: true });
  writeJson(path.join(installDir, 'package.json'), {
    name: '@deepseek-ai/dsh',
    version: installVersion,
    engines: { node: nodeRange },
  });
  return {
    root,
    home,
    profileName,
    profileDir,
    installDir,
    workspace,
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

/**
 * Write an installed dependency manifest under <profile>/node_modules/<name>/package.json.
 * Declared bundle patch files are created next to it so the fixture stays consistent.
 */
export function addInstalledPackage(profileDir, manifest) {
  const dir = path.join(profileDir, 'node_modules', ...manifest.name.split('/'));
  writeJson(path.join(dir, 'package.json'), manifest);
  const patch = manifest.dsh && manifest.dsh.bundle ? manifest.dsh.bundle.patch : undefined;
  const entries = Array.isArray(patch) ? patch : [patch];
  for (const rel of entries) {
    if (typeof rel === 'string' && rel.trim() !== '') writeFile(path.resolve(dir, rel), '- insert: []\n');
  }
}

/**
 * Build a clean, healthy fixture: two compatible dependencies (one registry
 * style, one linked local directory), valid patch/lockfile, empty exemptions,
 * a tiny session store and a writable workspace.
 */
export function createHealthyFixture() {
  const fx = createFixture();
  // `link:../local-plugin` resolves relative to the profile directory.
  const localDir = path.join(fx.home, 'profiles', 'local-plugin');
  fs.mkdirSync(localDir, { recursive: true });
  writeJson(path.join(localDir, 'package.json'), {
    name: 'local-plugin',
    version: '0.1.0',
    engines: { dsh: '^0.4.0-rc.1' },
  });
  addInstalledPackage(fx.profileDir, {
    name: 'good-plugin',
    version: '1.0.0',
    engines: { dsh: '^0.4.0-rc.1' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  });
  addInstalledPackage(fx.profileDir, {
    name: 'local-plugin',
    version: '0.1.0',
    engines: { dsh: '^0.4.0-rc.1' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  });
  writeJson(path.join(fx.profileDir, 'package.json'), {
    name: 'dsh-profile-desktop',
    private: true,
    dependencies: {
      'good-plugin': '^1.0.0',
      'local-plugin': 'link:../local-plugin',
    },
    dsh: { profile: { bundles: ['good-plugin', 'local-plugin'] } },
  });
  writeFile(path.join(fx.profileDir, 'cordis.patch.yml'), '# clean fixture\n- insert: []\n');
  writeFile(path.join(fx.profileDir, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
  writeJson(path.join(fx.profileDir, 'compatibility.json'), {});
  const bucket = path.join(fx.home, 'sessions', '--project--', 'session-0001');
  writeFile(path.join(bucket, 'session.v4.jsonl.zstd'), 'not-a-real-session');
  fs.mkdirSync(path.join(fx.home, 'storages'), { recursive: true });
  return fx;
}

/** Options that make runDoctor resolve this fixture without touching the real environment. */
export function fixtureOptions(fx, extra = {}) {
  return {
    home: fx.home,
    profile: fx.profileName,
    workspace: fx.workspace,
    installDir: fx.installDir,
    env: cleanEnv(),
    ...extra,
  };
}
