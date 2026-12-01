"""A expressão regular da entrega reconhece exatamente a mesma linguagem do AFD."""

import re
from pathlib import Path

import pytest

import afd
import automato
from expressao_regular import ER_PYTHON, aceita_pela_er, conferir_exaustivo

RAIZ = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize(
    ("cadeia", "esperado", "justificativa"), afd.CASOS_TESTE_FASE1 + afd.CASOS_TESTE_EXTRAS
)
def test_er_nos_casos_oficiais_e_extras(cadeia, esperado, justificativa):
    assert aceita_pela_er(cadeia) is esperado, justificativa


def test_er_e_os_dois_automatos_concordam_em_todas_as_cadeias_curtas():
    total, divergencias = conferir_exaustivo()
    assert total > 100_000
    assert divergencias == []


def test_bateria_da_apresentacao_tem_o_minimo_exigido():
    casos = afd.CASOS_TESTE_FASE1 + afd.CASOS_TESTE_EXTRAS
    assert sum(esperado for _, esperado, _ in casos) >= 5
    assert sum(not esperado for _, esperado, _ in casos) >= 5
    cadeias = {cadeia for cadeia, _, _ in casos}
    assert {"", "12a", "3,14"} <= cadeias  # bordas obrigatórias


@pytest.mark.parametrize(
    ("padrao_errado", "cadeia"),
    [
        (r"[+-]?[0-9]+(.[0-9]+)?", "3a14"),  # ponto sem escape casa qualquer caractere
        (r"[+-]?\d+(\.\d+)?", "٣"),  # \d aceita dígitos Unicode fora de Σ
    ],
)
def test_armadilhas_de_notacao_aceitam_cadeias_fora_da_linguagem(padrao_errado, cadeia):
    assert re.fullmatch(padrao_errado, cadeia)
    assert not re.fullmatch(ER_PYTHON, cadeia)
    assert not afd.simular_afd(cadeia)["aceita"]


def test_match_aceita_prefixo_e_fullmatch_nao():
    assert re.match(ER_PYTHON, "3.")  # casa só o "3"
    assert not aceita_pela_er("3.")
    assert not automato.simular_afd("3.")[0]


@pytest.mark.parametrize("arquivo", ["automato.py", "simulador-afd-metro/afd.py"])
def test_simuladores_nao_usam_regex(arquivo):
    codigo = (RAIZ / arquivo).read_text(encoding="utf-8")
    assert not re.search(r"^\s*(import re\b|from re import)", codigo, re.MULTILINE)
    assert not re.search(r"\bre\.(match|fullmatch|search|compile)\b", codigo)
