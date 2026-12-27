// "Neste guia": closed on small screens, so the text comes first, and marking the section being read.
(() => {
  const toc = document.querySelector('.b-toc');
  if (!toc) return;
  const wide = matchMedia('(min-width:1000px)'), fit = () => { toc.open = wide.matches; };
  fit();
  wide.addEventListener('change', fit);
  toc.querySelector('summary').tabIndex = wide.matches ? -1 : 0;
  const links = [...toc.querySelectorAll('a')], titles = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1))));
  const mark = () => {
    const now = titles.findLastIndex(title => title && title.getBoundingClientRect().top < 140);
    links.forEach((link, n) => n === now ? link.setAttribute('aria-current', 'location') : link.removeAttribute('aria-current'));
  };
  let waiting = false;
  addEventListener('scroll', () => { if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; mark(); }); } }, { passive: true });
  mark();
})();
