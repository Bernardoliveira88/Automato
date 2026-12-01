"""Testes do simulador de terminal da Fase 1 (automato.py)."""

import itertools
import os
import subprocess
import sys
from pathlib import Path

import pytest

import afd
import automato

RAIZ = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize(
    ("cadeia", "esperado", "justificativa"),
    afd.CASOS_TESTE_FASE1 + afd.CASOS_TESTE_EXTRAS,
)
def test_casos_oficiais_e_extras(cadeia, esperado, justificativa):
    aceita, _motivo = automato.simular_afd(cadeia)
    assert aceita is esperado, justificativa


def test_fase1_e_fase2_concordam_em_todas_as_cadeias_curtas():
    # Os dois motores são implementações separadas; precisam reconhecer a mesma linguagem
    divergencias = []
    for tamanho in range(7):
        for tupla in itertools.product("0+-.a", repeat=tamanho):
            cadeia = "".join(tupla)
            if automato.simular_afd(cadeia)[0] != afd.simular_afd(cadeia)["aceita"]:
                divergencias.append(cadeia)
    assert divergencias == []


def test_menu_funciona_com_saida_redirecionada_nao_utf8():
    env = {**os.environ, "PYTHONIOENCODING": "cp1252"}
    env.pop("PYTHONUTF8", None)
    processo = subprocess.run(
        [sys.executable, str(RAIZ / "automato.py")],
        input="1\n2\n-12.5\n0\n".encode("utf-8"),
        capture_output=True,
        env=env,
        timeout=60,
    )
    saida = processo.stdout.decode("utf-8")
    assert processo.returncode == 0, processo.stderr.decode("utf-8", "replace")
    assert "FALHA" not in saida
    assert "ACEITA ✔" in saida
