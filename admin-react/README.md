# Painel administrativo (React + Ant Design)

Interface do painel em `gerencia.comparacel.com.br/painel`. O Go continua dono das rotas, da sessão,
das permissões e da proteção CSRF: cada rota entrega uma página mínima com os dados em JSON
(`#admin-config`) e este aplicativo desenha a tela.

```sh
npm install
npm run build   # verifica os tipos e grava em backend-go/internal/adminui/assets/app
```

A pasta `assets/app` é versionada: a imagem Docker do Go a embute e não precisa de Node.
**Depois de mudar algo em `src/`, rode `npm run build` antes de compilar o Go.**

- `src/core.ts`: dados da página, chamadas à API, navegação sem recarregar, filas e aviso de alterações não salvas.
- `src/main.tsx`: tema da marca, menu e lista de telas. `src/pages/`: uma tela por arquivo.
- Tela nova: crie o arquivo, registre em `pages` e `groups` (`main.tsx`) e em `Modules` (`adminui/page.go`), com a permissão.
- A CSP só aceita scripts do próprio painel e estilos embutidos. Não importe arquivos `.css`; use `adminui/assets/admin.css`.
- Esconder um botão com `can()` é só conforto: a permissão que vale é a verificada no servidor.

Testes com Go, PostgreSQL e o serviço TypeScript reais: `backend-go/README.md`, "Ensaio do painel no navegador".
