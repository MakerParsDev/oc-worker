import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAgentTrace} from '../src/trace-summary.mjs';
const receipt={version:1,model:'opencode/hy4-flash-free',status:'patch_needs_review'};
const at='2026-12-15T19:02:42.692Z';
test('tool timeline shows what tools ran but not commands or model text',()=>{
 const events=[{version:1,at,kind:'step_start'},{version:1,at,kind:'tool_use',tool:'edit',toolStatus:'completed',privateInput:'SECRET'},{version:1,at,kind:'text',content:'PRIVATE_CODE'}];
 const result=summarizeAgentTrace(events,receipt);
 assert.equal(result.steps,1);assert.equal(result.toolEvents,1);assert.equal(result.textEvents,1);
 assert.deepEqual(result.timeline,['19:02:42 edit completed']);
 assert.doesNotMatch(JSON.stringify(result),/SECRET|PRIVATE_CODE/);
});
test('untrusted tool names are replaced, no injected markdown',()=>{
 const result=summarizeAgentTrace([{version:1,at,kind:'tool_use',tool:'[secret](https://x)',toolStatus:'completed'}],receipt);
 assert.deepEqual(result.timeline,['19:02:42 unknown completed']);
});
test('unknown event kinds and malformed timestamps do not enter timeline',()=>{
 const result=summarizeAgentTrace([{version:1,at,kind:'credentials',tool:'shell'},{version:1,at:'invalid',kind:'tool_use',tool:'shell'}],receipt);
 assert.equal(result.toolEvents,0);
});
test('bounded telemetry refuses excessive records',()=>assert.throws(()=>summarizeAgentTrace(Array(2001).fill({}),receipt)));
