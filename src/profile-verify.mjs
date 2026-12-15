import {spawnSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {getProfile,validateProfile} from './profiles.mjs';
function clean(text) {return String(text??'').replace(/\x1b\[[0-9;]*m/g,'');}
export function verifySkillOutput(output, skills){
  const text=clean(output);
  if(!text.trim())throw new Error('OpenCode returned no discoverable skills');
  const listed=new Set();
  try {
    const rows=JSON.parse(text);
    const arr=Array.isArray(rows)?rows:Array.isArray(rows.skills)?rows.skills:Array.isArray(rows.data)?rows.data:[];
    for(const row of arr){
      for(const key of ['id','name','slug']){
        if(typeof row?.[key]==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row[key]))listed.add(row[key]);
      }
    }
  }catch{}
  const lines=text.split(/\r?\n/);
  for(const skill of skills){
    const pattern=new RegExp('(^|[\\s"\\\':])'+skill+'($|[\\s"\\\',:])');
    const present=listed.has(skill) || lines.some(line=>pattern.test(line));
    if(!present)throw new Error('Required OpenCode skill not discovered: '+skill+'; listed='+[...listed].slice(0,15).join(',')+'; textBytes='+text.length);
  }
  return skills;
}
export function verifyMcpOutput(output, servers){
  const lines=clean(output).split(/\r?\n/);
  for(const id of servers){
    const line=lines.find(line=>new RegExp('(^|\\s)'+id+'(\\s|$)').test(line));
    if(!line || !/\bconnected\b/i.test(line) || /\b(disconnected|failed|error|needs authentication|pending)\b/i.test(line))
      throw new Error('Required MCP server not connected: '+id);
  }
  return servers;
}
function exec(command,args,options={}){
  return spawnSync(command,args,{encoding:'utf8',timeout:50000,maxBuffer:1e6,windowsHide:true,...options});
}
export function verifyProfile(name,{home=process.env.OC_WORKER_HOME,run=exec,cwd=resolve('target')}={}){
  if(typeof home!=='string' || !home)throw new Error('Worker home missing');
  const profile=validateProfile(getProfile(name));
  const env={...process.env,HOME:home,XDG_CONFIG_HOME:join(home,'.config'),
    OPENCODE_CONFIG_DIR:join(home,'.config','opencode'),
    GITHUB_TOKEN:'',GH_TOKEN:'',MULTICA_TOKEN:'',DOPPLER_TOKEN:''};
  const warnings=[];
  let connectedMcp=[];
  if(profile.mcp.length){
    const servers=run('opencode',['mcp','list','--standalone'],{env,cwd,timeout:50000});
    if(servers.status===0 && !servers.error){
      try {verifyMcpOutput(servers.stdout,profile.mcp);connectedMcp=[...profile.mcp];}
      catch {warnings.push('mcp_disconnected');}
    }else warnings.push('mcp_probe_unavailable');
  }
  const skills=run('opencode',['api','--standalone','skill.list','--param',
    'location[directory]='+cwd],{env,cwd,timeout:30000});
  let discoveredSkills=[];
  if(skills.status===0 && !skills.error){
    try {verifySkillOutput(skills.stdout,profile.skills);discoveredSkills=[...profile.skills];}
    catch {warnings.push('skill_registry_unverified');}
  }else warnings.push('skill_api_unavailable');
  const inspect=run('opencode',['api','--standalone','config.get','--param',
    'location[directory]='+cwd],{env,cwd,timeout:30000});
  const configEvidence={loaded:false,sourceCount:0,projectLoaded:false,
    globalLoaded:false,hasMcpConfig:false,skillsConfigured:false,instructionsConfigured:false};
  if(inspect.status===0 && !inspect.error){
    try{
      // config.get returns an array of configuration sources, not a merged config object.
      const parsed=JSON.parse(inspect.stdout);
      const sources=Array.isArray(parsed)?parsed:[];
      configEvidence.loaded=true;
      configEvidence.sourceCount=sources.length;
      const projectPath=resolve(join(cwd,'.opencode','opencode.json'));
      const globalPath=resolve(join(home,'.config','opencode','opencode.json'));
      const exact=path=>sources.find(item=>item?.type==='document' &&
        typeof item.path==='string' && resolve(item.path)===path);
      const project=exact(projectPath);
      configEvidence.projectLoaded=Boolean(project);
      configEvidence.globalLoaded=Boolean(exact(globalPath));
      if(project){
        const info=project.info??{};
        configEvidence.hasMcpConfig=profile.mcp.every(id=>Object.hasOwn(info.mcp?.servers??{},id));
        configEvidence.skillsConfigured=Array.isArray(info.skills) && info.skills.length>0;
        configEvidence.instructionsConfigured=Array.isArray(info.instructions) &&
          info.instructions.length>=profile.skills.length;
      }
    }catch{warnings.push('config_probe_invalid');}
  }else warnings.push('config_api_unavailable');
  const runtimeRegistrationVerified=discoveredSkills.length===profile.skills.length &&
    connectedMcp.length===profile.mcp.length && configEvidence.projectLoaded &&
    configEvidence.hasMcpConfig && configEvidence.skillsConfigured &&
    configEvidence.instructionsConfigured;
  return {version:1,profile:name,discoveredSkills,connectedMcp,
    installedSkillIds:profile.skills,
    expectedMcp:profile.mcp,runtimeRegistrationVerified,
    registrationStatus:runtimeRegistrationVerified?'verified':'partial',
    configEvidence,warnings,modelExecuted:false};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const [profile,...rest]=process.argv.slice(2);
    if(!profile || rest.length)throw new TypeError('Usage: node src/profile-verify.mjs PROFILE');
    console.log(JSON.stringify(verifyProfile(profile)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
