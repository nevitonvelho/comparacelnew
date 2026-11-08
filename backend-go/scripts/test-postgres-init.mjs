import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Two new, network-isolated, tmpfs-only PostgreSQL fixtures. No existing
// container, database, port or persistent volume is touched by this rehearsal.
const docker=(args,allowFailure=false)=>{
 const result=spawnSync('docker',args,{encoding:'utf8',timeout:60000});
 if(!allowFailure&&(result.error||result.status!==0))throw new Error(`Docker fixture operation failed: ${args[0]}`);
 return result;
};
const ready=async name=>{
 const deadline=Date.now()+45000;
 while(Date.now()<deadline){if(docker(['exec',name,'pg_isready','-q','-U','postgres','-d','postgres'],true).status===0)return;await delay(200);}
 throw new Error('PostgreSQL fixture did not become ready');
};
const results=[];
for(const init of [false,true]){
 const name=`comparacel-pg-init-proof-${process.pid}-${init?'init':'plain'}`;
 let created=false;
 try{
  docker(['run','-d','--name',name,...(init?['--init']:[]),'--network=none','--memory=256m','--cpus=1','--tmpfs','/var/lib/postgresql:rw,size=192m','-e','POSTGRES_PASSWORD=init-proof-fixture-only','postgres:18.6']);created=true;
  await ready(name);
  // pg_isready can briefly see the entrypoint's temporary initialization server.
  // Wait for the final server before injecting an orphan with exit status 2.
  const deadline=Date.now()+45000;
  while(Date.now()<deadline){const logs=docker(['logs',name]).stdout+docker(['logs',name]).stderr;if(logs.includes('PostgreSQL init process complete; ready for start up.'))break;await delay(200);}
  await delay(500);await ready(name);
  const before=docker(['logs',name]);const beforeLogs=before.stdout+before.stderr;
  const pidOne=docker(['exec',name,'cat','/proc/1/comm']).stdout.trim();
  docker(['exec',name,'sh','-c','(sleep 0.2; exit 2) >/dev/null 2>&1 & exit 0']);
  await delay(1500);
  const after=docker(['logs',name]);const logs=(after.stdout+after.stderr).replace(beforeLogs,'');
  const recovery=logs.includes('all server processes terminated; reinitializing');
  const untrackedExitTwo=/untracked child process .*exited with exit code 2/.test(logs);
  assert.equal(recovery,!init,`Unexpected crash recovery with init=${init}`);
  assert.equal(untrackedExitTwo,!init,`Unexpected orphan adoption with init=${init}`);
  await ready(name);
  results.push({init,pidOne,untrackedExitTwo,crashRecovery:recovery,readyAfterward:true});
 }finally{if(created)docker(['rm','-f',name],true);}
}
const report={image:'postgres:18.6',offlineTmpfsFixtures:true,results,initPreventsOrphanTriggeredRecovery:true,productionModified:false,existingContainersModified:false};
if(process.env.TEST_POSTGRES_INIT_REPORT)await writeFile(process.env.TEST_POSTGRES_INIT_REPORT,JSON.stringify(report,null,2)+'\n');
process.stdout.write(JSON.stringify(report,null,2)+'\n');
