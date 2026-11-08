// Differential oracle: execute the current TypeScript rule without any database.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import ts from 'typescript';
import { Timestamp } from 'firebase-admin/firestore';
const source = await readFile(resolve(import.meta.dirname, '../../lib/admin-unavailable-cleanup.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module:ts.ModuleKind.ESNext, target:ts.ScriptTarget.ES2022 } }).outputText
  .replace('"firebase-admin/firestore"', JSON.stringify(import.meta.resolve('firebase-admin/firestore')));
const { reconcileUnavailableOffers } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
let input = ''; for await (const chunk of process.stdin) input += chunk;
const hydrate = value => Array.isArray(value) ? value.map(hydrate) : value && typeof value === 'object'
  ? value.__comparacel_timestamp ? Timestamp.fromDate(new Date(value.__comparacel_timestamp)) : Object.fromEntries(Object.entries(value).map(([k,v])=>[k,hydrate(v)])) : value;
const normalize = value => value instanceof Timestamp ? { __comparacel_timestamp:value.toDate().toISOString() } : Array.isArray(value) ? value.map(normalize)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k,v])=>[k,normalize(v)])) : value;
console.log(JSON.stringify(JSON.parse(input).map(row=>normalize(reconcileUnavailableOffers(hydrate(row.data),row.now)))));
