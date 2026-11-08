import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import svelte from '@astrojs/svelte';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { loadEnv } from 'vite';
const env = { ...loadEnv(process.env.NODE_ENV || 'production', fileURLToPath(new URL('./', import.meta.url)), ''), ...process.env };
const publicKeys = ['NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_APP_ID', 'NEXT_PUBLIC_GTM_ID', 'NEXT_PUBLIC_SITE_URL', 'SITE_CONTACT_EMAIL'];

export default defineConfig({
  site: 'https://comparacel.com.br',
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [svelte()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    define: Object.fromEntries(publicKeys.map(key => [`process.env.${key}`, JSON.stringify(env[key] || '')])),
    resolve: {
      dedupe: ['svelte'],
      alias: {
        '@': fileURLToPath(new URL('../', import.meta.url)),
        'server-only': fileURLToPath(new URL('./src/compat/server-only.ts', import.meta.url)),
      },
    },
  },
});
