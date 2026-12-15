import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const allowed = new Set(['oaslananka','parsfilo']);
const blockers = new Set(['CHANGES_REQUESTED','REVIEW_REQUIRED']);
const failing = new Set(['FAILURE','FAILED','ERROR','TIMED_OUT','CANCELLED','ACTION_REQUIRED','STALE','STARTUP_FAILURE']);
const passing = new Set(['SUCCESS','EXPECTED']);
const actionable=/\b(error|failed|failure|warning|vulnerab|security|bug|critical|high severity|blocker|issue detected|issues found|coverage declined)\b/i;
const botSource=/(sonarcloud|sonarqube|codacy|codecov|coderabbit|security|dependabot)/i;
function checkState(check){
  if(check?.__typename==='StatusContext' || check?.context){
    const status=String(check.state??'').toUpperCase();
    return passing.has(status)?'pass':failing.has(status)?'fail':'pending';
  }
  const conclusion=String(check?.conclusion??'').toUpperCase();
  const status=String(check?.status??'').toUpperCase();
  if(failing.has(conclusion))return 'fail';
  if(status==='COMPLETED' && conclusion==='SUCCESS')return 'pass';
  return 'pending';
}
function reviewFeedback(comment){
  const login=String(comment?.author?.login??comment?.user?.login??'');
  const body=String(comment?.body??'').slice(0,12000);
  return botSource.test(login) && actionable.test(body) &&
      comment?.isMinimized!==true;
}
export function evaluatePullRequest(pr,{repository,headSha,reviewComments=[]}){
  const id=/^([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9][A-Za-z0-9_.-]*)$/.exec(repository??'');
  if(!id || !allowed.has(id[1]) || !/^[a-f0-9]{40}$/.test(headSha??''))
    throw new TypeError('Invalid target identity');
  if(!pr || typeof pr!=='object' || !Number.isSafeInteger(pr.number) || pr.number<1 ||
     pr.headRefOid!==headSha || pr.url!=='https://github.com/'+repository+'/pull/'+pr.number)
    throw new Error('PR/head identity mismatch');
  const checks=Array.isArray(pr.statusCheckRollup)?pr.statusCheckRollup:[];
  const failed=checks.filter(c=>checkState(c)==='fail').map(c=>c.name??c.context??'unknown');
  const waiting=checks.filter(c=>checkState(c)==='pending').map(c=>c.name??c.context??'unknown');
  const note=[...(pr.comments??[]),...reviewComments];
  const flagged=note.filter(reviewFeedback).map(c=>({
    source:String(c?.author?.login??c?.user?.login),url:String(c?.url??c?.html_url??'').slice(0,500)
  }));
  const reasons=[];
  if(pr.state!=='OPEN')reasons.push('pr_not_open');
  if(pr.isDraft)reasons.push('draft');
  if(pr.mergeStateStatus && !['CLEAN'].includes(pr.mergeStateStatus))reasons.push('merge_state_'+pr.mergeStateStatus);
  if(blockers.has(pr.reviewDecision))reasons.push('review_'+pr.reviewDecision);
  if(!checks.length)reasons.push('checks_missing');
  if(failed.length)reasons.push('checks_failed');
  if(waiting.length)reasons.push('checks_pending');
  if(flagged.length)reasons.push('bot_feedback_requires_review');
  const state=failed.length || flagged.length || blockers.has(pr.reviewDecision) || pr.mergeStateStatus==='DIRTY'?'needs_rework':
    reasons.length?'waiting':'ready_for_merge';
  return {version:1,repository,number:pr.number,url:pr.url,headSha,
    state,ready:state==='ready_for_merge',reasons,checks:{total:checks.length,failed,waiting},
    botFeedback:flagged,reviewDecision:pr.reviewDecision??'',mergeStateStatus:pr.mergeStateStatus??''};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const [repository,headSha]=process.argv.slice(2);
    const input=JSON.parse(readFileSync(0,'utf8'));
    const result=evaluatePullRequest(input.pr,{repository,headSha,reviewComments:input.reviewComments??[]});
    console.log(JSON.stringify(result,null,2));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
