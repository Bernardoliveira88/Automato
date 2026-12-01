"""Testes da API Flask do simulador visual (simulador-afd-metro/app.py)."""

import pytest

from app import TAMANHO_MAXIMO_CADEIA, app


@pytest.fixture
def cliente():
    app.config.update(TESTING=True)
    with app.test_client() as cliente:
        yield cliente


def test_pagina_principal(cliente):
    resposta = cliente.get("/")
    assert resposta.status_code == 200
    assert "Linha Decimal" in resposta.get_data(as_text=True)


def test_definicao_formal(cliente):
    dados = cliente.get("/api/definicao").get_json()
    assert dados["estado_inicial"] == "q0"
    assert dados["estados_finais"] == ["q2", "q4"]
    assert len(dados["casos_fase1"]) == 10
    assert all(caso["justificativa"] for caso in dados["casos_extras"])
    assert dados["tamanho_maximo_cadeia"] == TAMANHO_MAXIMO_CADEIA


@pytest.mark.parametrize(
    ("cadeia", "aceita", "estado_final"),
    [("-12.345", True, "q4"), ("42", True, "q2"), ("3.", False, "q3"), ("", False, "q0")],
)
def test_simular(cliente, cadeia, aceita, estado_final):
    dados = cliente.post("/api/simular", json={"cadeia": cadeia}).get_json()
    assert dados["aceita"] is aceita
    assert dados["estado_final"] == estado_final
    assert dados["cadeia"] == cadeia


def test_simular_preserva_espacos(cliente):
    dados = cliente.post("/api/simular", json={"cadeia": " 7"}).get_json()
    assert dados["comprimento"] == 2
    assert dados["aceita"] is False


@pytest.mark.parametrize(
    "corpo",
    [None, [], {"texto": "7"}, {"cadeia": 7}, {"cadeia": None}],
)
def test_simular_rejeita_payload_invalido(cliente, corpo):
    resposta = cliente.post("/api/simular", json=corpo)
    assert resposta.status_code == 400
    assert "erro" in resposta.get_json()


def test_simular_aceita_cadeia_no_limite(cliente):
    resposta = cliente.post("/api/simular", json={"cadeia": "1" * TAMANHO_MAXIMO_CADEIA})
    assert resposta.status_code == 200
    assert resposta.get_json()["aceita"] is True


def test_simular_rejeita_cadeia_acima_do_limite(cliente):
    resposta = cliente.post("/api/simular", json={"cadeia": "1" * (TAMANHO_MAXIMO_CADEIA + 1)})
    assert resposta.status_code == 400
    assert "muito longa" in resposta.get_json()["erro"]


def test_bateria_de_testes(cliente):
    dados = cliente.get("/api/testes").get_json()
    assert dados["total"] == 18
    assert dados["aprovados"] == dados["total"]

    so_fase1 = cliente.get("/api/testes?extras=0").get_json()
    assert so_fase1["total"] == 10
