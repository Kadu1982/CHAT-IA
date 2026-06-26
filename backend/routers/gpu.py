import subprocess
from typing import Any

import httpx
from fastapi import APIRouter

from config import settings

router = APIRouter(prefix="/api", tags=["gpu"])


def _to_int(value: str) -> int | None:
    try:
        return int(value.strip())
    except ValueError:
        return None


def _read_nvidia_smi() -> dict[str, Any]:
    command = [
        "nvidia-smi",
        "--query-gpu=name,memory.used,memory.total,utilization.gpu,temperature.gpu,power.draw,power.limit",
        "--format=csv,noheader,nounits",
    ]
    try:
        result = subprocess.run(command, check=True, capture_output=True, text=True, timeout=2)
    except Exception as exc:
        return {"available": False, "detail": str(exc)}

    line = result.stdout.strip().splitlines()[0] if result.stdout.strip() else ""
    parts = [part.strip() for part in line.split(",")]
    if len(parts) < 7:
        return {"available": False, "detail": "nvidia-smi retornou dados incompletos"}

    return {
        "available": True,
        "name": parts[0],
        "memory_used_mb": _to_int(parts[1]),
        "memory_total_mb": _to_int(parts[2]),
        "utilization_gpu_percent": _to_int(parts[3]),
        "temperature_c": _to_int(parts[4]),
        "power_draw_w": float(parts[5]) if parts[5].replace(".", "", 1).isdigit() else None,
        "power_limit_w": float(parts[6]) if parts[6].replace(".", "", 1).isdigit() else None,
    }


async def _read_ollama_ps() -> dict[str, Any] | None:
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            response = await client.get(f"{settings.ollama_base_url.rstrip('/')}/api/ps")
            response.raise_for_status()
            data = response.json()
    except Exception:
        return None

    models = data.get("models") or []
    if not models:
        return None

    model = models[0]
    details = model.get("details") or {}
    size = model.get("size") or 0
    size_vram = model.get("size_vram") or 0
    return {
        "name": model.get("name") or model.get("model") or "",
        "size_mb": round(size / 1024 / 1024),
        "size_vram_mb": round(size_vram / 1024 / 1024),
        "processor": "100% GPU" if size > 0 and size_vram >= size else model.get("processor") or "GPU/CPU",
        "context": model.get("context_length") or model.get("context") or None,
        "until": model.get("expires_at") or "",
        "quantization": details.get("quantization_level") or "",
    }


@router.get("/gpu")
async def gpu_status() -> dict[str, Any]:
    return {
        "gpu": _read_nvidia_smi(),
        "ollama_model": await _read_ollama_ps(),
    }
