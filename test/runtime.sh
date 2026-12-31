#!/usr/bin/env bash
set -euo pipefail
if [[ "${GITHUB_ACTIONS:-}" != true || -z "${RUNNER_TEMP:-}" ]]; then
  echo "The runtime fixture is only for disposable GitHub-hosted CI runners." >&2
  exit 1
fi
root="$(mktemp -d "${RUNNER_TEMP:-/tmp}/notily-runtime.XXXXXX")"
repo="$(pwd)"
cleanup() {
  if [[ -f "$root/fixture.pid" ]]; then sudo kill "$(cat "$root/fixture.pid")" 2>/dev/null || true; fi
  rm -rf "$root"
}
trap cleanup EXIT
mkdir -p "$root/runtime" "$root/home/.n8n/nodes/node_modules"
# This is a disposable CI runner: route the production hostname only to the synthetic local fixture.
echo '127.0.0.1 api.notily.app' | sudo tee -a /etc/hosts >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout "$root/key.pem" -out "$root/cert.pem" -subj '/CN=api.notily.app' -addext 'subjectAltName=DNS:api.notily.app' >/dev/null 2>&1
sudo "$(command -v node)" "$repo/test/runtime-fixture.cjs" "$root" &
for _ in {1..30}; do
  [[ -f "$root/ready" ]] && break
  sleep 1
done
[[ -f "$root/ready" ]]
mkdir -p "$root/packed"
npm pack --ignore-scripts --pack-destination "$root/packed" >/dev/null
tarball="$root/packed/n8n-nodes-notily-$(node -p "require('./package.json').version").tgz"
# Runtime installation takes place on the ephemeral CI runner, never on a user's workstation.
npm install --no-audit --no-fund --prefix "$root/runtime" n8n@2.50.23 "$tarball"
ln -s "$root/runtime/node_modules/n8n-nodes-notily" "$root/home/.n8n/nodes/node_modules/n8n-nodes-notily"
printf '{"private":true,"dependencies":{"n8n-nodes-notily":"%s"}}\n' "$(node -p "require('./package.json').version")" > "$root/home/.n8n/nodes/package.json"
export HOME="$root/home"
export N8N_USER_FOLDER="$HOME"
export N8N_DIAGNOSTICS_ENABLED=false N8N_VERSION_NOTIFICATIONS_ENABLED=false N8N_TEMPLATES_ENABLED=false
export N8N_COMMUNITY_PACKAGES_ENABLED=true N8N_UNVERIFIED_PACKAGES_ENABLED=true N8N_SSRF_PROTECTION_ENABLED=false
export N8N_ENCRYPTION_KEY=notily-integration-fixture-key-only
export NODE_EXTRA_CA_CERTS="$root/cert.pem"
export NO_PROXY=127.0.0.1,localhost,api.notily.app
n8n="$root/runtime/node_modules/.bin/n8n"
node "$repo/test/runtime-prep.cjs" "$root"
"$n8n" import:credentials --input="$root/credentials.json"
"$n8n" import:workflow --input="$root/workflows.json"
"$n8n" execute --id=notilySmokeAccepted --rawOutput > "$root/Accepted.log" 2>&1 || { cat "$root/Accepted.log"; exit 1; }
"$n8n" execute --id=notilySmokePartial --rawOutput > "$root/Partial.log" 2>&1 || { cat "$root/Partial.log"; exit 1; }
"$n8n" execute --id=notilySmokeAllFailed --rawOutput > "$root/AllFailed.log" 2>&1 || true
"$n8n" execute --id=notilySmokeAuthFailed --rawOutput > "$root/AuthFailed.log" 2>&1 || true
node "$repo/test/runtime-verify.cjs" "$root"
