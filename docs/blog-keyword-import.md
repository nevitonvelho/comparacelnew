# Pesquisa de palavras-chave para gerar artigos

Na aba **Pauta e IA** do editor Laravel, o campo **CSV exportado do Ubersuggest** aceita a exportação das palavras-chave de uma única página concorrente. O CSV de exemplo está em `tests/fixtures/blog-ubersuggest-keywords.csv`.

1. Importar um CSV UTF-8 com coluna `Keyword` ou `Palavra-chave` (até 200 KB, 100 termos, 1000 linhas). Vírgula ou ponto e vírgula, BOM, campos entre aspas e CRLF são aceitos.
2. Conferir a tabela e escolher **Usar como principal**, ou editar a palavra-chave principal manualmente. Assunto e palavra-chave só são preenchidos automaticamente se estiverem vazios.
3. Ajustar a pauta e selecionar/buscar produtos compatíveis. Gerar o artigo normalmente. A pesquisa é enviada junto à geração.
4. Conferir título, descrição, conteúdo, modelos selecionados e fontes antes de publicar. O resultado segue como rascunho sem revisão automática.

A importação é autenticada com `blog.manage`, usa a ação `import-keywords` de `blog/generate` e retorna antes de acessar catálogo, banco, cota diária ou OpenAI. Não gera artigo nem utiliza créditos de geração. O CSV fica apenas na sessão aberta do editor e deve ser importado novamente após recarregar. Limpar ou rejeitar uma importação remove o CSV utilizado nas próximas gerações.

A geração recebe termos e métricas validados, trata o CSV como dados não confiáveis, agrupa variações por intenção e evita repetição artificial, cópia e apresentação das estimativas do concorrente como fatos do Comparacel. Pesquisa web e fontes confirmadas continuam obrigatórias para artigos. A busca de produtos segue usando a pauta e o termo principal, para não misturar variações ou categorias indevidas.

Preparação técnica existente: páginas de artigo com canônico, metadados, BlogPosting e datas; sitemap lista artigos públicos. Esses recursos e a geração assistida não garantem rastreamento, indexação ou posição no Google.

## Validação e publicação

Testes do parser e das rotas cobrem formatos, limites, métricas ausentes, dados inválidos, autorização, importação sem geração/cota e encaminhamento da pesquisa. O teste de navegador `node tests/blog-editor-smoke.mjs` usa uma exportação representativa e respostas simuladas: prévia, escolha de termo, envio, remoção, arquivo inválido, rascunho preservado e celular. Não chama APIs pagas.

Publicado em 28/10/2026 na release `20261028-blog-keywords` do frontend, serviço privado e painel Laravel. A publicação atualizou o frontend (rota e gerador), o serviço privado `admin-integrations` (mesmos módulos compilados) e o overlay Laravel (template do editor, `admin.js` e `admin.css`). Preservar ambiente privado, banco e rascunhos existentes. Seguir `docs/hetzner-frontend.md` e conferir os diretórios ativos antes da ativação.


Publicação validada: hashes dos três pacotes conferidos no servidor; parser compilado testado sem geração paga; prévia privada do blog HTTP 200 antes da ativação; serviço privado com saúde autenticada HTTP 200 e rejeição HTTP 401 sem sessão. Serviços frontend, integrações e PHP-FPM ativos. Versões anteriores preservadas: frontend `20261028-product-gtin`, integrações `20261028-shopee-reuse`, API `20261026-model-context-final`. Configurações privadas, banco e artigos preservados. Suíte Node com 65 arquivos aprovados no sandbox e integrações aprovadas separadamente fora dele; build Webpack, TypeScript, lint e teste do editor em desktop/celular aprovados.

## Seleção manual de produtos por categoria

A aba **Produtos** inclui **Categoria do catálogo**, **Nome ou modelo (opcional)** e **Buscar no catálogo**. Trocar de categoria lista até 30 resultados com ofertas ativas. Também é possível buscar apenas pelo nome, sem categoria. Refine o nome/modelo para localizar outros itens. A seleção de até oito produtos e a palavra-chave do artigo são preservadas ao trocar os filtros.

A rota autenticada `blog/products` aceita `action: categories` para listar categorias cadastradas e `action: browse` com `category`/`query` para consultar o índice. Não depende da pauta. A categoria é um filtro exato no índice e é conferida novamente nos documentos atuais; itens sem ofertas ativas são removidos dos resultados. Consulta vazia sem categoria é rejeitada.

Verificação local: 32 testes de blog e busca aprovados, quatro de integrações, TypeScript, lint, build Webpack e teste de navegador com filtro de categoria e preservação da palavra-chave. Não houve geração paga.

Publicado em 28/10/2026 na release `20261028-blog-categories` (frontend, integrações e Laravel). Anterior `20261028-blog-keywords` preservada em todos os serviços. A consulta real somente leitura confirmou 29 categorias e 30 produtos ativos de Celulares, sem mistura de categorias. Prévia privada aprovada; saúde autenticada do serviço e proteção por sessão aprovadas; serviços ativos e aproximadamente 11 GB livres. Ambiente privado, artigos e catálogo preservados.

## Validação de fontes — 28/10/2026

Um erro real de geração registrou `research_sources` após resposta concluída para oito produtos. O registro anterior não guardava o subtipo da falha nem a resposta, portanto não permite atribuir a causa exata retrospectivamente.

A validação foi reforçada para reconhecer URLs consultadas em `web_search_call.action.sources`, anotações e ações concluídas `open_page`/`find_in_page`. Normaliza somente fragmentos e parâmetros conhecidos de rastreamento, preservando domínio, caminho e parâmetros funcionais. Fontes equivalentes repetidas são deduplicadas; URLs não verificadas continuam recusadas. Os registros passam a informar o subtipo da rejeição sem expor o artigo ou credenciais.

Documentação consultada: https://developers.openai.com/api/docs/guides/tools-web-search . Testes simulados cobrem rastreamento, fragmentos, fontes repetidas, páginas abertas, anotações e rejeição de outro domínio/caminho/parâmetro funcional. Build Webpack, TypeScript, lint e integrações aprovados. Um teste com a API real, usando dois consoles existentes, retornou rascunho não revisado, cinco seções e quatro fontes verificadas, sem salvar no blog. Essa resposta específica também tinha quatro correspondências exatas; ela comprova o funcionamento do fluxo, mas não reproduz a falha anterior com oito produtos.

Frontend e serviço privado publicados em `20261028-blog-source-fix`, mantendo `20261028-blog-categories` para reversão. API/painel continuam em `20261028-blog-categories`; nenhum asset do navegador mudou, permitindo nova tentativa sem recarregar e perder a pesquisa importada. Saúde autenticada e proteção por sessão aprovadas; serviços ativos e aproximadamente 11 GB livres.

## Citações legíveis nos artigos — 28/10/2026

O renderer `BlogContent` passa a interpretar referências Markdown HTTPS como links React em texto simples e nos nós de texto do editor. Isso corrige os artigos existentes sem regravar conteúdo ou gerar novamente. Rótulos permanecem escapados, destinos passam por `safeBlogUrl`, links existentes não recebem âncoras aninhadas e as fontes ao final do artigo são preservadas.

Testes de renderização passaram para texto simples, parágrafos do editor, listas, citações, PDFs com parênteses, links existentes e conteúdo inseguro. TypeScript, lint e build Webpack aprovados. O smoke de ofertas confirmou as novas citações e afiliados, mas falhou no teste de largura 768 px: o link preexistente `header-blog-link`/`header-guide-suffix` do cabeçalho ultrapassa a viewport; não declarar esse smoke completo aprovado. A mudança atual não alterou esse cabeçalho.

Frontend publicado na release `20261028-blog-citations`; anterior `20261028-blog-source-fix` preservada. Serviço de geração continua em `20261028-blog-source-fix`, API/painel em `20261028-blog-categories`. Nenhum artigo regravado. Prévia privada, saúde dos serviços e proteção por sessão aprovadas.
