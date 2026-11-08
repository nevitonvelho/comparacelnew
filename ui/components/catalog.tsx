"use client";
import { CardsSkeleton, ContentSkeleton, type SkeletonVariant } from "./skeleton";
import { UiIcon } from "./icons";
import Link from "@/ui/link";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import { useState } from "react";
import type { Product } from "@/lib/product-model";
import { hasActiveOffer } from "@/lib/product-offers";
import { useCatalog } from "./catalog-provider";
import { ProductCard } from "./product-card";
import { CatalogStoreFilter } from "./catalog-store-filter";
import { catalogStores, productsForStore } from "@/lib/catalog-stores";
import { HomeProductSections } from "./home-product-sections";
export { ProductCard } from "./product-card";

export function LoadState({ variant }: { variant?: SkeletonVariant }) {
  const { status, retry } = useCatalog();
  if (status === "loading") return variant ? <ContentSkeleton variant={variant} /> : <CardsSkeleton />;
  if (status === "error") return <div className="empty" role="alert"><p>Não foi possível carregar o catálogo.</p><button className="button secondary" onClick={retry}>Tentar novamente</button></div>;
  return null;
}
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function Catalog({ defaultCategory = "todas", defaultBrand = "Todas", defaultSearch = "", defaultStore = "", home = false, initialPage }: { initialPage?: {products: Product[]; total: number; heading: string}; defaultCategory?: string; defaultBrand?: string; defaultSearch?: string; defaultStore?: string; home?: boolean }) {
  const { categoryNames, products: loadedProducts, status, complete, selected, message } = useCatalog();
  const [interacting, setInteracting] = useState(false);
  const catalogProducts = initialPage && !interacting ? initialPage.products : loadedProducts;
  const allProducts = catalogProducts.filter(hasActiveOffer);
  const [store, setStore] = useState(defaultStore);
  const stores = catalogStores(allProducts);
  const products = productsForStore(allProducts, store);
  const Heading = home ? "h2" : "h1";
  const [category, setCategory] = useState(defaultCategory);
  const [brand, setBrand] = useState(defaultBrand);
  const [search, setSearch] = useState(defaultSearch);
  const [sort, setSort] = useState(home ? "featured" : "name");
  const [visible, setVisible] = useState(initialPage ? 24 : home ? 6 : 12);
  const categories = [...new Set(products.map(product => product.category))].sort();
  const categoryProducts = products.filter(product => category === "todas" || product.category === category);
  const brands = [...new Set(categoryProducts.map(product => product.brand))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filtered = categoryProducts.filter(product => (brand === "Todas" || product.brand === brand) && normalize(`${product.name} ${product.brand}`).includes(normalize(search))).sort((a, b) => sort === "price" ? (a.price ?? Infinity) - (b.price ?? Infinity) : a.name.localeCompare(b.name, "pt-BR"));
  const displayProducts = sort === "featured" ? (() => {
    const queues = [...new Set(filtered.map(product => product.category))].map(item => filtered.filter(product => product.category === item));
    const result: Product[] = [];
    while (queues.some(queue => queue.length)) for (const queue of queues) { const product = queue.shift(); if (product) result.push(product); }
    return result;
  })() : filtered;
  function changeStore(value: string) {
    setInteracting(true); setStore(value); setVisible(12);
    const url = new URL(window.location.href);
    if (value) url.searchParams.set("loja", value); else url.searchParams.delete("loja");
    window.history.replaceState(null, "", url);
  }
  return <>{home && <HomeProductSections />}<section id="catalogo" className="catalog" data-page-type={search.trim() ? "search" : undefined}><div className="section-heading"><div><span className="eyebrow">{home ? "PRODUTOS PARA TODAS AS ESCOLHAS" : "EXPLORE E COMPARE"}</span><Heading>{home ? "Escolha com todos os detalhes." : initialPage?.heading ? initialPage.heading : defaultBrand !== "Todas" ? `Produtos ${defaultBrand}` : categoryNames[defaultCategory] ?? "Todos os produtos"}</Heading></div>{home && <Link className="section-link" href="/catalogo">Ver todos os produtos <UiIcon name="right" /></Link>}</div>{!home && !initialPage && status === "ready" && <CatalogStoreFilter stores={stores} selected={store} total={allProducts.length} onChange={changeStore} />}<div className="filters material-filters">
<TextField className="catalog-search" label="Buscar produto" placeholder="Busque por nome ou marca…" value={search} onChange={event => { setInteracting(true); setSearch(event.target.value); setVisible(12); }} />
{!initialPage && defaultCategory !== "celulares" && <TextField select label="Categoria" value={category} onChange={event => { setCategory(event.target.value); setBrand("Todas"); setVisible(12); }}><MenuItem value="todas">Todas as categorias</MenuItem>{categories.map(item => <MenuItem key={item} value={item}>{categoryNames[item] ?? item}</MenuItem>)}</TextField>}
<TextField select label="Marca" value={brand} onChange={event => { setInteracting(true); setBrand(event.target.value); setVisible(12); }}><MenuItem value="Todas">Todas</MenuItem>{brands.map(item => <MenuItem key={item} value={item}>{item}</MenuItem>)}</TextField>
<TextField select label="Ordenar" value={sort} onChange={event => {setInteracting(true); setSort(event.target.value);}}>{home && <MenuItem value="featured">Categorias variadas</MenuItem>}<MenuItem value="name">Nome: A–Z</MenuItem><MenuItem value="price">Menor preço</MenuItem></TextField>
</div><div className="catalog-meta"><span>{status === "ready" ? `${initialPage && !interacting ? initialPage.total : filtered.length} produtos encontrados${store ? ` em ${stores.find(item => item.id === store)?.name ?? "esta loja"}` : ""}` : "Consultando catálogo…"}</span>{selected.length > 0 && <span>{selected.length}/2 selecionados</span>}</div><p className="selection-message" role="status">{message}</p><LoadState />{interacting && !complete && <p role="status">Carregando todos os produtos…</p>}<div className="product-grid">{displayProducts.slice(0, visible).map(product => <ProductCard product={product} key={product.id} compact appearance={home ? "home" : "default"} />)}</div>{status === "ready" && !filtered.length && <p className="empty">Nenhum produto encontrado. Tente outro nome ou filtro.</p>}{(!initialPage || interacting) && filtered.length > visible && <div className="load-more"><button className="button secondary" onClick={() => setVisible(value => value + 12)}>Mostrar mais produtos ({filtered.length - visible})</button></div>}</section></>;
}
