# Implantação e retorno

O corte de produção do ComparaCel para Go/PostgreSQL foi concluído em
01/11/2026 UTC. Consulte o [registro do corte](CUTOVER_GATES.md) e o
[relatório final](../../reports/migration/production-cutover-20261101.json).
O usuário dispensou backups periódicos. O MySQL original foi preservado, mas
não recebe as novas gravações Go; ele não constitui retorno atualizado.

O [plano de corte atualizado](CUTOVER_GATES.md) detalha escritores, sequência
da janela e gates que ainda impedem liberação automática.

## Antes de qualquer tráfego

1. Completar auth, autorização, painel, matching e importadores; matriz por rota
   no MIGRATION_PLAN.md. Aprovar os contratos de erros e casos de borda restantes.
2. Restaurar backup MySQL e mídia num clone; validar contas, arquivos, UIDs,
   ofertas, históricos e coleções desconhecidas. Guardar configuração de
   criptografia de tokens sem publicá-la.
3. Exportar clone com usuário SELECT-only, importar PG vazio, verificar manifestos,
   contagens, integridade e amostras. Copiar mídia preservando caminhos e hashes.
4. Ensaiar Next SSR/ISR, sitemap, canonical, metadata, URLs e páginas HTTP com a
   mesma versão de frontend; comparar HTML e dados estruturados. A implementação
   atual não muda arquivos do frontend.
5. Executar carga equivalente e definir orçamento de erros/latência. Validar
   restauração e replay de delta em clone. Obter aprovação explícita do corte.

## Corte futuro

Manter Laravel disponível. Começar com shadow reads em staging, sem efeitos de
escrita nem chamadas duplicadas a afiliados. Não enviar tráfego público enquanto
houver endpoints essenciais ausentes. Não usar readiness como certificado de paridade.

Escolher e ensaiar **uma** estratégia de sincronização: CDC com watermark/binlog
comprovado em clone ou janela com todos os escritores suspensos (painel, cron,
extensões, coletores, métricas e Node). Snapshot isolado não cobre mudanças
posteriores. Capturar exclusões também. Não há CDC implementado nesta entrega.

Após freeze, backup final, aplicação do delta e validação completa, trocar a
origem interna da API mantendo domínios públicos, slugs e imagem por hash.
Abrir escrita apenas após gate final. Monitorar erros, conflitos, importações,
links de afiliado, renderização e latências antes de aumentar tráfego.

## Rollback

O gateway administrativo mantém o destino em `127.0.0.1`, como no Laravel.
No Compose em bridge, o loopback do container não alcança o Node do host.
O gateway permanece desabilitado por padrão. Antes de habilitá-lo em qualquer
ambiente, definir e ensaiar o compartilhamento de namespace de rede/execução
com o serviço existente, preservando o isolamento. Não trocar o destino para
uma origem pública para contornar essa restrição. Os ensaios incluem processos
no host e containers locais com namespace compartilhado; não certificam a
instalação final de produção. O overlay e seu relatório estão no plano de corte.

- Antes de habilitar escrita no PG: manter escritores suspensos, retornar a rota
  da API para Laravel/MySQL validado e reabrir os escritores uma única vez.
- Depois de gravações no PG: parar escritores; preservar backup PG, mídia nova e
  journal; converter/reaplicar delta no clone MySQL com IDs, payloads e exclusões;
  validar; só então aplicar procedimento aprovado na origem e voltar tráfego.
- O retorno por snapshot completo PG→MySQL está implementado e ensaiado em clone
  local. Não há replay incremental/CDC. A estratégia requer freeze de todos os
  escritores e restauração numa base vazia com o schema original.
- `snapshot --mode=export-postgres` produz um
  candidato completo das tabelas mapeadas pelo baseline verificado, em uma
  transação PostgreSQL somente leitura. Inclui o estado atual de documentos,
  contas, sessões, matching e metadados de mídia quando esses schemas estão
  presentes no baseline; tabela povoada ausente bloqueia a exportação. Payloads
  documentais preservam os bytes e hashes; o candidato representa exclusões
  pela ausência de linhas. O README contém a execução em clone.
  `rollback_ready:false` continua obrigatório para distinguir um candidato de
  um corte certificado. O sidecar inclui o hash do manifesto e a contagem de
  jobs Go não concluídos; o restaurador exige zero. Jobs desconhecidos/falhos
  precisam de resolução, não são descartados ou convertidos automaticamente.
- Copiar mídia com `media-sync` para uma raiz separada, preservando caminhos e
  hashes. `snapshot --mode=restore-mysql` verifica os arquivos contra o candidato,
  exige schema vazio InnoDB, confirma colunas/DDL e insere em uma única transação.
  A aplicação requer `--apply`, nome exato terminado em `_test` e loopback TCP.
  O modo é deliberadamente limitado ao ensaio; não restaura a origem de produção.
- O ensaio com 35 tabelas cobriu inclusões/alterações/exclusões, UID/subject/claims,
  conta desativada, sessão, decisão de correspondência aprovada, fila Laravel e
  mídia nova. O worker Go processou as invalidações antes da exportação. O Laravel
  confirmou o hash documental, a exclusão, a conta e os bytes/MIME/cache da imagem.
  Dry run não gravou; falha de precisão temporal desfez a carga inteira.
- Datas SQL mantêm a precisão de segundos do binding original Laravel; datas
  dentro dos documentos JSON mantêm suas frações. Valores antigos incompatíveis,
  DST ambíguo e payload normalizado com hash diferente bloqueiam o retorno.
- O ensaio local de 31/10/2026 repetiu a restauração com snapshot atual e volume
  real: 35 tabelas, 167.534 documentos após a fixture Go, 9.319 objetos de mídia
  e zero jobs Go pendentes. O Laravel confirmou contagens, documento/hash,
  exclusão, conta e imagem sintética. Relatório `current-return-20261031.json`
  em `reports/migration`. Ainda é necessário validar freeze/reabertura única
  dos escritores e a topologia/procedimento operacional aprovado de produção.
  Não há CDC ou merge incremental em destino ocupado.
- Não executar down destrutivo nem apagar volumes, tabelas, snapshots ou Laravel.
  A migration down recusa destruição deliberadamente.

Não há comandos de produção nesta documentação. Nenhum deploy é autorizado por
este arquivo, pelos testes locais ou por autorizações de tarefas anteriores.
