"""
Servidor Flask do Simulador Visual de AFD — "Linha Decimal" (Metáfora do Metrô).
"""

from flask import Flask, jsonify, render_template, request

from afd import (
    CASOS_TESTE_EXTRAS,
    CASOS_TESTE_FASE1,
    executar_bateria_testes,
    obter_definicao_formal,
    simular_afd,
)

app = Flask(__name__)

# Limite técnico da visualização (uma célula de fita e um item de diário por símbolo).
# Não faz parte da linguagem reconhecida: o AFD aceita números de qualquer tamanho.
TAMANHO_MAXIMO_CADEIA = 100


@app.route("/")
def index():
    """Renderiza a interface principal do simulador."""
    return render_template("index.html")


@app.route("/api/definicao", methods=["GET"])
def api_definicao():
    """Retorna a formalização M = (Q, Σ, δ, q0, F) e os casos de teste pré-definidos."""
    definicao = obter_definicao_formal()
    definicao["casos_fase1"] = [
        {"cadeia": cadeia, "esperado": esperado, "justificativa": justificativa}
        for cadeia, esperado, justificativa in CASOS_TESTE_FASE1
    ]
    definicao["casos_extras"] = [
        {"cadeia": cadeia, "esperado": esperado, "justificativa": justificativa}
        for cadeia, esperado, justificativa in CASOS_TESTE_EXTRAS
    ]
    definicao["tamanho_maximo_cadeia"] = TAMANHO_MAXIMO_CADEIA
    return jsonify(definicao)


@app.route("/api/simular", methods=["POST"])
def api_simular():
    """Executa a simulação passo a passo do AFD para a cadeia informada."""
    dados = request.get_json(silent=True)
    if not isinstance(dados, dict) or "cadeia" not in dados:
        return jsonify({"erro": "Payload JSON inválido. Envie {'cadeia': '...'}."}), 400

    cadeia = dados["cadeia"]
    if not isinstance(cadeia, str):
        return jsonify({"erro": "O campo 'cadeia' deve ser uma string."}), 400

    if len(cadeia) > TAMANHO_MAXIMO_CADEIA:
        return (
            jsonify(
                {
                    "erro": f"Cadeia muito longa para a visualização: {len(cadeia)} símbolos "
                    f"(limite de {TAMANHO_MAXIMO_CADEIA})."
                }
            ),
            400,
        )

    resultado = simular_afd(cadeia)
    return jsonify(resultado)


@app.route("/api/testes", methods=["GET"])
def api_testes():
    """Executa e retorna os resultados da bateria de testes da Fase 1 e extras."""
    incluir_extras = request.args.get("extras", "1") != "0"
    resultados = executar_bateria_testes(incluir_extras=incluir_extras)
    aprovados = sum(1 for item in resultados if item["passou"])
    return jsonify(
        {
            "total": len(resultados),
            "aprovados": aprovados,
            "resultados": resultados,
        }
    )


if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
