# Prévia Astro na Hetzner — 01/11/2026

Atualização: o Astro passou a ser o frontend padrão em 01/11/2026. O serviço
de prévia foi desativado para liberar memória. Este documento preserva o
histórico da prévia; a operação atual está em [astro-production.md](astro-production.md).

Entrada: https://comparacel.com.br/__preview/astro

Saída: https://comparacel.com.br/__preview/next

A entrada grava `comparacel_preview=astro` por sete dias, com Secure, HttpOnly,
SameSite=Lax e Path=/. O Nginx encaminha somente esse navegador para o Astro.
Sem o cookie, o frontend continua no Next. Ambos usam o backend Go atual;
favoritos, comparações e demais escritas autenticadas afetam a conta real.
As páginas Astro têm noindex. O callback Google mantém o caminho público
existente e continua encaminhado ao Go.

Serviço: `comparacel-astro-preview.service`, porta **127.0.0.1:4431**.
A porta 4321 pertence ao Comprar Jogo e foi preservada.
Release: `/var/www/comparacel-astro/releases/20261101-preview-1`.
API Next usada pelo proxy: `http://127.0.0.1:3000`.
O ambiente privado existente é carregado pelo systemd, sem cópia de segredos
para o pacote. Build feito com `CATALOG_PREVIEW_FILE` e `CONTENT_PREVIEW_FILE`
vazios; a prévia usa dados reais, sem arquivo de catálogo de teste.

O pacote rastreia dependências de runtime via NFT e preserva a estrutura dos
node_modules. Não contém `.env`, exports de dados nem credenciais.
A listagem serializa resumos de produto antes de passá-los à ilha React,
evita enviar todas as especificações de todo o catálogo ao navegador e
preserva os dados completos nas páginas de produto e comparação.

Configuração do Nginx:

- Mapa em `/etc/nginx/conf.d/comparacel-astro-preview.conf`: cookie astro → 4431;
  padrão → 3000.
- Entradas e proxy em `/etc/nginx/sites-available/comparacel-frontend`.
- Configuração anterior preservada em
  `/var/www/comparacel-astro/nginx-before-preview.conf`.

Para desativar globalmente, restaurar a configuração anterior do vhost,
remover o mapa específico, validar `nginx -t`, recarregar o Nginx e só então
parar/desabilitar o serviço Astro. Para sair apenas no navegador, usar o link
de saída. Não é necessário alterar banco, backend ou sessões.

O login Google interativo precisa ser concluído pelo usuário. Os testes locais
com sessão simulada não substituem esse teste com uma conta real.
