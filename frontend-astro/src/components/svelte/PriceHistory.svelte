<script lang="ts">
 import {priceHistoryWindow,priceIntelligence,unifiedPriceHistory,type PriceHistoryPoint} from '../../../../lib/price-history';
 import {money} from '../../../../lib/product-model';
 import Icon from './Icon.svelte';
 export let points:PriceHistoryPoint[]=[];export let currentPrice:number|null=null;export let unavailable=false;export let stores:{id:string;name:string}[]=[];
 let days=40,mode='daily',active=0;const now=Date.now();
 $: filtered=priceHistoryWindow(points,days,now);
 $: visible=mode==='daily'?unifiedPriceHistory(filtered):filtered;
 $: stats=priceIntelligence(points,now);
 $: minimum=filtered.length?Math.min(...filtered.map(p=>p.price)):null;
 $: maximum=filtered.length?Math.max(...filtered.map(p=>p.price)):null;
 $: padding=Math.max(1,((maximum??1)-(minimum??0))*.15);
 $: chartMin=Math.max(0,(minimum??0)-padding);
 $: chartMax=(maximum??1)+padding;
 $: start=visible.length?Date.parse(visible[0].date):0;
 $: end=visible.length?Date.parse(visible[visible.length-1].date):0;
 $: coords=visible.map(point=>({x:76+(Date.parse(point.date)-start)*700/Math.max(86400000,end-start),y:205-(point.price-chartMin)*175/Math.max(1,chartMax-chartMin),point}));
 $: selected=coords[Math.min(active,coords.length-1)];
 $: ticks=Array.from({length:5},(_,index)=>({y:30+index*175/4,value:chartMax-index*(chartMax-chartMin)/4}));
 $: dateTicks=coords.length?Array.from({length:end>start?5:1},(_,index)=>({x:76+index*700/Math.max(1,(end>start?5:1)-1),date:new Date(start+index*Math.max(86400000,end-start)/Math.max(1,(end>start?5:1)-1)).toISOString()})):[];
 $: analysis=stats.average30===null||currentPrice===null?'Ainda sem análise de preço':currentPrice<stats.average30?'O preço está abaixo da média':currentPrice>stats.average30?'O preço está acima da média':'O preço está na média';
 const date=(value:string)=>new Date(value).toLocaleDateString('pt-BR',{timeZone:'UTC'});
 const axisDate=(value:string)=>new Date(value).toLocaleDateString('pt-BR',{timeZone:'UTC',day:'numeric',month:'short'});
 function keyboard(event:KeyboardEvent){if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();active=event.key==='Home'?0:event.key==='End'?coords.length-1:Math.max(0,Math.min(coords.length-1,active+(event.key==='ArrowRight'?1:-1)));}}
 function pointer(event:PointerEvent){const svg=event.currentTarget instanceof Element?event.currentTarget.querySelector('svg'):null;if(!svg||!coords.length)return;const bounds=svg.getBoundingClientRect();const x=(event.clientX-bounds.left)/bounds.width*800;active=coords.reduce((best,point,index)=>Math.abs(point.x-x)<Math.abs(coords[best].x-x)?index:best,0);}
</script>
<div class="market-history-layout">
 <section class="history-card card market-history-main">
  <div class="market-history-heading"><div><h2><Icon name="chart" size={24} />Histórico de preços</h2><p>Veja como o preço mudou antes de escolher sua oferta.</p></div><div class="history-period" role="group" aria-label="Período do histórico">{#each [[40,'40 dias'],[90,'3 meses'],[180,'6 meses'],[365,'1 ano']] as [value,label]}<button class:active={days===value} class="btn btn-sm" aria-pressed={days===value} onclick={()=>{days=Number(value);active=0;}}>{label}</button>{/each}</div></div>
  {#if unavailable}<p class="empty-state" role="status">Histórico indisponível no momento.</p>{:else if !coords.length}<p class="empty-state history-empty">Sem registros neste período</p>{:else}
   <div class="history-plot" tabindex="0" role="slider" aria-valuemin={0} aria-valuemax={Math.max(0,coords.length-1)} aria-valuenow={Math.min(active,Math.max(0,coords.length-1))} aria-valuetext={selected?date(selected.point.date)+': '+money(selected.point.price):'Sem registros'} aria-label="Histórico de preços. Use as setas para explorar os registros" onkeydown={keyboard} onpointermove={pointer}>
    <svg class="history-chart" viewBox="0 0 800 250" role="img" aria-label="Evolução dos preços cadastrados"><title>Histórico de preços</title><defs><linearGradient id="market-price-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#5702e1" stop-opacity=".2" /><stop offset="100%" stop-color="#5702e1" stop-opacity=".015" /></linearGradient></defs>
     {#each ticks as tick}<line x1="76" y1={tick.y} x2="776" y2={tick.y} stroke="#e2e7f1" stroke-dasharray="3 4" /><text class="history-y-label" x="64" y={tick.y+4} text-anchor="end">{money(tick.value)}</text>{/each}
     <polygon fill="url(#market-price-fill)" points={coords[0].x+',205 '+coords.map(point=>point.x+','+point.y).join(' ')+' '+coords[coords.length-1].x+',205'} />
     {#if selected}<line x1={selected.x} y1="22" x2={selected.x} y2="205" stroke="#d8c3fa" stroke-dasharray="4 4" />{/if}
     <polyline fill="none" stroke="#5702e1" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points={coords.map(point=>point.x+','+point.y).join(' ')} />
     {#each coords as point,index}<circle class="history-data-point" cx={point.x} cy={point.y} r={active===index?4.5:3.5} fill="#5702e1"><title>{date(point.point.date)}: {money(point.point.price)} · {stores.find(store=>store.id===point.point.storeId)?.name||point.point.storeId}</title></circle>{/each}
     {#each dateTicks as tick,index}<text class="history-date-label" class:secondary-tick={index%2===1} x={tick.x} y="237" text-anchor={index===0?'start':index===dateTicks.length-1?'end':'middle'}>{axisDate(tick.date)}</text>{/each}
    </svg>
    {#if selected}<div class="history-price-tooltip" style:left={Math.min(81,Math.max(20,selected.x/800*100))+'%'} aria-live="polite"><strong>{money(selected.point.price)}</strong><span>{date(selected.point.date)}</span><span>{stores.find(store=>store.id===selected.point.storeId)?.name||selected.point.storeId}</span></div>{/if}
   </div>{/if}
  <label class="market-history-view">Visualização:<select class="select select-sm" aria-label="Visualização" bind:value={mode}><option value="daily">Menor preço por dia</option><option value="all">Todas as capturas</option></select></label>
  <details class="market-history-explanation"><summary><Icon name="shield" size={19} />Como analisamos os preços?</summary><div class="price-intelligence-grid">{#each [[30,stats.average30],[40,stats.average40],[90,stats.average90],[180,stats.average180],[365,stats.average365]] as [period,average]}<div>Média em {period} dias <strong>{average===null?'Dados insuficientes':money(Number(average))}</strong></div>{/each}</div><p>Histórico limitado aos registros disponíveis. A média exige ao menos sete dias com capturas distribuídos por 14 dias. Os valores não incluem frete e podem variar na loja.</p></details>
 </section>
 <aside class="market-history-sidebar"><section class="card market-price-analysis"><h3><Icon name="chart" size={21} />{analysis}</h3><p>{stats.average30===null?'Precisamos de ao menos 7 dias de registros, distribuídos por 14 dias, para calcular uma média neste período.':'Comparação com a média dos menores preços observados por dia nos últimos 30 dias. O histórico não representa uma previsão de preço.'}</p></section>
 <section class="card market-price-summary"><h3>Resumo de preço</h3><dl><div><dt>Menor preço de agora</dt><dd>{currentPrice===null?'—':money(currentPrice)}</dd></div><div><dt>Menor no período</dt><dd>{minimum===null?'—':money(minimum)}</dd></div><div><dt>Maior no período</dt><dd>{maximum===null?'—':money(maximum)}</dd></div></dl><a class="btn btn-primary" href="#ofertas-produto">Comparar ofertas <Icon name="arrow" size={19} /></a></section></aside>
</div>
