# Chat IA — Interface Web para Ollama Remoto

Aplicação web self-hosted para conversar com múltiplos modelos Ollama, trocar de modelo mantendo o histórico, configurar parâmetros e usar ferramentas (tool calling).

## Funcionalidades

- Chat com streaming em tempo real (SSE)
- Múltiplas conversas persistentes (SQLite)
- Troca de modelo sem perder contexto
- Configurações por conversa: system prompt, temperature, top_p, num_ctx
- Ferramentas: `web_search`, `read_file`, `list_directory`, `run_shell` (desabilitado por padrão)
- Truncagem automática quando o histórico excede `num_ctx`

## Pré-requisitos

- Python 3.11+
- Node.js 20+
- Ollama rodando no servidor com modelos baixados

## Conexão ao servidor Ollama

O Ollama **não tem autenticação nativa**. Use uma das opções abaixo.

### Desenvolvimento — Túnel SSH

No seu PC (PowerShell ou terminal):

```bash
ssh -L 11434:127.0.0.1:11434 usuario@seu-servidor
```

Copie `.env.example` para `.env` e mantenha:

```env
OLLAMA_BASE_URL=http://127.0.0.1:11434
```

### Produção — VPN (recomendado)

Use [Tailscale](https://tailscale.com) ou WireGuard para colocar o PC/servidor da app e o servidor Ollama na mesma rede privada:

```env
OLLAMA_BASE_URL=http://100.x.x.x:11434
```

### Produção — Reverse proxy

Exponha apenas o backend da app (porta 8000) via Nginx/Caddy com HTTPS e autenticação. O Ollama permanece acessível apenas internamente:

```env
OLLAMA_BASE_URL=http://ollama:11434
```

## Instalação local

### Backend

```bash
cd backend
python -m venv .venv

# Windows
.venv\Scripts\activate

pip install -r requirements.txt
cd ..
copy .env.example .env

# Iniciar API
cd backend
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Abra http://localhost:5173

## Docker Compose

```bash
copy .env.example .env
# Edite OLLAMA_BASE_URL conforme sua rede

docker compose up --build
```

- Frontend: http://localhost:5173
- API: http://localhost:8000
- Docs: http://localhost:8000/docs

## Deploy de produção

Deploy completo com script automatizado:

```bash
./deploy/install.sh
```

O script detecta automaticamente o modo:
- **bare-metal** — venv Python + systemd + Nginx no host (porta 8088)
- **docker** — `docker-compose.prod.yml` (padrão se `python3-venv` não estiver instalado)

### Arquivos de deploy

| Arquivo | Descrição |
|---------|-----------|
| `.env` | Variáveis de ambiente (gerado a partir de `.env.example`) |
| `deploy/install.sh` | Script de instalação completo |
| `deploy/nginx/chat-ia.conf` | Nginx bare-metal (porta 8088) |
| `deploy/nginx/chat-ia-docker.conf` | Nginx em container Docker |
| `deploy/systemd/chat-ia-backend.service` | Systemd bare-metal |
| `deploy/systemd/chat-ia-docker.service` | Systemd Docker Compose |
| `docker-compose.prod.yml` | Produção: backend (host network) + nginx:8088 |

### Produção (Docker — recomendado neste servidor)

```bash
./deploy/install.sh --mode docker
```

- Frontend: http://carlos-server:8088
- Backend: porta 8000 (rede host, acessa Ollama em 127.0.0.1:11434)
- Persistência: `./data/chat.db`

Habilitar systemd (requer sudo):

```bash
sudo cp deploy/systemd/chat-ia-docker.service /etc/systemd/system/
sudo systemctl enable --now chat-ia-docker
```

### Produção (bare-metal)

Pré-requisito: `sudo apt install python3.12-venv nginx`

```bash
./deploy/install.sh --mode bare-metal
sudo cp deploy/nginx/chat-ia.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/chat-ia.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo cp deploy/systemd/chat-ia-backend.service /etc/systemd/system/
sudo systemctl enable --now chat-ia-backend
```

> Se a porta 80/443 estiver ocupada por outro serviço no host, o Chat IA continua na **8088** sem conflito.

### Acesso de fora da rede (tablet, 4G, etc.)

O Chat IA usa **seu próprio Nginx** (`chat_ia-nginx-1`, porta **8088**). Não depende de nenhum outro projeto.

```bash
# HTTPS público via Tailscale Funnel (recomendado, sem abrir porta no roteador)
bash deploy/setup-public-access.sh --funnel

# Ou port forwarding da 8088 no roteador
bash deploy/setup-public-access.sh --port-forward
```

## API principal

| Endpoint | Descrição |
|----------|-----------|
| `GET /api/health` | Status e conexão Ollama |
| `GET /api/models` | Lista modelos |
| `GET /api/conversations` | Lista threads |
| `POST /api/conversations` | Nova conversa |
| `PATCH /api/conversations/{id}` | Trocar modelo / settings |
| `GET /api/conversations/{id}/messages` | Histórico |
| `POST /api/chat` | Enviar mensagem (SSE) |
| `GET /api/tools` | Ferramentas disponíveis |

## Estrutura

```
chat_ia/
├── backend/          # FastAPI + SQLAlchemy + Ollama proxy
├── frontend/         # React + Vite + Tailwind
├── data/             # SQLite (criado automaticamente)
├── docker-compose.yml
└── .env.example
```

## Segurança

- Nunca exponha a porta `11434` do Ollama diretamente na internet
- Defina `APP_SECRET_KEY` e `API_KEY` em produção
- `run_shell` só aceita comandos na whitelist e vem desabilitado por padrão
- `read_file` e `list_directory` respeitam `WORKSPACE_ROOT`

## Troubleshooting

| Problema | Solução |
|----------|---------|
| "Servidor LLM indisponível" | Verifique túnel SSH ou `OLLAMA_BASE_URL` |
| Modelo sem tools | Use modelos como llama3, qwen2.5, mistral |
| Histórico truncado | Aumente `num_ctx` nas configurações da conversa |
