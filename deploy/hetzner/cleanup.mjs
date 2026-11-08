if (!process.env.CRON_SECRET) throw new Error("CRON_SECRET ausente");
const response = await fetch("https://comparacel.com.br/api/cron/cleanup-unavailable-offers", {
  headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  signal: AbortSignal.timeout(120000),
});
if (!response.ok) throw new Error(`Falha na limpeza: HTTP ${response.status}`);
console.log(await response.text());
