import {mkdtemp,cp,mkdir,symlink,writeFile,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
const root=resolve('.'),backend=resolve(process.argv[2]||'../../backcomparacel');
const archive=process.env.MIGRATION_TEST_ARCHIVE?resolve(process.env.MIGRATION_TEST_ARCHIVE):null;
const nativeArchive=process.env.MIGRATION_NATIVE_ARCHIVE==='true';
const importClock='2026-10-31T12:34:56Z';
if(nativeArchive&&!archive)throw new Error('Native archive comparison requires an explicit private archive');
const temporary=await mkdtemp(join(tmpdir(),'comparacel-go-reference-'));
const schema='contract_'+Date.now();
const token='contract-fixture-token-with-at-least-32-bytes';
const databaseURL='postgres://comparacel:local-development-only@127.0.0.1:15432/comparacel_go_test?sslmode=disable&search_path='+schema+',public';
const env={...process.env,APP_BASE_PATH:temporary,APP_ENV:'testing',APP_DEBUG:'false',APP_URL:'https://api.comparacel.com.br',APP_KEY:'base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
 DB_CONNECTION:'mysql',DB_HOST:'127.0.0.1',DB_PORT:'13306',DB_DATABASE:'comparacel_local_test',DB_USERNAME:'root',DB_PASSWORD:'contract-fixture-only',DB_URL:'',
 ADMIN_MVC_ENABLED:'true',ADMIN_MANAGEMENT_URL:'https://gerencia.comparacel.com.br',CACHE_STORE:'array',SESSION_DRIVER:'database',SESSION_COOKIE:'comparacel_backend_session',SESSION_ENCRYPT:process.env.CONTRACT_ENCRYPTED_SESSIONS==='true'?'true':'false',SESSION_SECURE_COOKIE:'true',LOG_CHANNEL:'stderr',LARAVEL_FRONTEND_TOKEN:token,FRONTEND_SERVICE_TOKEN:token,FIREBASE_PROJECT_ID:'test',OPENSEARCH_ENABLED:'false',OPENSEARCH_URL:'',
 LARAVEL_REFERENCE_DIR:temporary,ROLLBACK_LARAVEL_REFERENCE_DIR:temporary,CONTRACT_DATABASE_URL:databaseURL,CONTRACT_REDIS_URL:'redis://127.0.0.1:16379/14',MATCHER_SCRIPT:join(temporary,'services/product-matching/compare_images.py')};
function run(command,args,extra={}){const result=spawnSync(command,args,{cwd:root,env,stdio:'inherit',...extra});if(result.error)throw result.error;if(result.status!==0)throw new Error(command+' failed ('+result.status+')');return result;}
function sql(statement){run('docker',['exec','comparacel-go-dev-postgres-1','psql','-v','ON_ERROR_STOP=1','-U','comparacel','-d','comparacel_go_test','-c',statement]);}
try{
 for(const name of ['bootstrap','config','routes','database/migrations'])await cp(join(backend,name),join(temporary,name),{recursive:true,filter:path=>!path.startsWith(join(backend,'bootstrap/cache'))});
 await cp(join(backend,'artisan'),join(temporary,'artisan'));await cp(join(backend,'composer.json'),join(temporary,'composer.json'));
 await cp(join(backend,'app/Console/Commands'),join(temporary,'app/Console/Commands'),{recursive:true});
 await cp(join(root,'../services/product-matching'),join(temporary,'services/product-matching'),{recursive:true,filter:path=>!path.includes('__pycache__')});
 await cp(join(root,'../deploy/laravel-admin/routes/api.php'),join(temporary,'routes/api.php'));
 await symlink(join(backend,'vendor'),join(temporary,'vendor'),'dir');
 for(const name of ['bootstrap/cache','storage/framework/cache/data','storage/framework/sessions','storage/framework/views','storage/logs','storage/app/private'])await mkdir(join(temporary,name),{recursive:true});
 // Service token key is set explicitly in isolated config, not inferred from a production env.
 await writeFile(join(temporary,'config/services.php'),`<?php return ['frontend'=>['token'=>'${token}']];\n`);
 run('php',[join(temporary,'artisan'),'migrate:fresh','--force','--no-interaction']);
 if(nativeArchive){run('php',['tests/firebase-archive-reference.php'],{input:JSON.stringify({directory:archive,now:importClock}),stdio:['pipe','inherit','inherit']});}
 else if(archive){run('php',[join(temporary,'artisan'),'firebase:import',archive,'--write','--database=comparacel_local_test','--no-interaction']);}
 else {const seeded=run('php',['tests/reference.php','seed'],{stdio:['ignore','pipe','inherit']});if(JSON.parse(seeded.stdout.toString()).seeded!==true)throw new Error('Reference fixture did not complete');}
 run('docker',['exec','comparacel-go-dev-mysql-contract-1','mysql','-uroot','-pcontract-fixture-only','-e',"CREATE USER IF NOT EXISTS 'snapshot_reader'@'%' IDENTIFIED BY 'read-only-fixture'; GRANT SELECT ON comparacel_local_test.* TO 'snapshot_reader'@'%';"]);
 sql('CREATE SCHEMA '+schema);
 run('go',['run','-tags=nomsgpack','./cmd/migrate','--apply','--database=comparacel_go_test'],{env:{...env,DATABASE_URL:databaseURL}});
 if(nativeArchive){
  env.CONTRACT_MEDIA_ROOT=join(temporary,'go-media');await mkdir(env.CONTRACT_MEDIA_ROOT,{mode:0o700});
  const nativeArgs=['run','-tags=nomsgpack','./cmd/firebase-archive','--mode=import','--directory='+archive,'--media-root='+env.CONTRACT_MEDIA_ROOT,'--database=comparacel_go_test','--import-time='+importClock,'--apply'];
  run('go',nativeArgs,{env:{...env,DATABASE_URL:databaseURL,WRITES_ENABLED:'true'}});
  run('go',nativeArgs,{env:{...env,DATABASE_URL:databaseURL,WRITES_ENABLED:'true'}});
  run('go',['run','-tags=nomsgpack','./cmd/firebase-archive','--mode=verify-database','--directory='+archive,'--media-root='+env.CONTRACT_MEDIA_ROOT,'--database=comparacel_go_test'],{env:{...env,DATABASE_URL:databaseURL}});
 }else{
 const directory=join(temporary,'snapshot');
 run('go',['run','-tags=nomsgpack','./cmd/snapshot','--mode=export','--directory='+directory],{env:{...env,MYSQL_SOURCE_DSN:'snapshot_reader:read-only-fixture@tcp(127.0.0.1:13306)/comparacel_local_test?charset=utf8mb4'}});
 const importArgs=['run','-tags=nomsgpack','./cmd/snapshot','--mode=import','--directory='+directory,'--source-timezone=UTC','--apply','--database=comparacel_go_test'];
 run('go',importArgs,{env:{...env,DATABASE_URL:databaseURL}});
 run('go',importArgs,{env:{...env,DATABASE_URL:databaseURL}}); // Same snapshot replay must not overwrite.
 }
 if(archive&&!nativeArchive){
  env.CONTRACT_MEDIA_ROOT=join(temporary,'go-media');await mkdir(env.CONTRACT_MEDIA_ROOT,{mode:0o700});
  const mediaArgs=['run','-tags=nomsgpack','./cmd/media-sync','--mode=copy','--source-root='+join(temporary,'storage/app/private'),'--target-root='+env.CONTRACT_MEDIA_ROOT,'--database=comparacel_go_test'];
  run('go',mediaArgs,{env:{...env,DATABASE_URL:databaseURL}});
  run('go',[...mediaArgs,'--apply'],{env:{...env,DATABASE_URL:databaseURL}});
  run('go',['run','-tags=nomsgpack','./cmd/media-sync','--mode=verify','--target-root='+env.CONTRACT_MEDIA_ROOT,'--database=comparacel_go_test'],{env:{...env,DATABASE_URL:databaseURL}});
 }
 run('go',['test','-race','-tags=nomsgpack,'+(archive?'archive':'contract'),'-v','./tests']);
}finally{
 sql('DROP SCHEMA IF EXISTS '+schema+' CASCADE');
 await rm(temporary,{recursive:true,force:true});
}
