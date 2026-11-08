import js from '@eslint/js';
import globals from 'globals';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', 'reports/**', 'test-results/**', 'playwright-report/**', 'backend-go/**', 'deploy/**'] },
  { ...js.configs.recommended, languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.node, ...globals.browser, FirebaseFirestore: 'readonly' } },
    plugins: { '@typescript-eslint': tsPlugin },
    rules: { ...tsPlugin.configs['eslint-recommended'].overrides[0].rules, ...tsPlugin.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] },
  },
];
