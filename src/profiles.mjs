import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const manifest = JSON.parse(readFileSync(new URL('../runtime/profiles.json', import.meta.url), 'utf8'));
const names = new Set(Object.keys(manifest.profiles));
export function getProfile(name) {
  if (!names.has(name)) throw new TypeError('Unknown worker profile');
  const profile = manifest.profiles[name];
  return structuredClone({schemaVersion: manifest.schemaVersion, runtime: {openCodeVersion: manifest.openCodeVersion}, name, ...profile});
}
export function validateProfile(profile) {
  if (!['plan','build'].includes(profile.agent)) throw new TypeError('Unsupported execution agent');
  if (profile.mode !== (profile.agent === 'plan' ? 'read' : 'edit')) throw new TypeError('Agent/mode mismatch');
  for (const key of ['skills','tools','mcp']) {
    if (!Array.isArray(profile[key]) || new Set(profile[key]).size !== profile[key].length ||
        profile[key].some(item => typeof item !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(item))) {
      throw new TypeError('Invalid profile component: '+key);
    }
  }
  if (!/^\d+\.\d+\.\d+$/.test(profile.runtime.openCodeVersion)) throw new TypeError('Runtime must be pinned');
  return profile;
}
export function listProfiles() { return [...names].map(name => validateProfile(getProfile(name))); }
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [name, ...rest] = process.argv.slice(2);
    if (rest.length) throw new TypeError('Unexpected argument');
    console.log(JSON.stringify(name ? validateProfile(getProfile(name)) : listProfiles(), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
