import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Ant Design names its icons in English ("save Salvar artigo" for screen readers).
// Every icon here sits next to a text or inside a labelled control: hide them.
const silentIcons = {
  name: 'silent-icons',
  transform(code: string, id: string) {
    if (!/@ant-design\/icons\/es\/components\/AntdIcon(Light)?\.js/.test(id)) return;
    const next = code.replace(/role: "img",\s*"aria-label": icon\.name/, '"aria-hidden": true');
    if (next === code) throw new Error('@ant-design/icons mudou: revise silentIcons em vite.config.ts');
    return { code: next, map: null };
  },
};

// The bundle is embedded in the Go binary and served under /painel/assets/app/.
// The panel's CSP allows only same-origin scripts and inline styles, so no CSS
// file may come out of this build: antd injects its own, the rest is admin.css.
export default defineConfig({
  base: '/painel/assets/app/',
  publicDir: false,
  plugins: [silentIcons, react()],
  build: {
    outDir: '../backend-go/internal/adminui/assets/app',
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: 'src/main.tsx',
      output: { entryFileNames: 'app-[hash].js', chunkFileNames: 'c-[hash].js' },
    },
    manifest: 'manifest.json',
  },
});
