'use strict';
// Test-only preload. It is never copied into the administrative worker image.
// Exact fixture image plus loopback API/cache; every other fetch fails closed.
const originalFetch = globalThis.fetch;
const fixtureImage = 'https://api.comparacel.com.br/api/v1/media/' + 'c'.repeat(64);
globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.href === fixtureImage) {
    const sharp = require('sharp');
    sharp.cache(false);
    sharp.concurrency(1);
    const bytes = await sharp({ create: { width: 768, height: 1024, channels: 3, background: '#125599' } }).png().toBuffer();
    return new Response(bytes, { headers: { 'Content-Type': 'image/png' } });
  }
  if (url.protocol === 'http:' && url.hostname === '127.0.0.1') return originalFetch(input, options);
  throw new Error('External network disabled in migration fixture');
};
