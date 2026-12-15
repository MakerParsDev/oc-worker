import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePullRequest} from '../src/pr-gate.mjs';
const headSha='a'.repeat(40);
const opts={repository:'parsfilo/oc-worker',headSha};
const pass={__typename:'CheckRun',name:'CI',status:'COMPLETED',conclusion:'SUCCESS'};
const base={number:5,url:'https://github.com/parsfilo/oc-worker/pull/5',state:'OPEN',isDraft:false,
 headRefOid:headSha,mergeStateStatus:'CLEAN',reviewDecision:'',
 statusCheckRollup:[pass],comments:[]};
test('ready only with exact head, clean PR, completed successful check',()=>{
 const x=evaluatePullRequest(base,opts);assert.equal(x.ready,true);assert.equal(x.state,'ready_for_merge');
});
test('draft stays pending even with passing checks',()=>assert.equal(evaluatePullRequest({...base,isDraft:true},opts).ready,false));
test('failed CodeQL or Sonar status blocks delivery',()=>{
 for(const conclusion of ['FAILURE','TIMED_OUT','ACTION_REQUIRED']){
  const x=evaluatePullRequest({...base,statusCheckRollup:[pass,{...pass,name:'SonarCloud',conclusion}]},opts);
  assert.equal(x.state,'needs_rework');assert.equal(x.checks.failed.length,1);
 }
});
test('ongoing and absent checks do not pass',()=>{
 assert.equal(evaluatePullRequest({...base,statusCheckRollup:[]},opts).ready,false);
 assert.equal(evaluatePullRequest({...base,statusCheckRollup:[{...pass,status:'IN_PROGRESS',conclusion:null}]},opts).state,'waiting');
});
test('explicit bot vulnerability feedback blocks closure',()=>{
 const comment={author:{login:'codacy[bot]'},body:'Security warning: high severity vulnerability',url:'https://github.com/example'};
 const x=evaluatePullRequest({...base,comments:[comment]},opts);
 assert.equal(x.state,'needs_rework');assert.equal(x.botFeedback.length,1);
});
test('informational bot success need not block',()=>{
 const x=evaluatePullRequest({...base,comments:[{author:{login:'sonarcloud[bot]'},body:'Analysis completed successfully.'}]},opts);
 assert.equal(x.ready,true);
});
test('review changes requested block completion',()=>assert.equal(evaluatePullRequest({...base,reviewDecision:'CHANGES_REQUESTED'},opts).state,'needs_rework'));
test('mismatched PR and branch head refuse result',()=>{
 assert.throws(()=>evaluatePullRequest({...base,headRefOid:'b'.repeat(40)},opts));
 assert.throws(()=>evaluatePullRequest({...base,url:'https://github.com/other/repo/pull/5'},opts));
 assert.throws(()=>evaluatePullRequest(base,{...opts,repository:'other/repo'}));
});
test('status context must be successful',()=>{
 const good={__typename:'StatusContext',context:'codacy',state:'SUCCESS'};
 const fail={...good,state:'FAILURE'};
 assert.equal(evaluatePullRequest({...base,statusCheckRollup:[good]},opts).ready,true);
 assert.equal(evaluatePullRequest({...base,statusCheckRollup:[fail]},opts).ready,false);
});
test('additional review comments are assessed',()=>{
 const c={user:{login:'codacy[bot]'},body:'Found an error in dependency'};
 assert.equal(evaluatePullRequest(base,{...opts,reviewComments:[c]}).ready,false);
});
