import { frontendOrigin } from './frontend-origin.mjs';

if (!process.env.CRON_SECRET) throw new Error('CRON_SECRET ausente');
const response = await fetch(`${frontendOrigin()}/api/cron/awin`, {
  method: 'POST', headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(340000),
});
if (!response.ok) throw new Error(`Atualização Awin falhou: HTTP ${response.status}`);
const result = await response.json();
console.log(JSON.stringify(result));
if (result.failed > 0) process.exitCode = 1;
