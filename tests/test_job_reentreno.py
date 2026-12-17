"""Tests del job de reentrenamiento en Azure (scripts/azure/job_reentreno.py).

Sin red ni Azure: DagsHub, Blob y los comandos (pip, dvc, entrenamiento) son fakes.
"""
import io
import json
import sqlite3
import subprocess
import tarfile
import urllib.error
import urllib.request

import pytest

from scripts.azure.job_reentreno import Blob, ejecutar, leer_hash_dagshub, token_identidad, validar_precalc

HASH_NUEVO = "73d8ef056c15b2721e9c12a91efcf330"
HASH_VIEJO = "b2d016754aa65240c831824f9f965745"
TOKEN = "token-secreto-de-dagshub"
URL_PUNTERO = "https://dagshub.com/api/v1/repos/SNARF3/ValorAutoData/raw/main/data/vehicles/vehicles_clean.csv.dvc"
PUNTERO = f"outs:\n- md5: {HASH_NUEVO}\n  size: 27522535\n  hash: md5\n  path: vehicles_clean.csv\n"


def paquete_pipeline() -> bytes:
    """tar.gz mínimo con lo que el job espera encontrar."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for nombre, contenido in {
            "requirements-job.txt": b"pandas\n",
            "data/vehicles/vehicles_clean.csv.dvc": f"outs:\n- md5: {HASH_VIEJO}\n".encode(),
        }.items():
            info = tarfile.TarInfo(nombre)
            info.size = len(contenido)
            tar.addfile(info, io.BytesIO(contenido))
    return buf.getvalue()


class BlobFalso:
    def __init__(self, estado_hash=None):
        self.datos = {("pipeline", "valorauto-pipeline.tar.gz"): paquete_pipeline()}
        if estado_hash:
            self.datos[("precalc", "estado.json")] = json.dumps({"hash": estado_hash}).encode()
        self.orden_subidas = []

    def descargar(self, contenedor, nombre):
        return self.datos.get((contenedor, nombre))

    def subir(self, contenedor, nombre, datos, tipo):
        self.datos[(contenedor, nombre)] = datos
        self.orden_subidas.append((contenedor, nombre))

    @property
    def subidos(self):
        return [n for _, n in self.orden_subidas]


def abrir_dagshub(req):
    assert req.full_url == URL_PUNTERO
    assert req.get_header("Authorization", "").startswith("Basic ")
    return PUNTERO.encode()


def crear_correr(comandos, filas=3, falla_en=None):
    def correr(cmd, cwd, env):
        comandos.append(cmd)
        if falla_en and falla_en in cmd:
            raise subprocess.CalledProcessError(1, cmd)
        if "scripts.sync_dagshub_model" in cmd:
            con = sqlite3.connect(cwd / "data" / "precalc.db")
            con.execute("CREATE TABLE precalculated_prices (manufacturer TEXT, predicted_price REAL)")
            con.executemany("INSERT INTO precalculated_prices VALUES (?, ?)", [("toyota", 1.0)] * filas)
            con.commit()
            con.close()
    return correr


@pytest.fixture
def entorno(tmp_path):
    return {"DAGSHUB_USER": "usuario", "DAGSHUB_TOKEN": TOKEN, "TRABAJO_DIR": str(tmp_path / "trabajo")}


def test_sin_cambios_no_entrena_ni_sube(entorno, capsys):
    blob, comandos = BlobFalso(estado_hash=HASH_NUEVO), []
    assert ejecutar(entorno, blob, abrir_dagshub, crear_correr(comandos)) == 0
    assert comandos == []
    assert blob.subidos == []
    assert "[reentreno] FIN resultado=sin_cambios" in capsys.readouterr().out


def test_con_cambios_entrena_y_publica_en_orden(entorno, capsys):
    blob, comandos = BlobFalso(estado_hash=HASH_VIEJO), []
    assert ejecutar(entorno, blob, abrir_dagshub, crear_correr(comandos)) == 0
    assert blob.subidos == ["precalc.db", "precalc.json", "estado.json"]
    assert json.loads(blob.datos[("precalc", "estado.json")])["hash"] == HASH_NUEVO
    meta = json.loads(blob.datos[("precalc", "precalc.json")])
    assert meta["filas"] == 3 and meta["hash_dataset"] == HASH_NUEVO and meta["version"]
    assert any(c[1:3] == ["-m", "scripts.sync_dagshub_model"] for c in comandos)
    assert "[reentreno] FIN resultado=reentrenado" in capsys.readouterr().out


def test_escribe_el_puntero_de_dagshub_antes_del_dvc_pull(entorno):
    blob, comandos = BlobFalso(estado_hash=HASH_VIEJO), []
    vistos = {}

    def correr(cmd, cwd, env):
        if cmd[:2] == ["dvc", "pull"]:
            vistos["puntero"] = (cwd / "data" / "vehicles" / "vehicles_clean.csv.dvc").read_text()
        crear_correr(comandos)(cmd, cwd, env)

    assert ejecutar(entorno, blob, abrir_dagshub, correr) == 0
    assert HASH_NUEVO in vistos["puntero"]


def test_fallo_de_entrenamiento_no_actualiza_estado(entorno):
    blob = BlobFalso(estado_hash=HASH_VIEJO)
    assert ejecutar(entorno, blob, abrir_dagshub, crear_correr([], falla_en="scripts.sync_dagshub_model")) == 1
    assert blob.subidos == []


def test_base_vacia_se_rechaza(entorno):
    blob = BlobFalso(estado_hash=HASH_VIEJO)
    assert ejecutar(entorno, blob, abrir_dagshub, crear_correr([], filas=0)) == 1
    assert "precalc.db" not in blob.subidos


def test_primera_corrida_sin_estado_entrena(entorno):
    blob = BlobFalso(estado_hash=None)
    assert ejecutar(entorno, blob, abrir_dagshub, crear_correr([])) == 0
    assert "precalc.db" in blob.subidos


def test_el_log_de_fallo_no_contiene_el_token(entorno, capsys):
    blob = BlobFalso(estado_hash=HASH_VIEJO)
    assert ejecutar(entorno, blob, abrir_dagshub, crear_correr([], falla_en="pull")) == 1
    salida = capsys.readouterr().out
    assert "[reentreno] FALLO" in salida
    assert TOKEN not in salida


def test_validar_precalc_sin_tabla_lanza(tmp_path):
    ruta = tmp_path / "precalc.db"
    sqlite3.connect(ruta).close()
    with pytest.raises(ValueError):
        validar_precalc(ruta)


def test_leer_hash_dagshub_devuelve_md5_y_contenido():
    md5, contenido = leer_hash_dagshub(abrir_dagshub, "usuario", TOKEN)
    assert md5 == HASH_NUEVO and contenido == PUNTERO


def test_blob_descargar_404_devuelve_none_y_subir_usa_bearer():
    pedidos = []

    def abrir(req):
        pedidos.append(req)
        if req.get_method() == "GET":
            raise urllib.error.HTTPError(req.full_url, 404, "no", {}, None)
        return b""

    blob = Blob("cuenta", lambda: "tok", abrir)
    assert blob.descargar("precalc", "estado.json") is None
    blob.subir("precalc", "estado.json", b"{}", "application/json")
    put = pedidos[-1]
    assert put.full_url == "https://cuenta.blob.core.windows.net/precalc/estado.json"
    assert put.get_method() == "PUT"
    assert put.get_header("X-ms-blob-type") == "BlockBlob"
    assert put.get_header("Authorization") == "Bearer tok"


def test_token_identidad_usa_el_endpoint_de_container_apps(monkeypatch):
    monkeypatch.setenv("IDENTITY_ENDPOINT", "http://localhost:42356/msi/token")
    monkeypatch.setenv("IDENTITY_HEADER", "cabecera")

    def abrir(req):
        assert req.full_url.startswith("http://localhost:42356/msi/token?")
        assert "resource=https%3A%2F%2Fstorage.azure.com%2F" in req.full_url
        assert req.get_header("X-identity-header") == "cabecera"
        return json.dumps({"access_token": "tok"}).encode()

    assert token_identidad(abrir) == "tok"
