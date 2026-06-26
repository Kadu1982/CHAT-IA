#!/usr/bin/env bash
# Chat IA — script de deploy completo
# Modos:
#   bare-metal  — venv + systemd + nginx no host (requer sudo)
#   docker      — docker compose prod (padrão se venv indisponível)
#
# Uso:
#   ./deploy/install.sh                  # auto-detecta modo
#   ./deploy/install.sh --mode docker    # força Docker
#   ./deploy/install.sh --mode bare-metal --skip-nginx
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
ENV_FILE="$ROOT/.env"
DATA_DIR="$ROOT/data"
VENV="$BACKEND/.venv"
MODE="auto"
SKIP_NGINX=false
SKIP_SYSTEMD=false

for arg in "$@"; do
  case "$arg" in
    --mode=*)       MODE="${arg#*=}" ;;
    --mode)         : ;;  # handled by next arg in real getopts; keep simple
    --skip-nginx)   SKIP_NGINX=true ;;
    --skip-systemd) SKIP_SYSTEMD=true ;;
    docker)         MODE="docker" ;;
    bare-metal)     MODE="bare-metal" ;;
  esac
done

log()  { echo "[deploy] $*"; }
warn() { echo "[deploy] AVISO: $*" >&2; }

# ── 1. .env ──────────────────────────────────────────────────────────────────
log "Configurando .env..."
[[ -f "$ENV_FILE" ]] || cp "$ROOT/.env.example" "$ENV_FILE"

if grep -qE 'CHANGE_ME|change-me-in-production' "$ENV_FILE" 2>/dev/null; then
  SECRET=$(python3 -c "import secrets; print(secrets.token_hex(32))" 2>/dev/null || openssl rand -hex 32)
  sed -i "s|^APP_SECRET_KEY=.*|APP_SECRET_KEY=$SECRET|" "$ENV_FILE"
  log "APP_SECRET_KEY gerada"
fi

mkdir -p "$DATA_DIR"

# ── 2. Frontend build ────────────────────────────────────────────────────────
log "Build do frontend..."
cd "$FRONTEND"
if [[ -f package-lock.json ]]; then
  npm ci --silent 2>/dev/null || npm install --silent
else
  npm install --silent
fi
npm run build
log "Frontend: $FRONTEND/dist"

# ── 3. Detectar modo ─────────────────────────────────────────────────────────
can_bare_metal() {
  python3 -c "import venv" 2>/dev/null && return 0
  return 1
}

if [[ "$MODE" == "auto" ]]; then
  if can_bare_metal; then
    MODE="bare-metal"
  else
    MODE="docker"
    warn "python3-venv indisponível — usando Docker (instale com: sudo apt install python3.12-venv)"
  fi
fi
log "Modo de deploy: $MODE"

# ── 4a. Bare-metal: backend Python ───────────────────────────────────────────
deploy_bare_metal_backend() {
  sed -i "s|^DATABASE_URL=.*|DATABASE_URL=sqlite:////$DATA_DIR/chat.db|" "$ENV_FILE"
  sed -i "s|^WORKSPACE_ROOT=.*|WORKSPACE_ROOT=$ROOT|" "$ENV_FILE"
  sed -i "s|^OLLAMA_BASE_URL=.*|OLLAMA_BASE_URL=http://127.0.0.1:11434|" "$ENV_FILE"

  log "Criando venv Python..."
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install --upgrade pip -q
  "$VENV/bin/pip" install -r "$BACKEND/requirements.txt" -q
  log "Backend Python OK"
}

# ── 4b. Docker: backend em container ─────────────────────────────────────────
deploy_docker() {
  sed -i "s|^DATABASE_URL=.*|DATABASE_URL=sqlite:///./data/chat.db|" "$ENV_FILE"
  sed -i "s|^WORKSPACE_ROOT=.*|WORKSPACE_ROOT=/app/workspace|" "$ENV_FILE"
  sed -i "s|^OLLAMA_BASE_URL=.*|OLLAMA_BASE_URL=http://127.0.0.1:11434|" "$ENV_FILE"

  log "Subindo containers (docker compose prod)..."
  cd "$ROOT"
  docker compose -f docker-compose.prod.yml up -d --build
  log "Containers ativos"
}

# ── 5. Systemd ───────────────────────────────────────────────────────────────
install_systemd() {
  local unit_src unit_name
  if [[ "$MODE" == "docker" ]]; then
    unit_src="$ROOT/deploy/systemd/chat-ia-docker.service"
    unit_name="chat-ia-docker"
  else
    unit_src="$ROOT/deploy/systemd/chat-ia-backend.service"
    unit_name="chat-ia-backend"
  fi

  if [[ "$SKIP_SYSTEMD" == true ]]; then
    warn "Systemd ignorado (--skip-systemd)"
    return
  fi

  if ! command -v systemctl &>/dev/null; then
    warn "systemctl não encontrado"
    return
  fi

  log "Instalando systemd: $unit_name..."
  if sudo cp "$unit_src" "/etc/systemd/system/${unit_name}.service" 2>/dev/null; then
    sudo systemctl daemon-reload
    sudo systemctl enable "$unit_name"
    sudo systemctl restart "$unit_name" 2>/dev/null || true
    log "Serviço $unit_name habilitado"
  else
    warn "Sem permissão sudo — habilite manualmente:"
    echo "  sudo cp $unit_src /etc/systemd/system/${unit_name}.service"
    echo "  sudo systemctl enable --now $unit_name"
  fi
}

# ── 6. Nginx host (apenas bare-metal) ──────────────────────────────────────────
install_nginx_host() {
  if [[ "$SKIP_NGINX" == true || "$MODE" == "docker" ]]; then
    [[ "$MODE" == "docker" ]] && log "Nginx via container Docker na porta 8088"
    return
  fi

  local dest="/etc/nginx/sites-available/chat-ia.conf"
  if sudo cp "$ROOT/deploy/nginx/chat-ia.conf" "$dest" 2>/dev/null; then
    sudo ln -sf "$dest" /etc/nginx/sites-enabled/chat-ia.conf
    sudo nginx -t && sudo systemctl reload nginx
    log "Nginx host configurado na porta 8088"
  else
    warn "Sem permissão sudo para Nginx — use Docker ou configure manualmente"
  fi
}

# ── Executar deploy ────────────────────────────────────────────────────────────
if [[ "$MODE" == "bare-metal" ]]; then
  deploy_bare_metal_backend
  install_systemd
  install_nginx_host

  # Inicia manualmente se systemd não disponível
  if ! curl -sf http://127.0.0.1:8000/api/health &>/dev/null; then
    warn "Iniciando backend manualmente..."
    cd "$BACKEND"
    nohup "$VENV/bin/uvicorn" main:app --host 127.0.0.1 --port 8000 > /tmp/chat-ia-backend.log 2>&1 &
    sleep 2
  fi
else
  deploy_docker
  install_systemd
fi

# ── Health check ─────────────────────────────────────────────────────────────
sleep 2
if curl -sf http://127.0.0.1:8000/api/health &>/dev/null; then
  log "API: $(curl -s http://127.0.0.1:8000/api/health)"
elif curl -sf http://127.0.0.1:8088/api/health &>/dev/null; then
  log "API via Nginx: $(curl -s http://127.0.0.1:8088/api/health)"
else
  warn "API não responde — verifique logs"
fi

HOSTNAME=$(hostname 2>/dev/null || echo localhost)
echo ""
log "Deploy concluído ($MODE)!"
echo "  Frontend:  http://${HOSTNAME}:8088"
echo "  API docs:  http://127.0.0.1:8000/docs"
echo "  .env:      $ENV_FILE"
if [[ "$MODE" == "docker" ]]; then
  echo "  Logs:      docker compose -f docker-compose.prod.yml logs -f"
else
  echo "  Logs:      sudo journalctl -u chat-ia-backend -f"
fi
