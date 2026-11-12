import { AdminError } from './admin-model';
import { curateCatalogProduct, listingMarkers } from './catalog-curation';
import type { ProductCapture } from './product-capture';

export function automaticCaptureCategory(capture: ProductCapture, input: Record<string, unknown>): string {
  if (input.itemCondition !== 'new' || input.shippingOrigin === 'international') throw new AdminError('A coleta automática exige produto novo e recusa envio internacional identificado.', 409);
  // Imported products are published at once: an accessory or a used item
  // naming a phone model must never become that phone's product page.
  const markers = listingMarkers(capture.name);
  if (markers.accessory || markers.notNew) throw new AdminError('O título indica acessório ou produto não novo. Anúncio ignorado na criação automática.', 409);
  const result = curateCatalogProduct(capture.name, '', true);
  if (!result.eligible) throw new AdminError('O tipo deste produto não pôde ser identificado automaticamente. A coleta foi preservada para nova tentativa.', 409);
  return result.category;
}
