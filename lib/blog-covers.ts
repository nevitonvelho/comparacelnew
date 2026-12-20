/** Cover shown when an article has none. Kept out of the stored article: adding a real cover simply replaces it. */
export type DefaultCover = { path: string; alt: string };
const covers: { match: RegExp; file: string; alt: string }[] = [
  { match: /\b(celular|celulares|smartphones?|iphones?|tablets?)\b/, file: "celular-e-carregador", alt: "Ilustração de um celular ao lado de um carregador" },
  { match: /\b(casa|cozinha|eletrodomesticos?|eletroportateis|geladeiras?|refrigeradores|fog(?:ao|oes)|lavadoras?|lavar|lava|ar condicionado|climatizacao|cafeteiras?|micro ondas)\b/, file: "casa-e-cozinha", alt: "Ilustração de uma geladeira, um fogão e uma lavadora" },
  { match: /\b(eletronicos?|games?|consoles?|videogames?|tvs?|televisoes|notebooks?|informatica|energia|audio|fones?|perifericos)\b/, file: "eletronicos-e-games", alt: "Ilustração de uma TV e um controle de videogame" },
];
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function defaultBlogCover(category: string): DefaultCover {
  const text = plain(category), cover = covers.find(item => item.match.test(text));
  return { path: `/brand/capas/${cover?.file || "geral"}.webp`, alt: cover?.alt || "Ilustração de produtos lado a lado para comparação" };
}
/** Articles without a cover show the one of their category. */
export function withBlogCover<T extends { category: string; coverUrl: string; coverAlt: string }>(post: T, origin: string): T {
  if (post.coverUrl) return post;
  const cover = defaultBlogCover(post.category);
  return { ...post, coverUrl: origin + cover.path, coverAlt: cover.alt };
}
