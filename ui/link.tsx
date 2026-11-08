import { forwardRef, type AnchorHTMLAttributes } from 'react';
type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string | { pathname?: string; query?: Record<string, string> }; prefetch?: unknown; replace?: boolean; scroll?: boolean; onNavigate?: unknown };
export default forwardRef<HTMLAnchorElement, Props>(function Link({ href, prefetch, replace, scroll, onNavigate, ...props }, ref) {
  const url = typeof href === 'string' ? href : `${href.pathname || '/'}${href.query ? '?' + new URLSearchParams(href.query) : ''}`;
  return <a {...props} href={url} ref={ref} />;
});
