"""Testes do motor do AFD da Fase 2 (simulador-afd-metro/afd.py)."""

import itertools
import os
import subprocess
import sys
from pathlib import Path

import pytest

from afd import (
    ALFABETO,
    CASOS_TESTE_EXTRAS,
    CASOS_TESTE_FASE1,
    ESTADO_ERRO,
    ESTADO_INICIAL,
    ESTADOS,
    TRANSICOES,
    classificar_simbolo,
    executar_bateria_testes,
    simular_afd,
)

RAIZ = Path(__file__).resolve().parents[1]
DIGITOS = "0123456789"


def eh_numero_decimal(cadeia: str) -> bool:
    """Referência independente do AFD: [sinal] dígitos [. dígitos].

    Escrita sem regex, float() ou int(), para respeitar a mesma restrição acadêmica.
    """
    if cadeia[:1] in ("+", "-"):
        cadeia = cadeia[1:]
    inteira, tem_ponto, decimal = cadeia.partition(".")

    def so_digitos(parte: str) -> bool:
        return parte != "" and all(c in DIGITOS for c in parte)

    return so_digitos(inteira) and (not tem_ponto or so_digitos(decimal))


def todas_as_cadeias(simbolos: str, tamanho_maximo: int):
    for tamanho in range(tamanho_maximo + 1):
        for tupla in itertools.product(simbolos, repeat=tamanho):
            yield "".join(tupla)


@pytest.mark.parametrize(
    ("cadeia", "esperado", "justificativa"), CASOS_TESTE_FASE1 + CASOS_TESTE_EXTRAS
)
def test_casos_oficiais_e_extras(cadeia, esperado, justificativa):
    assert simular_afd(cadeia)["aceita"] is esperado, justificativa


def test_bateria_de_testes_do_servidor_passa_inteira():
    resultados = executar_bateria_testes(incluir_extras=True)
    assert len(resultados) == len(CASOS_TESTE_FASE1) + len(CASOS_TESTE_EXTRAS)
    assert all(item["passou"] for item in resultados)


def test_concorda_com_referencia_em_todas_as_cadeias_curtas():
    # 19.531 cadeias: todas as combinações de até 6 símbolos, incluindo um fora de Σ ('a')
    divergencias = [
        cadeia
        for cadeia in todas_as_cadeias("0+-.a", 6)
        if simular_afd(cadeia)["aceita"] != eh_numero_decimal(cadeia)
    ]
    assert divergencias == []


def test_delta_e_total_e_fechada_em_q():
    assert set(TRANSICOES) == ESTADOS
    for estado, linha in TRANSICOES.items():
        assert set(linha) == {"sinal", "digito", "ponto", "fora"}, estado
        assert set(linha.values()) <= ESTADOS, estado


def test_q_erro_e_estado_poco():
    assert set(TRANSICOES[ESTADO_ERRO].values()) == {ESTADO_ERRO}


def test_classificacao_dos_simbolos():
    assert all(classificar_simbolo(s) is not None for s in ALFABETO)
    # Dígitos Unicode que str.isdigit() aceitaria continuam fora de Σ
    for simbolo in ["a", " ", ",", "e", "²", "٣"]:
        assert classificar_simbolo(simbolo) is None


@pytest.mark.parametrize("cadeia", ["", "7", "-12.345", "1.2.3", "-12a", "--5", "3."])
def test_caminho_e_passos_sao_consistentes(cadeia):
    resultado = simular_afd(cadeia)
    caminho = resultado["caminho_estados"]

    assert caminho[0] == ESTADO_INICIAL
    assert len(caminho) == len(cadeia) + 1
    assert len(resultado["passos"]) == len(cadeia)
    assert resultado["estado_final"] == caminho[-1]
    for i, passo in enumerate(resultado["passos"]):
        assert passo["simbolo"] == cadeia[i]
        assert passo["estado_origem"] == caminho[i]
        assert passo["estado_destino"] == caminho[i + 1]
        assert TRANSICOES[passo["estado_origem"]][passo["chave_tabela"]] == passo["estado_destino"]


def test_script_funciona_com_saida_redirecionada_nao_utf8():
    # Antes da correção, imprimir "ε" com saída cp1252 gerava UnicodeEncodeError
    env = {**os.environ, "PYTHONIOENCODING": "cp1252"}
    env.pop("PYTHONUTF8", None)
    processo = subprocess.run(
        [sys.executable, str(RAIZ / "simulador-afd-metro" / "afd.py")],
        capture_output=True,
        env=env,
        timeout=60,
    )
    assert processo.returncode == 0, processo.stderr.decode("utf-8", "replace")
    assert "Resumo: 20/20 casos aprovados." in processo.stdout.decode("utf-8")
