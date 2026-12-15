import {copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,appendFileSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {getProfile,validateProfile} from './profiles.mjs';
export function stageProjectSkills(profileName,{target=resolve('target'),root=resolve('.')}={}){
 const p=validateProfile(getProfile(profileName));
 const checkout=resolve(target);
 const gitDir=join(checkout,'.git');
 if(!existsSync(gitDir)||!lstatSync(gitDir).isDirectory() || lstatSync(checkout).isSymbolicLink())
   throw new Error('Expected an isolated standard git checkout');
 for(const segment of ['.opencode',join('.opencode','skills')]){
   const path=join(checkout,segment);
   if(existsSync(path)&&!lstatSync(path).isDirectory())throw new Error('Project skill path is not a directory');
 }
 const base=join(checkout,'.opencode','skills','worker');
 if(existsSync(base))throw new Error('Reserved worker skill directory already exists');
 for(const id of p.skills){
   const from=join(resolve(root),'runtime','skills',id,'SKILL.md');
   if(!existsSync(from) || !readFileSync(from,'utf8').includes('description:'))
     throw new Error('Missing approved skill source: '+id);
 }
 // Ephemeral checkout only. Do not add these operational skills to the target PR.
 const exclude=join(gitDir,'info','exclude');
 mkdirSync(join(gitDir,'info'),{recursive:true});
 const entry='/.opencode/skills/worker/';
 const prev=existsSync(exclude)?readFileSync(exclude,'utf8'):'';
 if(!prev.split(/\r?\n/).includes(entry)){
   appendFileSync(exclude,(prev&&!prev.endsWith('\n')?'\n':'')+entry+'\n');
 }
 mkdirSync(base,{recursive:true});
 for(const id of p.skills){
   const to=join(base,id);
   mkdirSync(to,{recursive:true});
   copyFileSync(join(resolve(root),'runtime','skills',id,'SKILL.md'),join(to,'SKILL.md'));
 }
 const status=execFileSync('git',['-C',checkout,'status','--porcelain','--untracked-files=all'],{encoding:'utf8',timeout:10000});
 if(status.trim())throw new Error('Profile skills unexpectedly modify target git status');
 return {profile:profileName,registeredPaths:p.skills.map(id=>relative(checkout,join(base,id,'SKILL.md')).replaceAll('\\','/'))};
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const [name,...extra]=process.argv.slice(2);
    if(!name || extra.length)throw new TypeError('Usage: node src/project-skills.mjs PROFILE');
    console.log(JSON.stringify(stageProjectSkills(name)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
