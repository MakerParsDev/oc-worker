import {join,resolve} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyMcpOutput,verifySkillOutput,verifyProfile} from '../src/profile-verify.mjs';
test('skills are verified by exact ID, not name substrings',()=>{
 assert.deepEqual(verifySkillOutput('[{"id":"repo-assurance","name":"Repository Assurance"}]', ['repo-assurance']),['repo-assurance']);
 assert.throws(()=>verifySkillOutput('[{"id":"repo-assurance-extra"}]',['repo-assurance']),/not discovered/);
});
test('MCP server requires connected result on same line',()=>{
 assert.deepEqual(verifyMcpOutput('✓ chrome-devtools connected',['chrome-devtools']),['chrome-devtools']);
 for(const s of ['✗ chrome-devtools failed','chrome-devtools pending','other-server connected\nchrome-devtools disconnected'])assert.throws(()=>verifyMcpOutput(s,['chrome-devtools']),/not connected/);
});
test('all profile skills must be genuinely discovered',()=>{
 const result=verifyProfile('review',{home:'fake-home',run:(_c,args)=>{
  if(args[0]==='api' && args.includes('skill.list'))return {status:0,stdout:'{"data":[{"id":"pr-code-review"},{"id":"repository-audit"}]}'};
  if(args.includes('config.get'))return {status:0,stdout:JSON.stringify([{
   type:'document',path:join(resolve('target'),'.opencode','opencode.json'),
   info:{skills:['/tmp/skills'],instructions:['x','y'],mcp:{servers:{}}}
  }])};
  throw new Error('Unexpected CLI call');
 }});
 assert.equal(result.runtimeRegistrationVerified,true);
 assert.equal(result.modelExecuted,false);
});
test('ui profile requires both skills and MCP connected state',()=>{
 const run=(_c,args)=>args[0]==='api'?
 {status:0,stdout:'[{"id":"product-acceptance"},{"id":"web-design-guidelines"}]'}:
 {status:0,stdout:'✓ chrome-devtools connected'};
 assert.deepEqual(verifyProfile('ui',{home:'fake-home',run}).connectedMcp,['chrome-devtools']);
});
test('unavailable runtime skill API returns an explicit incomplete status',()=>{
 const result=verifyProfile('developer',{home:'fake',run:()=>({status:1,stdout:''})});
 assert.equal(result.runtimeRegistrationVerified,false);
 assert.equal(result.registrationStatus,'partial');
 assert.ok(result.warnings.includes('skill_api_unavailable'));
});

test('skill API requests the exact target directory',()=>{
 const argsSeen=[];
 verifyProfile('developer',{home:'fake',cwd:'/tmp/project',run:(_cmd,args)=>{
  argsSeen.push(args);
  return {status:0,stdout:'{"data":[{"id":"repo-assurance"}]}'};
 }});
 assert.ok(argsSeen[0].includes('location[directory]=/tmp/project'));
});

test('missing runtime skill registration is never reported as complete',()=>{
 const x=verifyProfile('developer',{home:'fake',run:()=>({status:0,stdout:'{"data":[]}'} )});
 assert.equal(x.runtimeRegistrationVerified,false);
 assert.ok(x.warnings.includes('skill_registry_unverified'));
 assert.equal(x.discoveredSkills.length,0);
});
test('MCP connection errors remain explicit while bootstrap stays observable',()=>{
 const x=verifyProfile('ui',{home:'fake',run:(_cmd,args)=>{
  if(args[0]==='mcp')return {status:0,stdout:'chrome-devtools disconnected'};
  return {status:0,stdout:'{"data":[{"id":"product-acceptance"},{"id":"web-design-guidelines"}]}'};
 }});
 assert.equal(x.registrationStatus,'partial');
 assert.deepEqual(x.connectedMcp,[]);
 assert.ok(x.warnings.includes('mcp_disconnected'));
});

test('effective configuration is summarized without printing provider secrets',()=>{
 const result=verifyProfile('ui',{home:'x',cwd:'/tmp/target',run:(_cmd,args)=>{
  if(args.includes('config.get'))return {status:0,stdout:JSON.stringify([{type:'document',
   path:join('/tmp/target','.opencode','opencode.json'),
   info:{mcp:{servers:{'chrome-devtools':{type:'local',api_key:'SECRET'}}},
    skills:['/tmp/target/.opencode/skills'],instructions:['a','b'],token:'SECRET'}}])};
  if(args[0]==='mcp')return {status:0,stdout:'chrome-devtools connected'};
  return {status:0,stdout:JSON.stringify({data:[{id:'product-acceptance'},{id:'web-design-guidelines'}]})};
 }});
 assert.equal(result.configEvidence.hasMcpConfig,true);
 assert.equal(result.configEvidence.instructionsConfigured,true);
 assert.doesNotMatch(JSON.stringify(result),/SECRET/);
});

test('MCP is checked against the isolated server instead of a shared service',()=>{
 const seen=[];
 verifyProfile('ui',{home:'fake',run:(_cmd,args)=>{
  seen.push(args);
  if(args[0]==='mcp')return {status:0,stdout:'chrome-devtools connected'};
  if(args.includes('skill.list'))return {status:0,stdout:'{"data":[{"id":"product-acceptance"},{"id":"web-design-guidelines"}]}'};
  return {status:0,stdout:'[]'};
 }});
 assert.ok(seen[0].includes('--standalone'));
});
