import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import Segmented from 'antd/es/segmented';
import Ui from './Ui';
import { day, money } from './format';
import { priceHistoryWindow, priceIntelligence, unifiedPriceHistory, type PriceHistoryPoint } from '../../../lib/price-history';

const W = 800, H = 260, L = 112, R = 780, T = 20, B = 214, DAY = 86400000;
const round = (value: number) => Math.round(value * 10) / 10;
export default function PriceHistory({ points, currentPrice, unavailable = false, stores, now, familyGrouped = false }: { points: PriceHistoryPoint[]; currentPrice: number | null; unavailable?: boolean; stores: { id: string; name: string }[]; now: number; familyGrouped?: boolean }) {
  const [days, setDays] = useState(40), [active, setActive] = useState<number | null>(null);
  const series = unifiedPriceHistory(priceHistoryWindow(points, days, now)), stats = priceIntelligence(points, now);
  const prices = series.map(p => p.price), low = Math.min(...prices), high = Math.max(...prices), pad = Math.max(1, (high - low) * .18), min = Math.max(0, low - pad), max = high + pad;
  const start = series.length ? Date.parse(series[0].date) : 0, end = series.length ? Date.parse(series[series.length - 1].date) : 0;
  const dots = series.map(point => ({ point, x: round(L + (Date.parse(point.date) - start) * (R - L) / Math.max(DAY, end - start)), y: round(B - (point.price - min) * (B - T) / Math.max(1, max - min)) }));
  const index = Math.min(active ?? dots.length - 1, dots.length - 1), chosen = dots[index];
  const line = dots.map((d, i) => i ? `H${d.x}V${d.y}` : `M${d.x} ${d.y}`).join('');
  const verdict = stats.average30 == null || currentPrice == null ? null : currentPrice < stats.average30 * .995 ? 'Abaixo da média de 30 dias' : currentPrice > stats.average30 * 1.005 ? 'Acima da média de 30 dias' : 'Na média de 30 dias';
  const store = (id: string) => stores.find(item => item.id === id)?.name || '';
  function key(event: KeyboardEvent) { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); setActive(event.key === 'Home' ? 0 : event.key === 'End' ? dots.length - 1 : Math.max(0, Math.min(dots.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)))); }
  function move(event: PointerEvent<HTMLDivElement>) { const box = event.currentTarget.getBoundingClientRect(), x = (event.clientX - box.left) / box.width * W; setActive(dots.reduce((best, dot, i) => Math.abs(dot.x - x) < Math.abs(dots[best].x - x) ? i : best, 0)); }
  return <Ui><header className="sec-head"><div><h2>Histórico de preços</h2><p>Menor preço registrado por dia. Não inclui frete.</p></div><Segmented aria-label="Período do histórico" value={days} onChange={value => { setDays(Number(value)); setActive(null); }} options={[{ value: 40, label: '40 dias' }, { value: 90, label: '3 meses' }, { value: 180, label: '6 meses' }, { value: 365, label: '1 ano' }]} /></header>
    <div className="history"><div className="chart">{unavailable ? <p role="status">Histórico indisponível no momento.</p> : !dots.length ? <p>Sem registros neste período.</p> : <>
      <p className="chart-now" aria-live="polite"><strong>{money(chosen.point.price)}</strong> em {day(chosen.point.date)}{store(chosen.point.storeId) && `, ${store(chosen.point.storeId)}`}</p>
      <div className="plot" tabIndex={0} role="slider" aria-label="Histórico de preços. Use as setas para explorar os registros" aria-valuemin={0} aria-valuemax={dots.length - 1} aria-valuenow={index} aria-valuetext={`${day(chosen.point.date)}: ${money(chosen.point.price)}`} onKeyDown={key} onPointerMove={move} onPointerDown={move}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">{[0, 1, 2, 3].map(i => { const y = round(T + i * (B - T) / 3); return <g key={i}><line x1={L} y1={y} x2={R} y2={y} className="c-grid" /><text x={L - 10} y={y + 4} textAnchor="end">{'R$ ' + Math.round(max - i * (max - min) / 3).toLocaleString('pt-BR')}</text></g>; })}
          <path d={`${line}V${B}H${L}Z`} className="c-area" /><path d={line} className="c-line" />{<><line x1={chosen.x} y1={T} x2={chosen.x} y2={B} className="c-cursor" /><circle cx={chosen.x} cy={chosen.y} r="6" className="c-dot" /></>}
          <text x={L} y={H - 12}>{day(start, { day: 'numeric', month: 'short' })}</text>{end > start && <text x={R} y={H - 12} textAnchor="end">{day(end, { day: 'numeric', month: 'short' })}</text>}</svg></div></>}</div>
      <dl className="chart-facts"><div><dt>Agora</dt><dd>{currentPrice == null ? '—' : money(currentPrice)}</dd>{verdict && <dd className="verdict">{verdict}</dd>}</div><div><dt>Menor no período</dt><dd>{dots.length ? money(low) : '—'}</dd></div><div><dt>Maior no período</dt><dd>{dots.length ? money(high) : '—'}</dd></div></dl></div>
    <details className="fold"><summary>Como analisamos os preços?</summary><p>A média exige ao menos sete dias com registros, distribuídos por 14 dias. O histórico se limita às capturas disponíveis e não é uma previsão.{familyGrouped && ' Esta ficha reúne versões diferentes da mesma linha.'}</p><dl>{([[30, stats.average30], [90, stats.average90], [180, stats.average180], [365, stats.average365]] as const).map(([period, average]) => <div key={period}><dt>Média em {period} dias</dt><dd>{average == null ? 'Dados insuficientes' : money(average)}</dd></div>)}</dl></details></Ui>;
}
