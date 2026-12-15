import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../scripts/observe-pending.ps1',import.meta.url),'utf8');
test('observer uses a per-user non-overlapping mutex',()=>{
 assert.match(script,/ParsfiloWorkerMulticaObservation/);assert.match(script,/WaitOne\(0\)/);
});
test('observer restricts scope to provided Multica project with bounded calls',()=>{
 assert.match(script,/--project \$ProjectId/);assert.match(script,/MaxObservations=8/);
 assert.match(script,/page -lt 3/);
});
test('observer only watches existing worker dispatches',()=>{
 assert.match(script,/Worker dispatch: https:\/\/github\.com\/parsfilo\/oc-worker\/actions\/runs/);
 assert.match(script,/scripts\/observe-worker\.ps1/);
 assert.doesNotMatch(script,/gh workflow run|MULTICA_TOKEN|DOPPLER_TOKEN/);
});
