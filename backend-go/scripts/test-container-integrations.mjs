import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Read-only transport rehearsal against the existing local development DB.
// Only newly created containers are removed. No ports, migrations or writes.
const docker=(args,allowFailure=false)=>{const p=spawnSync('docker',args,{encoding:'utf8',timeout:60000});if(!allowFailure&&(p.status!==0||p.error))throw Error(`Container rehearsal failed: ${args[0]}`);return p;};
const api=`comparacel-go-net-proof-${process.pid}`,node=`comparacel-node-net-proof-${process.pid}`;
const token='container-rehearsal-private-fixture-token-12345';
const created=[];
try{
 docker(['inspect','comparacel-go-dev-postgres-1']);
 docker(['run','-d','--name',api,'--network=comparacel-go-dev_default','--read-only','--tmpfs','/tmp','-e','DATABASE_URL=postgres://comparacel:local-development-only@comparacel-go-dev-postgres-1:5432/comparacel_go_test?sslmode=disable','-e','REDIS_URL=redis://comparacel-go-dev-redis-1:6379/1','-e',`FRONTEND_SERVICE_TOKEN=${token}`,'-e','WRITES_ENABLED=false','-e','ADMIN_MVC_ENABLED=true','-e','ADMIN_SERVICE_URL=http://127.0.0.1:3011','-e',`ADMIN_SERVICE_TOKEN=${token}`,'comparacel-go-candidate:20261031']);created.push(api);
 docker(['run','-d','--name',node,`--network=container:${api}`,'--read-only','--tmpfs','/tmp','--tmpfs','/state:uid=1000,gid=1000,mode=0700','-e',`ADMIN_SERVICE_TOKEN=${token}`,'-e','LARAVEL_BACKEND_URL=http://127.0.0.1:8080','-e',`LARAVEL_API_TOKEN=${token}`,'-e','ADMIN_CACHE_URL=http://127.0.0.1:1/no-external-cache','comparacel-admin-candidate:20261031']);created.push(node);
 const probe=`const r=await fetch('http://127.0.0.1:8080/healthz');if(r.status!==200)process.exit(1);const s=await fetch('http://127.0.0.1:3011/health',{headers:{'X-Admin-Service':'Bearer ${token}'}});if(s.status!==200)process.exit(2);const denied=await fetch('http://127.0.0.1:3011/health');if(denied.status!==401)process.exit(3);`;
 const deadline=Date.now()+30000;let ready=false;
 while(Date.now()<deadline){if(docker(['exec',node,'node','--input-type=module','-e',probe],true).status===0){ready=true;break;}await delay(300);}
 assert.ok(ready,'Go/Node shared-loopback health and authentication');
 const fromGo=`import urllib.request
r=urllib.request.Request('http://127.0.0.1:3011/health',headers={'X-Admin-Service':'Bearer ${token}'})
assert urllib.request.urlopen(r,timeout=3).status==200`;
 docker(['exec',api,'python3','-c',fromGo]);
 const peer=`await fetch('http://${api}:8080/healthz');try{await fetch('http://${api}:3011/health',{signal:AbortSignal.timeout(2000)});process.exit(2);}catch{}`;
 docker(['run','--rm','--network=comparacel-go-dev_default','--entrypoint=node','comparacel-admin-candidate:20261031','--input-type=module','-e',peer]);
 const state=JSON.parse(docker(['inspect',api]).stdout)[0];assert.deepEqual(state.HostConfig.PortBindings,{});
 const report={sharedNamespacePassed:true,nodeToGoLoopback:true,goToNodeLoopback:true,unauthenticatedNodeHealthRejected:true,peerCannotReachPrivateNodePort:true,publishedPorts:0,databaseWrites:false,productionModified:false,scope:'container transport/authentication, not provider or production certification'};
 if(process.env.TEST_CONTAINER_REPORT)await writeFile(process.env.TEST_CONTAINER_REPORT,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{for(const name of created.reverse())docker(['rm','-f',name],true);}
