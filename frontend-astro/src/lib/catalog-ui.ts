// Browser-safe presentation helpers: no server imports or environment access.
export const siteLink = (path: string) => path;
export function storeLogo(name: string) {
  const normalized = name.toLowerCase();
  if (normalized.includes('amazon')) return '/brand/amazon.svg';
  if (/mercado\s?livre/.test(normalized)) return '/brand/mercadolivre.svg';
  if (/kabum/.test(normalized)) return '/brand/kabum.svg';
  if (/magalu|magazine luiza/.test(normalized)) return '/brand/magalu.svg';
  if (/shopee/.test(normalized)) return '/brand/shopee.svg';
  if (/gigantec/.test(normalized)) return '/brand/gigantec.svg';
  if (/benoit/.test(normalized)) return '/brand/benoit.svg';
  if (/\barno\b/.test(normalized)) return '/brand/arno.svg';
  return null;
}

export const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);

