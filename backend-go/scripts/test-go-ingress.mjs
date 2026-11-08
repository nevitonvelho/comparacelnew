import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {prepareIngress} from './prepare-go-ingress.mjs';

const root=resolve(import.meta.dirname,'../..');
const privateRoot=join(root,'data/migration-private');await mkdir(privateRoot,{recursive:true,mode:0o700});
const directory=await mkdtemp(join(privateRoot,'go-ingress-'));
const execute=(cmd,args,allowed=false)=>{const r=spawnSync(cmd,args,{encoding:'utf8',timeout:60000});if(!allowed&&(r.status!==0||r.error))throw Error(`Ingress fixture operation failed: ${cmd} ${args[0]}`);return r;};
const docker=(args,allowed=false)=>execute('docker',args,allowed);
const nginx=`comparacel-go-ingress-${process.pid}`,upstream=`comparacel-go-upstream-${process.pid}`;const created=[];
await prepareIngress(directory);
execute('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(directory,'key.pem'),'-out',join(directory,'cert.pem'),'-days','1','-subj','/CN=fixture.invalid']);
execute('openssl',['genpkey','-genparam','-algorithm','DH','-pkeyopt','group:ffdhe2048','-out',join(directory,'dh.pem')]);
await writeFile(join(directory,'ssl-options.conf'),'ssl_protocols TLSv1.2 TLSv1.3;\n',{mode:0o600});
for(const file of ['frontend.conf','management.conf','api.conf']){
 let text=await readFile(join(directory,file),'utf8');
 text=text.replaceAll(/\/etc\/letsencrypt\/live\/[^/]+\/fullchain.pem/g,'/fixture/cert.pem').replaceAll(/\/etc\/letsencrypt\/live\/[^/]+\/privkey.pem/g,'/fixture/key.pem').replaceAll('/etc/letsencrypt/options-ssl-nginx.conf','/fixture/ssl-options.conf').replaceAll('/etc/letsencrypt/ssl-dhparams.pem','/fixture/dh.pem').replaceAll(/access_log \/var\/log\/nginx\/[^;]+;/g,'access_log off;').replaceAll(/error_log \/var\/log\/nginx\/[^;]+;/g,'error_log stderr;');
 await writeFile(join(directory,file),text,{mode:0o600});
}
await writeFile(join(directory,'nginx.conf'),'pid /tmp/nginx.pid;\nerror_log stderr;\nevents {}\nhttp { access_log off; include /fixture/frontend.conf; include /fixture/management.conf; include /fixture/api.conf; }\n',{mode:0o600});
try{
 docker(['run','--rm','--network=none','-v',`${directory}:/fixture:ro`,'--entrypoint=nginx','nginx:1.28-alpine','-t','-c','/fixture/nginx.conf']);
 docker(['run','-d','--name',nginx,'--network=none','-v',`${directory}:/fixture:ro`,'--entrypoint=nginx','nginx:1.28-alpine','-c','/fixture/nginx.conf','-g','daemon off;']);created.push(nginx);
 const servers=`const http=require('node:http');for(const [port,kind]of [[28082,'go'],[3000,'next']])http.createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;res.setHeader('content-type','application/json');res.end(JSON.stringify({kind,path:req.url,host:req.headers.host,proto:req.headers['x-forwarded-proto'],method:req.method,body}));}).listen(port,'127.0.0.1');`;
 docker(['run','-d','--name',upstream,`--network=container:${nginx}`,'--entrypoint=node','comparacel-admin-candidate:20261031','-e',servers]);created.push(upstream);
 const cases=[
  ['comparacel.com.br','/painel/google?fixture=1','go'],['comparacel.com.br','/painel/seo/conectar','go'],['comparacel.com.br','/painel/retorno?fixture=1','go'],['comparacel.com.br','/api/auth/google/callback?code=fixture','go'],['comparacel.com.br','/api/admin/seo/oauth/callback?code=fixture','go'],['comparacel.com.br','/produto/fixture','next'],['comparacel.com.br','/painel/produtos',302],
  ['gerencia.comparacel.com.br','/',302],['gerencia.comparacel.com.br','/painel','go'],['gerencia.comparacel.com.br','/painel/produtos','go'],['gerencia.comparacel.com.br','/painel/retorno?fixture=1','go'],['gerencia.comparacel.com.br','/unknown',404],
  ['api.comparacel.com.br','/auth/session','go'],['api.comparacel.com.br','/api/v1/media/'+'a'.repeat(64),'go'],['api.comparacel.com.br','/api/v1/internal/commit','go','POST'],
 ];
 const client=`const https=require('node:https');const cases=${JSON.stringify(cases)};const request=(host,path,method)=>new Promise((resolve,reject)=>{const r=https.request({hostname:'127.0.0.1',port:443,path,method:method||'GET',headers:{Host:host,'content-type':'application/json'},rejectUnauthorized:false},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body}));});r.on('error',reject);if(method)r.write('{"fixture":true}');r.end();});(async()=>{for(const [host,path,expected,method]of cases){const r=await request(host,path,method);if(typeof expected==='number'){if(r.status!==expected)throw Error('status');}else{const data=JSON.parse(r.body);if(r.status!==200||data.kind!==expected||data.path!==path||data.host!==host||data.proto!=='https'||method&&data.body!=='{"fixture":true}')throw Error('route');}}console.log(JSON.stringify({passed:cases.length}));})().catch(()=>process.exit(1));`;
 let passed=false;for(let i=0;i<30;i++){if(docker(['exec',upstream,'node','-e',client],true).status===0){passed=true;break;}await delay(200);}
 assert.ok(passed,'Nginx domains, callbacks, methods and body forwarding');
 const report={nginxSyntaxPassed:true,tlsFixtureOnly:true,httpRoutingCases:cases.length,allPassed:true,phpUpstreams:0,productionModified:false,scope:'candidate ingress routing; fixture upstreams, not production TLS or OAuth approval'};
 if(process.env.TEST_INGRESS_REPORT)await writeFile(process.env.TEST_INGRESS_REPORT,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{for(const name of created.reverse())docker(['rm','-f',name],true);}
