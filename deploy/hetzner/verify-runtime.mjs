// Read-only integration checks. Run with the service EnvironmentFile, never print credentials.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, createDecipheriv } from 'node:crypto';
const require = createRequire('/var/www/comparacel-frontend/current/server.js');
const { cert } = require('firebase-admin/app');
const token = await cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)).getAccessToken();
assert(token.access_token);
console.log('Firebase: credencial válida');
const response = await fetch(new URL('/api/v1/internal/get', process.env.LARAVEL_BACKEND_URL), {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.LARAVEL_API_TOKEN}`, 'content-type': 'application/json', accept: 'application/json' },
  body: JSON.stringify({ paths: ['adminSeoConnections/searchConsole'] }),
  signal: AbortSignal.timeout(30000),
});
assert.equal(response.status, 200, 'Laravel internal authentication');
console.log('Laravel: token interno válido');
const { documents } = await response.json();
const connection = documents[0]?.data;
if (connection?.encryptedTokens && connection.disabled !== true) {
  const credentials = JSON.parse(process.env.SEARCH_CONSOLE_CREDENTIALS_JSON);
  assert.equal(connection.clientId, credentials.web?.client_id, 'Search Console OAuth client changed');
  const [iv, tag, ciphertext] = connection.encryptedTokens.split('.').map(value => Buffer.from(value, 'base64url'));
  const key = createHash('sha256').update(process.env.SEARCH_CONSOLE_TOKEN_SECRET).digest();
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from('comparacel-search-console-v1'));
  decipher.setAuthTag(tag);
  assert(JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString()).refreshToken);
  console.log('Search Console: cliente e chave de proteção preservados');
} else console.log('Search Console: sem conexão OAuth ativa para conferir');
const model = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
const openai = await fetch(`https://api.openai.com/v1/models/${encodeURIComponent(model)}`, {
  headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, signal: AbortSignal.timeout(30000),
});
assert.equal(openai.status, 200, 'OpenAI model access');
console.log('OpenAI: credencial válida, sem gerar conteúdo');
const { chromium } = require('/var/www/comparacel-frontend/shared/browser/node_modules/playwright-core');
const browser = await chromium.launch({ headless: true, channel: 'chromium' });
await browser.close();
console.log('Chromium: inicialização concluída');
