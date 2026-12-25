#!/usr/bin/env bash
# Runs on the production server: loads the uploaded images, switches release.env
# and restarts only the ComparaCel Go project. Any failed check restores the
# previous images. Called by publish-go.sh; it does not run migrations.
# Usage: activate-go.sh ARCHIVE TAG API_IMAGE|- INTEGRATIONS_IMAGE|-
set -euo pipefail
archive=$1 tag=$2 api_image=$3 integrations_image=$4
root=${COMPARACEL_GO_ROOT:-/var/www/comparacel-go}
env_file=$root/shared/release.env
api_url=${COMPARACEL_GO_URL:-http://127.0.0.1:28082}
min_free_kb=$((3 * 1024 * 1024))
compose=(docker compose --env-file "$env_file" -f "$root/current/deploy/compose.go-only.yaml" --profile workers)

exec 9>"$root/shared/.publish.lock"
flock -n 9 || { echo 'Outra publicação está em andamento.' >&2; exit 1; }
free_kb=$(df --output=avail -k / | tail -1)
[ "$free_kb" -ge "$min_free_kb" ] || { echo "Menos de 3 GB livres em /. Nada foi alterado." >&2; exit 1; }

zstd -dc "$archive" | docker load
for image in "$api_image" "$integrations_image"; do
  [ "$image" = - ] || docker image inspect "$image" >/dev/null
done

backup=$env_file.bak-$tag
[ ! -e "$backup" ] || { echo "Já existe um backup para $tag." >&2; exit 1; }
cp -p "$env_file" "$backup"

set_image() {
  [ "$(grep -c "^$1=" "$env_file")" = 1 ] || { echo "$1 ausente ou repetida em release.env" >&2; return 1; }
  sed -i "s|^$1=.*|$1=\"$2\"|" "$env_file"
}
healthy() {
  local probe="fetch('http://127.0.0.1:3011/health',{headers:{'X-Admin-Service':'Bearer '+process.env.ADMIN_SERVICE_TOKEN}}).then(r=>process.exit(r.status===200?0:1),()=>process.exit(1))"
  for _ in $(seq 1 20); do
    if curl -fsS -m 5 -o /dev/null "$api_url/readyz" && "${compose[@]}" exec -T integrations node -e "$probe"; then return 0; fi
    sleep "${COMPARACEL_RETRY_SECONDS:-3}"
  done
  return 1
}
activate() { "${compose[@]}" up -d --pull never --wait --wait-timeout 180; }
rollback() {
  trap '' INT TERM HUP
  echo 'Falha na ativação. Voltando às imagens anteriores.' >&2
  rm -f "$archive"
  cp -p "$backup" "$env_file"
  if activate && healthy; then echo 'Versão anterior restaurada e saudável.' >&2
  else echo "ATENÇÃO: a versão anterior não respondeu. Backup em $backup" >&2; fi
  exit 1
}
switch_images() {
  { [ "$api_image" = - ] || set_image GO_API_IMAGE "$api_image"; } &&
    { [ "$integrations_image" = - ] || set_image GO_INTEGRATIONS_IMAGE "$integrations_image"; }
}
trap rollback INT TERM HUP
# Explicit condition: "set -e" would leave from inside a function without restoring.
if ! { switch_images && activate && healthy; }; then rollback; fi
trap - INT TERM HUP
rm -f "$archive"
echo "Publicado: $tag. Para voltar: restaurar $backup em $env_file e repetir o 'compose up'."
