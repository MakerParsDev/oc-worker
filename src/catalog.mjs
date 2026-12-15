import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export const CATALOG_URL = 'https://models.dev/api.json';
const supportedStatus = new Set([undefined, null, 'stable', 'beta']);
const knownPrices = new Set(['input','output','cache_read','cache_write','reasoning']);
function isFree(cost) {
  return cost && typeof cost === 'object' && !Array.isArray(cost) &&
    cost.input === 0 && cost.output === 0 &&
    Object.entries(cost).every(([key,value]) => knownPrices.has(key) && value === 0);
}
export function freeCatalog(catalog, {image = false, minContext = 0, cliIds = null} = {}) {
  if (!Number.isSafeInteger(minContext) || minContext < 0) throw new TypeError('Invalid context limit');
  const models = catalog?.opencode?.models;
  if (!models || typeof models !== 'object' || Array.isArray(models)) throw new TypeError('OpenCode catalog missing');
  const available = cliIds === null ? null : new Set(cliIds);
  return Object.entries(models).flatMap(([id, model]) => {
    const fullId = 'opencode/' + id;
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(id) || !model ||
        !isFree(model.cost) || !supportedStatus.has(model.status) ||
        model.tool_call !== true ||
        !Array.isArray(model.modalities?.input) || !model.modalities.input.includes('text') ||
        !Number.isSafeInteger(model.limit?.context) || model.limit.context < Math.max(1,minContext) ||
        !Number.isSafeInteger(model.limit?.output) || model.limit.output < 1 ||
        (image && !model.modalities.input.includes('image')) ||
        (available && !available.has(fullId))) return [];
    return [{id:fullId, name:typeof model.name === 'string' ? model.name : id,
      status:model.status ?? 'unspecified', context:model.limit.context,
      output:model.limit.output, input:[...model.modalities.input],
      reasoning:model.reasoning === true, toolCall:true, cost:{input:0,output:0},
      runtimeListed:available !== null, quota:'unknown'}];
  }).sort((a,b)=>a.id.localeCompare(b.id));
}
export async function fetchCatalog(fetcher = fetch) {
  const response = await fetcher(CATALOG_URL, {signal:AbortSignal.timeout(20000), redirect:'error', headers:{accept:'application/json'}});
  if (!response.ok) throw new Error('Model catalog HTTP '+response.status);
  return response.json();
}
export async function main(args = process.argv.slice(2)) {
  if (args.length > 1 || (args.length && args[0] !== '--image')) throw new TypeError('Usage: node src/catalog.mjs [--image]');
  const rows = freeCatalog(await fetchCatalog(), {image:args[0]==='--image'});
  return {source:CATALOG_URL, observedAt:new Date().toISOString(), candidates:rows};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await main(),null,2)); }
  catch (error) { console.error('Catalog unavailable:',error.message); process.exitCode=1; }
}
