"""
Expressão regular equivalente ao AFD "Linha Decimal" e conferência com re.fullmatch.

Notação da entrega
    |      união ("ou")
    *      fecho de Kleene (zero ou mais repetições)
    ( )    agrupamento
    ε      cadeia vazia
    d      abreviação de (0|1|2|3|4|5|6|7|8|9)
    + - .  aqui são só símbolos do alfabeto Σ, nunca operadores

    ER = (+ | - | ε) d d* (ε | . d d*)

A mesma expressão no módulo re do Python
    [+-]?[0-9]+(\\.[0-9]+)?

    [+-]?        ≡ (+ | - | ε)      dentro de [ ], "+" é o caractere
    [0-9]+       ≡ d d*             fora de [ ], "+" significa "uma ou mais vezes"
    \\.           ≡ o caractere "."  sem a barra, "." casaria qualquer caractere
    ( ... )?     ≡ (ε | ...)
    [0-9], não \\d: \\d também aceita dígitos Unicode como "٣", que não estão em Σ.

Este arquivo não faz parte do simulador. O AFD (automato.py e simulador-afd-metro/afd.py)
continua validando só pela tabela δ; a expressão regular é um gabarito independente que
prova que diagrama, expressão e código reconhecem a mesma linguagem.

Uso
    python expressao_regular.py              bateria da apresentação + conferência exaustiva
    python expressao_regular.py 3,14 12a     confere cadeias digitadas na hora
"""

import itertools
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "simulador-afd-metro"))

import afd  # noqa: E402  (motor da Fase 2, o mesmo que a interface usa)
import automato  # noqa: E402  (motor da Fase 1, terminal)

ER_FORMAL = "(+ | - | ε) d d* (ε | . d d*),  com d = (0|1|2|3|4|5|6|7|8|9)"
ER_PYTHON = r"[+-]?[0-9]+(\.[0-9]+)?"
PADRAO = re.compile(ER_PYTHON)

# Conferência exaustiva. Os 10 dígitos ocupam a mesma coluna de δ, então dois representantes
# bastam para cadeias longas; as curtas usam Σ inteiro. "a", "," e " " estão fora de Σ.
SIMBOLOS_COMPLETOS = "0123456789+-.a, "
TAMANHO_COMPLETO = 3
SIMBOLOS_REPRESENTANTES = "07+-.a,"
TAMANHO_REPRESENTANTES = 6


def aceita_pela_er(cadeia: str) -> bool:
    """fullmatch exige que a expressão case com a cadeia inteira (match e search não exigem)."""
    return PADRAO.fullmatch(cadeia) is not None


def todas_as_cadeias(simbolos: str, tamanho_maximo: int):
    for tamanho in range(tamanho_maximo + 1):
        for tupla in itertools.product(simbolos, repeat=tamanho):
            yield "".join(tupla)


def conferir(cadeias) -> tuple[int, list[str]]:
    """Compara ER, AFD da Fase 2 e AFD da Fase 1; devolve (total, divergências)."""
    total = 0
    divergencias = []
    for cadeia in cadeias:
        total += 1
        er = aceita_pela_er(cadeia)
        fase2 = afd.simular_afd(cadeia)["aceita"]
        fase1 = automato.simular_afd(cadeia)[0]
        if not er == fase2 == fase1:
            divergencias.append(cadeia)
    return total, divergencias


def conferir_exaustivo() -> tuple[int, list[str]]:
    curtas = todas_as_cadeias(SIMBOLOS_COMPLETOS, TAMANHO_COMPLETO)
    longas = todas_as_cadeias(SIMBOLOS_REPRESENTANTES, TAMANHO_REPRESENTANTES)
    return conferir(itertools.chain(curtas, longas))


def linha_da_cadeia(cadeia: str) -> str:
    simulacao = afd.simular_afd(cadeia)
    caminho = " → ".join(simulacao["caminho_estados"])
    afd_txt = "aceita" if simulacao["aceita"] else "rejeitada"
    er_txt = "aceita" if aceita_pela_er(cadeia) else "rejeitada"
    confere = "✔" if simulacao["aceita"] == aceita_pela_er(cadeia) else "✘ DIVERGE"
    return f"{cadeia!r:<11} {afd_txt:<10} {er_txt:<10} {confere:<3} {caminho}"


def imprimir_tabela(cadeias) -> int:
    print(f"{'Cadeia':<11} {'AFD':<10} {'ER':<10} {'':<3} Caminho no AFD")
    print("-" * 78)
    divergentes = 0
    for cadeia in cadeias:
        linha = linha_da_cadeia(cadeia)
        divergentes += "DIVERGE" in linha
        print(linha)
    return divergentes


def main(argumentos: list[str]) -> int:
    print(f"ER formal : {ER_FORMAL}")
    print(f"ER Python : re.fullmatch(r\"{ER_PYTHON}\", cadeia)\n")

    if argumentos:
        return 1 if imprimir_tabela(argumentos) else 0

    casos = afd.CASOS_TESTE_FASE1 + afd.CASOS_TESTE_EXTRAS
    aceitas = [c for c, esperado, _ in casos if esperado]
    rejeitadas = [c for c, esperado, _ in casos if not esperado]
    print(f"Bateria: {len(aceitas)} aceitas e {len(rejeitadas)} rejeitadas\n")
    divergentes = imprimir_tabela(aceitas + rejeitadas)

    total, divergencias = conferir_exaustivo()
    print(
        f"\nConferência exaustiva: {total} cadeias (Σ inteiro até {TAMANHO_COMPLETO} símbolos e "
        f"'{SIMBOLOS_REPRESENTANTES}' até {TAMANHO_REPRESENTANTES}), {len(divergencias)} divergências "
        "entre ER, afd.py e automato.py."
    )
    for cadeia in divergencias[:10]:
        print(f"  diverge: {cadeia!r}")
    return 1 if divergentes or divergencias else 0


if __name__ == "__main__":
    for fluxo in (sys.stdout, sys.stderr):
        if hasattr(fluxo, "reconfigure"):
            fluxo.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
