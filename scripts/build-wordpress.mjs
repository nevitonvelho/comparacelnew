// Writes the generated files of the WordPress theme, so the blog follows the site: style sheet, footer and measurement.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { load } from 'cheerio';
const root = fileURLToPath(new URL('..', import.meta.url)), theme = root + 'wordpress/themes/comparacel/';
await mkdir(theme + 'assets', { recursive: true });
await writeFile(theme + 'assets/site.css', await readFile(root + 'frontend-astro/src/styles/site.css'));
const { build } = await import(pathToFileURL(createRequire(root + 'frontend-astro/package.json').resolve('vite')));
const output = await build({ configFile: false, root, logLevel: 'error', publicDir: false, build: { write: false, minify: true, lib: { entry: root + 'wordpress/analytics-entry.ts', formats: ['iife'], name: 'comparacelBlog' } } });
await writeFile(theme + 'assets/analytics.js', [output].flat()[0].output[0].code);
// The footer is plain HTML on the site: copied from a page, given as a file or an address.
const source = process.argv[2];
if (source) {
  const html = /^https?:/.test(source) ? await (await fetch(source)).text() : await readFile(source, 'utf8');
  const footer = load(html)('footer.site-footer');
  if (footer.length !== 1) throw new Error('Rodapé não encontrado em ' + source);
  const text = load(html).html(footer).replace(/<!--.*?-->/g, '').replace(/©\s*\d{4}/, "© <?php echo esc_html(wp_date('Y')); ?>");
  if ((text.match(/<\?/g) ?? []).length !== 1) throw new Error('O rodapé contém código inesperado.');
  await writeFile(theme + 'footer.php', `<?php defined('ABSPATH') || exit; // Gerado por scripts/build-wordpress.mjs ?>\n${text}\n<?php wp_footer(); ?>\n</body></html>\n`);
}
