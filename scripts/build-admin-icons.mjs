import { writeFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as remix from '@remixicon/react';

const icons = {
  dashboard: 'RiDashboardLine', products: 'RiBox3Line', precos: 'RiPriceTag3Line',
  blog: 'RiArticleLine', seo: 'RiLineChartLine', extensao: 'RiPuzzleLine',
  importar: 'RiDownload2Line', integracoes: 'RiGitMergeLine', awin: 'RiLinkM',
  categorias: 'RiLayoutGridLine', marcas: 'RiPriceTagLine', lojas: 'RiStore2Line',
  atividade: 'RiHistoryLine', usuarios: 'RiGroupLine', external: 'RiArrowRightUpLine',
  logout: 'RiLogoutBoxRLine', arrow: 'RiArrowRightLine',
};
let view = '{{-- Remix Icon, generated from @remixicon/react by scripts/build-admin-icons.mjs. Remix Icon License 1.0. --}}\n@switch($name)\n';
for (const [name, component] of Object.entries(icons)) {
  if (!remix[component]) throw new Error(`Remix Icon missing: ${component}`);
  const svg = renderToStaticMarkup(createElement(remix[component], { className: 'ri-icon', size: 20, 'aria-hidden': 'true', focusable: 'false' }));
  view += `@case('${name}')${svg}@break\n`;
}
view += '@endswitch\n';
await writeFile(new URL('../deploy/laravel-admin/resources/views/admin/icon.blade.php', import.meta.url), view);
console.log(`Generated ${Object.keys(icons).length} Remix icons for Blade.`);
