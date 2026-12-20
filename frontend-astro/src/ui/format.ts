export { storeLogo } from '../lib/catalog-ui';
import { categoryNames } from '../../../lib/product-model';
// Intl separates "R$" with a narrow space that differs between Node and browsers; normalize it so hydration matches.
export const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, '\u00a0');
export const day = (value: string | number, options: Intl.DateTimeFormatOptions = {}) => new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', ...options });
export const integer = (value: number) => value.toLocaleString('pt-BR');
export const label = (id: string) => categoryNames[id] || (id.charAt(0).toUpperCase() + id.slice(1)).replace(/-/g, ' ');
export const categoryIcon = (id: string) => ({ celulares: 'phone', notebooks: 'laptop', computadores: 'laptop', televisoes: 'tv', monitores: 'monitor', 'fones-de-ouvido': 'headphones', smartwatches: 'watch', 'consoles-e-controles': 'game', perifericos: 'mouse', 'componentes-de-computador': 'chip', armazenamento: 'storage', 'audio-e-video': 'speaker', 'cameras-e-drones': 'camera', 'rede-e-conectividade': 'wifi', 'energia-e-protecao': 'plug' } as Record<string, string>)[id] || 'appliance';
