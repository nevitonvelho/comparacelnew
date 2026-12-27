import { displayName } from '../../../lib/product-facts';

export type CategoryGuide = { heading: string; paragraphs: string[]; faq?: { question: string; answer: string }[]; pairs?: { href: string; label: string }[] };
const buying = 'O preço anunciado pode depender da forma de pagamento. Verifique disponibilidade, frete e condições na loja antes de concluir a compra.';
const phones: CategoryGuide = {
  heading: 'Como comparar celulares para o seu uso',
  paragraphs: [
    'Para comparar celulares, comece pelo que mais pesa no seu dia: bateria, câmera, espaço para fotos e aplicativos ou preço. Depois escolha dois modelos e veja a comparação lado a lado. É mais fácil decidir entre dois aparelhos do que olhar dezenas de anúncios.',
    'Confira a versão antes do preço. O mesmo celular pode ser vendido com capacidades diferentes de armazenamento e memória, e às vezes nas versões 4G e 5G. Um anúncio mais barato pode ser de uma versão com menos espaço.',
    'Na memória, separe a RAM física da expansão por software, que alguns anúncios somam. Em “12 GB (4 GB + 8 GB Boost)”, por exemplo, a memória física é de 4 GB, e o restante usa parte do armazenamento.',
    'Na tela, veja tamanho, resolução e taxa de atualização. Nas câmeras, mais megapixels não garantem fotos melhores. Na bateria, um número maior em mAh também não garante mais horas de uso, porque o consumo muda com a tela, o processador e o sistema.',
    buying,
  ],
  faq: [
    { question: 'Como comparar dois celulares?', answer: 'Abra a página de comparação, escolha os dois modelos e veja as fichas técnicas e os preços lado a lado. A comparação só mostra uma diferença quando os dois têm essa informação cadastrada.' },
    { question: 'Qual celular tem o melhor custo-benefício?', answer: 'Depende do seu uso. Defina quanto quer gastar, liste o que não abre mão, como 256 GB ou 5G, e compare só os modelos que atendem a isso. Entre eles, o de menor preço costuma ser a melhor compra para você.' },
    { question: 'Quanto armazenamento escolher?', answer: 'Veja quanto espaço você já usa no celular atual e deixe uma folga para os próximos anos. Se você grava muitos vídeos ou guarda jogos, prefira uma capacidade maior e confira na ficha se o modelo aceita cartão de memória.' },
    { question: 'Vale a pena comprar um celular de geração anterior?', answer: 'Pode valer, se a diferença de preço for boa e o aparelho ainda receber atualizações. Compare os dois lado a lado para ver o que mudou e consulte no site do fabricante até quando o modelo terá suporte.' },
  ],
};
// Keep only what comes before the comma when it already names the model (it has a number).
export function pairName(value: string) {
  const name = displayName(value), start = name.split(',')[0].trim();
  return start.split(' ').length > 2 && /\d/.test(start) ? start : name;
}
export function categoryGuide(category: string, name: string, comparisons: any[]): CategoryGuide {
  const guide = category === 'celulares' ? phones : { heading: `Como comparar ${name.toLocaleLowerCase('pt-BR')}`, paragraphs: ['Confira o modelo e a versão de cada oferta antes de comparar preços. As fichas mostram as informações cadastradas; capacidade, tamanho e voltagem podem variar entre versões da mesma linha.', buying] };
  // Stores list the details after a comma; two versions of one model share what comes before it and would read "X ou X".
  const pairs = comparisons.filter(item => item.category === category && item.products?.length === 2).map(item => ({ href: `/comparar/${item.id}`, names: item.products.map((product: any) => pairName(product.name)) as string[] })).filter(item => item.names[0] !== item.names[1]).slice(0, 6).map(({ href, names }) => ({ href, label: names.join(' ou ') }));
  return { ...guide, pairs };
}
