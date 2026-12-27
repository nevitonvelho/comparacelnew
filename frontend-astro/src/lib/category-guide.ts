import { displayName } from '../../../lib/product-facts';

export type CategoryGuide = { heading: string; paragraphs: string[]; faq?: { question: string; answer: string }[]; pairs?: { href: string; label: string }[] };
const buying = 'O preço anunciado pode depender da forma de pagamento. Verifique disponibilidade, frete e condições na loja antes de concluir a compra.';
const guides: Record<string, CategoryGuide> = { celulares: {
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
}, geladeiras: {
  heading: 'Como comparar geladeiras para a sua casa',
  paragraphs: [
    'Para comparar geladeiras, comece pelo espaço. Meça a altura, a largura e a profundidade do local, some a folga de ventilação pedida no manual e confira também portas e corredores por onde ela vai passar.',
    'Depois veja a capacidade em litros. Compare a capacidade total e, se a ficha trouxer, a do refrigerador e a do freezer separadas: dois modelos com o mesmo total podem dividir o espaço de formas bem diferentes.',
    'O tipo de degelo muda a rotina. Na frost free, o gelo não se acumula e você não precisa descongelar o freezer. Na cycle defrost, o refrigerador descongela sozinho, mas o freezer precisa de degelo manual. Ela costuma custar menos.',
    'No consumo, compare o valor em kWh por mês informado na ficha ou na etiqueta do Inmetro, e não só a letra da classificação. Confira ainda a voltagem: muitos modelos são vendidos em 127 V ou 220 V, e não nas duas.',
    buying,
  ],
  faq: [
    { question: 'Qual a diferença entre frost free e cycle defrost?', answer: 'A frost free evita o acúmulo de gelo no refrigerador e no freezer. A cycle defrost descongela sozinha só o refrigerador; no freezer, você precisa fazer o degelo de tempos em tempos.' },
    { question: 'Quantos litros deve ter a geladeira?', answer: 'Depende de quantas pessoas moram na casa, de quanto vocês cozinham e da frequência das compras. Use a geladeira atual como referência: veja quantos litros ela tem e se falta ou sobra espaço, principalmente no freezer.' },
    { question: 'Como saber quanto a geladeira gasta de energia?', answer: 'Multiplique o consumo em kWh por mês pelo valor do kWh na sua conta de luz. Faça a mesma conta nos dois modelos: a diferença mostra se vale pagar mais pelo mais econômico.' },
    { question: 'O que conferir antes de comprar uma geladeira?', answer: 'Confira as medidas do local e do caminho até ele, a voltagem da tomada, o lado de abertura da porta e as condições de entrega da loja, como subida por escada.' },
  ],
}, notebooks: {
  heading: 'Como comparar notebooks para o seu uso',
  paragraphs: [
    'Para comparar notebooks, comece pelo uso. Navegar, estudar e editar textos pede menos do que programar, editar vídeos ou jogar. Definir isso antes evita pagar por desempenho que você não vai usar.',
    'No processador, olhe o modelo completo, e não só “Core i5” ou “Ryzen 5”. A mesma família tem versões de várias gerações, com desempenho diferente. O código ao lado do nome, como 1334U ou 7735HS, identifica qual é.',
    'Na memória, compare a quantidade de RAM e veja se dá para ampliar, porque em alguns modelos ela é soldada à placa. No armazenamento, confira a capacidade e o tipo: SSD é mais rápido que HD, e o eMMC, comum em modelos de entrada, costuma ser mais lento que um SSD NVMe.',
    'Para jogos e edição, confira se há placa de vídeo dedicada e qual é o modelo. Na tela, veja tamanho e resolução. Confira também o sistema: alguns notebooks são vendidos com Linux ou sem Windows, o que ajuda a explicar um preço menor.',
    buying,
  ],
  faq: [
    { question: 'Quanta memória RAM um notebook precisa ter?', answer: 'Para navegar, estudar e usar programas de escritório, 8 GB costumam atender. Para muitas abas abertas, programação, edição ou jogos, prefira 16 GB ou mais. Se comprar com menos, confira antes se a memória pode ser ampliada.' },
    { question: 'Qual a diferença entre SSD e eMMC?', answer: 'Os dois guardam arquivos sem partes móveis, mas o SSD costuma ser mais rápido e ter mais capacidade. O eMMC aparece em notebooks de entrada e atende a tarefas simples.' },
    { question: 'Notebook gamer serve para trabalhar e estudar?', answer: 'Serve, e com desempenho de sobra. Em troca, costuma ser mais pesado, fazer mais barulho e ter bateria que dura menos. Se você carrega o notebook todo dia, compare o peso antes de decidir.' },
    { question: 'Como comparar dois notebooks?', answer: 'Abra a página de comparação, escolha os dois modelos e veja lado a lado processador, memória, armazenamento, tela e preço. Confira se a versão do anúncio é a mesma da ficha, porque o mesmo nome pode ter várias configurações.' },
  ],
}, televisoes: {
  heading: 'Como comparar TVs para a sua sala',
  paragraphs: [
    'Para comparar TVs, comece pelo tamanho e pela distância do sofá. Meça também o móvel ou a parede: as polegadas indicam a diagonal da tela, e não a largura do aparelho.',
    'Na resolução, HD, Full HD e 4K indicam a quantidade de pontos da imagem. A diferença aparece mais em telas grandes e vistas de perto. Para aproveitar o 4K, o filme, a série ou o jogo também precisa estar nessa qualidade.',
    'No painel, LED, QLED e Mini LED usam luz por trás da tela. Na OLED, cada ponto tem luz própria e pode se apagar por completo, o que deixa o preto mais profundo. O nome da tecnologia não decide sozinho: brilho e processamento também variam entre modelos.',
    'O sistema define como você acessa os aplicativos. Confira se os que você usa estão disponíveis. Conte ainda as entradas HDMI para videogame, soundbar e decodificador, e veja a taxa de atualização em Hz se você joga ou assiste a esportes.',
    buying,
  ],
  faq: [
    { question: 'Qual a diferença entre QLED e OLED?', answer: 'A QLED usa uma luz atrás da tela e uma camada que melhora as cores, e costuma ter bom brilho para salas claras. Na OLED, cada ponto acende e apaga sozinho, o que dá mais contraste em ambientes escuros.' },
    { question: 'Qual tamanho de TV escolher?', answer: 'Depende da distância entre o sofá e a tela. Quanto mais longe você senta, maior pode ser a TV. Uma boa forma de testar é marcar na parede, com fita, a largura e a altura do modelo antes de comprar.' },
    { question: 'Vale a pena comprar uma TV 4K?', answer: 'Vale mais em telas grandes e para quem assiste a conteúdo em 4K. Em telas pequenas ou para TV aberta, a diferença é menor, e uma Full HD mais barata pode atender.' },
    { question: 'Como comparar duas TVs?', answer: 'Escolha os dois modelos na página de comparação e veja tamanho, resolução, painel, sistema, conexões e preço lado a lado. Confira o código completo do modelo, porque TVs de anos diferentes podem ter nomes parecidos.' },
  ],
} };
// Keep only what comes before the comma when it already names the model (it has a number).
export function pairName(value: string) {
  const name = displayName(value), start = name.split(',')[0].trim();
  return start.split(' ').length > 2 && /\d/.test(start) ? start : name;
}
export function categoryGuide(category: string, name: string, comparisons: any[]): CategoryGuide {
  const guide = guides[category] ?? { heading: `Como comparar ${name.toLocaleLowerCase('pt-BR')}`, paragraphs: ['Confira o modelo e a versão de cada oferta antes de comparar preços. As fichas mostram as informações cadastradas; capacidade, tamanho e voltagem podem variar entre versões da mesma linha.', buying] };
  // Stores list the details after a comma; two versions of one model share what comes before it and would read "X ou X".
  const pairs = comparisons.filter(item => item.category === category && item.products?.length === 2).map(item => ({ href: `/comparar/${item.id}`, names: item.products.map((product: any) => pairName(product.name)) as string[] })).filter(item => item.names[0] !== item.names[1]).slice(0, 6).map(({ href, names }) => ({ href, label: names.join(' ou ') }));
  return { ...guide, pairs };
}
