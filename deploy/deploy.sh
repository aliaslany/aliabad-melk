#!/usr/bin/env bash
set -euo pipefail

# Standalone VPS deploy script for Aliabad Melk (zero hardcoded secrets or IPs).
# Usage:
#   APP_DIR=/opt/aliabadmelk/app ENV_FILE=/etc/aliabadmelk/aliabadmelk.env ./deploy/deploy.sh

APP_DIR="${APP_DIR:-/opt/aliabadmelk/app}"
ENV_FILE="${ENV_FILE:-/etc/aliabadmelk/aliabadmelk.env}"
SERVICE_NAME="${SERVICE_NAME:-aliabadmelk}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

# Ensure target loopback port is configured
: "${PORT:?PORT must be set in $ENV_FILE}"

cd "$APP_DIR"
git pull --ff-only
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:rls
pnpm db:seed
pnpm build

sudo systemctl restart "${SERVICE_NAME}.service"
sudo systemctl restart "${SERVICE_NAME}-jobs.timer"
curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null
echo "Deploy verified on http://127.0.0.1:${PORT}/api/health"
