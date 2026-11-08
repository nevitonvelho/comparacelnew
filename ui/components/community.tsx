import Link from '@/ui/link';
import type { ComparisonListing } from './popular-comparisons';
import { PopularComparisons } from './popular-comparisons';
import { UiIcon } from './icons';
export function Community({ initial }: { initial: ComparisonListing | null }) {
  return <main id="conteudo" className="discovery-page community-page"><section className="discovery-hero"><div><span className="eyebrow">ESCOLHAS QUE COMEÇAM COM UMA COMPARAÇÃO</span><h1>Comparações de produtos<br /><em>mais visitadas</em></h1><p>Explore comparações entre modelos de celulares, notebooks e outros produtos. Abra cada comparação para conferir as especificações cadastradas e as ofertas das lojas.</p><div className="discovery-tabs"><Link href="/comunidade" aria-current="page"><UiIcon name="compare" />Mais comparados</Link><Link href="/mais-acessados"><UiIcon name="chart" />50 mais acessados</Link></div></div><Link className="button primary" href="/comparar">Criar minha comparação<UiIcon name="add" /></Link></section><PopularComparisons initial={initial} /></main>;
}
