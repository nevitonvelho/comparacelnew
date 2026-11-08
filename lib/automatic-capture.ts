import { AdminError } from './admin-model';
import { curateCatalogProduct } from './catalog-curation';
import type { ProductCapture } from './product-capture';

export function automaticCaptureCategory(capture: ProductCapture, input: Record<string, unknown>): string {
  if (input.itemCondition !== 'new' || input.shippingOrigin === 'international') throw new AdminError('A coleta automática exige produto novo e recusa envio internacional identificado.', 409);
  const result = curateCatalogProduct(capture.name, '', true);
  if (!result.eligible) throw new AdminError('O tipo deste produto não pôde ser identificado automaticamente. A coleta foi preservada para nova tentativa.', 409);
  return result.category;
}
