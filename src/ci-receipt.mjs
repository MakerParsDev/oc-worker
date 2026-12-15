import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function verifyReceipt(run, expected) {
  const {repository, runId, headSha, workflowName} = expected;
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(repository) ||
      !/^[1-9]\d{0,15}$/.test(String(runId)) ||
      !/^[a-f0-9]{40}$/.test(headSha) ||
      typeof workflowName !== 'string' || !workflowName.length) {
    throw new TypeError('Invalid expected run identity');
  }
  const url = 'https://github.com/'+repository+'/actions/runs/'+runId;
  if (!run || String(run.databaseId) !== String(runId) ||
      run.url !== url || run.headSha !== headSha ||
      run.workflowName !== workflowName) throw new Error('Run identity mismatch');
  if (!['queued','in_progress','completed','waiting','pending','requested'].includes(run.status))
    throw new Error('Unknown run status');
  const jobs = Array.isArray(run.jobs) ? run.jobs : [];
  const accepted = run.status === 'completed' && run.conclusion === 'success' &&
    jobs.length > 0 && jobs.every(job=>job.status==='completed' && job.conclusion==='success');
  return {repository,runId:String(runId),headSha,workflowName,url,status:run.status,
    conclusion:run.conclusion || null,jobCount:jobs.length,accepted};
}
export function readReceipt(expected, spawn=spawnSync) {
  const result=spawn('gh',['run','view',String(expected.runId),'-R',expected.repository,
    '--json','databaseId,headSha,workflowName,status,conclusion,jobs,url'],
    {encoding:'utf8',timeout:20000,windowsHide:true,maxBuffer:1024*1024});
  if (result.error || result.status !== 0) throw new Error('GitHub run lookup failed');
  return verifyReceipt(JSON.parse(result.stdout),expected);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args=process.argv.slice(2);
    if(args.length!==4) throw new TypeError('Usage: node src/ci-receipt.mjs OWNER/REPO RUN_ID SHA WORKFLOW_NAME');
    const [repository,runId,headSha,workflowName]=args;
    const result=readReceipt({repository,runId,headSha,workflowName});
    console.log(JSON.stringify(result,null,2));
    if(!result.accepted) process.exitCode=2;
  } catch(error) { console.error(error.message); process.exitCode=1; }
}
