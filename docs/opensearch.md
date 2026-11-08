# OpenSearch do ComparaCel

## Estado da implementação

Instalação do zero validada com OpenSearch 3.9.0 oficial. Em 24/10/2026 o responsável redimensionou o servidor compartilhado de ComparaCel e Comprar Jogo para CPX32: 4 vCPU e 8 GB RAM. A implantação usa esse mesmo servidor, com heap de 1 GB e limite de container de 2 GB. Não iniciar esta configuração na antiga máquina de 4 GB.

O MySQL continua sendo a fonte oficial. OpenSearch é um índice reconstruível, sem links afiliados, usuários, cookies, credenciais ou conteúdo privado de contas. Não substitui o banco, não navega nas lojas e não gera links afiliados. Os anúncios externos continuam sendo coletados pela extensão/integrações.

Nesta entrega: busca textual com prioridades para GTIN, marca+MPN e modelos; classificação por atributos estruturados; recomendações de comparação; candidatos de fichas relacionadas no painel; união revisada de identidade exata; sincronização durável de alterações/exclusões. **Não há embeddings, busca vetorial, IA paga ou novas chamadas Gemini nesta implementação.** Essas etapas podem ser adicionadas depois de medir a qualidade das correspondências reais.

## Instalação no servidor compartilhado de 8 GB

1. Confirmar pelo sistema operacional o upgrade para 8 GB e 4 CPUs. Docker Engine e Compose são instalados pelos pacotes Ubuntu `docker.io` e `docker-compose-v2`.
2. Copiar `deploy/opensearch/compose.yaml` para `/opt/comparacel-opensearch/compose.yaml`.
3. Executar `docker compose up -d`; acompanhar `docker compose ps` e `curl --fail http://127.0.0.1:9200/_cluster/health`.
4. O volume `catalog-search` persiste o índice; limites: 1 GB de heap JVM e 2 GB para o container. Imagem fixada por versão e digest. Logs têm rotação.

Esta topologia usa **acesso exclusivamente local**. A porta é publicada somente em `127.0.0.1:9200`; o plugin HTTP de segurança está desabilitado porque o aplicativo acessa o serviço pela interface loopback do mesmo servidor. Não abrir 9200 no firewall, não alterar o bind para `0.0.0.0` e não usar esta configuração para exposição pública. Caso seja necessário acesso direto, usar a configuração de segurança/TLS própria do OpenSearch com certificados confiáveis e credencial restrita, em vez de expor esta instalação.

## Alternativa futura: servidor separado

O template `deploy/opensearch/comparacel-opensearch-tunnel.service` é instalado no servidor do site, depois de substituir `SEARCH_USER@SEARCH_HOST`. Criar usuário local `comparacel-search`, chave exclusiva de túnel e arquivo de hosts verificado em `/etc/comparacel-search/`. Confirmar a impressão digital do host por uma fonte confiável; não desabilitar StrictHostKeyChecking. O usuário remoto só precisa permitir encaminhamento para `127.0.0.1:9200`; restringir essa chave a esse destino.

O serviço encaminha `127.0.0.1:19200` no servidor do site para `127.0.0.1:9200` no servidor de busca. Os arquivos de chave devem pertencer ao usuário do serviço e ter permissão 0600. Ajustar permissões do diretório e known_hosts para esse usuário. Nenhuma chave privada deve entrar no repositório.

No servidor compartilhado não é necessário túnel. Configuração privada do Next (para a alternativa com túnel, usar porta 19200):

```dotenv
OPENSEARCH_ENABLED=true
OPENSEARCH_URL=http://127.0.0.1:9200
OPENSEARCH_INDEX=comparacel-products
OPENSEARCH_USERNAME=
OPENSEARCH_PASSWORD=
```

Alternativa: endpoint HTTPS remoto com certificado confiável e usuário/senha nas variáveis privadas. A integração recusa HTTP remoto e credenciais embutidas na URL. Não usar `NEXT_PUBLIC_`, não desligar validação de certificados e não usar conta admin pública no navegador. AWS SigV4 não está implementado; o cliente atual aceita autenticação Basic ou serviço privado via túnel.

## Ativação e sincronização

Depois de disponibilizar o serviço e publicar o código:

1. Conferir a saúde do container e o endpoint local.
2. Definir as variáveis privadas e reiniciar o frontend.
3. Como administrador, abrir **Integrações → Busca e união de produtos → Recriar índice de busca**.
4. Copiar `deploy/hetzner/catalog-search-sync.mjs` para `/var/www/comparacel-frontend/shared/`, instalar os templates service/timer correspondentes e ativar `comparacel-catalog-search-sync.timer`.
5. Conferir status do painel e sincronização das alterações. Publicações continuam sendo feitas no MySQL mesmo se o OpenSearch ficar indisponível.

Com OpenSearch habilitado, a camada de commit do banco grava uma entrada `catalogSearchQueue/{productId}` na **mesma transação** das alterações em produtos. O cron aplica até 50 itens por execução; tokens impedem apagar uma mudança mais recente que chegou durante a indexação. Uma fila de 1.000 alterações precisa de múltiplos ciclos; o painel permite sincronizar manualmente. Para maior volume, medir e ajustar batch/frequência em vez de aumentar a carga sem controle.

Recriações usam outro índice e só trocam o alias depois de todos os lotes confirmados. Uma falha mantém o alias anterior; o índice incompleto é removido. Recriação e flush usam uma mesma trava no banco para evitar perda de mudanças durante troca de alias. Índices completos anteriores são mantidos para reversão. Após confirmar a nova versão e manter uma anterior, remover índices antigos pelo endpoint administrativo do OpenSearch para evitar crescimento sem limite; nunca remover o índice que o alias atual aponta. Essa retenção exige operação administrativa explícita nesta versão.

Consultas têm timeout e recorrem ao catálogo principal quando a busca está desabilitada ou indisponível. Resultados candidatos são relidos do MySQL antes da entrega, evitando que registros excluídos, arquivados ou desativados sejam publicados por causa de um índice atrasado. A disponibilidade pública ainda depende de ofertas válidas na camada existente.

## União de fichas

No painel, escolher a ficha de origem, procurar relacionadas e abrir a prévia para um candidato classificado como mesmo produto. A ficha candidata é o **destino que permanece**. Confirmar atributos e divergências antes de unir.

A união exige permissões products.view, products.edit e products.delete. Identidade exata usa GTIN com checksum válido ou evidência compatível de marca/MPN/modelo, sem divergências conhecidas. Mesmo GTIN não ignora conflitos de capacidade, voltagem, cor, tamanho, geração ou condição. Nome igual ou pontuação do OpenSearch sozinhos não permitem unir.

A operação verifica revisões em transação, mantém campos editoriais do destino, acrescenta ofertas e especificações ausentes, migra vínculos de importação e registra cópias completas das duas fichas em `productMerges/{mergeId}`. A origem fica arquivada com `mergedInto`; não é apagada. URLs de produto anteriores redirecionam; comparações antigas usam aliases e redirecionam para o par canônico quando ainda há dois produtos distintos. Fichas arquivadas não podem ser republicadas ou excluídas pelo fluxo comum. O histórico de preços lê também os IDs incorporados. Favoritos salvos continuam no banco e a página da conta resolve os aliases para a ficha atual.

Campos técnicos divergentes fora dos identificadores ficam explícitos na prévia: o destino prevalece; a cópia original fica preservada no registro de união. Esta versão não reescreve reações/contadores de visitas de origem no destino e não oferece botão de desfazer; a restauração requer usar o registro de união e revisar os vínculos. Não executar união de produção como teste.

## Validação reproduzível

`npm test`, `npm run lint`, `npm run build -- --webpack`.

Teste real isolado: container `comparacel-opensearch-test`, somente localhost:19200, OpenSearch 3.9.0, heap 512 MB, limite de container 1,5 GB, sem volume persistente. `OPENSEARCH_TEST_URL=http://127.0.0.1:19200 node tests/opensearch-integration-smoke.mjs`. Usa produtos fictícios e limpa todos os índices de teste ao terminar. Não aponta para produção.

Validação concluída nesta sessão: 44 arquivos de testes Node passaram; TypeScript e build webpack passaram; lint sem erros (aviso preexistente popup.js). Integração contra OpenSearch 3.9.0 real passou, incluindo token de fila alterado durante flush. Teste Playwright `tests/catalog-search.spec.ts` passou no standalone local: candidato de variante diferente sem ação de união, prévia, confirmação obrigatória, permissões conferidas pela API, painel móvel sem overflow e zero erros JS. As requisições de gravação foram interceptadas no navegador; nenhuma ficha de produção foi unida. Screenshot local: `test-results/catalog-search-review-mobile.png`. O container e o servidor locais de teste são encerrados após a validação. A ativação de produção após o upgrade é registrada abaixo.

## Produção ativada em 24/10/2026

Release ativo: `/var/www/comparacel-frontend/releases/20261024-opensearch-v2`; anterior `20261024-performance` preservado. OpenSearch saudável, alias `comparacel-products` aponta para `comparacel-products-1792818576771-28390d54`, 2.826 documentos internos; catálogo público 2.464 produtos. Sincronização via `comparacel-catalog-search-sync.timer` a cada minuto, execução confirmada com `configured:true` e fila vazia. Nenhuma união real executada.

A prévia com OpenSearch habilitado identificou conflito static-to-dynamic por fetch sem cache nas recomendações. Corrigido encapsulando a consulta e os destinos de fichas unidas com `unstable_cache` e tag pública existente, preservando ISR. Build, TypeScript, testes focados e lint passaram. Validação final Chrome em produção: produtos com fichas completas, comparação de 271 caracteres, quatro respostas concorrentes 200 e zero erros JS. O painel passou também no domínio publicado com gravações interceptadas e confirmação obrigatória.

Verificação após ativação: ComparaCel e Comprar Jogo HTTP 200; porta 9200 somente loopback; container aproximadamente 1,43 GiB de 2 GiB; memória disponível do host cerca de 4,27 GiB; disco 12 GiB livres. Frontend sem reinícios no intervalo observado. Não representa garantia sob toda carga futura. Redis não foi instalado; MySQL continua sendo a fonte oficial.

Reversão do frontend: apontar `current` ao release anterior e reiniciar `comparacel-frontend`. A configuração privada anterior foi preservada em `/root/comparacel-production.env.before-opensearch` (0600). Se desativar esta integração, também parar o timer de sincronização e definir `OPENSEARCH_ENABLED=false`. Não remover o volume persistente para reverter o código.

## Análise em lote

O painel oferece **Analisar catálogo completo**, com grupos de 10 produtos e no máximo duas buscas concorrentes por requisição. Progresso, pausa após o lote atual e continuação ficam disponíveis enquanto a página permanece aberta. Pares são deduplicados por IDs em ordem canônica. A lista separa possíveis duplicidades (`same`) de similares para comparação (`similar`); variantes incompatíveis não entram na lista do lote. Nome parecido não confirma identidade. Resultados são exibidos 30 por vez para limitar o DOM.

API privada `POST /api/admin/catalog-search`, ação `batch`, aceita no máximo 10 IDs válidos e exige products.view. Relê as fichas no banco, omite arquivadas e categorias excluídas, e interrompe o lote quando a busca estiver indisponível, permitindo repetir sem avançar o progresso. A análise não escreve nem une fichas. A revisão de cada união continua exigindo permissões, confirmação e revisões atuais. Resultados/progresso são mantidos na memória da página nesta versão; fechar ou recarregar reinicia a análise.

Testes: limite de entrada, concorrência máxima, exclusão de arquivadas/variantes e falha recuperável; API privada; navegador confirma deduplicação do par A/B e B/A, progresso concluído e ausência de gravação durante análise, além da confirmação antes de unir.

Análise em lote publicada no release `20261024-opensearch-batch`. Prévia com produtos reais 200 e teste de 10 fichas somente leitura passou (251 ms naquele lote; não é garantia de duração total). Teste Chrome no domínio público passou com a ação batch simulada: progresso, deduplicação, nenhuma união durante busca e confirmação posterior. Nenhuma união de produção executada nestes testes.

## Extensão 1.9.0 — conferência das ofertas externas

`verifyExtensionOffer` confirma o produto ativo/curado, calcula identidade da ficha e da coleta e exige a presença da ficha entre os resultados do OpenSearch. Retorna decisão e disponibilidade; indisponibilidade ou identidade não comprovada impedem automação. A API autentica `verify-offer` e repete a conferência antes de gravar `mode:offer, automatic:true`. Não aceita Shopee nesta automação. Não acrescenta novo anúncio se já houver duas ofertas ativas da mesma loja; anúncios vinculados podem ser atualizados. Não substitui ou apaga os antigos para abrir vaga.

A identidade lê atributos do título e identificadores explicitamente rotulados em linhas da descrição (EAN/GTIN/UPC/MPN/código do fabricante/modelo). Não usa menções de modelos em texto comercial como comprovação. Identificadores múltiplos ambíguos impedem confirmação. O rebuild inclui a descrição somente para extrair identidade; o índice não recebe a descrição completa nesse campo, links afiliados ou dados privados.

Automação no navegador foi testada com lojas/API simuladas: percorre catálogo, confirma antes de salvar, limita a duas ofertas, ignora ASIN incerto, gera links nas três lojas, mantém checkpoints e não inclui Shopee. Testes unitários cobrem identidade insuficiente, variante, indisponibilidade, produto inativo e descrição publicitária. Nenhuma oferta real foi publicada pelos testes; contas e desafios das lojas dependem da sessão do Chrome do operador.

Extensão 1.9.1: gravações automáticas comprovadas atualizam também os campos técnicos presentes na coleta; campos ausentes permanecem. O atualizador em massa de anúncios já vinculados também solicita a atualização técnica após sua validação de identidade de anúncio. Campos editoriais/SEO e ofertas das demais lojas são preservados.

Execução geral continua após falhas individuais e registra pendências. Escritas transitórias têm retentativas limitadas e os produtos afetados têm uma segunda passagem; o contador de duas ofertas por loja é persistido entre passagens. Falhas repetidas suspendem temporariamente uma loja por 15 minutos. Não contorna login/CAPTCHA e não promete sucesso de anúncios bloqueados. Checkpoint evita acumular as coletas completas de todos os produtos; relatório guarda progresso, IDs de ofertas salvas, pendências por produto/loja e as mil ocorrências recentes. Permissão `power` solicita manter o sistema acordado durante a execução; página/Chrome devem permanecer abertos.
