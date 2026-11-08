"use client";
import { StoreIdentity } from "./store-identity";
import { UiIcon } from "./icons";

export function CatalogStoreFilter({ stores, selected, total, onChange }: {
  stores: { id: string; name: string; count: number }[];
  selected: string;
  total: number;
  onChange: (store: string) => void;
}) {
  return <section id="lojas" className="catalog-stores" aria-labelledby="catalog-stores-heading">
    <div className="catalog-stores-heading"><div><span className="eyebrow">SUAS LOJAS, EM UM SÓ LUGAR</span><h2 id="catalog-stores-heading">Escolha onde comprar</h2><p>Selecione uma loja para explorar os produtos e suas ofertas.</p></div>{selected && <button className="section-link" onClick={() => onChange("")}>Limpar filtro <UiIcon name="close" /></button>}</div>
    <div className="catalog-store-grid" role="group" aria-label="Filtrar produtos por loja">
      <button type="button" className={`catalog-store-card catalog-store-all${!selected ? " selected" : ""}`} aria-pressed={!selected} onClick={() => onChange("")}><span className="catalog-all-stores-icon"><UiIcon name="store" /></span><strong>Todas as lojas</strong><small>{total} {total === 1 ? "produto" : "produtos"}</small>{!selected && <span className="catalog-store-check"><UiIcon name="check" /></span>}</button>
      {stores.map(store => <button key={store.id} type="button" className={`catalog-store-card${selected === store.id ? " selected" : ""}`} aria-pressed={selected === store.id} onClick={() => onChange(selected === store.id ? "" : store.id)}><StoreIdentity name={store.name} /><small>{store.count} {store.count === 1 ? "produto" : "produtos"}</small>{selected === store.id && <span className="catalog-store-check"><UiIcon name="check" /></span>}</button>)}
    </div>
  </section>;
}
