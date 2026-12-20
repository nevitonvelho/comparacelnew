// Extracts the Ant Design styles used by the site into one cacheable stylesheet.
import { createElement } from 'react';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { theme, components } from '../src/ui/theme.mjs';
const require = createRequire(import.meta.url);
const { ConfigProvider } = require('antd');
const exported = require('@ant-design/static-style-extract');
const extractStyle = exported.extractStyle ?? exported.default ?? exported;
const css = extractStyle({ includes: components, customTheme: node => createElement(ConfigProvider, { theme: { ...theme, zeroRuntime: false } }, node) });
if (!css.includes('.ant-btn') || !css.toLowerCase().includes('#1f6be0')) throw new Error('Ant Design styles were not extracted with the site theme');
await writeFile(new URL('../src/styles/antd.generated.css', import.meta.url), css);
console.log(`antd css: ${(css.length / 1024).toFixed(0)} KB`);
