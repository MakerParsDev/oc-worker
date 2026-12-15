import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('partial AI patch is detected without marking a failed task complete',()=>{
 const src=readFileSync(new URL('../scripts/observe-worker.ps1',import.meta.url),'utf8');
 assert.match(src,/patch_candidate/);
 assert.match(src,/src\/patch-policy\.mjs/);
 assert.match(src,/if\(\$run\.conclusion -eq 'success'\)/);
});
test('bounded third attempt is allowed only after prior failed runs',()=>{
 const src=readFileSync(new URL('../scripts/worker-controller.ps1',import.meta.url),'utf8');
 assert.match(src,/priorDispatches\.Count -ge 3/);
 assert.match(src,/oldRun\.conclusion -ne 'failure'/);
});
