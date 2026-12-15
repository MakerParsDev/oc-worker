import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {stageProjectSkills} from '../src/project-skills.mjs';
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'opencode-project-skill-'));
 execFileSync('git',['init','--quiet',dir]);
 return {dir,cleanup(){rmSync(dir,{recursive:true,force:true});}};
}
test('installs approved project skills while leaving git checkout clean',()=>{
 const f=fixture();
 try{
  const result=stageProjectSkills('ui',{target:f.dir,root:resolve('.')});
  assert.deepEqual(result.registeredPaths,['.opencode/skills/worker/product-acceptance/SKILL.md','.opencode/skills/worker/web-design-guidelines/SKILL.md']);
  for(const path of result.registeredPaths)assert.ok(existsSync(join(f.dir,path)));
  const status=execFileSync('git',['-C',f.dir,'status','--porcelain','--untracked-files=all'],{encoding:'utf8'});
  assert.equal(status.trim(),'');
  assert.match(readFileSync(join(f.dir,'.git','info','exclude'),'utf8'),/\/\.opencode\/skills\/worker\//);
 }finally{f.cleanup();}
});
test('a pre-existing reserved worker directory is never overwritten',()=>{
 const f=fixture();
 try{
  mkdirSync(join(f.dir,'.opencode','skills','worker'),{recursive:true});
  assert.throws(()=>stageProjectSkills('developer',{target:f.dir,root:resolve('.')}),/already exists/);
 }finally{f.cleanup();}
});
test('cannot inject project skills into non-git directory',()=>{
 const dir=mkdtempSync(join(tmpdir(),'not-repo-'));
 try{assert.throws(()=>stageProjectSkills('review',{target:dir,root:resolve('.')}),/standard git/);}
 finally{rmSync(dir,{recursive:true,force:true});}
});
