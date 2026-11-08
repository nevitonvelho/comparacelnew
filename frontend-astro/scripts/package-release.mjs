import { createRequire } from 'node:module';
import { cp, mkdir, readdir, copyFile, mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

const base = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(join(base, 'package.json'));
const { nodeFileTrace } = require('@vercel/nft');
const output = await mkdtemp(join(tmpdir(), 'comparacel-astro-production-'));
const entries = await readdir(join(base, 'frontend-astro/dist/server'), { recursive: true });
const { fileList, warnings } = await nodeFileTrace(entries.filter(name => name.endsWith('.mjs')).map(name => 'frontend-astro/dist/server/' + name), {
  base, processCwd: join(base, 'frontend-astro'), ignore: ['**/tests/**', '**/.env*', 'data/**'],
});
for (const file of fileList) {
  if (/(?:^|\/)node_modules\/(?:next|@next|react|react-dom|@astrojs\/react)(?:\/|$)/.test(file)) throw new Error('Legacy framework dependency in Svelte runtime trace: ' + file);
  if (file.split('/').some(part => part.startsWith('.env'))) throw new Error('Environment file in runtime trace');
  const destination = join(output, file);
  await mkdir(join(destination, '..'), { recursive: true });
  await cp(join(base, file), destination, { dereference: false });
}
await cp(join(base, 'frontend-astro/dist'), join(output, 'frontend-astro/dist'), { recursive: true });
await copyFile(join(base, 'frontend-astro/package.json'), join(output, 'frontend-astro/package.json'));
const archive = output + '.tar.gz';
execFileSync('tar', ['-czf', archive, '-C', output, '.']);
await rm(output, { recursive: true, force: true });
console.log(JSON.stringify({ archive, files: fileList.size, warnings: warnings.size }));
