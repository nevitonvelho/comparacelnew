import {conversionPayload,type ConversionEvent} from '../../../lib/conversion-events';
import {AFFILIATE_CLICK_EVENT,OFFER_REDIRECT_PATH,UTM_KEYS,pixelParameters} from '../../../lib/affiliate-click';
// Plain script: measurement never waits for, nor depends on, the interface framework.
export function initAnalytics() {
    const pathname=location.pathname;const seen=new Set<string>();
    const watched = new WeakSet<Element>();
    const target = window as Window & { dataLayer?: Record<string, unknown>[]; fbq?: (...args: unknown[]) => void };
    // Keep the landing page's campaign tags for the session so each click can be
    // attributed to the ad that brought the visitor, even pages later.
    const utmKey = 'comparacel-utm';
    try {
      const landing = new URLSearchParams(location.search);
      const tags = Object.fromEntries(UTM_KEYS.flatMap(key => landing.get(key) ? [[key, landing.get(key)!.slice(0, 100)]] : []));
      if (Object.keys(tags).length) sessionStorage.setItem(utmKey, JSON.stringify(tags));
    } catch { /* storage blocked: clicks are still recorded without campaign tags */ }
    function campaign(): Record<string, string> {
      try { return JSON.parse(sessionStorage.getItem(utmKey) || '{}'); } catch { return {}; }
    }
    // The second click of a double click (detail > 1) is the same intent: reuse
    // the event id so neither Meta nor our click table counts it twice.
    let last: { link: Element; id: string } | null = null;
    function affiliateClick(link: HTMLAnchorElement, detail: number) {
      const repeated = detail > 1 && last?.link === link;
      const eventId = repeated ? last!.id : crypto.randomUUID();
      last = { link, id: eventId };
      const context = link.closest<HTMLElement>("[data-page-type]")?.dataset.pageType;
      const payload = conversionPayload('affiliate_click', { ...link.dataset, pageType: context }, pathname);
      const url = new URL(link.href, location.href);
      // The server records the click and sends the Conversions API copy with the
      // same id only for our redirect; direct store links get the browser event only.
      if (url.origin === location.origin && url.pathname === OFFER_REDIRECT_PATH) {
        url.searchParams.set('eid', eventId);
        url.searchParams.set('pt', payload.page_type);
        for (const key of UTM_KEYS) url.searchParams.delete(key);
        for (const [key, value] of Object.entries(campaign())) if ((UTM_KEYS as readonly string[]).includes(key)) url.searchParams.set(key, value);
        link.href = url.pathname + url.search;
      }
      if (repeated) return;
      // GTM keeps receiving the same affiliate_click event; `store` mirrors
      // `merchant` under the Pixel's parameter name for GTM variables.
      target.dataLayer ??= [];
      target.dataLayer.push({ ...payload, store: payload.merchant, event_id: eventId });
      // The Pixel itself is loaded by GTM. This is the only AffiliateClick call:
      // no GTM tag may send it too, or Meta receives each click twice.
      target.fbq?.('trackCustom', AFFILIATE_CLICK_EVENT, pixelParameters({
        productId: payload.product_id, productName: payload.product_name, merchant: payload.merchant,
        offerId: payload.offer_id, position: payload.button_position, pageType: payload.page_type,
      }), { eventID: eventId });
    }
    if (document.getElementById('google-tag-manager')) {
      target.dataLayer ??= [];
      target.dataLayer.push({event:'comparacel_page_view',page_path:pathname+location.search,page_location:location.href,page_title:document.title});
    }
    function send(event: ConversionEvent, element: HTMLElement) {
      target.dataLayer ??= [];
      const context = element.closest<HTMLElement>("[data-page-type]")?.dataset.pageType;
      target.dataLayer.push(conversionPayload(event, { ...element.dataset, pageType: context }, pathname));
    }
    function click(event: MouseEvent) {
      if (event.type === "auxclick" && event.button !== 1) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-affiliate-link]") : null;
      if (link) affiliateClick(link, event.detail);
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.1) continue;
        const element = entry.target as HTMLElement;
        const event = element.dataset.analyticsView as ConversionEvent;
        const key = [event, element.dataset.productId, element.dataset.offerId, element.dataset.comparisonId].join(":");
        if (!seen.has(key)) { seen.add(key); send(event, element); }
        observer.unobserve(element);
      }
    }, { threshold: 0.1 });
    function watch(root: ParentNode) {
      const elements = [...root.querySelectorAll<HTMLElement>("[data-analytics-view]")];
      if (root instanceof HTMLElement && root.matches("[data-analytics-view]")) elements.push(root);
      for (const element of elements) {
        if (watched.has(element)) continue;
        watched.add(element);
        const event = element.dataset.analyticsView;
        if (event === "offer_view") observer.observe(element);
        else if (event === "product_view" || event === "comparison_view") {
          const key = [event, element.dataset.productId, element.dataset.comparisonId].join(":");
          if (!seen.has(key)) { seen.add(key); send(event, element); }
        }
      }
    }
    watch(document);
    const mutations = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof HTMLElement) watch(node);
    });
    mutations.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", click, true);
    document.addEventListener("auxclick", click, true);
}
