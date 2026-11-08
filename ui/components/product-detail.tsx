"use client";
import { useEffect } from "react";
import { publicProductSlug } from "@/lib/product-model";

import Paper from "@mui/material/Paper";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import Alert from "@mui/material/Alert";
import Link from "@/ui/link";
import { AffiliateLink, AffiliateDisclosure } from "./affiliate-link";
import { purchaseOffers, lowestOfferPrice } from "@/lib/product-offers";
import { PriceUpdated } from "./price-updated";
import { PriceHistoryChart } from "./price-history-chart";
import type { PriceHistoryPoint } from "@/lib/price-history";
import { StoreOfferLink } from "./store-offer-link";
import { UiIcon } from "./icons";
import { ProductScore } from "./product-score";
import { Reactions } from "./reactions";
import { PageEngagement } from "./engagement";
import type { Product } from "@/lib/product-model";
import { money, comparisonSlug } from "@/lib/product-model";
import { useCatalog } from "./catalog-provider";
import { LoadState } from "./catalog";
import { LibraryButton } from "./user-actions";
import { SeoEditorial } from "./seo-editorial";
import { ProductImage } from "./product-image";

export function ProductDetail({ slug, product: serverProduct, alternatives: suggestedAlternatives, history = [], historyUnavailable = false }: { slug: string; product?: Product; alternatives?: Product[]; history?: PriceHistoryPoint[]; historyUnavailable?: boolean }) {
  const { products, categoryNames, selected, toggle, status, message, seedProducts } = useCatalog();
  useEffect(()=>{if(serverProduct)seedProducts([serverProduct,...(suggestedAlternatives ?? [])]);},[serverProduct,suggestedAlternatives,seedProducts]);
  const product = serverProduct ?? products.find(item => item.id === slug);
  if (!serverProduct && status !== "ready") return <main id="conteudo"><LoadState variant="product" /></main>;
  if (!product) return <main id="conteudo" className="empty"><h1>Produto não encontrado</h1><Link prefetch={false} href="/catalogo">Voltar ao catálogo <UiIcon name="right" /></Link></main>;
  if(product.identityReviewRequired)return <main id="conteudo" className="product-page material-page"><h1>Identificação do produto em revisão</h1><Alert severity="info">O modelo atual desta ficha diverge do modelo indicado no endereço histórico. As especificações e ofertas foram suspensas nesta página até a identificação ser conferida na origem.</Alert><p>Escolha outro modelo com identificação consistente para continuar sua pesquisa.</p><Link href={`/${product.category}`}>Ver produtos da categoria</Link></main>;
  const offers = purchaseOffers(product);
  const bestOffer = offers[0];
  const hasVersions = product.familyGrouped || offers.some(offer => offer.variantName && offer.variantName !== product.name);
  const lowestPrice = lowestOfferPrice(offers);
  const pros = product.highlights.filter(item => item.kind === "pro");
  const cons = product.highlights.filter(item => item.kind === "con");
  const alternatives = suggestedAlternatives ?? products.filter(item => item.category === product.category && item.id !== product.id).sort((a, b) => Number(b.brand === product.brand) - Number(a.brand === product.brand)).slice(0, 4);
  const description = product.description?.trim() ?? "";
  const keySpecs = product.specs.filter(spec => spec.display && spec.display !== "—").slice(0, 4);
  const knownPrices = offers.flatMap(offer => offer.price === null ? [] : [offer.price]);
  const priceSpread = knownPrices.length > 1 ? Math.max(...knownPrices) - Math.min(...knownPrices) : 0;
  const groups = [...new Set(product.specs.map(spec => spec.group))];

  return <main id="conteudo" className="product-page material-page">
    <Breadcrumbs className="material-breadcrumbs" separator={<UiIcon name="right" />} aria-label="Caminho da página"><Link prefetch={false} href="/">Início</Link><Link prefetch={false} href={`/${product.category}`}>{categoryNames[product.category] ?? "Catálogo"}</Link><span>Produto</span></Breadcrumbs>
    <div className="product-title-block"><div className="product-title-chips"><Chip label={product.brand} color="primary" size="small" variant="outlined" /><Chip label={categoryNames[product.category] ?? product.category} size="small" /></div><h1 data-analytics-view="product_view" data-product-id={product.id} data-product-name={product.name}>{product.name}</h1><PriceUpdated kind="product" dates={[product.updatedAt]} /></div>
    <section className="detail-hero">
      <div className="detail-media">
        <Paper variant="outlined" className="detail-photo"><ProductImage name={product.name} alt={product.imageAlt} url={product.imageUrl} large /><div className="detail-image-caption"><UiIcon name="image" /> Imagem ilustrativa. Confira a versão na loja.</div></Paper>
        <div className="product-quick-facts"><div><UiIcon name="store" /><strong>{offers.length}</strong><span>{offers.length === 1 ? "oferta cadastrada" : "ofertas cadastradas"}</span></div><div><UiIcon name="product" /><strong>{product.specs.length}</strong><span>especificações</span></div><div><UiIcon name="compare" /><strong>Lado a lado</strong><span>compare antes de comprar</span></div></div>
      </div>
      <Paper variant="outlined" className="product-buy-panel">
        <div className="product-buy-heading"><span><UiIcon name="store" /> Encontre sua melhor oferta</span><Chip label={offers.length ? `${offers.length} ${offers.length === 1 ? "oferta" : "ofertas"}` : "Sem ofertas"} size="small" color="primary" variant="outlined" /></div>
        {keySpecs.length > 0 && <dl className="purchase-key-specs">{keySpecs.map(spec => <div key={spec.key}><dt>{spec.name}</dt><dd>{spec.display}</dd></div>)}</dl>}
        <div className="price">
          <small>{lowestPrice === null ? "Sem ofertas disponíveis no momento" : hasVersions ? "Menor preço entre versões" : "Menor preço cadastrado"}</small>
          <strong>{lowestPrice === null ? "Sem preço disponível" : money(lowestPrice)}</strong>
          {bestOffer && <><small>{bestOffer.variantName || product.name}</small><small>{bestOffer.store}{bestOffer.priceCondition === "pix" ? " · No Pix" : ""}</small><PriceUpdated dates={[bestOffer.priceUpdatedAt]} /></>}
        </div>
        {priceSpread > 0 && <p className="purchase-savings"><UiIcon name="check" />Até {money(priceSpread)} de diferença entre as ofertas cadastradas</p>}
        <div className="detail-purchase-actions">
          {bestOffer && <AffiliateLink product={product} offer={bestOffer} position="product_hero" material><span>Ir à {bestOffer.store}</span><UiIcon name="external" /></AffiliateLink>}
          <Button variant="outlined" href="#ofertas-produto" endIcon={<UiIcon name="down" />}>{offers.length ? `Ver todas as ofertas (${offers.length})` : "Ver opções de compra"}</Button>
        </div>
        <p className="purchase-note">A compra é feita no site da loja. Confira o preço final e o frete antes de decidir.</p>
        <div className="product-save-actions"><Button variant={selected.includes(product.id) ? "contained" : "outlined"} startIcon={<UiIcon name={selected.includes(product.id) ? "check" : "compare"} />} aria-pressed={selected.includes(product.id)} onClick={() => toggle(product)}>{selected.includes(product.id) ? "Remover da comparação" : "Adicionar à comparação"}</Button><LibraryButton kind="likedProducts" productIds={[product.id]} /></div>
        <Alert severity="info" icon={<UiIcon name="shield" />}>Você compara aqui e compra diretamente na loja.</Alert>
        <p role="status" className="selection-message">{message}</p>
      </Paper>
    </section>
    <Paper component="nav" variant="outlined" className="product-section-nav material-section-nav" aria-label="Informações do produto">{[["ofertas-produto","Ofertas"],["historico-produto","Histórico de preços"],["decisao-produto","Vale a pena?"],["ficha-produto","Ficha técnica"],["duvidas-produto","Dúvidas frequentes"]].map(([id,label])=><Button href={`#${id}`} key={id}>{label}</Button>)}</Paper>
    <section id="ofertas-produto" className="offers">
      <span className="eyebrow">COMPARE AS LOJAS</span><h2>Encontre a melhor oferta</h2>
      {hasVersions && <Alert severity="info">Esta página reúne versões da mesma linha. Capacidade, cor, voltagem e outras características podem variar. A ficha técnica descreve a versão de referência.</Alert>}
      <p className="offers-intro">Compare as ofertas do menor para o maior preço. A mesma linha pode ter versões com capacidades, cores e voltagens diferentes.</p>
      <p className="offer-conditions"><UiIcon name="shield" />Confira a versão indicada em cada oferta, o frete e a forma de pagamento na loja.</p>
      <AffiliateDisclosure />
      <div className="market-offers-list">{offers.map(offer => <StoreOfferLink key={offer.id} product={product} offer={offer} position="product_offers" />)}</div>
      {!offers.length && <p>Sem ofertas disponíveis no momento. Explore os produtos semelhantes abaixo.</p>}
    </section>
    {description && <details className="product-description-full"><summary>Sobre este produto</summary><div className="product-description">{description}</div></details>}
    <section id="historico-produto" className="product-history-section"><span className="eyebrow">ACOMPANHE O PREÇO</span><PriceHistoryChart currentPrice={lowestPrice} points={history} unavailable={historyUnavailable} stores={product.offers.map(offer => ({ id: String(offer.storeId ?? offer.id), name: offer.store }))} /></section>
    <section id="decisao-produto" className="purchase-guide">
      <h2>O que considerar antes de comprar</h2>
      {(pros.length > 0 || cons.length > 0) && <div className="highlights">
        {pros.length > 0 && <div><h3>Principais vantagens</h3><ul>{pros.map((item, index) => <li key={index}>{item.text}</li>)}</ul></div>}
        {cons.length > 0 && <div><h3>Pontos de atenção</h3><ul>{cons.map((item, index) => <li key={index}>{item.text}</li>)}</ul></div>}
      </div>}
      <div className="purchase-fit">
        <h3>Para quem vale a pena?</h3>
        <p>{pros.length ? "Considere este produto se os destaques cadastrados abaixo atendem ao que você procura:" : "Confira se os recursos da ficha técnica atendem ao seu uso e compare com outras opções da mesma categoria."}</p>
        {pros.length > 0 && <ul>{pros.slice(0, 3).map((item, index) => <li key={index}>{item.text}</li>)}</ul>}
        <p>Antes de escolher, confira a versão do produto no anúncio, as condições de pagamento, o frete e a garantia oferecida pela loja.</p>
      </div>
    </section>
    <section id="ficha-produto" className="specs-section">
      <h2>Ficha técnica</h2>
      {product.qualityWarnings?.map(warning=><Alert severity="info" key={warning}>{warning} Os valores divergentes foram omitidos.</Alert>)}
      {!groups.length && <p>A ficha técnica deste produto ainda não foi cadastrada.</p>}
      {groups.map((group,index) => <Accordion defaultExpanded={index === 0} disableGutters elevation={0} className="spec-group material-spec-group" key={group}><AccordionSummary expandIcon={<UiIcon name="down" />}><h3>{group}</h3></AccordionSummary><AccordionDetails><dl>{product.specs.filter(spec => spec.group === group).sort((a, b) => a.order - b.order).map(spec => <div key={spec.key}><dt>{spec.name}</dt><dd>{spec.display}</dd></div>)}</dl></AccordionDetails></Accordion>)}
    </section>
    {alternatives.length > 0 && <section className="product-alternatives">
      <div className="section-heading"><div><span className="eyebrow">CONTINUE SUA PESQUISA</span><h2>Compare com outras opções</h2><p>Confira diferenças de ficha técnica e ofertas na mesma categoria.</p></div><Link prefetch={false} className="section-link" href={`/${product.category}`}>Ver categoria <UiIcon name="right" /></Link></div>
      <div className="product-alternatives-grid">{alternatives.map(item => <article key={item.id}>
        <Link prefetch={false} className="alternative-product" href={`/produto/${publicProductSlug(item.id)}`}><ProductImage name={item.name} url={item.imageUrl} sizes="90px" /><div><small>{item.brand}</small><h3>{item.name}</h3><strong>{item.price === null ? "Consultar preço" : money(item.price)}</strong></div></Link>
        <Link prefetch={false} className="button secondary" href={`/comparar/${comparisonSlug([product.id, item.id])}`}>Comparar com este produto <UiIcon name="compare" /></Link>
      </article>)}</div>
    </section>}
    <section id="duvidas-produto" className="product-faq">
      <h2>Perguntas frequentes</h2>
      <Accordion disableGutters elevation={0}><AccordionSummary expandIcon={<UiIcon name="down" />}>Onde conferir o preço de {product.name}?</AccordionSummary><AccordionDetails><p>{offers.length ? "Compare as ofertas cadastradas acima e abra o site da loja para confirmar o preço final, o frete e a disponibilidade." : "Ainda não há ofertas disponíveis para este produto. Você pode consultar outras opções na mesma categoria."}</p></AccordionDetails></Accordion>
      <Accordion disableGutters elevation={0}><AccordionSummary expandIcon={<UiIcon name="down" />}>O menor preço inclui frete e parcelamento?</AccordionSummary><AccordionDetails><p>Não. Comparamos os preços cadastrados das ofertas. O frete depende do endereço de entrega, e as condições de pagamento devem ser confirmadas na loja. Ofertas com preço no Pix estão identificadas.</p></AccordionDetails></Accordion>
      <Accordion disableGutters elevation={0}><AccordionSummary expandIcon={<UiIcon name="down" />}>O Comparacel vende ou entrega os produtos?</AccordionSummary><AccordionDetails><p>O Comparacel ajuda a comparar produtos e ofertas. A compra, o pagamento, a entrega e o atendimento são de responsabilidade da loja escolhida. Podemos receber uma comissão por compras feitas pelos links de afiliados.</p></AccordionDetails></Accordion>
    </section>
    <SeoEditorial sections={product.seoSections} links={product.seoLinks} />
    <Paper variant="outlined" component="section" className="product-community"><div><span className="eyebrow">OPINIÃO DA COMUNIDADE</span><h2>Esse produto faz sentido para você?</h2><p>Veja o índice e compartilhe sua opinião.</p></div><div><ProductScore productId={product.id} explain /><PageEngagement kind="product" productIds={[product.id]} /><Reactions kind="product" productIds={[product.id]} /></div></Paper>
    {bestOffer && <aside className="mobile-offer-bar" aria-label="Oferta deste produto"><div><small>{bestOffer.store}{bestOffer.priceCondition === "pix" ? " · Pix" : ""}</small><strong>{bestOffer.price === null ? "Consultar preço" : money(bestOffer.price)}</strong></div><AffiliateLink product={product} offer={bestOffer} position="product_mobile_bar" /></aside>}
  </main>;
}
