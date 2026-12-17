#!/usr/bin/env python3
"""
Job nocturno de ValorAuto en Azure (Container Apps Job, cron 0 7 * * * UTC = 3:00 AM Bolivia).

Solo reentrena si cambió el dataset (ADR-0003, ADR-0014):

1. Lee el puntero DVC del dataset en DagsHub (SNARF3/ValorAutoData, rama main) y lo
   compara con el hash guardado en Blob (precalc/estado.json).
2. Sin cambios: termina en segundos, sin instalar nada (solo biblioteca estándar).
3. Con cambios: baja el paquete del pipeline (pipeline/valorauto-pipeline.tar.gz),
   instala dependencias, `dvc pull`, entrena y registra en MLflow
   (scripts/sync_dagshub_model.py), valida precalc.db y publica, en este orden,
   precalc.db → precalc.json → estado.json. Si algo falla, no publica nada y el
   estado no cambia: la próxima noche se reintenta.

Cada corrida deja una línea `[reentreno] FIN resultado=...` o `[reentreno] FALLO ...`
(sobre esas líneas se arman las alertas de correo). Nunca imprime secretos.

Acceso a Blob con la identidad administrada del job (sin claves).
"""
from __future__ import annotations

import base64
import json
import os
import re
import sqlite3
import subprocess
import sys
import tarfile
import io
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

URL_PUNTERO = (
    "https://dagshub.com/api/v1/repos/SNARF3/ValorAutoData/raw/main/data/vehicles/vehicles_clean.csv.dvc"
)
RUTA_PUNTERO = Path("data/vehicles/vehicles_clean.csv.dvc")
TABLA = "precalculated_prices"


def log(mensaje: str) -> None:
    print(f"[reentreno] {mensaje}", flush=True)


def abrir_url_real(req: urllib.request.Request) -> bytes:
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def leer_hash_dagshub(abrir_url, usuario: str, token: str) -> tuple[str, str]:
    credencial = base64.b64encode(f"{usuario}:{token}".encode()).decode()
    req = urllib.request.Request(URL_PUNTERO, headers={"Authorization": f"Basic {credencial}"})
    contenido = abrir_url(req).decode()
    m = re.search(r"md5:\s*([0-9a-f]{32})", contenido)
    if not m:
        raise ValueError("el puntero DVC de DagsHub no tiene md5")
    return m.group(1), contenido


def token_identidad(abrir_url) -> str:
    """Token de la identidad administrada de Container Apps para Azure Storage."""
    url = os.environ["IDENTITY_ENDPOINT"] + "?" + urllib.parse.urlencode(
        {"resource": "https://storage.azure.com/", "api-version": "2019-08-01"}
    )
    req = urllib.request.Request(url, headers={"X-IDENTITY-HEADER": os.environ["IDENTITY_HEADER"]})
    return json.loads(abrir_url(req))["access_token"]


class Blob:
    """Cliente mínimo de Blob Storage (REST) con token Bearer."""

    def __init__(self, cuenta: str, obtener_token, abrir_url):
        self.base = f"https://{cuenta}.blob.core.windows.net"
        self.obtener_token = obtener_token
        self.abrir_url = abrir_url

    def _cabeceras(self, extra=None) -> dict:
        return {"Authorization": f"Bearer {self.obtener_token()}", "x-ms-version": "2021-08-06", **(extra or {})}

    def descargar(self, contenedor: str, nombre: str) -> bytes | None:
        req = urllib.request.Request(f"{self.base}/{contenedor}/{nombre}", headers=self._cabeceras())
        try:
            return self.abrir_url(req)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise

    def subir(self, contenedor: str, nombre: str, datos: bytes, tipo: str) -> None:
        req = urllib.request.Request(
            f"{self.base}/{contenedor}/{nombre}",
            data=datos,
            method="PUT",
            headers=self._cabeceras({"x-ms-blob-type": "BlockBlob", "Content-Type": tipo}),
        )
        self.abrir_url(req)


def validar_precalc(ruta: Path) -> int:
    if not ruta.exists():
        raise ValueError("no se generó precalc.db")
    con = sqlite3.connect(ruta)
    try:
        existe = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (TABLA,)).fetchone()
        if not existe:
            raise ValueError(f"precalc.db no tiene la tabla {TABLA}")
        filas = con.execute(f"SELECT COUNT(*) FROM {TABLA}").fetchone()[0]
    finally:
        con.close()
    if filas == 0:
        raise ValueError(f"la tabla {TABLA} está vacía")
    return filas


def correr_real(cmd: list[str], cwd: Path, env: dict) -> None:
    subprocess.run(cmd, cwd=cwd, env={**os.environ, **env}, check=True)


def _entrenar(entorno: dict, blob, contenido_puntero: str, correr) -> Path:
    trabajo = Path(entorno.get("TRABAJO_DIR", "/tmp/trabajo"))
    trabajo.mkdir(parents=True, exist_ok=True)
    paquete = blob.descargar("pipeline", "valorauto-pipeline.tar.gz")
    if paquete is None:
        raise FileNotFoundError("falta pipeline/valorauto-pipeline.tar.gz en Blob")
    with tarfile.open(fileobj=io.BytesIO(paquete), mode="r:gz") as tar:
        tar.extractall(trabajo, filter="data")
    (trabajo / RUTA_PUNTERO).parent.mkdir(parents=True, exist_ok=True)
    (trabajo / RUTA_PUNTERO).write_text(contenido_puntero)

    usuario, token = entorno["DAGSHUB_USER"], entorno["DAGSHUB_TOKEN"]
    py = sys.executable
    log("dataset nuevo: instalando dependencias")
    correr([py, "-m", "pip", "install", "-q", "-r", "requirements-job.txt"], trabajo, {})
    correr(["dvc", "remote", "modify", "origin", "--local", "auth", "basic"], trabajo, {})
    correr(["dvc", "remote", "modify", "origin", "--local", "user", usuario], trabajo, {})
    correr(["dvc", "remote", "modify", "origin", "--local", "password", token], trabajo, {})
    log("descargando el dataset (dvc pull)")
    correr(["dvc", "pull", str(RUTA_PUNTERO)], trabajo, {})
    log("entrenando y registrando el modelo en MLflow")
    correr([py, "-m", "scripts.sync_dagshub_model"], trabajo, {})
    return trabajo / "data" / "precalc.db"


def ejecutar(entorno: dict, blob, abrir_url, correr) -> int:
    token = entorno.get("DAGSHUB_TOKEN", "")
    try:
        md5, contenido = leer_hash_dagshub(abrir_url, entorno["DAGSHUB_USER"], token)
        estado_crudo = blob.descargar("precalc", "estado.json")
        anterior = json.loads(estado_crudo).get("hash") if estado_crudo else None
        log(f"hash del dataset en DagsHub: {md5} | último entrenado: {anterior or 'ninguno'}")
        if md5 == anterior:
            log("FIN resultado=sin_cambios")
            return 0

        ruta_db = _entrenar(entorno, blob, contenido, correr)
        filas = validar_precalc(ruta_db)
        ahora = datetime.now(timezone.utc).isoformat(timespec="seconds")
        blob.subir("precalc", "precalc.db", ruta_db.read_bytes(), "application/vnd.sqlite3")
        meta = {"version": ahora, "filas": filas, "hash_dataset": md5, "generado_en": ahora}
        blob.subir("precalc", "precalc.json", json.dumps(meta).encode(), "application/json")
        blob.subir("precalc", "estado.json", json.dumps({"hash": md5, "fecha": ahora}).encode(), "application/json")
        log(f"precalc.db publicado: {filas:,} filas")
        log("FIN resultado=reentrenado")
        return 0
    except Exception as e:  # noqa: BLE001 - toda falla termina en FALLO + código 1
        if isinstance(e, subprocess.CalledProcessError):
            # El comando puede llevar credenciales (dvc remote modify): no se imprime
            motivo = f"un comando terminó con código {e.returncode}"
        else:
            motivo = str(e)
        if token:
            motivo = motivo.replace(token, "***")
        log(f"FALLO {type(e).__name__}: {motivo}")
        return 1


if __name__ == "__main__":
    blob_real = Blob(os.environ["AZURE_STORAGE_ACCOUNT"], lambda: token_identidad(abrir_url_real), abrir_url_real)
    sys.exit(ejecutar(dict(os.environ), blob_real, abrir_url_real, correr_real))
