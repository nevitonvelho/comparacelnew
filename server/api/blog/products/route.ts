import { ServerRequest, ServerResponse } from "@/lib/http";
import { readServerProduct } from "@/lib/server-product";
import { comparisonSlug, publicProductSlug } from "@/lib/product-model";
import { offerCta, purchaseOffers } from "@/lib/product-offers";
import { displayName, productFacts } from "@/lib/product-facts";
import { offerRedirectHref } from "@/lib/affiliate-click";

/** Sheet facts and current offer of the products shown inside the WordPress articles. */
export async function GET(request: ServerRequest) {
  const ids = [...new Set((request.urlInfo.searchParams.get("ids") ?? "").split(",").filter(Boolean))];
  if (!ids.length || ids.length > 12 || ids.some(id => !/^[a-z0-9-]{1,400}$/.test(id))) return ServerResponse.json({ error: "Informe de 1 a 12 produtos válidos." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const found = await Promise.all(ids.map(id => readServerProduct(id)));
    const products = found.flatMap((product, index) => {
      if (!product || product.identityReviewRequired) return [];
      const offer = purchaseOffers(product)[0];
      return [{
        id: ids[index], name: product.name, shortName: displayName(product.name), brand: product.brand, imageUrl: product.imageUrl, path: `/produto/${publicProductSlug(product.id)}`,
        facts: productFacts(product, 6),
        offer: offer ? { id: offer.id, store: offer.store, cta: offerCta(offer.store), price: offer.price, pix: offer.priceCondition === "pix", from: offer.priceFrom === true, updatedAt: offer.priceUpdatedAt ?? null, href: offerRedirectHref(product.id, offer.id, "blog_article") } : null,
      }];
    });
    const [a, b] = found, pair = found.length === 2 && a && b && products.length === 2 && a.id !== b.id && a.category === b.category;
    return ServerResponse.json({ products, comparePath: pair ? `/comparar/${comparisonSlug([a.id, b.id])}` : null }, { headers: { "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } });
  } catch {
    return ServerResponse.json({ error: "Produtos indisponíveis no momento." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
