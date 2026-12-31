/**
 * Fallback mirror of DSH's plugin compatibility rules:
 *  - `engines.dsh`, when present, alone decides;
 *  - otherwise every `@deepseek-ai/dsh*` peer range must match the runtime;
 *  - no declaration means compatible with every version;
 *  - empty, invalid or `workspace:` ranges reject every version.
 * Prereleases participate in matching (includePrerelease semantics).
 */
import { satisfies } from './semver.js';

function badRange(range) {
  return typeof range !== 'string' || range.trim() === '' || range.trim().startsWith('workspace:');
}

export function unmetRequirements(manifest, runtimeVersion) {
  const fields = manifest && typeof manifest === 'object' ? manifest : {};
  const requirements = {};
  const engines = fields.engines && typeof fields.engines === 'object' ? fields.engines : undefined;
  if (engines && Object.hasOwn(engines, 'dsh')) {
    const range = engines.dsh;
    if (badRange(range) || satisfies(runtimeVersion, range) !== true) {
      requirements['engines.dsh'] = typeof range === 'string' ? range : JSON.stringify(range);
    }
    return requirements;
  }
  const peers = fields.peerDependencies && typeof fields.peerDependencies === 'object' ? fields.peerDependencies : {};
  for (const [name, range] of Object.entries(peers)) {
    if (!(name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'))) continue;
    if (badRange(range) || satisfies(runtimeVersion, range) !== true) requirements[name] = String(range);
  }
  return requirements;
}

/**
 * @returns {undefined|{name:string,version:string,runtimeVersion:string,requirements:Record<string,string>,exempted:boolean}}
 */
export function evaluateCompatibilityFallback(manifest, runtimeVersion, exemptions = {}) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new TypeError('plugin manifest must be an object');
  const requirements = unmetRequirements(manifest, runtimeVersion);
  if (Object.keys(requirements).length === 0) return undefined;
  const name = typeof manifest.name === 'string' ? manifest.name : '';
  const version = typeof manifest.version === 'string' ? manifest.version : '';
  const key = `${name}@${version}`;
  const list = exemptions && typeof exemptions === 'object' ? exemptions[key] : undefined;
  return {
    name,
    version,
    runtimeVersion,
    requirements,
    exempted: Array.isArray(list) && list.includes(runtimeVersion),
  };
}
