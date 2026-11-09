import { readFileSync } from 'node:fs';

// These cron jobs run for minutes. Reaching the site through its public hostname
// puts Cloudflare in the path, and it drops the origin connection at around 100s:
// the caller reports HTTP 502 and systemd records a failure while the work carries
// on server-side, still holding its lock. The Awin sync failed that way on every
// run. Talk to the origin directly instead.
//
// The port is not hardcoded because activate-astro.py alternates it between 4432
// and 4433 on every release; read whichever one Nginx currently routes to.
export function frontendOrigin() {
  const map = readFileSync('/etc/nginx/conf.d/comparacel-astro-preview.conf', 'utf8');
  const port = map.match(/default (\d+);/)?.[1];
  if (!port) throw new Error('Porta do frontend ausente no mapa do Nginx');
  return `http://127.0.0.1:${port}`;
}
