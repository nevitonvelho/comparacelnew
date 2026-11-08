export function initPageLoading() {
  const pending = () => { document.documentElement.dataset.pageLoading = 'navigation'; };
  const clear = () => { delete document.documentElement.dataset.pageLoading; };
  const isPage = (url: URL) => url.origin === location.origin && /^https?:$/.test(url.protocol)
    && !/^\/(api|admin|extensions|brand|_astro)(?:\/|$)/.test(url.pathname)
    && !/\.(?:xml|json|txt|zip|pdf|png|webp|jpg|svg)$/i.test(url.pathname)
    && (url.pathname !== location.pathname || url.search !== location.search);
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    if (isPage(new URL(link.href, location.href))) pending();
  });
  document.addEventListener('submit', event => {
    const form = event.target;
    if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.method !== 'get') return;
    const submitter = event instanceof SubmitEvent ? event.submitter : null;
    const target = submitter?.getAttribute('formtarget') || form.target;
    if (target && target !== '_self') return;
    const url = new URL(submitter?.getAttribute('formaction') || form.action, location.href);
    const query = new URLSearchParams();
    for (const [key,value] of new FormData(form)) if (typeof value === 'string') query.append(key,value);
    url.search = query.toString();
    if (isPage(url)) pending();
  });
  // Native history can restore the old DOM, including its pending state.
  window.addEventListener('pageshow', clear);
}
