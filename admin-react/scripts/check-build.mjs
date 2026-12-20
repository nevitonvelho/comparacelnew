// Fails the build if it produced something the panel cannot serve.
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../../backend-go/internal/adminui/assets/app/', import.meta.url);
const files = readdirSync(dir);
const unexpected = files.filter(name => name !== 'manifest.json' && !/^(app|c)-[\w-]+\.js$/.test(name));
if (unexpected.length) throw new Error(`Arquivos não suportados no painel: ${unexpected.join(', ')}`);
const entry = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'))['src/main.tsx'];
if (!entry?.isEntry) throw new Error('Entrada do painel não encontrada no manifest.');
console.log(`Painel compilado: ${entry.file} e ${files.length - 2} partes.`);
