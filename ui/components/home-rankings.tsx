import Link from '@/ui/link';
import { getComparisonRanking } from '@/lib/server-rankings';
import { RankingPairCard } from './ranking-pair-card';
import { UiIcon } from './icons';
export async function HomeRankings() {
  const comparisons = await getComparisonRanking().catch(() => []);
  return <section className="home-rankings" aria-label="Comparações em destaque"><div className="home-rankings-heading"><div><span className="eyebrow">COMPARE COM MAIS CLAREZA</span><h2>Qual deles combina com você?</h2><p>Explore comparações reais e descubra o que muda de um produto para o outro.</p></div><Link href="/comunidade" className="section-link">Todas as comparações<UiIcon name="right" /></Link></div>{comparisons.length > 0 ? <div className="home-rankings-grid">{comparisons.slice(0,3).map(item => <RankingPairCard key={item.id} item={item} />)}</div> : <div className="home-ranking-start"><UiIcon name="compare" /><div><h3>Coloque seus favoritos lado a lado.</h3><p>Escolha dois produtos e confira as diferenças na ficha técnica e nas ofertas.</p></div><Link href="/comparar" className="button secondary">Começar comparação<UiIcon name="right" /></Link></div>}<Link href="/mais-acessados" className="home-top-products"><span className="home-top-products-icon"><UiIcon name="chart" /></span><div><strong>Quer descobrir mais produtos?</strong><span>Conheça os 50 mais acessados no ComparaCel.</span></div><UiIcon name="right" /></Link></section>;
}
