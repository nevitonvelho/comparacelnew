globalThis.comparacelRenderSearchResults=(container,results)=>{
 if(!container)return;
 container.replaceChildren(...results.map(result=>{
  const row=document.createElement('li');row.className='search-result';
  const title=document.createElement('strong');title.textContent=result.name;row.append(title);
  const stores=document.createElement('div');stores.className='search-result-stores';
  for(const store of result.stores){const badge=document.createElement('span');badge.className='search-store search-store-'+store.status;badge.textContent=store.label+' · '+({found:'✓ Link disponível',missing:'Nenhum link encontrado',searching:'Buscando…',waiting:'Aguardando'}[store.status]||'Aguardando');stores.append(badge);if(store.message&&store.status!=='found'){const detail=document.createElement('small');detail.className='search-result-reason';detail.textContent=store.label+': '+store.message;stores.append(detail);}}
  row.append(stores);return row;
 }));
};
