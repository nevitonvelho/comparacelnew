import Link from '@/ui/link';
import { categoryNames, money } from '@/lib/product-model';
import type { RankedComparison } from '@/lib/public-rankings';
import { ProductImage } from './product-image';
import { UiIcon } from './icons';
export function RankingPairCard({ item, rank }: { item: RankedComparison; rank?: number }) {
  return <Link prefetch={false} href={`/comparar/${item.id}`} className="ranking-pair-card popular-pair">
    <div className="ranking-card-meta"><span className="ranking-category">{categoryNames[item.category] || item.category}</span><span className="ranking-visits">{rank && <b>#{rank}</b>}<UiIcon name="eye" />{item.views.toLocaleString('pt-BR')}</span></div>
    <div className="ranking-versus-products">{item.products.map(product => <div className="ranking-versus-product" key={product.id}><ProductImage name={product.name} url={product.imageUrl} sizes="(max-width: 650px) 40vw, 180px" /><span className="ranking-brand">{product.brand}</span><h3 title={product.name}>{product.name}</h3><span className="ranking-price">{product.price != null ? <><small>A partir de</small>{money(product.price)}</> : 'Confira as ofertas'}</span></div>)}<span className="ranking-vs" aria-hidden="true">VS</span></div>
    <div className="ranking-card-footer"><span>Comparar lado a lado</span><span className="ranking-card-arrow"><UiIcon name="right" /></span></div>
  </Link>;
}
