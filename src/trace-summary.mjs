import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const kinds=new Set(['step_start','step_finish','tool_use','tool_result','tool','text','reasoning','error','session_start','session_end']);
const simple=value=>typeof value==='string' && /^[a-zA-Z0-9_.-]{1,70}$/.test(value)?value:'unknown';
export function summarizeAgentTrace(events,receipt){
 if(!Array.isArray(events)||events.length>2000||!receipt||receipt.version!==1)
   throw new TypeError('Invalid trace or receipt');
 let toolCalls=0,textEvents=0,steps=0;
 const timeline=[];
 for(const item of events){
   if(item?.version!==1 || !kinds.has(item.kind) ||
      typeof item.at!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(item.at))
     continue;
   const stamp=item.at.slice(11,19);
   if(item.kind==='step_start')steps++;
   if(item.kind==='text')textEvents++;
   if(['tool','tool_use','tool_result'].includes(item.kind)){
     toolCalls++;
     if(timeline.length<24)timeline.push(stamp+' '+simple(item.tool)+' '+simple(item.toolStatus));
   }
 }
 const model=typeof receipt.model==='string' && /^opencode\/[a-z0-9._-]+$/.test(receipt.model)?receipt.model:'unknown';
 return {version:1,model,status:simple(receipt.status),
   toolEvents:toolCalls,steps,textEvents,seenEvents:events.length,
   timeline};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
   if(process.argv.length!==3)throw new TypeError('Usage: node src/trace-summary.mjs DIR');
   const folder=resolve(process.argv[2]);
   const receipt=JSON.parse(readFileSync(join(folder,'result.json'),'utf8'));
   const lines=readFileSync(join(folder,'events.jsonl'),'utf8').split(/\r?\n/).filter(Boolean);
   if(lines.length>2000)throw new Error('Trace is too long');
   console.log(JSON.stringify(summarizeAgentTrace(lines.map(line=>JSON.parse(line)),receipt)));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
