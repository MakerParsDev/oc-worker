import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { listProfiles } from './profiles.mjs';

const accepted = new Set(['verified','missing','unverified']);
export function assessProfiles(evidence, profiles = listProfiles()) {
  if (!evidence || evidence.version !== 1 || typeof evidence !== 'object')
    throw new TypeError('Invalid evidence version');
  const kinds = ['tools','skills','mcp'];
  for (const kind of kinds) {
    const data = evidence[kind];
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new TypeError('Missing evidence: '+kind);
    for (const status of Object.values(data)) {
      if (!accepted.has(status)) throw new TypeError('Invalid component status');
    }
  }
  return profiles.map(profile => {
    const components = kinds.flatMap(kind => profile[kind].map(id => ({
      kind, id, status: Object.hasOwn(evidence[kind], id) ? evidence[kind][id] : 'unverified'
    })));
    return {profile:profile.name, mode:profile.mode, components,
      componentsVerified:components.every(c=>c.status==='verified'),
      runtimeVersionMatches:evidence.runtimeVersion===profile.runtime.openCodeVersion,
      modelExecutionVerified:false};
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const input=JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''));
    console.log(JSON.stringify({version:1,profiles:assessProfiles(input)},null,2));
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
