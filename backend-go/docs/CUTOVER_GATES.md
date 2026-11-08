# Critérios de corte e pendências verificáveis

O corte usa janela com escritores suspensos e snapshot final completo. Não há
CDC nem reaplicação incremental em banco ocupado. Os relatórios locais não
autorizam a troca de tráfego ou o desligamento da origem.

## Escritores a inventariar no ambiente de destino

O repositório contém timers `comparacel-awin-sync`, `comparacel-cleanup` e
`comparacel-catalog-search-sync`, além do frontend e do serviço privado
`comparacel-admin-integrations`. O inventário real também deve incluir filas
Laravel/Supervisor/systemd, cron do sistema/usuário, extensões, coletores,
requisições públicas de métricas/reação e autenticação/sessões. A lista do
repositório não comprova que esses são todos os processos instalados.

`WRITES_ENABLED=false` bloqueia mutações documentais, mas não substitui o freeze:
autenticação/sessões também gravam, e jobs já em andamento precisam terminar.
Um freeze válido impede novas entradas e novas tarefas, espera requisições
ativas, drena filas e só depois suspende consumidores. Não parar o consumidor
antes de drenar. Não abrir dois conjuntos de escritores ao mesmo tempo.

## Ordem da janela

1. Registrar release, build Next, configuração criptográfica, processos/timers
   ativos e destino anterior da API. Guardar somente em diretório privado.
2. Bloquear entradas que possam gravar, inclusive login e coletores; suspender
   agendamento; aguardar o fim de operações administrativas. Conferir que não
   há conexões de escrita ou tarefas novas. Não usar apenas uma página de aviso
   no painel: endpoints internos e cron também precisam estar suspensos.
3. Drenar filas e invalidações; investigar jobs falhos/desconhecidos. Suspender
   consumidores após a drenagem. Registrar contagens/horário do freeze.
4. Capturar backup/snapshot e mídia finais com a origem congelada; verificar
   manifestos e checksums. Carregar PostgreSQL novo e mídia separada. Nunca
   reutilizar um banco de ensaio ou presumir que o snapshot de 31/10 é atual.
5. Repetir paridade, contas/permissões, URLs/SEO/imagens e fluxo administrativo
   na topologia candidata, com escrita pública ainda fechada. Registrar os
   digests das imagens e IDs do snapshot/build efetivamente testados.
6. Trocar a origem interna da API somente após aprovação explícita do corte.
   Conferir saúde e leitura; habilitar um único conjunto de escritores/timers.
7. Observar erros/latência e funções de negócio durante a janela acordada.
   Preservar Laravel, MySQL, snapshots, mídia e journal.

## Retorno

Antes de qualquer escrita PG, pode-se voltar ao Laravel congelado e reabrir
somente seus escritores. Após escritas PG, congelar novamente, drenar a outbox,
exportar candidato completo PG/mídia, restaurar em MySQL vazio compatível e
validar no Laravel antes de voltar. O CLI de restauração atual é restrito a
loopback e bancos `_test`: não remover essa proteção para executar a operação
real. O procedimento real de restauração/ativação deve ser preparado e aprovado
separadamente para o destino escolhido. Uma simples troca de URL perderia as
escritas novas e não constitui retorno válido.

## Gates que continuam impedindo liberação automática

- O objetivo confirmado é retirar Laravel da execução. O serviço privado
  TypeScript preservado usa Go para contas, sessões, dados e mídia; sua existência
  não exige Laravel. A porta e a autenticação entre serviços devem ser validadas.
- Certificação dos fluxos comerciais/OAuth com as credenciais e aprovações do
  destino; fixtures offline não certificam acesso real dos fornecedores.
- Inventário real de escritores e ensaio de freeze/drenagem/reabertura única.
- Topologia final, recursos/carga sustentada, orçamento de latência e janela de
  indisponibilidade aceitos. A medição local anterior não equivale a capacidade.
- Snapshot final, retorno operacional e aprovação do corte.

## Ensaio no servidor em 31/10/2026

O candidato foi iniciado em projeto exclusivo, porta `127.0.0.1:28082`, com
escrita bloqueada e sem PHP/MySQL próprios. Snapshot de ensaio
`ae4b7b5e920711834987d9a43bfe9713ca4c7a439e359acf7e5c55e6f5514f91`:
179.393 documentos, 8.402 produtos, três contas, 81 sessões e 9.318 mídias.
A API passou na comparação de dados/versões com o decodificador Laravel offline
para todos os produtos, marcas, categorias, posts e stories. Auditoria de contas,
hashes de mídia, HTTP GET/HEAD/Range, ponte privada do OpenSearch e persistência
após recriação dos containers passaram. A medição com 1/5/10 clientes não teve
erros; p95 da consulta de 50 produtos com dez clientes foi 227 ms.

O backup real do candidato foi restaurado em banco local exclusivo e suas
contagens e os hashes de todas as mídias foram conferidos. O dump ocupa
343.132.240 bytes e o arquivo de mídia 525.752.320 bytes: 14 cópias exigem
12.164.383.840 bytes, antes de crescimento. O usuário dispensou explicitamente
essa retenção para priorizar a migração dos dados/produtos. Portanto armazenamento
extra deixou de ser gate do corte: o timer antigo será desativado e o novo timer
não será instalado. O backup temporário do ensaio pode ser retirado; banco e
mídia originais permanecem preservados durante a troca. A cópia final usada na
transferência não representa uma política de backups periódicos.

Relatório: [server-candidate-20261031.json](../../reports/migration/server-candidate-20261031.json).
Esse relatório registra o ensaio anterior ao corte descrito a seguir.

## Corte concluído em 01/11/2026 UTC

O ComparaCel está em produção com Go/PostgreSQL. Site, API e gerência usam o
novo backend; os oito callbacks/locais administrativos FastCGI e o virtual host
da API foram substituídos juntos. O frontend mantém seu build existente e usa
`LARAVEL_BACKEND_URL=http://127.0.0.1:28082`, agora atendido pelo Go. O serviço
privado Node usa Go para seus dados, contas, sessões e mídia. Os timers HTTP
existentes voltaram usando esse destino e não executam PHP/Artisan.

Após bloquear as entradas e drenar os escritores, foi verificado/importado o
snapshot final `2fbba734f708d08cc1da9c9f1868b5e9fff67b1f18977f0dd42f274d03bdbd04`,
com 35 tabelas: 179.156 documentos, 8.402 produtos, três contas, três sessões
presentes na origem congelada e 9.318 objetos de mídia. A paridade HTTP de dados
e versões passou antes de abrir escrita. Na produção passaram página de produto
com JSON-LD, imagens GET/HEAD/Range, início do OAuth Google com cookie seguro e
criação/leitura/exclusão de documento temporário isolado; nenhum produto ou
conta existente foi alterado no teste. A outbox de cache foi drenada.
Sincronização de busca executou com sucesso após o corte. Awin teve uma resposta
502 na primeira execução e passou na repetição, sem ofertas alteradas e sem
falhas; o timer de limpeza foi retomado para seu horário normal.

`comparacel-go.service` está habilitado. O serviço Node antigo está desativado;
PHP/MySQL compartilhados continuam atendendo o outro aplicativo. O banco e a
mídia originais foram preservados e não são o destino das gravações atuais.
O usuário dispensou a retenção de backups: o timer antigo foi desativado, o
novo não foi instalado e nenhum armazenamento adicional foi contratado.

Após autorização do usuário, a instalação `/var/www/comparacel-api` foi apagada,
incluindo suas releases, configurações e cópia antiga da mídia. A cópia Go foi
conferida integralmente antes da remoção. Também foram retirados o pool PHP
exclusivo e as unidades/scripts antigos desativados. Todos os bancos MySQL e o
PHP compartilhado foram mantidos; Go/PostgreSQL e o outro aplicativo continuam
operacionais. As configurações de publicação deste repositório agora usam Go,
e o publicador antigo que reinstalava Laravel foi removido.
As checagens de produção e os 15 casos de ingress passaram após essa limpeza.
Registro: [laravel-removal-20261101.json](../../reports/migration/laravel-removal-20261101.json).

Relatório final: [production-cutover-20261101.json](../../reports/migration/production-cutover-20261101.json).
Depois de gravações Go, não voltar a URL para a base MySQL antiga: ela representa
o estado anterior ao corte. Um retorno ao Laravel agora também exige restaurar
seu código e a mídia a partir dos dados atuais, além da validação do banco.

## Topologia local de integrações

`compose.integrations.yaml` sobrepõe o compose de desenvolvimento: Go e Node
compartilham namespace de rede; Node continua ouvindo apenas `127.0.0.1:3011`.
Seu diretório de estado usa volume persistente. Segredos e endpoint do cache
são explícitos; não há credenciais comerciais no arquivo. O desligamento é
ordenado: integrações antes da API, com prazo para requisições longas.

Empacotar o runtime fora do repositório com
`ADMIN_BUILD_DIR=/tmp/runtime-candidato node scripts/build-admin-integrations.mjs --with-dependencies`
e construir sua imagem usando o Dockerfile de
`backend-go/services/admin-integrations`, com esse diretório como contexto.
Executar em projeto Compose exclusivo, com tokens privados, banco/mídia de
ensaio e sem escritores de produção. Não aplicar esse overlay ao projeto de
desenvolvimento ativo para obter um ensaio supostamente isolado.
