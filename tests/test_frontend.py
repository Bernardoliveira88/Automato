"""Garante que a maquete 3D carrega sem internet.

O Three.js fica em `static/vendor/three` e é resolvido pelo importmap de
`index.html`. Estes testes seguem cada `import` a partir de `static/js/metro3d.js`
(inclusive os imports internos do Three.js) e conferem que todos apontam para
arquivos locais existentes, servidos pelo Flask.
"""

import json
from html.parser import HTMLParser
from pathlib import Path

import pytest

from app import app

STATIC = Path(__file__).resolve().parent.parent / "simulador-afd-metro" / "static"
PREFIXO_STATIC = "/static/"


class _LeitorPagina(HTMLParser):
    """Extrai o importmap e o caminho do módulo da maquete (data-metro3d-src)."""

    def __init__(self):
        super().__init__()
        self.importmap = None
        self.modulo_3d = None
        self._dentro_importmap = False

    def handle_starttag(self, tag, attrs):
        atributos = dict(attrs)
        if tag == "script" and atributos.get("type") == "importmap":
            self._dentro_importmap = True
        if tag == "body":
            self.modulo_3d = atributos.get("data-metro3d-src")

    def handle_endtag(self, tag):
        if tag == "script":
            self._dentro_importmap = False

    def handle_data(self, data):
        if self._dentro_importmap and data.strip():
            self.importmap = json.loads(data)


@pytest.fixture(scope="module")
def pagina():
    app.config.update(TESTING=True)
    with app.test_client() as cliente:
        leitor = _LeitorPagina()
        leitor.feed(cliente.get("/").get_data(as_text=True))
    assert leitor.importmap is not None, "index.html deve declarar um importmap"
    assert leitor.modulo_3d, "<body> deve indicar o módulo da maquete em data-metro3d-src"
    return leitor


def _arquivo_local(url):
    assert url.startswith(PREFIXO_STATIC), f"{url} não é um arquivo local (sem CDN na apresentação)"
    return STATIC / url[len(PREFIXO_STATIC):]


def _especificadores(codigo):
    """Alvos de `import … from "x"`, `export … from "x"`, `import "x"` e `import("x")`."""
    alvos = []
    for gatilho in ('from "', "from '", 'import "', "import '", 'import("', "import('"):
        inicio = 0
        while (i := codigo.find(gatilho, inicio)) != -1:
            j = i + len(gatilho)
            k = codigo.find(gatilho[-1], j)
            alvos.append(codigo[j:k])
            inicio = k + 1
    return alvos


def _resolver(especificador, arquivo, mapa):
    if especificador.startswith(("./", "../")):
        return (arquivo.parent / especificador).resolve()
    if especificador in mapa:
        return mapa[especificador]
    for prefixo, pasta in mapa.items():
        if prefixo.endswith("/") and especificador.startswith(prefixo):
            return (pasta / especificador[len(prefixo):]).resolve()
    raise AssertionError(f"{arquivo.name}: import sem mapeamento no importmap: {especificador!r}")


def test_importmap_aponta_para_arquivos_locais(pagina):
    for nome, url in pagina.importmap["imports"].items():
        destino = _arquivo_local(url)
        if nome.endswith("/"):
            assert destino.is_dir(), f"{nome} → {url} não é uma pasta"
        else:
            assert destino.is_file(), f"{nome} → {url} não existe"


def test_todos_os_imports_da_maquete_resolvem(pagina):
    mapa = {nome: _arquivo_local(url).resolve() for nome, url in pagina.importmap["imports"].items()}
    pendentes = [_arquivo_local(pagina.modulo_3d).resolve()]
    visitados = set()
    while pendentes:
        arquivo = pendentes.pop()
        if arquivo in visitados:
            continue
        assert arquivo.is_file(), f"módulo não encontrado: {arquivo}"
        visitados.add(arquivo)
        codigo = arquivo.read_text(encoding="utf-8")
        pendentes.extend(_resolver(e, arquivo, mapa) for e in _especificadores(codigo))

    nomes = {arquivo.name for arquivo in visitados}
    # Sanidade: o grafo percorrido inclui o núcleo do Three.js e os efeitos sonoros
    assert {"metro3d.js", "sound.js", "three.module.js", "three.core.js"} <= nomes


def test_modulos_sao_servidos_pelo_flask(pagina):
    urls = [pagina.modulo_3d] + [u for n, u in pagina.importmap["imports"].items() if not n.endswith("/")]
    with app.test_client() as cliente:
        for url in urls:
            resposta = cliente.get(url)
            assert resposta.status_code == 200, url
            assert "javascript" in resposta.content_type, url
            resposta.close()
