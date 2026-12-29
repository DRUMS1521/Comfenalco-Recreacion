#!/usr/bin/env bash
# Deploy en el VPS: backup SQLite → actualizar código → deps/build → restart → health.
set -euo pipefail

: "${VPS_PROJECT_PATH:?Falta VPS_PROJECT_PATH}"
: "${VPS_BACKEND_SERVICE:?Falta VPS_BACKEND_SERVICE}"
: "${VPS_HEALTH_URL:?Falta VPS_HEALTH_URL}"
: "${DEPLOY_SHA:?Falta DEPLOY_SHA}"

SQLITE_PATH="${VPS_SQLITE_PATH:-$VPS_PROJECT_PATH/backend/comfenalco.db}"
BACKUP_DIR="${VPS_BACKUP_DIR:-$VPS_PROJECT_PATH/backend/backups}"
FRONTEND_SERVICE="${VPS_FRONTEND_SERVICE:-}"

restart_unit() {
  local unit="$1"
  if [[ "$(id -u)" -eq 0 ]]; then
    systemctl restart "$unit"
  else
    sudo -n systemctl restart "$unit"
  fi
}

echo "==> Backup SQLite previo al deploy"
if [[ -f "$SQLITE_PATH" ]]; then
  python3 "$VPS_PROJECT_PATH/scripts/backup_sqlite.py" "$SQLITE_PATH" "$BACKUP_DIR"
else
  echo "AVISO: no hay SQLite en $SQLITE_PATH; se omite el backup (¿PostgreSQL o primer arranque?)."
fi

echo "==> Actualizar código a $DEPLOY_SHA"
cd "$VPS_PROJECT_PATH"
git fetch --prune origin
git checkout --force "$DEPLOY_SHA"

echo "==> Dependencias backend"
if [[ -x "$VPS_PROJECT_PATH/backend/venv/bin/pip" ]]; then
  "$VPS_PROJECT_PATH/backend/venv/bin/pip" install -r "$VPS_PROJECT_PATH/backend/requirements.txt"
elif [[ -x "$VPS_PROJECT_PATH/venv/bin/pip" ]]; then
  "$VPS_PROJECT_PATH/venv/bin/pip" install -r "$VPS_PROJECT_PATH/backend/requirements.txt"
else
  python3 -m pip install -r "$VPS_PROJECT_PATH/backend/requirements.txt"
fi

if [[ -f "$VPS_PROJECT_PATH/frontend/package-lock.json" ]]; then
  echo "==> Build frontend"
  cd "$VPS_PROJECT_PATH/frontend"
  npm ci
  npm run build
  cd "$VPS_PROJECT_PATH"
fi

echo "==> Reiniciar servicios"
restart_unit "$VPS_BACKEND_SERVICE"
if [[ -n "$FRONTEND_SERVICE" ]]; then
  restart_unit "$FRONTEND_SERVICE"
fi

echo "==> Health check $VPS_HEALTH_URL"
ok=0
for i in 1 2 3 4 5 6 7 8 9 10; do
  if body="$(curl -fsS --max-time 8 "$VPS_HEALTH_URL" || true)"; then
    if echo "$body" | grep -q '"status"[[:space:]]*:[[:space:]]*"ok"'; then
      echo "Health OK: $body"
      ok=1
      break
    fi
    echo "Intento $i: respuesta inesperada: $body"
  else
    echo "Intento $i: health no respondió"
  fi
  sleep 3
done

if [[ "$ok" -ne 1 ]]; then
  echo "ERROR: health check falló en $VPS_HEALTH_URL" >&2
  exit 1
fi

echo "Deploy completado."
