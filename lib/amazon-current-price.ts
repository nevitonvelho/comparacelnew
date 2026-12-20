import { AdminError } from "./admin-model";
import { amazonApiConfigured, fetchAmazonApiPrice, keepAmazonPixPrice } from "./amazon-creators";
import { fetchAmazonBuyingOptions } from "./amazon-buying-options";

/** Link with this site's tag; the extension builds the same address. */
export const amazonAffiliateUrl = (asin: string) => `https://www.amazon.com.br/dp/${asin}?tag=${process.env.AMAZON_PARTNER_TAG || "comparacel06-20"}`;

/** Official API price, then the sellers list. The collected price is used only when neither answers. */
export async function currentAmazonPrice(asin: string, collected: number | null, storedCents: number | null): Promise<number> {
  let none = false;
  if (amazonApiConfigured() && /^[A-Z0-9]{10}$/.test(asin)) {
    const featured = await fetchAmazonApiPrice(asin).catch(() => null);
    if (featured?.price) return keepAmazonPixPrice(featured.price, storedCents);
    const options = await fetchAmazonBuyingOptions(asin).catch(() => null);
    if (options?.price) return keepAmazonPixPrice(options.price, storedCents);
    none = options?.none === true;
  }
  if (collected !== null && !none) return collected;
  throw new AdminError(none ? "Ninguém vende este produto novo na Amazon agora. Nada foi salvo." : "A Amazon não confirmou o preço deste produto agora. Nada foi salvo; tente novamente em alguns minutos.", 409);
}
