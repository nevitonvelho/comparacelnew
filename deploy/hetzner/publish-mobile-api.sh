#!/usr/bin/env bash
# Run from a terminal with SSH/network access to the production server.
set -euo pipefail
repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
archive=/tmp/comparacel-mobile-api-production.tar.gz
ssh_key=${COMPARACEL_SSH_KEY:-/home/neviton/.ssh/hetzner_comparacel}
server=root@89.167.61.211
[[ -f "$archive" && -f "$archive.sha256" ]] || { echo 'Release archive or checksum missing.' >&2; exit 1; }
(cd /tmp && sha256sum -c comparacel-mobile-api-production.tar.gz.sha256)
scp -F /dev/null -o BatchMode=yes -o ConnectTimeout=10 -i "$ssh_key" \
  "$archive" "$archive.sha256" \
  "$repo_dir/deploy/hetzner/activate-astro.py" \
  "$repo_dir/scripts/verify-mobile-production.py" "$server:/tmp/"
ssh -F /dev/null -o BatchMode=yes -o ConnectTimeout=10 -i "$ssh_key" "$server" \
  'cd /tmp && sha256sum -c comparacel-mobile-api-production.tar.gz.sha256 && python3 activate-astro.py /tmp/comparacel-mobile-api-production.tar.gz && python3 verify-mobile-production.py'
