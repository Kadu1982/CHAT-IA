import json
import os
import shlex
import subprocess
from pathlib import Path
from typing import Any

from config import settings


def _safe_path(path: str) -> Path:
    workspace = Path(settings.workspace_root).resolve()
    target = (workspace / path).resolve()
    if not str(target).startswith(str(workspace)):
        raise ValueError("Caminho fora do workspace permitido")
    return target


async def web_search(query: str, max_results: int = 5) -> str:
    try:
        from duckduckgo_search import DDGS

        with DDGS() as ddgs:
            results = list(ddgs.text(query, max_results=max_results))
        if not results:
            return "Nenhum resultado encontrado."
        lines = []
        for idx, item in enumerate(results, start=1):
            lines.append(f"{idx}. {item.get('title', 'Sem título')}")
            lines.append(f"   URL: {item.get('href', '')}")
            lines.append(f"   {item.get('body', '')}")
        return "\n".join(lines)
    except Exception as exc:
        return f"Erro na busca web: {exc}"


async def read_file(path: str) -> str:
    try:
        target = _safe_path(path)
        if not target.exists():
            return f"Arquivo não encontrado: {path}"
        if not target.is_file():
            return f"Não é um arquivo: {path}"
        content = target.read_text(encoding="utf-8", errors="replace")
        if len(content) > 50000:
            return content[:50000] + "\n\n[... truncado ...]"
        return content
    except Exception as exc:
        return f"Erro ao ler arquivo: {exc}"


async def write_file(path: str, content: str) -> str:
    try:
        target = _safe_path(path)
        if target.exists() and not target.is_file():
            return f"Não é um arquivo: {path}"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        return f"Arquivo escrito: {path} ({len(content)} caracteres)"
    except Exception as exc:
        return f"Erro ao escrever arquivo: {exc}"


async def apply_patch(patch: str) -> str:
    if "*** Delete File:" in patch or " /dev/null" in patch or "--- /dev/null" in patch:
        return "Ação bloqueada: exclusão de arquivos via patch exige autorização explícita do usuário."
    try:
        workspace = Path(settings.workspace_root).resolve()
        dry_run = subprocess.run(
            ["patch", "--dry-run", "-p0"],
            input=patch,
            cwd=workspace,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if dry_run.returncode != 0:
            output = (dry_run.stdout + dry_run.stderr).strip()
            return f"Patch rejeitado no dry-run:\n{output}"

        applied = subprocess.run(
            ["patch", "-p0"],
            input=patch,
            cwd=workspace,
            capture_output=True,
            text=True,
            timeout=30,
        )
        output = (applied.stdout + applied.stderr).strip()
        if applied.returncode != 0:
            return f"Erro ao aplicar patch:\n{output}"
        return output or "Patch aplicado."
    except Exception as exc:
        return f"Erro ao aplicar patch: {exc}"


async def list_directory(path: str = ".") -> str:
    try:
        target = _safe_path(path)
        if not target.exists():
            return f"Diretório não encontrado: {path}"
        if not target.is_dir():
            return f"Não é um diretório: {path}"
        entries = sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
        lines = []
        for entry in entries[:200]:
            kind = "dir" if entry.is_dir() else "file"
            lines.append(f"[{kind}] {entry.name}")
        if len(entries) > 200:
            lines.append(f"... e mais {len(entries) - 200} itens")
        return "\n".join(lines) if lines else "(vazio)"
    except Exception as exc:
        return f"Erro ao listar diretório: {exc}"


DELETE_COMMANDS = {"rm", "rmdir", "unlink", "shred"}
DELETE_FLAGS = {"--delete", "--remove-source-files"}


async def run_shell(command: str) -> str:
    try:
        parts = shlex.split(command)
    except ValueError as exc:
        return f"Comando inválido: {exc}"

    first = parts[0] if parts else ""
    if first in DELETE_COMMANDS or any(flag in parts for flag in DELETE_FLAGS):
        return "Ação bloqueada: exclusão/remoção de arquivos exige autorização explícita do usuário."

    try:
        import asyncio

        proc = await asyncio.create_subprocess_shell(
            command,
            cwd=settings.workspace_root,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=30.0)
        output = stdout.decode("utf-8", errors="replace")
        err = stderr.decode("utf-8", errors="replace")
        if proc.returncode != 0:
            return f"exit={proc.returncode}\n{output}\n{err}".strip()
        return output.strip() or "(sem saída)"
    except Exception as exc:
        return f"Erro ao executar comando: {exc}"
