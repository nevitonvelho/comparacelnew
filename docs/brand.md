# Identidade visual ComparaCel

## Identidade 2026-11 (site público)

Logo com dois carrinhos e setas de troca, em preto `#0b0a12` e roxo `#5702e1`,
e tipografia Plus Jakarta Sans. O mesmo padrão é usado no app (`appcomparacel`).

- Cabeçalho branco com `public/brand/comparacel-logo.png` (logo escura, 640×102).
- Rodapé preto com `public/brand/comparacel-logo-light.png` (texto branco, símbolo roxo).
- Favicon `public/brand/comparacel-icon-2026-11.svg`, `frontend-astro/public/favicon.ico`,
  `icon.svg` e `apple-icon.png` com o símbolo dos carrinhos.
- Imagem de compartilhamento `public/brand/comparacel-social-2026-11.png` (1200×630).
- Fonte `public/brand/plus-jakarta-sans-latin.woff2` (variável 400–800, subconjunto latino, OFL).

Os nomes de arquivo novos evitam o cache de uma semana dos assets de marca.

| Cor | Valor | Uso |
| --- | --- | --- |
| Roxo | `#5702e1` | Ações principais, links, foco e destaques |
| Roxo escuro | `#4500b5` | Interação das ações principais |
| Lavanda | `#f2ebff` | Fundos suaves e navegação selecionada |
| Preto | `#0b0a12` | Texto principal, rodapé e botões secundários |
| Cinza | `#6a6875` | Texto de apoio |

Verde e vermelho continuam indicando estados funcionais (preço, sucesso e erro).
O mascote robô foi removido da home, de `/mais-acessados` e do topo das páginas de descoberta.
Painel de gerenciamento e extensão do Chrome ainda usam a identidade anterior, descrita abaixo.

## Identidade anterior (até 2026-10)

A identidade atual usa a logo branca e lima com duas setas, sobre fundo violeta. O arquivo oficial é preservado, sem redesenhar o símbolo ou alterar o nome. O site e o painel de gerenciamento compartilham as mesmas cores e a tipografia Inter local.

Desde a publicação do Astro em 01/11/2026, o site usa a imagem fornecida em
`logocomparacel.png`, servida como `/brand/comparacel-user-logo.png`, no
cabeçalho e rodapé de todas as famílias de páginas. A renderização preserva a
proporção com `object-fit: contain`, sem recorte ou ampliação que corte a marca.
O adaptador de imagem Astro também substitui a referência anterior nas páginas
que reutilizam componentes React. O painel mantém seus assets próprios abaixo.

| Cor | Valor | Uso |
| --- | --- | --- |
| Violeta | `#473bf0` | Cabeçalho, navegação, links e foco |
| Violeta escuro | `#3528cf` | Destaques de texto |
| Lima | `#d2fa52` | Ações principais e detalhes da marca |
| Lima ao passar o mouse | `#c0ed36` | Interação das ações principais |
| Fundo violeta claro | `#f0efff` | Navegação selecionada e destaques suaves |
| Azul escuro | `#081b30` | Textos e rótulos sobre o botão lima |

Verde e vermelho continuam indicando estados funcionais, como sucesso e erro. A logo branca aparece sobre violeta, com proporção preservada e o mesmo enquadramento do site.

## Arquivos

- `public/brand/comparacel-logo-2026.png`: logo atual para cabeçalho e rodapé.
- `public/brand/comparacel-social.png`: imagem padrão de compartilhamento.
- `app/icon.svg`, `app/favicon.ico` e `app/apple-icon.png`: marca compacta para navegador e tela inicial.
- `backend-go/internal/adminui/assets/logo-escuro.svg` e `logo-claro.svg`: logo do painel (menu e login) sobre fundo escuro e claro.
- `backend-go/internal/adminui/assets/icone.svg`: ícone da aba do painel.

Os estilos principais estão em `app/globals.css`; as páginas editoriais usam estilos escopados em `app/blog/blog.css`. O cabeçalho e o rodapé são os mesmos componentes de `app/components/site-shell.tsx` em todas as rotas.

## Verificação visual

Depois de compilar o projeto:

```bash
node tests/brand-ui-smoke.mjs
node tests/blog-ui-smoke.mjs
```

A conferência usa desktop e telas de 390 e 320 pixels, verifica o contraste das ações e produz capturas em `test-results/brand` e `test-results/blog`.

## Publicação

A identidade foi publicada em 22/10/2026 no projeto Vercel `comparacelnew`, em `https://comparacel.com.br`. O blog usa a mesma aplicação e assets da marca.

A checagem pública pode ser repetida com `node scripts/check-blog-production.mjs`; ela compara os arquivos da logo em produção com o asset local e verifica as páginas no navegador.


## Painel de gerenciamento

O painel usa cabeçalho violeta com a marca branca/lima, botões principais lima com texto escuro, navegação violeta e superfícies claras. A tela de login segue a mesma identidade. Os arquivos de marca são públicos, locais e versionados para evitar o cache da logo anterior. Em celulares, o link de volta ao site mantém o ícone e o nome acessível, preservando espaço para a logo e a saída da conta.

O painel é um aplicativo React + Ant Design em `admin-react/` (ver `admin-react/README.md`); o tema fica em `admin-react/src/main.tsx` e o restante do estilo, também usado no login, em `backend-go/internal/adminui/assets/admin.css`.

Publicado no painel em 25/10/2026, release Laravel `20261025-admin-brand`. Logo conferida pelo mesmo SHA-256 do arquivo oficial do site. Validação Laravel: 15 testes/168 assertions; conferência visual de dashboard, login e editor em desktop e larguras de 320 e 390 pixels.

## Extensão Chrome

A versão 1.9.7 usa a logo oficial em PNG, ícones de 16/32/48/128 px, cabeçalhos violetas, ações lima e Inter local nas páginas de coleta, atualização em lote e automação. Logo, ícones, fonte e licença são incluídos no ZIP; não há novas permissões nem dependência de CDN. Badges nas lojas preservam os estados funcionais e usam o foco violeta. Testes funcionais de afiliados, filas, automação e conferência visual de 320/390 px e desktop aprovados.

Pacote versionado: `/extensions/comparacel-collector-1.9.7.zip`; o endereço `/extensions/comparacel-collector.zip` continua entregando a versão atual. Na instalação manual, substitua os arquivos na mesma pasta e use Recarregar em chrome://extensions, preservando a chave e as filas salvas.

Extensão 1.9.8: Inter declarada explicitamente para corpo, títulos por herança, botões, inputs, selects e textareas. Os indicadores injetados nas lojas usam a mesma fonte local com família exclusiva `ComparaCel Inter`, sem alterar a tipografia das páginas das lojas. O manifesto expõe somente o WOFF2 às origens já usadas pelos indicadores. Conferência de `document.fonts` e fontes computadas dos componentes aprovada no navegador.

## Extensão e página do grupo (12/2026)

- Extensão: cores no início de `extensions/comparacel-collector/popup.css`; logo em `assets/logo.svg`. `listing.css` repete as cores porque roda nas páginas das lojas. O pacote em `public/extensions/` não leva testes nem README.
- `/grupo`: `frontend-astro/src/pages/grupo.astro`, `src/ui/Group.tsx` e `src/styles/group.css`. O convite do WhatsApp vem de `WHATSAPP_GROUP_URL` no ambiente do site (basta reiniciar para trocar). Tem Tag Manager (evento `entrar_no_grupo`) e não mostra anúncios.
