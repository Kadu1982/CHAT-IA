from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from db.session import init_db
from middleware.auth import ApiKeyMiddleware
from routers import chat, conversations, gpu, health, messages, models, tools_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Chat IA - Ollama", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(ApiKeyMiddleware)

app.include_router(health.router)
app.include_router(models.router)
app.include_router(conversations.router)
app.include_router(messages.router)
app.include_router(chat.router)
app.include_router(gpu.router)
app.include_router(tools_router.router)


@app.get("/")
def root() -> dict[str, str]:
    return {"message": "Chat IA API", "docs": "/docs"}
