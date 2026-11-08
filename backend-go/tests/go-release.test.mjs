import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {verifyRelease} from '../scripts/verify-go-release.mjs';

test('candidate config rejects mismatched secrets, source databases and premature writes',async()=>{
 const root=resolve(import.meta.dirname,'../..','data/migration-private');await mkdir(root,{recursive:true,mode:0o700});const directory=await mkdtemp(join(root,'release-validation-'));
 const api=`DATABASE_URL=postgres://comparacel:fixture-only@postgres:5432/candidate_test?sslmode=disable
REDIS_URL=redis://redis:6379/0
FRONTEND_SERVICE_TOKEN=fixture-backend-token-at-least-40-characters
ADMIN_SERVICE_TOKEN=fixture-admin-token-at-least-40-characters
LARAVEL_APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
GOOGLE_CLIENT_ID=fixture
GOOGLE_CLIENT_SECRET=fixture
GOOGLE_REDIRECT_URI=https://api.comparacel.com.br/auth/google/callback
TRUSTED_PROXIES=127.0.0.1
CACHE_INVALIDATION_URL=https://comparacel.com.br/api/internal/catalog-cache
CACHE_INVALIDATION_TOKEN=fixture-cache-token-at-least-40-characters
`;
 const node=`LARAVEL_API_TOKEN=fixture-backend-token-at-least-40-characters
ADMIN_SERVICE_TOKEN=fixture-admin-token-at-least-40-characters
ADMIN_CACHE_URL=https://comparacel.com.br/api/internal/catalog-cache
ADMIN_CACHE_TOKEN=fixture-cache-token-at-least-40-characters
`;
 const release=`GO_DATABASE_NAME=candidate_test
GO_DATABASE_PASSWORD=fixture-only
GO_API_IMAGE=comparacel-go-candidate:20261031
GO_INTEGRATIONS_IMAGE=comparacel-admin-candidate:20261031
GO_API_ENV=${directory}/api.env
GO_INTEGRATIONS_ENV=${directory}/integrations.env
GO_MEDIA_DIR=${directory}/media
GO_WRITES_ENABLED=false
GO_SEARCH_NETWORK=fixture-search
GO_SEARCH_PROXY_SCRIPT=${resolve(import.meta.dirname,'../services/search-loopback.py')}
`;
 const files=[['api.env',api],['integrations.env',node],['release.env',release]];
 const reset=async()=>{for(const [file,text]of files)await writeFile(join(directory,file),text,{mode:0o600});};
 await reset();assert.equal(verifyRelease(join(directory,'release.env')).configurationPassed,true);
 const cases=[
  ['api.env','postgres:5432','source.example:5432','PostgreSQL settings'],
  ['api.env','redis://redis:6379/0','redis://source.example:6379/0','Redis'],
  ['api.env','GOOGLE_CLIENT_SECRET=fixture','GOOGLE_CLIENT_SECRET=','OAuth'],
  ['api.env','TRUSTED_PROXIES=127.0.0.1','TRUSTED_PROXIES=','proxy trust'],
  ['api.env','LARAVEL_APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=','LARAVEL_APP_KEY=bad','encryption key'],
  ['integrations.env','LARAVEL_API_TOKEN=fixture-backend-token-at-least-40-characters','LARAVEL_API_TOKEN=another-private-fixture-token','tokens do not match'],
  ['integrations.env','ADMIN_CACHE_TOKEN=fixture-cache-token-at-least-40-characters','ADMIN_CACHE_TOKEN=another-private-fixture-token','Cache destinations'],
  ['release.env','GO_WRITES_ENABLED=false','GO_WRITES_ENABLED=true','writes must remain disabled'],
 ];
 for(const [file,from,to,label]of cases){await reset();const path=join(directory,file);await writeFile(path,(await readFile(path,'utf8')).replace(from,to),{mode:0o600});assert.throws(()=>verifyRelease(join(directory,'release.env')),error=>{assert.ok(error.message.includes(label),error.message);assert.ok(!error.message.includes('fixture-only'));assert.ok(!error.message.includes('another-private-fixture-token'));return true;});}
});
