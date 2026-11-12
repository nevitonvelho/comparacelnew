export type CatalogCuration = { eligible: boolean; category: string; reason: string };

// Match the item being sold, rather than compatibility terms later in its title.
export function curateCatalogProduct(name: string, category: string, strict = false): CatalogCuration {
  const title = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const excluded = /^(?:kit(?:s)? (?:de )?(?:reposicao|reparo|materiais)|peca(?:s)?\b|refil\b|filtro(?:s)?\b|escova(?:s)?\b|reservatorio\b|filamento\b|cartucho\b|toner\b|tinta\b|cabo(?:s)?\b|adaptador(?:es)?\b|abracadeira\b|conector\b|conversor\b|emenda\b|extensao\b|suporte\b|base\b|apoio\b|hub\b|dock\b|capa\b|pelicula\b|pulseira\b|carregador\b|power ?bank\b|bateria\b|pilha\b|mouse ?pad\b|tapete\b|mochila\b|bolsa\b|estojo\b|maleta\b|case\b|pasta termica\b|ventoinha\b|fan\b|kit (?:fan|ventoinha|cabo)\b|protetor (?:contra|de)\b|filtro de linha\b|regua\b|tomada\b|plug\b|ring light\b|tripe\b|gift ?card\b|cartao presente\b|vale.presente\b|antivirus\b|licenca\b|windows\b|microsoft (?:office|365)\b|coreldraw\b|album\b|figurinha\b)/;
  const otherAccessories = /^(?:mini adaptador|organizador de cabos|patch (?:cord|panel)|pdu\b|plate\b|caneta\b|folha de textura|iluminacao\b|luminaria\b|key light|injetor\b|dispositivo (?:contra surtos|protetor)|protetor eletronico|mesa (?:de apoio|multivisao)|cooler fan|controladora gamer para cooler|tela de monitoramento|kit com \d+ (?:fans?|ventoinhas?)|mcafee\b|oculos (?!vr\b))/;
  if (excluded.test(title) || otherAccessories.test(title) || category === "software-e-servicos") return { eligible: false, category, reason: "Acessório simples, consumível ou conteúdo digital fora do recorte do comparador." };
  const types: [RegExp, string][] = [
    [/^(?:apple watch|smart ?watch|relogio inteligente)\b/, "smartwatches"],
    [/^(?:fone(?:s)?(?: de ouvido)?|headset|headphone|earphone)\b/, "fones-de-ouvido"],
    // "Processador de alimentos" is a kitchen appliance, not a CPU: the catalogue
    // has no category for it, so leaving the title unmatched keeps it out of the
    // showcase instead of filing a blender under computer parts.
    [/^(?:memoria(?: ram)?|processador(?! de alimentos)|placa[ -]mae|placa de video|fonte(?: de alimentacao)?|air cooler|water ?cooler|gabinete)\b/, "componentes-de-computador"],
    [/^(?:ssd|hd(?: externo| interno)?|disco rigido|cartao (?:de memoria|micro ?sd|samsung|sandisk)|micro ?sd|storage|pen ?drive|armazenamento)\b/, "armazenamento"],
    [/^(?:notebook|macbook|laptop)\b/, "notebooks"],
    [/^(?:ipad|tablet|kindle)\b/, "tablets"],
    [/^(?:smartphone|celular|iphone)\b/, "celulares"],
    [/^(?:smart tv|tv|televisao|televisor)\b(?! box)/, "televisoes"],
    [/^(?:monitor)\b/, "monitores"],
    [/^(?:impressora|multifuncional|scanner)\b/, "impressoras"],
    [/^(?:mini pc|pc gamer|computador|desktop|all.in.one|imac|mac mini|mac studio)\b/, "computadores"],
    [/^(?:aspirador|robo aspirador)\b/, "aspirador-de-po"],
    [/^(?:cafeteira|maquina de cafe)\b/, "cafeteiras"],
    [/^(?:geladeira|refrigerador)\b/, "geladeiras"],
    [/^ar[ -]condicionado\b/, "ar-condicionado"],
    [/^(?:maquina de lavar|lavadora|lava e seca)\b/, "maquinas-de-lavar"],
    [/^(?:fogao|cooktop)\b/, "fogoes"],
    [/^(?:forno )?micro[ -]ondas\b/, "micro-ondas"],
    [/^liquidificador\b/, "liquidificador"],
    [/^(?:caixa de som|soundbar|home theater|microfone|projetor|receiver|amplificador|echo (?:dot|show|pop|studio)|toca discos|vitrola|torre de som)\b/, "audio-e-video"],
    [/^(?:roteador|access point|switch|repetidor|modem|sistema (?:wi.fi|mesh))\b/, "rede-e-conectividade"],
    [/^(?:camera|webcam|drone)\b/, "cameras-e-drones"],
    [/^(?:mouse|teclado|mesa digitalizadora|combo teclado|kit (?:teclado|mouse|multi teclado|gamer))\b/, "perifericos"],
    [/^(?:cadeira|mesa (?:gamer|de escritorio))\b/, "escritorio-e-cadeiras"],
    [/^(?:console|videogame|playstation [345]|nintendo switch|xbox series|controle|joystick|volante)\b/, "consoles-e-controles"],
    [/^(?:nobreak|estabilizador)\b/, "energia-e-protecao"],
  ];
  const type = types.find(([pattern]) => pattern.test(title));
  if (type) return { eligible: true, category: type[1], reason: "Tipo de produto identificado pelo item principal do título." };
  if (strict || ["games-e-acessorios", "informatica-e-acessorios"].includes(category)) return { eligible: false, category, reason: "Item sem tipo de aparelho comparável identificado; manter fora da vitrine até revisão." };
  return { eligible: true, category, reason: "Mantida a categoria editorial existente." };
}

// Listing words that make a store title a different product than a catalog
// entry naming the same model: accessories that mention it ("Capa iPhone 15",
// "Película Galaxy S24") and non-new condition. Unlike the title-prefix rules
// above they match anywhere, so only unambiguous words are listed here.
export function listingMarkers(title: string) {
  const text = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return {
    accessory: /\b(?:capas?|capinhas?|peliculas?|vidro temperado|protetor de tela|(?:carregador|fonte|cabo|case) para)\b/.test(text),
    notNew: /\b(?:usad[oa]s?|seminov[oa]s?|recondicionad[oa]s?|reembalad[oa]s?|vitrine|mostruario|open box|refurbished|renewed)\b/.test(text),
  };
}
