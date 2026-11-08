import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { ServerRequest } from './helpers/http.mjs';

const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const originUrl = url(compile(await readFile('lib/request-origin.ts', 'utf8')));
const modelUrl = url(compile(await readFile('lib/admin-model.ts', 'utf8')));
const googleUrl = url('export const googleOAuth=async(...args)=>{globalThis.googleCalls.push(args);return globalThis.googleReply;};');
async function loadRoute(path) {
  return import(url(compile(await readFile(path, 'utf8'))
    .replace('"@/lib/http"', JSON.stringify(import.meta.resolve('./helpers/http.mjs')))
    .replace('"@/lib/laravel-google"', JSON.stringify(googleUrl))
    .replace('"@/lib/request-origin"', JSON.stringify(originUrl))));
}
const start = await loadRoute('server/api/auth/google/route.ts');
const callback = await loadRoute('server/api/auth/google/callback/route.ts');
const request = (path, headers = {}) => new ServerRequest(`https://comparacel.test${path}`, { headers });

test('Google login rejects foreign initiation and requires an official authorization URL with state and PKCE', async () => {
  globalThis.googleCalls = [];
  assert.equal((await start.GET(request('/api/auth/google', { 'sec-fetch-site': 'cross-site' }))).status, 403);
  assert.equal((await start.GET(request('/api/auth/google', { origin: 'https://foreign.test' }))).status, 403);
  assert.equal(globalThis.googleCalls.length, 0);
  for (const target of ['https://evil.test/?state=s&code_challenge=p', 'https://accounts.google.com/?state=s']) {
    globalThis.googleReply = { status: 200, body: { url: target }, cookies: [] };
    assert.equal((await start.GET(request('/api/auth/google'))).status, 503);
  }
  globalThis.googleReply = { status: 200, body: { url: 'https://accounts.google.com/o/oauth2/auth?state=state&code_challenge=proof' }, cookies: ['comparacel_backend_session=encrypted; HttpOnly; SameSite=Lax; Path=/'] };
  const response = await start.GET(request('/api/auth/google'));
  assert.equal(response.status, 307);
  assert.equal(new URL(response.headers.get('location')).origin, 'https://accounts.google.com');
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('cache-control'), /no-store/);
});

test('OAuth callback forwards only expected fields and confirms login without exposing credentials in HTML', async () => {
  globalThis.googleReply = { status: 200, body: { user: { uid: 'private-user' }, access_token: 'must-stay-private' }, cookies: ['comparacel_backend_session=rotated; HttpOnly; Path=/'] };
  const response = await callback.GET(request('/api/auth/google/callback?code=code&state=state&unexpected=ignored', { cookie: 'comparacel_backend_session=seed' }));
  const [path, cookie, parameters] = globalThis.googleCalls.at(-1);
  assert.equal(path, 'callback');
  assert.equal(cookie, 'comparacel_backend_session=seed');
  assert.equal(parameters.toString(), 'code=code&state=state');
  assert.match(response.headers.get('set-cookie'), /rotated/);
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const html = await response.text();
  assert.match(html, /ok:true/);
  assert(!html.includes('must-stay-private'));
  assert(!html.includes('private-user'));
  assert(!html.includes('rotated'));
  globalThis.googleReply = { status: 401, body: { error: '<script>private-error</script>' }, cookies: [] };
  const failure = await (await callback.GET(request('/api/auth/google/callback?state=forged'))).text();
  assert.match(failure, /ok:false/);
  assert(!failure.includes('private-error'));
});

const identityUrl = url(compile(await readFile('lib/laravel-identity.ts', 'utf8'))
  .replace('import "server-only";', '')
  .replace('"./admin-model"', JSON.stringify(modelUrl))
  .replace('"./firebase/admin"', JSON.stringify(url('export const getAdminAuth=()=>({verifyIdToken:async(token,revoked)=>{globalThis.revocationChecked=revoked;if(token!=="valid")throw new Error("Invalid");return {uid:"legacy-app"};}});')))
  .replace('"./laravel-api"', JSON.stringify(url('export class BackendError extends Error{constructor(status,message){super(message);this.status=status;}}export const backendUrl=path=>new URL(path,"https://backend.test");export const backendRequest=async()=>({});')))
  .replace('"./mobile-sessions"', JSON.stringify(url('export const readMobileSession=async()=>{throw new Error("Unexpected mobile session read");};'))));
const { getSessionAccount } = await import(identityUrl);
test('session identity uses the private backend endpoint and rechecks disabled and expired accounts', async () => {
  const previous = { fetch: globalThis.fetch, token: process.env.LARAVEL_API_TOKEN };
  process.env.LARAVEL_API_TOKEN = 'server-only-secret';
  let calls = 0;
  let account = { uid: 'preserved-uid', email: 'owner@example.test', emailVerified: true, disabled: false, providerData: [{ providerId: 'google.com' }], customClaims: { admin: true } };
  globalThis.fetch = async (endpoint, options) => {
    calls++;
    assert.equal(String(endpoint), 'https://backend.test/auth/identity');
    assert.equal(options.headers.Authorization, 'Bearer server-only-secret');
    assert.equal(options.cache, 'no-store');
    return Response.json({ account });
  };
  try {
    assert.equal(await getSessionAccount(request('/api/admin/session')), null);
    assert.equal(calls, 0);
    const signed = request('/api/admin/session', { cookie: 'comparacel_backend_session=encrypted' });
    const identity = await getSessionAccount(signed);
    assert.equal(identity.uid, 'preserved-uid');
    assert.equal(identity.admin, true);
    account.disabled = true;
    await assert.rejects(getSessionAccount(signed), error => error.status === 403);
    account = null;
    assert.equal(await getSessionAccount(signed), null);
    globalThis.fetch = async () => Response.json({}, { status: 403 });
    await assert.rejects(getSessionAccount(signed), error => error.status === 401);
    assert.equal((await getSessionAccount(request('/api/data', { authorization: 'Bearer valid' }))).uid, 'legacy-app');
    assert.equal(globalThis.revocationChecked, true);
    await assert.rejects(getSessionAccount(request('/api/data', { authorization: 'Bearer forged' })), error => error.status === 401);
  } finally {
    globalThis.fetch = previous.fetch;
    if (previous.token === undefined) delete process.env.LARAVEL_API_TOKEN; else process.env.LARAVEL_API_TOKEN = previous.token;
  }
});

test('popup login ignores messages from other windows or origins and shares a single login attempt', async () => {
  const previous = { window: globalThis.window, fetch: globalThis.fetch };
  const client = await import(url(compile(await readFile('lib/session-client.ts', 'utf8'))));
  let listener, opened = 0, closed = false, requests = 0;
  const popup = { closed: false, close: () => { closed = true; } };
  globalThis.window = {
    location: { origin: 'https://comparacel.test' }, open: () => { opened++; return popup; },
    addEventListener: (_type, handler) => { listener = handler; }, removeEventListener: () => {},
    setInterval, clearInterval, setTimeout, clearTimeout,
  };
  globalThis.fetch = async (_path, options) => { requests++; assert.equal(options.credentials, 'same-origin'); return Response.json({ user: { uid: 'preserved-uid' } }); };
  try {
    const pending = client.loginWithGoogle();
    assert.equal(client.loginWithGoogle(), pending);
    assert.equal(opened, 1);
    await listener({ origin: 'https://foreign.test', source: popup, data: { type: 'comparacel-google-login', ok: true } });
    await listener({ origin: 'https://comparacel.test', source: {}, data: { type: 'comparacel-google-login', ok: true } });
    assert.equal(requests, 0);
    await listener({ origin: 'https://comparacel.test', source: popup, data: { type: 'comparacel-google-login', ok: true } });
    assert.equal((await pending).uid, 'preserved-uid');
    assert(closed);
  } finally { globalThis.window = previous.window; globalThis.fetch = previous.fetch; }
});
