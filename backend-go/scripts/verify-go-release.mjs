import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

// Render privately in memory: Compose's JSON contains credentials and must
// never be printed or attached to a public report, even on a validation error.
export function verifyRelease(file,sourceFingerprints){
 const compose=fileURLToPath(new URL('../deploy/compose.go-only.yaml',import.meta.url));
 let config;try{config=JSON.parse(execFileSync('docker',['compose','--env-file',resolve(file),'-f',compose,'--profile','workers','config','--format','json'],{encoding:'utf8',maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']}));}catch{throw Error('Could not render private candidate configuration');}
 const check=(condition,label)=>{if(!condition)throw Error(label);};
 const services=config.services??{};const api=services.api??{},node=services.integrations??{},pg=services.postgres??{};
 check(Object.keys(services).sort().join(',')==='api,cache-worker,integrations,postgres,redis,search-bridge','Unexpected or missing runtime service');
 const a=api.environment??{},n=node.environment??{},p=pg.environment??{};
 check(a.WRITES_ENABLED==='false','Candidate writes must remain disabled before cutover');
 check(a.ADMIN_SERVICE_URL==='http://127.0.0.1:3011'&&n.LARAVEL_BACKEND_URL==='http://127.0.0.1:8080','Private integrations must target Go loopback');
 check(node.network_mode==='service:api','Integrations need the shared API network namespace');
 check(typeof a.FRONTEND_SERVICE_TOKEN==='string'&&a.FRONTEND_SERVICE_TOKEN.length>=32&&a.FRONTEND_SERVICE_TOKEN===n.LARAVEL_API_TOKEN,'Backend service tokens do not match');
 check(typeof a.ADMIN_SERVICE_TOKEN==='string'&&a.ADMIN_SERVICE_TOKEN.length>=40&&a.ADMIN_SERVICE_TOKEN===n.ADMIN_SERVICE_TOKEN,'Administrative service tokens do not match');
 check(a.SESSION_COOKIE===n.LARAVEL_SESSION_COOKIE,'Session cookie names do not match');
 let database;try{database=new URL(a.DATABASE_URL);}catch{throw Error('Invalid candidate database URL');}
 check(database.hostname==='postgres'&&database.port==='5432'&&decodeURIComponent(database.pathname.slice(1))===p.POSTGRES_DB&&decodeURIComponent(database.username)===p.POSTGRES_USER&&decodeURIComponent(database.password)===p.POSTGRES_PASSWORD,'API and candidate PostgreSQL settings do not match');
 check(a.REDIS_URL==='redis://redis:6379/0','Candidate Redis must be isolated from the source');
 const key=a.LARAVEL_APP_KEY??'';let bytes;try{bytes=key.startsWith('base64:')?Buffer.from(key.slice(7),'base64'):Buffer.from(key);}catch{throw Error('Invalid session encryption key');}
 check(bytes.length===32,'Session encryption key must contain 32 bytes');
 check(Boolean(a.GOOGLE_CLIENT_ID&&a.GOOGLE_CLIENT_SECRET&&a.GOOGLE_REDIRECT_URI),'Google OAuth settings are missing');
 check(Boolean(a.TRUSTED_PROXIES),'Explicit ingress proxy trust is missing');
 check(a.CACHE_INVALIDATION_URL===n.ADMIN_CACHE_URL&&a.CACHE_INVALIDATION_TOKEN===n.ADMIN_CACHE_TOKEN&&typeof n.ADMIN_CACHE_TOKEN==='string'&&n.ADMIN_CACHE_TOKEN.length>=40,'Cache destinations or tokens do not match');
 check((api.ports??[]).length===1&&api.ports[0].host_ip==='127.0.0.1','API port must remain on host loopback');
 for(const [name,service]of Object.entries(services))if(name!=='api')check((service.ports??[]).length===0,'A private service publishes ports');
 check((node.volumes??[]).some(volume=>volume.type==='volume'&&volume.target==='/state'),'Integration invalidation state must be persistent');
 if(sourceFingerprints){
  const expected=JSON.parse(readFileSync(sourceFingerprints,'utf8'));
  for(const [service,hashes]of Object.entries(expected)){
   check(service==='api'||service==='integrations','Unexpected fingerprint service');
   for(const [key,hash]of Object.entries(hashes)){
    const value=services[service].environment?.[key];check(typeof value==='string'&&createHash('sha256').update(value).digest('hex')===hash,'Prepared environment fingerprint mismatch');
   }
  }
 }
 return {configurationPassed:true,phpServices:0,mysqlServices:0,matchingInternalTokens:true,matchingSessionCookie:true,sessionKeyShapeValid:true,sessionKeySourceMatchCertified:Boolean(sourceFingerprints),explicitProxyTrust:true,privateDatabaseAndRedis:true,apiOnHostLoopback:true,persistentIntegrationState:true,writesEnabled:false,productionModified:false,externalOAuthCertified:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{if(!process.argv[2])throw Error('Usage: verify-go-release.mjs PRIVATE_RELEASE_ENV [REPORT] [SOURCE_FINGERPRINTS]');const result=verifyRelease(process.argv[2],process.argv[4]);if(process.argv[3])await writeFile(process.argv[3],JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));}catch(error){console.error(error.message);process.exitCode=1;}
}
