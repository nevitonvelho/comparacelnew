#!/usr/bin/env bash
# Builds and tests the Go API (with the admin panel) and the admin integrations.
# Without --publicar nothing leaves this machine.
# Usage: publish-go.sh api|integracoes|tudo [--publicar]
# The integration tests need the local containers: see backend-go/README.md.
set -euo pipefail
repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
target=${1:-} publish=${2:-}
case "$target" in api|integracoes|tudo) ;; *) echo 'uso: publish-go.sh api|integracoes|tudo [--publicar]' >&2; exit 2 ;; esac
case "$publish" in ''|--publicar) ;; *) echo "opção desconhecida: $publish" >&2; exit 2 ;; esac
ssh_key=${COMPARACEL_SSH_KEY:-$HOME/.ssh/hetzner_comparacel}
server=root@89.167.61.211
ssh_opts=(-F /dev/null -o BatchMode=yes -o ConnectTimeout=15 -i "$ssh_key")
if [ -z "${SSH_AUTH_SOCK:-}" ] && [ -S "${XDG_RUNTIME_DIR:-}/ssh-agent.socket" ]; then
  export SSH_AUTH_SOCK=$XDG_RUNTIME_DIR/ssh-agent.socket
fi
cd "$repo_dir"
if [ -n "$publish" ]; then
  [ -z "$(git status --porcelain)" ] || { echo 'Há alterações sem commit. Faça o commit antes de publicar.' >&2; exit 1; }
  ssh "${ssh_opts[@]}" "$server" true || { echo 'Sem acesso ao servidor. Rode ssh-add na chave.' >&2; exit 1; }
fi
tag=$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
api_image=- integrations_image=- images=()

if [ "$target" != integracoes ]; then
  assets=backend-go/internal/adminui/assets/app
  before=$(find "$assets" -type f -exec sha256sum {} + | sort -k2 | sha256sum)
  npm run build --prefix admin-react >/dev/null
  after=$(find "$assets" -type f -exec sha256sum {} + | sort -k2 | sha256sum)
  [ "$before" = "$after" ] || { echo "O painel compilado em $assets estava desatualizado e foi refeito. Faça o commit e rode de novo." >&2; exit 1; }
fi
ADMIN_BUILD_DIR=$work/runtime node scripts/build-admin-integrations.mjs --with-dependencies

export TEST_DATABASE_URL=${TEST_DATABASE_URL:-postgres://comparacel:local-development-only@127.0.0.1:15432/comparacel_go_test?sslmode=disable}
export TEST_REDIS_URL=${TEST_REDIS_URL:-redis://127.0.0.1:16379/2}
export TEST_ADMIN_RUNTIME_DIR=$work/runtime
(cd backend-go && go vet -tags=nomsgpack,integration ./... && go test -count=1 -tags=nomsgpack,integration ./...)

if [ "$target" != integracoes ]; then
  api_image=comparacel-go-candidate:$tag
  docker build -q -t "$api_image" backend-go
  images+=("$api_image")
fi
if [ "$target" != api ]; then
  integrations_image=comparacel-admin-candidate:$tag
  docker build -q -t "$integrations_image" -f backend-go/services/admin-integrations/Dockerfile "$work/runtime"
  images+=("$integrations_image")
  # The same routes and writes, now through the image that would be published.
  (cd backend-go && TEST_ADMIN_DOCKER_IMAGE=$integrations_image go test -count=1 -tags=nomsgpack,integration ./internal/httpapi -run 'TestExistingTypeScriptServiceWithGoBackend')
fi
if [ -z "$publish" ]; then
  echo "Pronto e testado, nada publicado: ${images[*]}"
  exit 0
fi

archive=/tmp/comparacel-go-$tag.tar.zst
trap 'rm -rf "$work" "$archive" "$archive.sha256"' EXIT
docker save "${images[@]}" | zstd -q -T2 -o "$archive"
(cd /tmp && sha256sum "${archive##*/}" > "$archive.sha256")
scp "${ssh_opts[@]}" "$archive" "$archive.sha256" deploy/hetzner/activate-go.sh "$server:/tmp/"
ssh "${ssh_opts[@]}" "$server" "cd /tmp && sha256sum -c '${archive##*/}.sha256' && bash activate-go.sh '$archive' '$tag' '$api_image' '$integrations_image' && rm -f '$archive.sha256' activate-go.sh"
