import ts from 'typescript';
import { readFile } from 'node:fs/promises';
const source = ts.transpileModule(await readFile(new URL('../../lib/http.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
export const { ServerRequest, ServerResponse } = module;
