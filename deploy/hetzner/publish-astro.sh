#!/usr/bin/env bash
# Builds, uploads and activates the Astro frontend, then removes the archives.
# Run from a terminal with SSH access to the production server.
# activate-astro.py refuses to deploy with less than 1.5 GB free, keeps only the
# newest releases and deletes the uploaded archive after a successful switch.
set -euo pipefail
repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
ssh_key=${COMPARACEL_SSH_KEY:-$HOME/.ssh/hetzner_comparacel}
server=root@89.167.61.211
ssh_opts=(-F /dev/null -o BatchMode=yes -o ConnectTimeout=15 -i "$ssh_key")
cd "$repo_dir"
npm run build >/dev/null
built=$(node frontend-astro/scripts/package-release.mjs | tail -1 | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).archive))')
name=comparacel-astro-$(date -u +%Y%m%dT%H%M%SZ).tar.gz
archive=/tmp/$name
mv "$built" "$archive"
trap 'rm -f "$archive" "$archive.sha256"' EXIT
(cd /tmp && sha256sum "$name" > "$name.sha256")
ssh "${ssh_opts[@]}" "$server" 'df -h / | tail -1'
scp "${ssh_opts[@]}" "$archive" "$archive.sha256" deploy/hetzner/activate-astro.py "$server:/tmp/"
ssh "${ssh_opts[@]}" "$server" "cd /tmp && sha256sum -c '$name.sha256' && python3 activate-astro.py '/tmp/$name'"
