import Link from '@/ui/link';
import { notFound } from '@/ui/navigation';
import { Catalog } from './catalog';
import { JsonLd } from './json-ld';
import { getServerCatalogSummaries } from '@/lib/server-catalog';
import { getServerCategorySettings } from '@/lib/server-public-data';
import { categoryHeading, categoryPagePath, categoryProductPage } from '@/lib/category-landing';
import { absoluteUrl, breadcrumbs, pageMetadata } from '@/lib/seo';
import { publicProductSlug } from '@/lib/product-model';
export type CategorySearch = { page?: string | string[] };
export async function readCategoryLanding(category: string, search: CategorySearch = {}) {
  const [settings, products] = await Promise.all([getServerCategorySettings(), getServerCatalogSummaries()]);
  const name = settings.categories.find(item => item.id === category)?.name;
  const listing = categoryProductPage(products,category,search.page);
  if (!name || !listing) notFound();
  return { ...listing, name, category, heading: categoryHeading(category,name) };
}
export async function categoryMetadata(category: string, search: CategorySearch = {}) {
  const listing = await readCategoryLanding(category,search);
  const title = listing.page > 1 ? `${listing.name}: página ${listing.page} de produtos` : listing.heading;
  return { ...pageMetadata(title, category === 'celulares' ? 'Compare celulares por modelo, preços e especificações cadastradas de tela, câmeras, memória e bateria. Consulte versões e ofertas de cada loja.' : `Compare ${listing.name}: modelos, especificações cadastradas e ofertas das lojas. Confira a versão e as condições antes de comprar.`, categoryPagePath(category,listing.page)), ...(listing.total === 0 ? {robots:{index:false,follow:true}} : {}) };
}
export async function CategoryLanding({ category, search = {} }: { category: string; search?: CategorySearch }) {
  const listing = await readCategoryLanding(category,search);
  const path = categoryPagePath(category,listing.page);
  const neighbours = [...new Set([1,...Array.from({length:5},(_,i)=>listing.page+i-2),listing.pages])].filter(page=>page>0&&page<=listing.pages).sort((a,b)=>a-b);
  return <main id="conteudo"><JsonLd data={breadcrumbs([{name:'Início',path:'/'},{name:listing.name,path}])}/><JsonLd data={{'@context':'https://schema.org','@type':'CollectionPage',name:listing.heading,url:absoluteUrl(path),mainEntity:{'@type':'ItemList',itemListElement:listing.products.map((product,index)=>({'@type':'ListItem',position:(listing.page-1)*24+index+1,name:product.name,url:absoluteUrl(`/produto/${publicProductSlug(product.id)}`)}))}}}/>
    <Catalog key={`${category}:${listing.page}`} defaultCategory={category} initialPage={{products:listing.products,total:listing.total,heading:listing.heading}} />
    {listing.pages>1&&<nav className="load-more" aria-label={`Páginas de ${listing.name}`}>
      {listing.page>1&&<Link prefetch={false} className="button secondary" rel="prev" href={categoryPagePath(category,listing.page-1)}>Anterior</Link>}
      {neighbours.map(page=><Link prefetch={false} className="button secondary" aria-current={page===listing.page?'page':undefined} href={categoryPagePath(category,page)} key={page}>{page}</Link>)}
      {listing.page<listing.pages&&<Link prefetch={false} className="button secondary" rel="next" href={categoryPagePath(category,listing.page+1)}>Próxima</Link>}
    </nav>}
    <section className="catalog"><h2>{category==='celulares'?'Como comparar celulares para o seu uso':`Como comparar ${listing.name.toLocaleLowerCase('pt-BR')}`}</h2>
      {category==='celulares'?<><p>Comece pelos modelos e pela versão: capacidade de armazenamento, memória e conectividade podem mudar entre anúncios da mesma linha. Abra a ficha de cada celular e selecione dois produtos para comparar lado a lado.</p><p>Confira o tamanho e a resolução da tela, o processador, as câmeras e a bateria quando essas informações estiverem cadastradas. Mais megapixels ou uma bateria de maior capacidade, isoladamente, não comprovam melhor qualidade de foto ou maior autonomia.</p></>:<p>Confira o modelo e a versão de cada oferta antes de comparar preços. As fichas mostram as informações cadastradas; capacidade, tamanho e voltagem podem variar entre versões da mesma linha.</p>}
      <p>O preço anunciado pode depender da forma de pagamento. Verifique disponibilidade, frete e condições na loja antes de concluir a compra.</p><nav aria-label="Explore as comparações"><Link href="/comparar">Escolher dois produtos para comparar</Link>{' · '}<Link href="/comunidade">Ver comparações de produtos</Link>{category!=='celulares'&&<>{' · '}<Link href="/celulares">Comparar celulares</Link></>}</nav>
    </section>
  </main>;
}
