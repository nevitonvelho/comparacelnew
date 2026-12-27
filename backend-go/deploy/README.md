# Candidato sem Laravel em execução

Esta composição contém PostgreSQL, Redis, API Go, integrações Node, ponte local
para OpenSearch e worker de cache. Não inicia PHP-FPM, Artisan ou MySQL. As integrações usam somente a API
Go em loopback; nomes `LARAVEL_*` são compatibilidade dos adaptadores existentes,
não conexão com Laravel. O frontend Next permanece no build atual.

O arquivo é candidato para revisão/ensaio, não um comando de ativação. Não
substituir serviços existentes ou abrir escrita antes do freeze/snapshot final.
Siga [os gates de corte](../docs/CUTOVER_GATES.md).

## Arquivos privados

Copiar `release.env.example` para fora do repositório e preencher os digests
verificados e os caminhos dos arquivos privados. Todos devem ter modo 0600,
com diretório 0700. Banco, volume e mídia devem ser exclusivos do candidato.
Não montar a mídia da origem para escrita nem reutilizar seu MySQL/Redis.

`api.env` deriva de `.env.example` do backend Go: `DATABASE_URL` deve usar
`postgres:5432`, o nome/senha escolhidos e encoding de URL correto;
`REDIS_URL=redis://redis:6379/0`; `PUBLIC_ORIGIN`/`FRONTEND_ORIGIN`/
`ADMIN_MANAGEMENT_URL` preservam os três domínios atuais. Preservar o token
interno, a chave de sessões e suas chaves anteriores, configuração de cookies,
Google OAuth e allowlist administrativa. Nunca gerar outra chave para sessões
existentes. Configurar os proxies confiáveis pelo caminho de rede efetivo,
sem confiar em qualquer origem. `CACHE_INVALIDATION_URL` deve ser um endereço
alcançável desse container; `127.0.0.1:3000` não alcança o Next do host.

`integrations.env` contém `ADMIN_SERVICE_TOKEN` igual ao da API,
`LARAVEL_API_TOKEN` igual ao `FRONTEND_SERVICE_TOKEN`, `ADMIN_EMAILS`,
`ADMIN_CACHE_URL`/`ADMIN_CACHE_TOKEN` e os tokens comerciais/SEO já existentes.
Não copiar credenciais do banco para esse arquivo. Criptografia de tokens SEO
e credenciais existentes devem ser preservadas; fixtures não substituem essa
verificação. O estado de invalidações Node usa volume persistente.

## Preparação e verificações

Validar a composição com `docker compose --env-file PRIVATE_RELEASE_ENV -f
backend-go/deploy/compose.go-only.yaml config --quiet`. Não imprime segredos.
Executar também `node backend-go/scripts/verify-go-release.mjs PRIVATE_RELEASE_ENV`.
O verificador não imprime o JSON privado do Compose: confere tokens entre
serviços, banco/Redis isolados, cookie, formato da chave, presença do OAuth,
destino do cache, estado persistente e escrita ainda fechada. Isso não comprova
que a chave coincide com a origem ou que o OAuth real foi aprovado.
Subir somente banco/Redis no projeto exclusivo, aplicar migrations no destino
exato, importar snapshot final verificado e copiar/conferir mídia. O usuário
UID/GID configurado precisa ler e escrever somente a cópia de mídia candidata.
Depois iniciar API/integrações ainda com escrita fechada. Readiness exige schema
migrado; container iniciado não comprova prontidão ou equivalência funcional.

Gerar configurações candidatas de Nginx, sem editar `/etc`:

```sh
node backend-go/scripts/prepare-go-ingress.mjs /private/release/nginx 28082
```

O gerador preserva domínios/certificados e converte oito locais FastCGI dos
templates frontend/gerência para Go. Produz também o virtual host da API.
Antes de instalar, comparar com a configuração realmente ativa no servidor:
customizações locais não presentes no repositório precisam ser reconciliadas.
O teste de ingress usa certificados sintéticos e Nginx isolado, sem produção.

No corte, o frontend e os timers preservados usam o token existente e
`LARAVEL_BACKEND_URL=http://127.0.0.1:28082`, que agora atende Go. Não precisa
renomear cookies/env nem recompilar o build apenas por trocar esse servidor.
Rotas de callbacks no frontend e na gerência devem ser instaladas junto com a
API: alterar só o domínio `api` deixaria caminhos PHP ativos.

Preservar `GO_SESSION_COOKIE` igual ao nome já usado pelos usuários. Não copiar
URLs de serviços locais do host cegamente para containers: cache, OpenSearch e
outros serviços em `127.0.0.1` precisam de destino alcançável e validado.
O OpenSearch existente pode ser preservado pela rede externa
`GO_SEARCH_NETWORK` e pelo script `GO_SEARCH_PROXY_SCRIPT`: a ponte publica
somente no loopback do namespace da API, sem expor outra porta no host. Conferir
índice, credenciais e conectividade antes do corte; usar fallback se a origem
não tiver busca habilitada. Os timers de domínio e scripts de publicação anteriores contêm
configuração PHP: precisam ser suspensos/substituídos no inventário do corte
para não reinstalar FastCGI após a troca.

O worker de cache é opt-in pelo perfil `workers`. Não habilitar junto a um
consumidor anterior. Timers comerciais existentes podem continuar no Next/Node
usando Go como banco/API; ativar apenas um conjunto e conferir destinos. A
retirada de Laravel da execução não implica remover PHP/MySQL dos backups ou
das ferramentas de comparação/retorno.

O serviço `comparacel-go.service` e os links `current`/`shared/release.env`
só devem ser instalados/ativados no corte. Ele inicia a composição e seu worker
no boot, espera o banco/API saudáveis e desliga apenas esse projeto, com prazo
para terminar requisições longas. Os containers também reiniciam após falha.
Não habilitar o serviço durante o ensaio: seu perfil liga o consumidor de cache.

## Backup após o corte

Instalar o serviço/timer `comparacel-go-backup` somente junto à troca do destino
do aplicativo e desativar o timer antigo específico do ComparaCel. Não parar
MySQL ou PHP globais, pois outros aplicativos podem usá-los. O novo serviço
usa `scripts/backup-go-runtime.py`: mantém um snapshot PostgreSQL aberto para
`pg_dump` e para a lista de mídia; confere tamanho e SHA-256 de cada arquivo
referenciado antes de concluir. Um erro deixa o backup incompleto e preserva
todos os backups anteriores. O diretório é privado e contém também a configuração
privada do Compose; nunca publicar seu conteúdo. Redis/cache precisa ser
reconstruído na restauração. Testar regularmente a restauração do dump e da mídia.

Em produção o timer roda uma vez por semana (sábado, 03:24 UTC) com
`--retention-days 8`, o que mantém as duas cópias concluídas mais recentes.
Sem essa opção, o script preserva 14 dias e no mínimo duas cópias. A retenção só remove diretórios antigos reconhecidos e verificados
do novo formato; preserva arquivos desconhecidos e todos os backups Laravel.
O backup mantém reserva de pelo menos 1 GiB no filesystem de destino e falha
antes de concluir se não houver espaço. Não habilitar o timer em um destino
que comporte apenas a primeira cópia: dimensionar a retenção completa.
