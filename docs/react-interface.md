# Interface pública em React + Ant Design

Substitui a interface Svelte descrita em `svelte-interface.md` (histórico).

- Astro continua responsável por rotas, metadados, dados estruturados, cache e APIs. A interface fica em `frontend-astro/src/ui`.
- `components/PageView.astro` escolhe a tela. Só o que tem `client:load` ou `client:visible` baixa JavaScript; rodapé, textos, ficha e ofertas chegam prontos em HTML.
- Identidade: `comparacel-identidade-visual/`. As cores ficam em `src/ui/theme.mjs` (Ant Design) e no `:root` de `src/styles/site.css`. O azul dos botões é `#1f6be0`, um tom abaixo do Azul Vibrante, para o texto branco atingir contraste AA.
- CSS do Ant Design: gerado no build por `scripts/build-antd-css.mjs`. **Ao usar um componente novo, inclua o nome em `components` no `theme.mjs`**; sem isso ele aparece sem estilo.
- Medição: `components/SiteIntegrations.astro` (Tag Manager, AdSense) e `lib/analytics.ts` (cliques, visualizações, UTM, Pixel). Link de loja deve usar sempre `OfferButton`, em `ui/parts.tsx`.
- Estado entre as partes da página (sessão, favoritos, seleção): `ui/store.ts`.

Testes: `npm test --prefix frontend-astro`, `node frontend-astro/tests/react.browser.mjs`, `node frontend-astro/tests/integrations.browser.mjs` e `npx playwright test tests/price-history-ui.spec.ts`.
