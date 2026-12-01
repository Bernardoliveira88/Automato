"""
Gera o diagrama de estados do AFD (diagrama_afd.svg) a partir da tabela TRANSICOES de afd.py.

As arestas e os rótulos saem de δ: cada par (origem, destino) vira uma seta rotulada com os
símbolos de Σ que levam de um estado ao outro. Só a posição de cada desenho está fixada aqui;
se δ mudar e alguma transição ficar sem posição (ou sobrar posição sem transição), o script
para com erro em vez de desenhar um diagrama diferente do código.

Uso: python entrega/gerar_diagrama.py
"""

import math
import sys
from pathlib import Path

PASTA = Path(__file__).resolve().parent
sys.path.insert(0, str(PASTA.parent / "simulador-afd-metro"))

from afd import ESTADO_ERRO, ESTADO_INICIAL, ESTADOS_FINAIS, TRANSICOES  # noqa: E402

RAIO = 32
CENTROS = {
    "q0": (120, 230),
    "q1": (300, 350),
    "q2": (480, 230),
    "q3": (690, 230),
    "q4": (880, 230),
    "q_erro": (560, 510),
}

# Ordem e grafia dos rótulos: "0–9" abrevia as 10 transições, uma por dígito.
CATEGORIAS = ("digito", "sinal", "ponto")
ROTULO = {"digito": "0–9", "sinal": "+, -", "ponto": "."}

# (origem, destino) -> desenho. "reta": segmento entre as bordas dos círculos;
# "curva": cubic Bézier (pontos de controle); "laco": laço acima ou abaixo do estado.
# rotulo = (x, y, âncora do texto)
GEOMETRIA = {
    ("q0", "q1"): {"tipo": "reta", "rotulo": (196, 306, "end")},
    ("q0", "q2"): {"tipo": "reta", "rotulo": (300, 218, "middle")},
    ("q1", "q2"): {"tipo": "reta", "rotulo": (402, 304, "start")},
    ("q2", "q2"): {"tipo": "laco", "lado": "cima", "rotulo": (480, 128, "middle")},
    ("q2", "q3"): {"tipo": "reta", "rotulo": (585, 218, "middle")},
    ("q3", "q4"): {"tipo": "reta", "rotulo": (785, 218, "middle")},
    ("q4", "q4"): {"tipo": "laco", "lado": "cima", "rotulo": (880, 128, "middle")},
    ("q0", "q_erro"): {
        "tipo": "curva",
        "saida": 90,
        "entrada": 165,
        "controles": ((120, 500), (360, 575)),
        "rotulo": (126, 392, "end"),
    },
    ("q1", "q_erro"): {"tipo": "reta", "rotulo": (424, 458, "end")},
    ("q2", "q_erro"): {"tipo": "reta", "rotulo": (506, 368, "end")},
    ("q3", "q_erro"): {"tipo": "reta", "rotulo": (670, 300, "start")},
    ("q4", "q_erro"): {"tipo": "reta", "rotulo": (782, 332, "start")},
    (ESTADO_ERRO, ESTADO_ERRO): {"tipo": "laco", "lado": "baixo", "rotulo": (560, 618, "middle")},
}

COR_PRINCIPAL = "#1f2933"
COR_ERRO = "#8a929b"


def ponto_na_borda(estado: str, angulo_graus: float) -> tuple[float, float]:
    cx, cy = CENTROS[estado]
    a = math.radians(angulo_graus)
    return cx + RAIO * math.cos(a), cy + RAIO * math.sin(a)


def agrupar_transicoes() -> dict[tuple[str, str], list[str]]:
    """δ restrita a Σ (a coluna 'fora' é tratamento do código, não aresta do AFD)."""
    grupos: dict[tuple[str, str], list[str]] = {}
    for origem, linha in TRANSICOES.items():
        for categoria in CATEGORIAS:
            grupos.setdefault((origem, linha[categoria]), []).append(categoria)
    return grupos


def caminho_da_aresta(origem: str, destino: str, desenho: dict) -> str:
    if desenho["tipo"] == "reta":
        (x1, y1), (x2, y2) = CENTROS[origem], CENTROS[destino]
        d = math.hypot(x2 - x1, y2 - y1)
        ux, uy = (x2 - x1) / d, (y2 - y1) / d
        return (
            f"M {x1 + RAIO * ux:.1f} {y1 + RAIO * uy:.1f} "
            f"L {x2 - RAIO * ux:.1f} {y2 - RAIO * uy:.1f}"
        )
    if desenho["tipo"] == "curva":
        x1, y1 = ponto_na_borda(origem, desenho["saida"])
        x2, y2 = ponto_na_borda(destino, desenho["entrada"])
        (c1x, c1y), (c2x, c2y) = desenho["controles"]
        return f"M {x1:.1f} {y1:.1f} C {c1x} {c1y} {c2x} {c2y} {x2:.1f} {y2:.1f}"
    # laço: sai e volta ao mesmo estado
    # cima: sai pela esquerda e volta pela direita; baixo: sai pela direita e volta pela esquerda
    cx, cy = CENTROS[origem]
    if desenho["lado"] == "cima":
        inicio, fim, altura, lado = ponto_na_borda(origem, 245), ponto_na_borda(origem, 295), cy - 100, -1
    else:
        inicio, fim, altura, lado = ponto_na_borda(origem, 65), ponto_na_borda(origem, 115), cy + 100, 1
    return (
        f"M {inicio[0]:.1f} {inicio[1]:.1f} C {cx + 55 * lado} {altura} "
        f"{cx - 55 * lado} {altura} {fim[0]:.1f} {fim[1]:.1f}"
    )


def nome_do_estado(estado: str, x: float, y: float) -> str:
    indice = estado[1:].lstrip("_")
    tamanho = 13 if len(indice) > 1 else 15
    return (
        f'<text x="{x}" y="{y + 6}" class="estado">q'
        f'<tspan dy="5" font-size="{tamanho}">{indice}</tspan></text>'
    )


def gerar_svg() -> str:
    grupos = agrupar_transicoes()
    if set(grupos) != set(GEOMETRIA):
        faltando = sorted(set(grupos) - set(GEOMETRIA))
        sobrando = sorted(set(GEOMETRIA) - set(grupos))
        raise SystemExit(f"δ e o desenho divergem. Sem posição: {faltando}. Sem transição: {sobrando}.")

    arestas = []
    for (origem, destino), categorias in grupos.items():
        desenho = GEOMETRIA[(origem, destino)]
        erro = destino == ESTADO_ERRO
        cor = COR_ERRO if erro else COR_PRINCIPAL
        seta = "seta-erro" if erro else "seta"
        rotulo = ", ".join(ROTULO[c] for c in CATEGORIAS if c in categorias)
        x, y, ancora = desenho["rotulo"]
        arestas.append(
            f'  <path class="aresta" d="{caminho_da_aresta(origem, destino, desenho)}" stroke="{cor}" '
            f'marker-end="url(#{seta})" />\n'
            f'  <text x="{x}" y="{y}" text-anchor="{ancora}" class="rotulo" fill="{cor}">{rotulo}</text>'
        )

    estados = []
    for estado, (x, y) in CENTROS.items():
        classe = "poco" if estado == ESTADO_ERRO else "no"
        estados.append(f'  <circle cx="{x}" cy="{y}" r="{RAIO}" class="{classe}" />')
        if estado in ESTADOS_FINAIS:
            estados.append(f'  <circle cx="{x}" cy="{y}" r="{RAIO - 6}" class="no" />')
        estados.append("  " + nome_do_estado(estado, x, y))

    x0, y0 = CENTROS[ESTADO_INICIAL]
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 720" width="1000" height="720">
  <title>Diagrama do AFD de números decimais com sinal opcional</title>
  <desc>Gerado por entrega/gerar_diagrama.py a partir da tabela TRANSICOES de simulador-afd-metro/afd.py.</desc>
  <defs>
    <marker id="seta" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="11" markerHeight="11"
            markerUnits="userSpaceOnUse" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="{COR_PRINCIPAL}" />
    </marker>
    <marker id="seta-erro" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="11" markerHeight="11"
            markerUnits="userSpaceOnUse" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="{COR_ERRO}" />
    </marker>
    <style>
      text {{ font-family: "Segoe UI", Arial, sans-serif; fill: {COR_PRINCIPAL}; }}
      .aresta {{ fill: none; stroke-width: 2; }}
      .no {{ fill: #ffffff; stroke: {COR_PRINCIPAL}; stroke-width: 2; }}
      .poco {{ fill: #eef0f2; stroke: {COR_PRINCIPAL}; stroke-width: 2; }}
      .estado {{ font-size: 21px; font-weight: 600; text-anchor: middle; }}
      .rotulo {{ font-family: Consolas, "Courier New", monospace; font-size: 20px; font-weight: 700;
                 paint-order: stroke; stroke: #ffffff; stroke-width: 6px; stroke-linejoin: round; }}
      .titulo {{ font-size: 22px; font-weight: 700; }}
      .legenda {{ font-size: 15px; }}
      .legenda tspan.cod {{ font-family: Consolas, "Courier New", monospace; font-weight: 700; }}
    </style>
  </defs>
  <rect width="1000" height="720" fill="#ffffff" />
  <text x="40" y="46" class="titulo">AFD M = (Q, Σ, δ, q₀, F): números decimais com sinal opcional</text>

  <path class="aresta" d="M {x0 - RAIO - 58} {y0} L {x0 - RAIO} {y0}" stroke="{COR_PRINCIPAL}" marker-end="url(#seta)" />
  <text x="{x0 - RAIO - 60}" y="{y0 - 14}" class="legenda">início</text>

{chr(10).join(arestas)}

{chr(10).join(estados)}

  <line x1="40" y1="650" x2="960" y2="650" stroke="#d5d9de" />
  <text x="40" y="676" class="legenda">Círculo duplo = estado final (F = {{q₂, q₄}}). Seta “início” = estado inicial q₀. <tspan class="cod">0–9</tspan> = dez transições, uma para cada dígito 0, 1, …, 9.</text>
  <text x="40" y="700" class="legenda">q<tspan dy="4" font-size="11">erro</tspan><tspan dy="-4"> = estado poço: nenhum símbolo sai dele. Σ = {{0–9, +, -, .}}; símbolo fora de Σ (ex.: </tspan><tspan class="cod">a</tspan>, <tspan class="cod">,</tspan>) rejeita a cadeia.</text>
</svg>
"""


if __name__ == "__main__":
    destino = PASTA / "diagrama_afd.svg"
    destino.write_text(gerar_svg(), encoding="utf-8")
    print(f"Diagrama gerado em {destino}")
