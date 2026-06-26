#!/usr/bin/env bash
# Expõe o Chat IA na internet usando o Nginx do próprio projeto (porta 8088).
# Não usa saude_nginx nem qualquer stack externo.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHAT_PORT=8088

log() { echo "[setup-public] $*"; }
die() { echo "[setup-public] ERRO: $*" >&2; exit 1; }

MODE="funnel"
for arg in "$@"; do
  case "$arg" in
    --funnel)      MODE="funnel" ;;
    --port-forward) MODE="port-forward" ;;
    -h|--help)
      cat <<'EOF'
Uso: deploy/setup-public-access.sh [--funnel|--port-forward]

Expõe o Chat IA (container chat_ia-nginx-1 na porta 8088).

  --funnel        (padrão) URL pública HTTPS via Tailscale Funnel
  --port-forward  Instruções para abrir a porta 8088 no roteador

Requisitos:
  - docker compose -f docker-compose.prod.yml up -d
  - curl http://127.0.0.1:8088/api/health retorna ok
EOF
      exit 0
      ;;
  esac
done

docker ps --format '{{.Names}}' | grep -qx chat_ia-nginx-1 || \
  die "chat_ia-nginx-1 não está rodando — execute: docker compose -f docker-compose.prod.yml up -d"

curl -sf "http://127.0.0.1:${CHAT_PORT}/api/health" >/dev/null || \
  die "Chat IA não responde em :${CHAT_PORT}"

update_cors() {
  local origin="$1"
  local env_file="$ROOT/.env"
  [[ -f "$env_file" ]] || return 0
  grep -qF "$origin" "$env_file" && return 0
  if grep -q '^CORS_ORIGINS=' "$env_file"; then
    local current
    current="$(grep '^CORS_ORIGINS=' "$env_file" | cut -d= -f2-)"
    sed -i "s|^CORS_ORIGINS=.*|CORS_ORIGINS=${current},${origin}|" "$env_file"
  else
    echo "CORS_ORIGINS=${origin}" >> "$env_file"
  fi
  log "CORS atualizado: $origin"
  docker compose -f "$ROOT/docker-compose.prod.yml" up -d --force-recreate backend >/dev/null 2>&1 || true
}

setup_funnel() {
  command -v tailscale >/dev/null || die "Tailscale não instalado"
  log "Ativando Tailscale Funnel na porta ${CHAT_PORT} (Nginx do Chat IA)..."
  if tailscale funnel status 2>/dev/null | grep -q "${CHAT_PORT}"; then
    log "Funnel já ativo para :${CHAT_PORT}"
  else
    tailscale funnel --bg "${CHAT_PORT}" || die "Falha ao ativar Funnel — habilite em https://login.tailscale.com/admin/acls (feature funnel)"
  fi
  echo ""
  tailscale funnel status
  echo ""
  local url
  url="$(tailscale funnel status 2>/dev/null | grep -oE 'https://[^ ]+' | head -1 || true)"
  if [[ -n "$url" ]]; then
    update_cors "$url"
    echo "============================================"
    echo "  Acesse de qualquer rede (sem VPN):"
    echo "  $url"
    echo "============================================"
  else
    echo "Funnel ativo. Rode: tailscale funnel status"
  fi
}

setup_port_forward() {
  local lan_ip public_ip
  lan_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  public_ip="$(curl -sf --max-time 5 ifconfig.me 2>/dev/null || curl -sf --max-time 5 icanhazip.com 2>/dev/null || true)"
  echo ""
  echo "============================================"
  echo "  Port forwarding — Nginx Chat IA :${CHAT_PORT}"
  echo "============================================"
  echo ""
  echo "1. No roteador, encaminhe a porta TCP ${CHAT_PORT} para ${lan_ip}:${CHAT_PORT}"
  echo "2. Acesse de fora da rede:"
  if [[ -n "$public_ip" ]]; then
    echo "   http://${public_ip}:${CHAT_PORT}"
    update_cors "http://${public_ip}:${CHAT_PORT}"
  else
    echo "   http://SEU_IP_PUBLICO:${CHAT_PORT}"
  fi
  echo ""
  echo "Atenção: HTTP sem criptografia. Para HTTPS use --funnel."
  echo "O app não tem login — considere definir API_KEY no .env."
}

case "$MODE" in
  funnel) setup_funnel ;;
  port-forward) setup_port_forward ;;
esac
