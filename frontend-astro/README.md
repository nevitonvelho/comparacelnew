# Frontend Astro + React

Todas as interfaces públicas usam componentes React com Ant Design (Manrope nos títulos, Inter nos textos)
hospedada localmente. Astro cuida de SSR, rotas, metadados e APIs; não há integração
React ou Next no frontend. Home, catálogo e demais páginas compartilham exatamente
o mesmo cabeçalho e rodapé.

Arquitetura e validação em [docs/react-interface.md](../docs/react-interface.md).
Publicação e reversão em [docs/astro-production.md](../docs/astro-production.md).

## Executar

```sh
npm install
npm install --prefix frontend-astro
cp frontend-astro/.env.example frontend-astro/.env
npm run dev
```

As APIs de `server/api` executam no próprio Astro. Os adaptadores do backend Go
usam `LARAVEL_BACKEND_URL`, `LARAVEL_API_TOKEN` e `LARAVEL_SESSION_COOKIE`, com os
nomes legados preservados por compatibilidade. `SITE_ORIGIN` define a origem
pública das verificações CSRF. `PREVIEW_MODE=true` mantém noindex.

Para testes isolados, `CATALOG_PREVIEW_FILE` recebe um catálogo sanitizado e
`CONTENT_PREVIEW_FILE` recebe posts e stories sintéticos. Nunca incluir dados
privados, arquivos de ambiente ou tokens no pacote.

## Validar

```sh
npm run build
npm run check --prefix frontend-astro
npm run typecheck
npm test
npm test --prefix frontend-astro
node frontend-astro/tests/react.browser.mjs
npx playwright test tests/price-history-ui.spec.ts
node frontend-astro/scripts/package-release.mjs
```

As suítes de navegador locais usam Chromium e um backend simulado. Login Google
interativo real permanece uma validação separada. O empacotador rejeita dependências
React/Next no runtime e preserva as URLs existentes dos assets públicos.
