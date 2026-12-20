import Button from 'antd/es/button';
import Ui from './Ui';
import Icon from './Icon';
import { StoreMark } from './parts';
import { money } from './format';
import { offers, photo, saved, sentOn } from '../lib/group-offers';

const chat = [...offers].sort((a, b) => a.time.localeCompare(b.time)).slice(1);

export const WhatsApp = () => <svg className="wa" width="26" height="26" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592m3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.529.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232" /></svg>;

/** Without an invite link there is no dead button: it offers the catalog instead. */
function Join({ invite, position, block }: { invite: string; position: string; block?: boolean }) {
  return invite
    ? <Button size="large" className="g-join" block={block} href={invite} data-join={position}><WhatsApp />Entrar no grupo</Button>
    : <Button size="large" className="g-join" block={block} href="/catalogo">Ver ofertas no site<Icon name="arrow" size={18} /></Button>;
}

const alone = ['Abrir várias lojas para achar um preço bom', 'Descobrir a oferta quando o estoque já acabou', 'Receber propaganda de tudo no e-mail'];
const inside = ['A oferta chega pronta, com foto, preço e loja', 'Você vê na hora, no aplicativo que já usa', 'Abre o link só quando o produto interessa'];
const steps = [
  ['Toque em “Entrar no grupo”', 'O WhatsApp abre o convite. Não precisa preencher cadastro.'],
  ['Receba as ofertas', 'Cada mensagem traz o produto, o preço e a loja.'],
  ['Compre direto na loja', 'O link abre o anúncio. O pagamento é na loja, nunca no grupo.'],
];
const questions: [string, string, [string, string]?][] = [
  ['Preciso pagar para participar?', 'Não. A entrada no grupo é gratuita, e você só paga se decidir comprar um produto, direto na loja.'],
  ['O Comparacel vende os produtos?', 'Não. Nós divulgamos ofertas de outras lojas. Pagamento, entrega, troca e garantia são tratados com a loja do anúncio.'],
  ['Como o grupo se mantém?', 'Podemos receber comissão pelas compras feitas nos links das lojas, sem custo extra para você.', ['Entenda os links de afiliados', '/transparencia']],
  ['O preço pode mudar depois da mensagem?', 'Pode. As lojas alteram preços e estoques a qualquer momento. Confira o valor, o frete e o vendedor no anúncio antes de pagar.'],
  ['Como faço para sair?', 'Abra os dados do grupo no WhatsApp e toque em “Sair do grupo”. Se preferir continuar sem notificações, use “Silenciar”.'],
];

export default function Group({ invite }: { invite: string }) {
  const note = invite ? 'Entrada gratuita. Você sai quando quiser.' : 'O grupo abre em breve. Enquanto isso, veja as ofertas no site.';
  return <Ui>
    <header className="g-hero"><div className="wrap">
      <a className="g-logo" href="/" aria-label="Comparacel, início"><img src="/brand/comparacel-horizontal-claro.svg" width="437" height="128" alt="Comparacel" /></a>
      <div className="g-hero-in">
        <div className="g-copy"><h1>Pague menos sem caçar oferta</h1>
          <p>Entre no grupo exclusivo do Comparacel e receba no WhatsApp descontos em eletrodomésticos, TVs e celulares.</p>
          <Join invite={invite} position="hero" />
          <p className="g-note">{note}</p>
          <ul className="g-stores" aria-label="Lojas das ofertas">{['Amazon', 'Mercado Livre', 'Shopee'].map(store => <li key={store}><StoreMark store={store} height={22} />{store}</li>)}</ul></div>
        <figure className="g-phone"><div className="g-screen">
          <div className="g-top"><img src="/brand/comparacel-apple-180.png" width="42" height="42" alt="" /><strong>Comparacel</strong></div>
          <ul>{chat.map(item => <li key={item.image}><img src={photo(item.image)} alt="" width="104" height="104" decoding="async" /><div><strong>{item.name}</strong><s>{money(item.before)}</s><b>{money(item.now)}</b><p><span className="g-off">-{item.off}%</span><time>{item.time}</time></p></div></li>)}</ul>
        </div></figure>
      </div></div></header>
    <main id="conteudo">
      <section className="wrap g-section"><div className="g-saved"><p className="g-total">{money(saved)}</p><h2>de desconto em seis ofertas que saíram no grupo em um só dia</h2></div>
        <ul className="g-offers">{offers.map(item => <li key={item.image}><img src={photo(item.image)} alt="" width="326" height="326" loading="lazy" decoding="async" /><div><h3>{item.name}</h3><p><s>{money(item.before)}</s><b>{money(item.now)}</b></p><p className="g-less">{money(item.before - item.now)} a menos</p><p className="g-store"><StoreMark store={item.store} height={18} />{item.store}</p></div></li>)}</ul>
        <p className="g-source">Ofertas enviadas em {sentOn}. O desconto é sobre o preço anterior informado pela loja. Os preços podem ter mudado.</p></section>
      <section className="g-why"><div className="wrap g-section"><h2>Boa oferta acaba rápido. No grupo, ela vem até você</h2>
        <div className="g-sides"><div><h3>Procurando sem ajuda</h3><ul>{alone.map(text => <li key={text}><Icon name="close" size={20} />{text}</li>)}</ul></div>
          <div className="is-in"><h3>No grupo Comparacel</h3><ul>{inside.map(text => <li key={text}><Icon name="check" size={20} />{text}</li>)}</ul><Join invite={invite} position="beneficios" block /></div></div></div></section>
      <section className="wrap g-section"><h2>Você entra em menos de um minuto</h2><ol className="g-steps">{steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol></section>
      <section className="wrap g-section g-split g-faq"><h2>Antes de entrar, tire suas dúvidas</h2><div>{questions.map(([title, text, link], index) => <details key={title} className="fold" open={index === 0}><summary>{title}</summary><p>{text}{link && <> <a href={link[1]}>{link[0]}</a>.</>}</p></details>)}</div></section>
      <section className="g-final"><div className="wrap"><h2>{invite ? 'A próxima oferta pode ser a que você está esperando' : 'As ofertas já estão no site'}</h2><Join invite={invite} position="final" /><p>{note}</p></div></section>
    </main>
    <footer className="g-footer"><div className="wrap"><p>Podemos receber comissão pelos links de oferta, sem custo extra para você. Preços e disponibilidade podem mudar; confirme as condições na loja.</p>
      <nav aria-label="Institucional"><a href="/">comparacel.com.br</a><a href="/transparencia">Transparência e afiliados</a><a href="/politica-de-privacidade">Política de privacidade</a><a href="/termos-de-uso">Termos de uso</a></nav></div></footer>
    {invite && <div className="g-bar" id="g-bar" inert><Join invite={invite} position="barra_mobile" block /></div>}
  </Ui>;
}
