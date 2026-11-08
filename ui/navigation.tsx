import { createContext, useContext } from 'react';
export const LocationContext = createContext({ pathname: '/', search: '' });
export const usePathname = () => useContext(LocationContext).pathname;
export const useSearchParams = () => new URLSearchParams(useContext(LocationContext).search);
export const useRouter = () => ({ push: (path: string, _options?: { scroll?: boolean }) => location.assign(path), replace: (path: string, _options?: { scroll?: boolean }) => location.replace(path), refresh: () => location.reload(), back: () => history.back(), forward: () => history.forward(), prefetch: () => Promise.resolve() });
export function notFound(): never { throw new Error('ASTRO_NOT_FOUND'); }
export function redirect(path: string): never { throw new Error(`ASTRO_REDIRECT:${path}`); }
export const permanentRedirect = redirect;
