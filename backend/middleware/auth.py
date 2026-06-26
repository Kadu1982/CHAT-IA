from fastapi import HTTPException, Request
from starlette.middleware.base import BaseHTTPMiddleware

from config import settings


class ApiKeyMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if not settings.api_key:
            return await call_next(request)

        if request.url.path in {"/", "/docs", "/openapi.json", "/redoc"}:
            return await call_next(request)

        if request.url.path == "/api/health" and request.method == "GET":
            return await call_next(request)

        header_key = request.headers.get("X-API-Key", "")
        if header_key != settings.api_key:
            raise HTTPException(status_code=401, detail="API key inválida")

        return await call_next(request)
