'use strict';
const { writeFileSync } = require('node:fs');
const original = globalThis.fetch;
const stats = { allowed: 0, blocked: 0 };
globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') { stats.blocked++; throw new Error('External network disabled in staging frontend audit'); }
  stats.allowed++;
  return original(input, options);
};
process.on('exit', () => {
  if (process.env.STAGING_NETWORK_REPORT) writeFileSync(process.env.STAGING_NETWORK_REPORT, JSON.stringify(stats), { mode: 0o600 });
});
