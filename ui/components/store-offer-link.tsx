import { money, type Offer, type Product } from "@/lib/product-model";
import { lowestOfferPrice, purchaseOffers } from "@/lib/product-offers";
import { AffiliateLink } from "./affiliate-link";
import { StoreIdentity } from "./store-identity";
import { UiIcon } from "./icons";

export function StoreOfferLink({ product, offer, position }: { product: Product; offer: Offer; position: string }) {
  const lowest = lowestOfferPrice(purchaseOffers(product));
  const best = offer.price !== null && offer.price > 0 && offer.price === lowest;
  return <AffiliateLink product={product} offer={offer} position={position} className={`store-offer-link${best ? " store-offer-lowest" : ""}`}>
    <span className="store-offer-version"><StoreIdentity name={offer.store} /><small>{offer.variantName || product.name}</small></span>
    <span className="store-offer-price">{offer.price === null ? "Consultar" : money(offer.price)}{best && <small className="store-offer-lowest-label">Menor preço</small>}{offer.priceCondition === "pix" && <small>no Pix</small>}</span>
    <UiIcon name="external" />
    <span className="sr-only">Oferta de {offer.variantName || product.name}. Abrir a loja em outra aba.</span>
  </AffiliateLink>;
}
