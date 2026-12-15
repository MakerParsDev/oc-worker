import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyCandidate} from '../src/patch-policy.mjs';
const sha='a'.repeat(40);
const patch=Buffer.from('diff --git a/test/foo.mjs b/test/foo.mjs\n--- a/test/foo.mjs\n+++ b/test/foo.mjs\n');
const receipt={version:1,mode:'task',repository:'parsfilo/oc-worker',sha,
  status:'patch_needs_review',modelOutcome:'provider_limit',validation:'passed',
  patchAvailable:true,modelExecuted:true,patchSha256:createHash('sha256').update(patch).digest('hex')};
const call=(r=receipt,p=patch)=>verifyCandidate({receipt:r,patch:p,repository:'parsfilo/oc-worker',sha});
test('accepts independently tested interrupted work as review candidate',()=>{
 const a=call();assert.equal(a.readyForReview,true);assert.equal(a.modelOutcome,'provider_limit');assert.equal(a.status,'patch_needs_review');
});
test('rejects missing checksum or altered patch',()=>{
 assert.throws(()=>call({...receipt,patchSha256:null}),/digest mismatch/);
 assert.throws(()=>call(receipt,Buffer.concat([patch,Buffer.from('x')])),/digest mismatch/);
});
test('rejects model error without passing tests',()=>assert.throws(()=>call({...receipt,validation:'failed'}),/independent tests/));
test('rejects unreviewed model outcome falsely marked succeeded',()=>assert.throws(()=>call({...receipt,status:'succeeded'}),/inconsistent/));
test('rejects incorrect or unapproved destination',()=>{
 assert.throws(()=>verifyCandidate({receipt,patch,repository:'untrusted/repo',sha}));
 assert.throws(()=>call({...receipt,sha:'b'.repeat(40)}),/identity/);
});
test('rejects empty, large or unrecognized patch types',()=>{
 assert.throws(()=>call(receipt,Buffer.alloc(0)),/byte length/);
 assert.throws(()=>call(receipt,Buffer.alloc(2*1024*1024+1)),/byte length/);
 assert.throws(()=>call(receipt,Buffer.from('not a patch')),/format/);
});
