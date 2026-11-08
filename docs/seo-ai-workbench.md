# Auditoria e correção de SEO com OpenAI

No painel SEO, abra uma página em **Revisar**.

- **Auditar página publicada** consulta o HTML servido pelo domínio configurado em `NEXT_PUBLIC_SITE_URL`, robots.txt e sitemap.xml. Examina HTTP, título, descrição, canonical, diretivas noindex, H1/H2, ALT, imagens responsivas, JSON-LD e metadados sociais. Testa até cinco links internos de fichas/comparações usando HEAD. Verifica duplicidade exata nos primeiros 500 produtos e 500 comparações; quando a consulta é limitada, não afirma cobertura completa.
- **Gerar sugestão com OpenAI** prepara um rascunho completo ou por grupo de campos, sem publicar.
- **Corrigir e aplicar com IA** audita, usa os fatos do cadastro e as consultas do Search Console quando disponíveis, gera conteúdo e aplica título, resumo, introdução, tags, frase-chave, ALT por produto, seções H2 e links internos. Exige os campos completos e valida os links contra os destinos derivados dos produtos e do catálogo. Usa `OPENAI_API_KEY` e o modelo configurado em `OPENAI_MODEL` no servidor.

Cada aplicação preserva a versão anterior no histórico e invalida os caches públicos. O fingerprint e a transação impedem sobrepor alterações concorrentes. O site não impõe teto diário de gerações. Há um intervalo de 30 segundos entre gerações da mesma página; cotas e erros do provedor OpenAI continuam sendo respeitados. Páginas diferentes podem ser processadas em sequência; salvar uma sugestão pronta não usa a cota de IA. O painel oferece processamento em lote pelo navegador; não há execução agendada no servidor.

A auditoria retornada pela correção é anterior à aplicação e aparece identificada como tal. Faça nova auditoria para conferir o HTML publicado. Erros técnicos não são marcados como resolvidos pela geração de texto. Falha de validação ou geração não publica conteúdo parcial. O schema enviado à OpenAI inclui limites de tamanho, quantidade de itens e caminhos internos permitidos. A resposta passa por validação de campos e checklist em conjunto; se necessário, são feitas até duas revisões automáticas na mesma ação, com o motivo exato da falha. Textos longos não são truncados para passar na validação.

## Limites explícitos

A auditoria é uma leitura de HTML, sem execução de JavaScript. A leitura de robots.txt detecta bloqueios simples de User-agent: * e exige validação para regras específicas; não confirma indexação. A presença de schema não confirma elegibilidade para resultados avançados. Links são verificados por amostra, sem seguir redirecionamentos. Core Web Vitals, backlinks, todos os arquivos de um sitemap index e validação factual independente não são medidos. Imagens não são enviadas à OpenAI: ALT usa a identidade do produto e deve corresponder à imagem real. A ferramenta não inventa testes, avaliações, preços ou especificações.

## Ajustes técnicos no projeto

Comparações salvas em seoPages passam a integrar o sitemap, desde que ambos os produtos sejam públicos e da mesma categoria. O H1 da comparação identifica os dois produtos. O ALT editorial também é usado na imagem de Open Graph. Seções são renderizadas como H2 e texto React, sem HTML gerado pela IA. Links são internos e limitados ao contexto da página.

## Referências

- https://rankmath.com/kb/seo-analysis/
- https://rankmath.com/kb/seo-meta-tags/
- https://rankmath.com/kb/image-seo/
- https://yoast.com/site-structure-the-ultimate-guide/
- https://developers.openai.com/api/docs/guides/structured-outputs

## Otimização em lote

Na lista de páginas, aplique os filtros e use **Preparar otimização em lote**. Por padrão, a fila inclui páginas ativas com nota básica abaixo de 100. A opção **Todas as páginas ativas dos filtros** também inclui notas 100 para conferir os campos editoriais adicionais, pulando as já completas. A fila respeita a ordem do relatório e abrange todos os resultados filtrados, inclusive os ainda não exibidos pela paginação. Confira a quantidade e clique **Iniciar e salvar automaticamente**.

A fila lê o fingerprint atualizado de cada página, pula campos editoriais já completos e chama a mesma rota autenticada de correção e aplicação. Uma página é processada por vez. Erros individuais ficam na lista e não bloqueiam as demais; falhas de sessão, configuração, servidor ou cota da OpenAI pausam a fila. Uma espera curta por repetição da mesma página pode ser aguardada automaticamente, com uma tentativa adicional.

**Pausar após esta página** conclui a requisição atual antes de pausar; **Retomar fila** continua pelas pendências. Também é possível remover pendências ou tentar novamente as páginas com falha. A fila é guardada no localStorage deste navegador, separada pelo usuário, sem tokens ou conteúdo gerado. Uma fila recuperada nunca inicia sozinha. Páginas cuja execução foi interrompida são conferidas; conteúdo completo é pulado e situações incertas pedem revisão antes de tentar novamente. Quando disponível, Web Locks impede executar a fila em duas abas simultaneamente.

Mantenha a aba aberta durante a execução. Fechar o navegador interrompe a continuação da fila; uma requisição já enviada pode terminar no servidor. Recuperar a fila não repete automaticamente páginas concluídas. O processamento editorial não inventa dados ausentes e não corrige problemas técnicos de infraestrutura.

Modelo padrão: `gpt-5.4-mini`, configurável com `OPENAI_MODEL` ou `OPENAI_SEO_MODEL`. A Responses API recebe esquema JSON estrito e `store: false`. A migração preserva validação editorial, revisão automática limitada, fingerprint, histórico e regras de aplicação.
