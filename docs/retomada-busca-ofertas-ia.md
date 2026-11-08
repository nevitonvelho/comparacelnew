# Retomada: busca e substituição de ofertas com IA

Registro: 22/10/2026. O usuário quer retomar amanhã. Este documento é um plano; o motor de IA ainda não foi implementado.

## Pedido

Criar um motor de busca e substituição mais assertivo, usando IA e possivelmente RAG para identificar produtos iguais e similares. Usar o catálogo existente e correções humanas como referência. Não confundir produto similar com oferta do mesmo produto.

## Onde paramos

Comparacel: extensão publicada na versão 1.7.2. Download: https://comparacel.com.br/extensions/comparacel-collector.zip

A busca consulta Mercado Livre, Amazon e Magazine Luiza (vitrine magazinecomparacel), mostrando até três novos anúncios por loja. Não duplica ofertas já cadastradas. A comparação atual usa regras em discovery-core.js; ainda não há embeddings, RAG ou decisão por IA.

Correções recentes: termos curtos para busca Magazine; remoção da barra do sufixo regional do modelo na URL de busca; tentativa adicional em erro 500; comparação por código de modelo sem exigir todos os textos promocionais; contadores por loja para resultados lidos, já cadastrados, incompatíveis e internacionais.

Caso real ainda pendente: Philips Smart TV 32 HD 32PHG6910/78, HDR10, HDMI, USB, Dolby Audio, Wi-Fi.

Última imagem enviada pelo usuário:
- Mercado Livre: 48 anúncios lidos; 44 incompatíveis; 4 novos compatíveis; 3 exibidos.
- Amazon: 48 lidos; 1 compatível já cadastrado; 47 incompatíveis; nenhum novo exibido.
- Magazine: 7 lidos; todos classificados como incompatíveis; nenhum novo exibido.

Os títulos/URLs dos sete resultados Magazine e dos 47 descartados Amazon NÃO foram obtidos nesta sessão. Não assumir que todos os descartes estão corretos. Primeiro passo: expor ou registrar os candidatos e os motivos reais de rejeição para avaliar esse caso com evidência.

## Proposta de implementação

1. Capturar resultados reais das lojas, com título, URL, identificador, preço e características disponíveis; preservar evidências e motivos de descarte.
2. Estruturar identidade do produto: marca, família, modelo completo, sufixo regional, tamanho, armazenamento/capacidade, voltagem, cor, versão e condição. Não remover sufixos indiscriminadamente ao decidir equivalência.
3. Recuperar candidatos por busca textual e, se útil, embeddings. Usar catálogo e decisões humanas anteriores como contexto (RAG).
4. Classificar: mesmo produto; produto similar; incompatível; informação insuficiente. Exibir justificativa e atributos divergentes. A confiança precisa ser validada em exemplos reais, sem tratar uma nota gerada pela IA como certeza.
5. Aplicar regras de identidade para substituição: similar pode ser recomendado, mas não deve substituir automaticamente uma oferta de outro produto. Falta de informação exige revisão.
6. Revisão humana inicial e armazenamento das correções. Criar conjunto de avaliação com casos positivos e negativos reais antes de habilitar automação.
7. Separar decisões de correspondência da geração de links afiliados. Preservar link completo e conta correta; não inventar parâmetros afiliados com IA.

Começar pela TV Philips e depois avaliar outras categorias antes de ampliar para o catálogo todo. Definir custos e fornecedor da IA com o usuário quando necessário, após verificar integrações já existentes. Não foi autorizada contratação de serviço pago.

## Arquivos principais

- extensions/comparacel-collector/discovery-core.js: identidade, comparação de títulos e URLs de busca.
- extensions/comparacel-collector/discovery-reader.js: extração dos resultados e diagnósticos.
- extensions/comparacel-collector/discovery.js: fluxo, filtros, estatísticas, seleção, conferência e importação.
- extensions/comparacel-collector/collect.js: coleta das páginas individuais.
- lib/extension-products.ts: catálogo e ofertas para a extensão.
- app/api/extension/import/route.ts: API da extensão.
- extensions/comparacel-collector/discovery.test.mjs
- tests/extension-discovery-smoke.mjs
- tests/magalu-collector-smoke.mjs

## Cuidados ao retomar

Há muitas alterações locais de outras tarefas, inclusive SEO. Não desfazer nem sobrescrever alterações existentes. Seguir AGENTS.md e ler a documentação local relevante do Next antes de escrever código Next. Não alterar ofertas reais para testar. A extensão do ComprarJogo também existe, mas o caso pendente aqui é Comparacel; não presumir que este novo motor já foi aplicado lá.

## Frase para retomar

“Vamos continuar o motor de busca e substituição com IA. Leia docs/retomada-busca-ofertas-ia.md e comece pelo caso da TV Philips.”

## Atualização 24/10/2026 — extensão 1.8.0

Publicado somente o ZIP público, sem novo deploy do frontend. Busca em lote de 5/10/30 fichas com somente KaBuM, filtro do catálogo, pesquisa + coleta/afiliados sequenciais, cursor persistente e rascunhos por ficha. Login/verificação pausam; mesma ação retoma. Revisão de variante continua obrigatória antes de importar; nenhuma publicação automática. Não foi implementado motor de IA nem alterada a classificação por título.

Corrigido reconhecimento dos links KaBuM no catálogo da busca (antes caíam no fallback Mercado Livre). Testes unitários de descoberta/afiliados passaram; smoke Chrome com lojas simuladas passou, incluindo duas fichas em lote, isolamento de rascunhos, recuperação após reload e ausência de publicação na preparação. Portais reais dependem da sessão do usuário e ainda precisam de validação no Chrome dele.

Download HTTPS conferido contra o ZIP local. Backup remoto: /root/comparacel-collector-before-1.8.0.zip. O painel administrativo ainda contém texto 1.7.2; o ZIP servido é 1.8.0. Instalar extraindo na pasta da extensão existente e recarregar em chrome://extensions para manter conexão e armazenamento.

### Correção 1.8.1

A descoberta administrativa retornava rascunhos excluídos pela curadoria. A extensão agora cruza `/api/extension/import?discovery=1` com os IDs publicados de `/api/catalog` tanto ao carregar quanto antes de buscar/preparar/importar. Fila antiga não abre lojas para produto excluído; indisponibilidade do catálogo interrompe a operação. Badge do popup atualizado. Smoke Chrome com lojas simuladas passou, incluindo rejeição de adaptador em rascunho e seleção antiga, e ZIP 1.8.1 publicado com download HTTPS verificado.

### Limpeza solicitada pelo usuário

Excluídos do banco 861 produtos inativos reprovados pela política de curadoria e 861 documentos adminImportSources vinculados. Verificação final: zero rascunhos reprovados restantes, 2.445 ativos preservados, zero falhas. Rascunhos elegíveis preservados. Exclusão transacional com controle de revisão e registro adminAudit por ficha. Cópia privada de recuperação no servidor: /root/comparacel-kabum-import/deleted-excluded-drafts-1792811797748.json. Procedimento: delete-excluded-drafts.mjs; resultado: deleted-excluded-drafts-status.json. Arquivos de imagens não foram excluídos nesta operação.

### Correção 1.8.2 — lista persistida

A versão 1.8.1 validava antes de executar, mas ainda restaurava o seletor antigo ao abrir e preservava IDs excluídos na parte concluída do lote. Corrigido com reconcileCatalog: atualiza catálogo ao abrir, remove drafts/seleção/IDs ausentes, recalcula cursor e preserva revisões de produtos ativos. Smoke com lojas simuladas passou, incluindo abertura com adaptador já excluído e fila concluída antiga. Nova leitura do banco: zero rascunhos reprovados, zero vínculos correspondentes; 2.464 produtos ativos no momento da conferência (usuário segue editando o catálogo).
