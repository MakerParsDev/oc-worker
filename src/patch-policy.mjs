import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const allowedStatuses=new Set(['succeeded','patch_needs_review']);
export function verifyCandidate({receipt,patch,repository,sha}){
  if(!/^parsfilo\/oc-worker$/.test(repository??'') || !/^[0-9a-f]{40}$/.test(sha??''))
    throw new TypeError('Untrusted candidate destination');
  if(!receipt || receipt.version!==1 || receipt.mode!=='task' ||
      receipt.repository!==repository || receipt.sha!==sha ||
      !allowedStatuses.has(receipt.status) || receipt.patchAvailable!==true ||
      receipt.modelExecuted!==true || receipt.validation!=='passed')
    throw new Error('Candidate lacks trusted identity or passing independent tests');
  if(receipt.status==='succeeded' && receipt.modelOutcome!=='succeeded')
    throw new Error('Model status claim inconsistent');
  if(receipt.status==='patch_needs_review' && !receipt.modelOutcome)
    throw new Error('Missing interrupted model outcome');
  if(!Buffer.isBuffer(patch) || !patch.length || patch.length>2*1024*1024)
    throw new Error('Invalid patch byte length');
  if(!patch.toString('utf8').startsWith('diff --git a/'))
    throw new Error('Unexpected patch format');
  const digest=createHash('sha256').update(patch).digest('hex');
  if(receipt.patchSha256!==digest)throw new Error('Patch digest mismatch');
  return {repository,sha,status:receipt.status,modelOutcome:receipt.modelOutcome,
    patchSha256:digest,validation:receipt.validation,patchBytes:patch.length,readyForReview:true};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const [repository,sha,folder]=process.argv.slice(2);
    if(!folder || process.argv.length!==5)throw new TypeError('Usage: patch-policy.mjs REPO SHA ARTIFACT_DIR');
    const receipt=JSON.parse(readFileSync(join(folder,'result.json'),'utf8'));
    const patch=readFileSync(join(folder,'patch.diff'));
    console.log(JSON.stringify(verifyCandidate({receipt,patch,repository,sha})));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
