"""O diagrama de entrega é gerado de δ e o arquivo versionado está atualizado."""

import importlib.util
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("gerar_diagrama", RAIZ / "entrega" / "gerar_diagrama.py")
gerar_diagrama = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gerar_diagrama)


def test_svg_versionado_esta_atualizado():
    # Se falhar: rode `python entrega/gerar_diagrama.py` e regenere o PNG e o PDF
    versionado = (RAIZ / "entrega" / "diagrama_afd.svg").read_text(encoding="utf-8")
    assert versionado == gerar_diagrama.gerar_svg()


def test_cada_par_de_delta_vira_uma_aresta():
    grupos = gerar_diagrama.agrupar_transicoes()
    svg = gerar_diagrama.gerar_svg()
    assert len(grupos) == 13
    # 13 arestas de δ + a seta de início
    assert svg.count('class="aresta"') == len(grupos) + 1
    assert grupos[("q2", "q3")] == ["ponto"]
    assert grupos[("q_erro", "q_erro")] == ["digito", "sinal", "ponto"]
