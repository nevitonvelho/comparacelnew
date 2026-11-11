/** Picks an icon that matches a specification name, so comparison highlights are not all the same chip. */
const rules: [RegExp, string][] = [
  [/inclu|acompanha|conteudo da embalagem|componentes|itens/, 'box'],
  [/sensibilidade|impedancia|driver|cancelamento de ruido|fone/, 'headphones'],
  [/tela|display|polegada|resolucao|taxa de atualizacao|brilho|painel/, 'monitor'],
  [/^cor\b|^cores\b|acabamento/, 'palette'],
  [/memoria ram|\bram\b|memoria de video|tipo de memoria|\bvram\b/, 'memory'],
  [/armazenamento|\bssd\b|\bhd\b|memoria interna|capacidade de memoria/, 'storage'],
  [/placa de video|\bgpu\b|grafic/, 'game'],
  [/processador|\bcpu\b|chipset|nucleo|frequencia|socket|formato da placa/, 'chip'],
  [/sistema operacional|software|android|\bios\b|windows/, 'window'],
  [/bateria|autonomia|\bmah\b|carregamento|duracao/, 'battery'],
  [/\bpeso\b/, 'weight'],
  [/dimens|altura|largura|profundidade|comprimento|tamanho/, 'ruler'],
  [/camera|megapixel|lente|zoom/, 'camera'],
  [/wi-?fi|bluetooth|conectiv|conexao|interface|sem fio|\busb\b|porta|\bnfc\b|\b5g\b|\b4g\b|rede|hdmi/, 'wifi'],
  [/\bsom\b|audio|alto-?falante|caixa de som|\bdb\b/, 'speaker'],
  [/potencia|voltagem|tensao|watt|energia|consumo|alimentacao/, 'plug'],
  [/agua|\bip\d|resistencia a|vedacao/, 'droplet'],
  [/garantia|certifica|anatel|numero de serie|seguranca/, 'shield'],
  [/botoes|teclas|teclado|mouse/, 'mouse'],
  [/^marca$|fabricante|modelo|linha|referencia|ean|gtin|codigo/, 'tag'],
];
export function specIcon(name: string): string {
  const key = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return rules.find(([pattern]) => pattern.test(key))?.[1] ?? 'sparkles';
}
