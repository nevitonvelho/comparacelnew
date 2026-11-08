"use client";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Button from "@mui/material/Button";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import { priceIntelligence, priceHistoryWindow, unifiedPriceHistory, type PriceHistoryPoint } from "@/lib/price-history";
import { money } from "@/lib/product-model";
import { UiIcon } from "./icons";

const date = (value: string) => new Date(value).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
const shortDate = (time: number) => new Date(time).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "short" });
export function PriceHistoryChart({ points, stores, unavailable = false, currentPrice = null }: { points: PriceHistoryPoint[]; stores: { id: string; name: string }[]; unavailable?: boolean; currentPrice?: number | null }) {
  const [period, setPeriod] = useState(40);
  const [mode, setMode] = useState("daily");
  const [focus, setFocus] = useState<number | null>(null);
  const [width, setWidth] = useState(720);
  const [now] = useState(() => Date.now());
  const plot = useRef<HTMLDivElement>(null);
  const gradient = useId().replaceAll(":", "");
  const intelligence = priceIntelligence(points, now);
  const windowPoints = priceHistoryWindow(points, period, now);
  const values = mode === "daily" ? unifiedPriceHistory(windowPoints) : windowPoints;
  const prices = values.map(point => point.price);
  const low = prices.length ? Math.min(...prices) : null;
  const high = prices.length ? Math.max(...prices) : null;
  const average = period === 40 ? intelligence.average40 : period === 90 ? intelligence.average90 : period === 180 ? intelligence.average180 : period === 365 ? intelligence.average365 : null;
  const validCurrentPrice = currentPrice !== null && Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : null;
  const difference = average !== null && validCurrentPrice !== null ? (validCurrentPrice / average - 1) * 100 : null;
  const start = values.length ? Date.parse(values[0].date) : now;
  const end = values.length ? Date.parse(values.at(-1)!.date) : now;
  const padding = Math.max(((high ?? 0) - (low ?? 0)) * .18, (high ?? 0) * .03, 1);
  const bottom = 220, left = width < 400 ? 65 : 80, right = width - 18;
  const position = (point: PriceHistoryPoint) => ({ x: start === end ? (left + right) / 2 : left + (Date.parse(point.date) - start) / (end - start) * (right - left), y: bottom - (point.price - ((low ?? 0) - padding)) / ((high ?? 0) - (low ?? 0) + padding * 2) * 190 });
  const chosenIndex = values.length ? Math.min(focus ?? values.length - 1, values.length - 1) : -1;
  const chosen = values[chosenIndex];
  const selected = chosen ? position(chosen) : null;
  const line = values.map(point => { const pointPosition = position(point); return `${pointPosition.x},${pointPosition.y}`; }).join(" ");
  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    const observer = new ResizeObserver(entries => setWidth(Math.max(240, Math.round(entries[0].contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  function changePeriod(value: number | null) { if (value !== null) { setPeriod(value); setFocus(null); } }
  return <section className="price-history-card market-history" aria-label="Histórico de preços">
    <div className="history-heading"><div><h2>Histórico de preços</h2><p>Veja como o preço mudou antes de escolher sua oferta.</p></div></div>
    <div className="history-layout"><div className="history-chart-panel">
      <div className="history-chart-legend"><span><i />{mode === "daily" ? "Menor preço registrado em cada dia" : "Preços registrados nas lojas"}</span><small>{values.length} {values.length === 1 ? "registro" : "registros"}</small></div>
      <div className="history-plot-container" ref={plot}>
        {!values.length ? <div className="history-empty"><UiIcon name="chart" /><strong>{unavailable ? "Histórico indisponível no momento" : "Sem registros neste período"}</strong><p>{unavailable ? "Tente novamente mais tarde." : "Os preços aparecem aqui conforme forem registrados. Você também pode escolher outro período."}</p></div> : <>
          <div className="history-price-tooltip" aria-live="polite" style={{"--tooltip-left":`${Math.max(0,Math.min(width-130,(selected?.x ?? 0)-65))}px`,top:Math.max(0,(selected?.y ?? 0)-70)} as CSSProperties}><span>{date(chosen.date)}<small>{stores.find(store=>store.id===chosen.storeId)?.name ?? "Loja cadastrada"}</small></span><strong>{money(chosen.price)}</strong></div>
          <svg className="history-plot" viewBox={`0 0 ${width} 270`} role="group" tabIndex={0} aria-label="Histórico de preços. Use as setas esquerda e direita para consultar os registros." onKeyDown={event=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(event.key)){event.preventDefault();setFocus(event.key==="Home"?0:event.key==="End"?values.length-1:Math.max(0,Math.min(values.length-1,chosenIndex+(event.key==="ArrowLeft"?-1:1))));}}} onPointerMove={event=>{const bounds=event.currentTarget.getBoundingClientRect();const target=(event.clientX-bounds.left)/bounds.width*width;let nearest=0;for(let i=1;i<values.length;i++)if(Math.abs(position(values[i]).x-target)<Math.abs(position(values[nearest]).x-target))nearest=i;setFocus(nearest);}}>
            <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#473bf0" stopOpacity=".16"/><stop offset="100%" stopColor="#473bf0" stopOpacity="0"/></linearGradient></defs>
            {[0,.25,.5,.75,1].map(fraction=>{const value=(low ?? 0)-padding+fraction*((high ?? 0)-(low ?? 0)+padding*2);const y=bottom-fraction*190;return <g key={fraction}><line x1={left} x2={right} y1={y} y2={y} stroke="#e7edf5" strokeDasharray="4 4"/><text x={left-10} y={y+4} textAnchor="end" fontSize="10" fill="#718096">{money(Math.max(0,value)).replace(/,\d{2}$/,"")}</text></g>;})}
            {values.length>1 && <polygon points={`${position(values[0]).x},${bottom} ${line} ${position(values.at(-1)!).x},${bottom}`} fill={`url(#${gradient})`} />}
            <polyline points={line} fill="none" stroke="#473bf0" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {values.map((point,index)=>{const pos=position(point);return <circle className="history-data-point" key={`${point.date}-${point.storeId}-${index}`} cx={pos.x} cy={pos.y} r={values.length<12?3:1.5} fill="#473bf0"><title>{`${date(point.date)}: ${money(point.price)}`}</title></circle>;})}
            {selected && <g><line x1={selected.x} x2={selected.x} y1="20" y2={bottom} stroke="#8db6fb" strokeDasharray="4 4"/><circle cx={selected.x} cy={selected.y} r="5" fill="#473bf0" stroke="#fff" strokeWidth="2" /></g>}
            <text x={left} y="253" fontSize="11" fill="#718096">{shortDate(start)}</text>{start!==end && <><text x={(left+right)/2} y="253" textAnchor="middle" fontSize="11" fill="#718096">{shortDate((start+end)/2)}</text><text x={right} y="253" textAnchor="end" fontSize="11" fill="#718096">{shortDate(end)}</text></>}
          </svg>
        </>}
      </div>      <div className="history-filters"><ToggleButtonGroup exclusive value={period} onChange={(_, value: number | null) => changePeriod(value)} size="small" aria-label="Período do histórico">{[[40,"40 dias"],[90,"3 meses"],[180,"6 meses"],[365,"1 ano"]].map(([value,label]) => <ToggleButton key={value} value={value}>{label}</ToggleButton>)}</ToggleButtonGroup><TextField select label="Visualização" value={mode} onChange={event=>{setMode(event.target.value);setFocus(null);}}><MenuItem value="captures">Todas as capturas</MenuItem><MenuItem value="daily">Menor preço por dia</MenuItem></TextField></div>
<p className="history-observation-note"><UiIcon name="eye" /> Consulte os pontos com o mouse, toque ou as setas do teclado.</p>
    </div><aside className="history-price-summary" aria-label="Resumo do histórico">
      <div className="history-verdict-card"><h3><UiIcon name="chart" />{difference===null?"Ainda sem análise de preço":difference<=-10?"O preço está abaixo da média":difference>=10?"O preço está acima da média":"O preço está perto da média"}</h3><p>{difference===null?"Precisamos de ao menos 7 dias de registros, distribuídos por 14 dias, para calcular uma média neste período.":`Nos últimos ${period} dias, a média diária registrada foi de ${money(average!)}. O preço atual está ${Math.abs(difference).toLocaleString("pt-BR",{maximumFractionDigits:1})}% ${difference<=0?"abaixo":"acima"} dessa média.`}</p>{difference!==null && <div className="history-price-meter" aria-hidden="true"><span style={{left:`${Math.max(4,Math.min(96,50+difference*2))}%`}} /></div>}</div>
      <div className="history-summary-offer"><span className="history-summary-eyebrow">MENOR PREÇO DE AGORA</span><strong className="history-current-price">{validCurrentPrice===null?"Sem oferta disponível":money(validCurrentPrice)}</strong><small>Oferta cadastrada, sem frete</small>
      <dl className="history-range-stats"><div><dt>Menor no período</dt><dd>{low===null?"Sem registros":money(low)}</dd></div><div><dt>Maior no período</dt><dd>{high===null?"Sem registros":money(high)}</dd></div></dl>
      <Button variant="contained" color="primary" href="#ofertas-produto" endIcon={<UiIcon name="right" />}>Comparar ofertas</Button></div>
    </aside></div>
    <Accordion disableGutters elevation={0} className="history-methodology"><AccordionSummary expandIcon={<UiIcon name="down" />}>Como analisamos os preços?</AccordionSummary><AccordionDetails>
      <p>A linha reúne as capturas reais das lojas no período escolhido. Na visualização diária, usamos o menor preço registrado em cada dia. As linhas apenas conectam registros; dias sem consulta não recebem preços estimados. As médias dão o mesmo peso a cada dia observado e exigem ao menos 7 dias registrados distribuídos por 14 dias.</p>
      <div className="price-intelligence"><h3>Inteligência de preços · Comparacel Radar</h3><div className="price-intelligence-grid">{([["Menor preço histórico",intelligence.minimum],["Maior preço histórico",intelligence.maximum],["Menor captura nos últimos 7 dias",intelligence.recentMinimum],["Média em 30 dias",intelligence.average30],["Média em 90 dias",intelligence.average90],["Média em 180 dias",intelligence.average180]] as const).map(([label,value])=><div key={label}><small>{label}</small><strong>{value===null?"Sem dados suficientes":money(value)}</strong></div>)}</div></div>
    </AccordionDetails></Accordion>
    <p className="price-history-note">Histórico limitado aos registros disponíveis. Confirme o preço final, o frete e as condições de pagamento no site da loja.</p>
  </section>;
}
