"use client";
import { publicProductSlug } from "@/lib/product-model";

import Link from "@/ui/link";
import { purchaseOffers } from "@/lib/product-offers";
import { AffiliateLink } from "./affiliate-link";
import { PriceUpdated } from "./price-updated";
import { UiIcon } from "./icons";
import { useCatalog } from "./catalog-provider";
import { LibraryButton } from "./user-actions";
import { ReactionCounters } from "./reactions";
import { ProductScore } from "./product-score";
import { ProductImage } from "./product-image";
import { money, type Product } from "@/lib/product-model";

export function ProductCard({ product, compact = false, showReactions = !compact, appearance = "default" }: { product: Product; compact?: boolean; showReactions?: boolean; appearance?: "default" | "home" }) {
  const simplified = appearance === "home";
  const { categoryNames, selected, toggle } = useCatalog();
  const offers = purchaseOffers(product);
  const offer = offers[0];
  if (!offer) return null;
  const storeCount = new Set(offers.map(item => item.storeId || item.store.trim().toLocaleLowerCase("pt-BR"))).size;
  const productPath = `/produto/${publicProductSlug(product.id)}`;
  const chosen = selected.includes(product.id);
  const highlights = product.highlights.filter(item => item.kind === "pro").slice(0, 2);
  return <article className={`product-card${compact ? " compact" : ""}${simplified ? " home-product-card" : ""}`}>
    <div className="product-art-wrapper">
      <div className="card-social-bar"><LibraryButton kind="likedProducts" productIds={[product.id]} compact /></div>
      <Link prefetch={false} className="product-art" href={productPath} aria-label={`Ver ${product.name}`} tabIndex={-1}>
        <ProductImage name={product.name} url={product.imageUrl} sizes="(max-width: 359px) 90vw, (max-width: 600px) 45vw, (max-width: 900px) 30vw, 280px" />
      </Link>
    </div>
    <div className="product-content">
      <h3><Link prefetch={false} href={productPath} title={product.name}>{product.name}</Link></h3>
      {!simplified && <div className="card-product-index"><ProductScore productId={product.id} /><span>Índice ComparaCel</span></div>}
      {!compact && <span className="card-category">{categoryNames[product.category] ?? product.category} · {product.brand}</span>}
      {!compact && highlights.length > 0 && <ul className="card-highlights">{highlights.map((item, index) => <li key={index}>{item.text}</li>)}</ul>}
      <div className="price">
        <small className="card-price-label">{simplified ? "A partir de" : "Menor preço cadastrado"}</small>
        <strong>{money(offer.price!)}</strong>
        <small className="card-merchant">{offer.store}{offer.priceCondition === "pix" ? " · no Pix" : ""}</small>
        {!simplified && <Link prefetch={false} href={productPath} className="card-store-count">{storeCount === 1 ? "Confira a oferta disponível" : `Compare em ${storeCount} lojas`} <UiIcon name="right" /></Link>}
        {!compact && <PriceUpdated dates={[offer.priceUpdatedAt]} />}
      </div>
      {simplified ? <div className="home-card-actions">
        <Link prefetch={false} className="button primary home-card-offers" href={productPath}>Ver ofertas<UiIcon name="right" /></Link>
        <button className={`compare-button ${chosen ? "chosen" : ""}`} aria-pressed={chosen} onClick={() => toggle(product)}><UiIcon name={chosen ? "check" : "add"} />{chosen ? "Selecionado" : "Comparar"}</button>
      </div> : <><AffiliateLink product={product} offer={offer} position="product_card"><span>Ir à loja<span className="sr-only">: {offer.store}, oferta de {product.name}</span></span><UiIcon name="external" /></AffiliateLink>
      <div className="card-actions">
        <Link prefetch={false} className="card-details-link" href={productPath}>Ver detalhes</Link>
        <button className={`compare-button ${chosen ? "chosen" : ""}`} aria-pressed={chosen} onClick={() => toggle(product)}>
          <UiIcon name={chosen ? "check" : "add"} />{chosen ? "Selecionado" : "Comparar"}
        </button>
      </div></>}
      {showReactions && !simplified && <div className="card-community"><ReactionCounters productId={product.id} /></div>}
    </div>
  </article>;
}
