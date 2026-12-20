/** Offers really sent in the group. Change the date together with them; totals are calculated. */
export const sentOn = '19/12/2026';
export const offers = [
  { name: 'Geladeira Electrolux Duplex 260L DC35A', image: 'geladeira-electrolux-dc35a', before: 3699, now: 2184.05, off: 40, store: 'Mercado Livre', time: '11:23' },
  { name: 'Lava-louças Electrolux 8 serviços LB08E', image: 'lava-loucas-electrolux-lb08e', before: 3099, now: 1799, off: 41, store: 'Amazon', time: '11:06' },
  { name: 'Lavadora Midea Wave Agitator 13kg', image: 'lavadora-midea-13kg', before: 2489, now: 1557.9, off: 37, store: 'Mercado Livre', time: '11:21' },
  { name: 'Smart TV Vizzion 65" 4K Google TV', image: 'tv-vizzion-65', before: 3599, now: 2944.05, off: 18, store: 'Amazon', time: '11:15' },
  { name: 'Fritadeira Electrolux EAF30 4 litros', image: 'fritadeira-electrolux-eaf30', before: 649, now: 324.5, off: 50, store: 'Amazon', time: '11:03' },
  { name: 'Lavadora Philco 14kg PLR14B', image: 'lavadora-philco-14kg', before: 1798.95, now: 1510.4, off: 16, store: 'Amazon', time: '11:01' },
];
export const saved = offers.reduce((total, item) => total + item.before - item.now, 0);
export const photo = (name: string) => `/brand/grupo/${name}.webp`;
