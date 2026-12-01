"""
Motor puro do Autômato Finito Determinístico (AFD) — "Linha Decimal" (Metáfora do Metrô).

Formalização Matemática:
    M = (Q, Σ, δ, q0, F)
    - Σ = {'0','1','2','3','4','5','6','7','8','9','+','-','.'}
    - Q = {'q0', 'q1', 'q2', 'q3', 'q4', 'q_erro'}
    - q0 = 'q0'
    - F = {'q2', 'q4'}

Restrição acadêmica:
    Nenhuma validação usa expressões regulares (`re`), `float()`, `int()` ou `try/except`
    de conversão numérica. Todo reconhecimento ocorre exclusivamente pela máquina de estados.
"""

import sys
from typing import Any

DIGITOS: frozenset[str] = frozenset("0123456789")
SINAIS: frozenset[str] = frozenset("+-")
PONTO: str = "."
ALFABETO: frozenset[str] = DIGITOS | SINAIS | frozenset({PONTO})

ESTADOS: frozenset[str] = frozenset({"q0", "q1", "q2", "q3", "q4", "q_erro"})
ESTADO_INICIAL: str = "q0"
ESTADOS_FINAIS: frozenset[str] = frozenset({"q2", "q4"})
ESTADO_ERRO: str = "q_erro"

ESTACOES: dict[str, dict[str, Any]] = {
    "q0": {
        "id": "q0",
        "nome": "Estação Partida",
        "papel": "Estado Inicial",
        "final": False,
        "erro": False,
        "portas": "Portas fechadas",
        "descricao": "Início da viagem; aguarda sinal opcional (+ ou -) ou dígito (0–9).",
    },
    "q1": {
        "id": "q1",
        "nome": "Túnel de Sinal",
        "papel": "Passagem Obrigatória",
        "final": False,
        "erro": False,
        "portas": "Portas fechadas",
        "descricao": "Leu '+' ou '-'; passagem obrigatória que exige ao menos um dígito na sequência.",
    },
    "q2": {
        "id": "q2",
        "nome": "Estação Inteiros",
        "papel": "Estado Final ✔",
        "final": True,
        "erro": False,
        "portas": "Portas abrem para desembarque",
        "descricao": "Parte inteira válida; aceita desembarque, lê mais dígitos em loop ou segue para '.' (q3).",
    },
    "q3": {
        "id": "q3",
        "nome": "Túnel Decimal",
        "papel": "Passagem Obrigatória",
        "final": False,
        "erro": False,
        "portas": "Portas fechadas",
        "descricao": "Leu '.'; passagem obrigatória que exige ao menos um dígito decimal na sequência.",
    },
    "q4": {
        "id": "q4",
        "nome": "Estação Decimais",
        "papel": "Estado Final ✔",
        "final": True,
        "erro": False,
        "portas": "Portas abrem para desembarque",
        "descricao": "Número decimal completo válido; aceita desembarque e lê dígitos decimais em loop.",
    },
    "q_erro": {
        "id": "q_erro",
        "nome": "Pátio de Desvio",
        "papel": "Estado Poço ✘",
        "final": False,
        "erro": True,
        "portas": "Via bloqueada — trem retido",
        "descricao": "Estado poço de rejeição; uma vez desviado para cá, o trem não retorna à linha principal.",
    },
}

# Função de transição δ explícita: estado -> categoria -> próximo estado
TRANSICOES: dict[str, dict[str, str]] = {
    "q0": {
        "sinal": "q1",
        "digito": "q2",
        "ponto": ESTADO_ERRO,
        "fora": ESTADO_ERRO,
    },
    "q1": {
        "sinal": ESTADO_ERRO,
        "digito": "q2",
        "ponto": ESTADO_ERRO,
        "fora": ESTADO_ERRO,
    },
    "q2": {
        "sinal": ESTADO_ERRO,
        "digito": "q2",
        "ponto": "q3",
        "fora": ESTADO_ERRO,
    },
    "q3": {
        "sinal": ESTADO_ERRO,
        "digito": "q4",
        "ponto": ESTADO_ERRO,
        "fora": ESTADO_ERRO,
    },
    "q4": {
        "sinal": ESTADO_ERRO,
        "digito": "q4",
        "ponto": ESTADO_ERRO,
        "fora": ESTADO_ERRO,
    },
    ESTADO_ERRO: {
        "sinal": ESTADO_ERRO,
        "digito": ESTADO_ERRO,
        "ponto": ESTADO_ERRO,
        "fora": ESTADO_ERRO,
    },
}

ROTULOS_CATEGORIA: dict[str, str] = {
    "sinal": "sinal (+/−)",
    "digito": "dígito (0–9)",
    "ponto": "ponto (.)",
    "fora": "fora de Σ",
}


def classificar_simbolo(simbolo: str) -> str | None:
    """Classifica um único caractere em 'sinal', 'digito', 'ponto' ou None (fora de Σ)."""
    if simbolo in SINAIS:
        return "sinal"
    if simbolo in DIGITOS:
        return "digito"
    if simbolo == PONTO:
        return "ponto"
    return None


def obter_proximo_estado(estado_atual: str, simbolo: str) -> tuple[str, str | None, str]:
    """Aplica δ(estado_atual, simbolo) retornando (proximo_estado, categoria, chave_tabela)."""
    categoria = classificar_simbolo(simbolo)
    chave_tabela = categoria if categoria is not None else "fora"
    proximo_estado = TRANSICOES[estado_atual][chave_tabela]
    return proximo_estado, categoria, chave_tabela


def narrar_transicao(
    indice: int,
    simbolo: str,
    categoria: str | None,
    origem: str,
    destino: str,
) -> str:
    """Gera uma narração clara na metáfora do metrô para cada passo da fita."""
    estacao_origem = ESTACOES[origem]["nome"]
    estacao_destino = ESTACOES[destino]["nome"]

    if categoria is None:
        if origem == ESTADO_ERRO:
            return (
                f"Passo {indice + 1}: leu '{simbolo}' (fora de Σ) — trem permanece retido "
                f"no {estacao_destino} (q_erro)."
            )
        return (
            f"Passo {indice + 1}: símbolo '{simbolo}' fora do alfabeto Σ — trem desviado "
            f"de {estacao_origem} ({origem}) para o {estacao_destino} (q_erro)."
        )

    if origem == ESTADO_ERRO:
        return (
            f"Passo {indice + 1}: leu '{simbolo}' ({ROTULOS_CATEGORIA[categoria]}) — "
            f"trem permanece preso no estado poço {estacao_destino} (q_erro)."
        )

    if destino == ESTADO_ERRO:
        razoes = {
            ("q0", "ponto"): "não pode iniciar com ponto decimal sem parte inteira",
            ("q1", "sinal"): "sinal duplicado após Túnel de Sinal",
            ("q1", "ponto"): "faltou dígito inteiro após o sinal",
            ("q2", "sinal"): "sinal não permitido no meio do número",
            ("q3", "sinal"): "sinal não permitido após o ponto decimal",
            ("q3", "ponto"): "dois pontos decimais não são permitidos",
            ("q4", "sinal"): "sinal não permitido na parte decimal",
            ("q4", "ponto"): "segundo ponto decimal rejeitado",
        }
        motivo = razoes.get((origem, categoria), "transição inválida")
        return (
            f"Passo {indice + 1}: leu '{simbolo}' ({ROTULOS_CATEGORIA[categoria]}) em "
            f"{estacao_origem} ({origem}) — {motivo}; desvio para {estacao_destino} (q_erro)."
        )

    if origem == destino:
        return (
            f"Passo {indice + 1}: leu '{simbolo}' ({ROTULOS_CATEGORIA[categoria]}) — "
            f"trem permanece na linha em loop na {estacao_destino} ({destino}); portas abertas."
        )

    portas = "portas abertas para desembarque" if destino in ESTADOS_FINAIS else "portas fechadas (passagem obrigatória)"
    return (
        f"Passo {indice + 1}: leu '{simbolo}' ({ROTULOS_CATEGORIA[categoria]}) — "
        f"partiu de {estacao_origem} ({origem}) → {estacao_destino} ({destino}); {portas}."
    )


def diagnosticar_resultado(cadeia: str, estado_final: str) -> str:
    """Explica o motivo final de aceitação ou rejeição da cadeia."""
    if cadeia == "":
        return "Cadeia vazia (ε): o trem não partiu e permaneceu em q0 (Estação Partida ∉ F)."

    estacao = ESTACOES[estado_final]
    if estado_final in ESTADOS_FINAIS:
        return (
            f"Cadeia ACEITA: viagem encerrada em {estado_final} ({estacao['nome']} ∈ F) — "
            f"{estacao['portas'].lower()}."
        )

    if estado_final == "q1":
        return "Cadeia REJEITADA: parou em q1 (Túnel de Sinal ∉ F); faltou ao menos um dígito após o sinal."
    if estado_final == "q3":
        return "Cadeia REJEITADA: parou em q3 (Túnel Decimal ∉ F); faltou ao menos um dígito após o ponto '.'."
    if estado_final == ESTADO_ERRO:
        return "Cadeia REJEITADA: viagem desviada para q_erro (Pátio de Desvio — Estado Poço ∉ F)."
    return f"Cadeia REJEITADA: parou em {estado_final} ({estacao['nome']} ∉ F)."


def simular_afd(cadeia: str) -> dict[str, Any]:
    """
    Executa o AFD passo a passo sobre `cadeia` e retorna todos os dados
    para visualização, histórico da fita e narração no front-end.
    """
    estado_atual = ESTADO_INICIAL
    passos: list[dict[str, Any]] = []
    caminho_estados: list[str] = [ESTADO_INICIAL]

    for indice, simbolo in enumerate(cadeia):
        proximo_estado, categoria, chave_tabela = obter_proximo_estado(estado_atual, simbolo)
        narracao = narrar_transicao(indice, simbolo, categoria, estado_atual, proximo_estado)

        passos.append(
            {
                "indice": indice,
                "simbolo": simbolo,
                "categoria": categoria,
                "chave_tabela": chave_tabela,
                "categoria_rotulo": ROTULOS_CATEGORIA[chave_tabela],
                "estado_origem": estado_atual,
                "estado_destino": proximo_estado,
                "estacao_origem": ESTACOES[estado_atual]["nome"],
                "estacao_destino": ESTACOES[proximo_estado]["nome"],
                "destino_final": proximo_estado in ESTADOS_FINAIS,
                "destino_erro": proximo_estado == ESTADO_ERRO,
                "narracao": narracao,
            }
        )

        estado_atual = proximo_estado
        caminho_estados.append(estado_atual)

    aceita = estado_atual in ESTADOS_FINAIS
    motivo = diagnosticar_resultado(cadeia, estado_atual)

    return {
        "cadeia": cadeia,
        "vazia": cadeia == "",
        "comprimento": len(cadeia),
        "estado_inicial": ESTADO_INICIAL,
        "estado_final": estado_atual,
        "estacao_final": ESTACOES[estado_atual],
        "aceita": aceita,
        "status": "ACEITA" if aceita else "REJEITADA",
        "motivo": motivo,
        "caminho_estados": caminho_estados,
        "passos": passos,
    }


def obter_definicao_formal() -> dict[str, Any]:
    """Retorna a formalização M = (Q, Σ, δ, q0, F) e metadados das estações."""
    return {
        "alfabeto": sorted(ALFABETO),
        "estados": ["q0", "q1", "q2", "q3", "q4", "q_erro"],
        "estado_inicial": ESTADO_INICIAL,
        "estados_finais": sorted(ESTADOS_FINAIS),
        "estado_erro": ESTADO_ERRO,
        "estacoes": ESTACOES,
        "transicoes": TRANSICOES,
    }


CASOS_TESTE_FASE1: list[tuple[str, bool, str]] = [
    ("7", True, "Um único dígito"),
    ("42", True, "Inteiro sem sinal"),
    ("+42", True, "Sinal positivo"),
    ("-42", True, "Sinal negativo"),
    ("3.14", True, "Com parte decimal"),
    ("-0.5", True, "Sinal e parte decimal"),
    ("007.250", True, "Zeros à esquerda e à direita"),
    ("3.", False, "Ponto sem dígito depois"),
    (".5", False, "Falta a parte inteira"),
    ("1.2.3", False, "Dois pontos decimais"),
]

CASOS_TESTE_EXTRAS: list[tuple[str, bool, str]] = [
    ("", False, "Cadeia vazia (ε)"),
    ("+", False, "Apenas sinal positivo"),
    ("-", False, "Apenas sinal negativo"),
    (".", False, "Apenas ponto"),
    ("--5", False, "Sinal duplicado"),
    ("-12.345", True, "Exemplo da fita (Fase 1)"),
    ("-12a", False, "Símbolo fora do alfabeto Σ"),
    ("12a", False, "Letra fora de Σ (exemplo do professor)"),
    ("3,14", False, "Vírgula fora de Σ (exemplo do professor)"),
    ("4+2", False, "Sinal após dígito"),
]


def executar_bateria_testes(incluir_extras: bool = True) -> list[dict[str, Any]]:
    """Executa os casos de teste da Fase 1 (e extras opcionais) sem usar regex ou cast."""
    casos = list(CASOS_TESTE_FASE1)
    if incluir_extras:
        casos.extend(CASOS_TESTE_EXTRAS)

    resultados: list[dict[str, Any]] = []
    for cadeia, esperado, justificativa in casos:
        simulacao = simular_afd(cadeia)
        obtido = simulacao["aceita"]
        resultados.append(
            {
                "cadeia": cadeia,
                "esperado": esperado,
                "obtido": obtido,
                "passou": obtido == esperado,
                "estado_final": simulacao["estado_final"],
                "justificativa": justificativa,
                "motivo": simulacao["motivo"],
            }
        )
    return resultados


def configurar_saida_utf8() -> None:
    """Evita UnicodeEncodeError ao imprimir ε, Σ e δ quando a saída não é UTF-8
    (saída redirecionada para arquivo, CI ou terminais com code page cp1252)."""
    for fluxo in (sys.stdout, sys.stderr):
        if hasattr(fluxo, "reconfigure"):
            fluxo.reconfigure(encoding="utf-8")


if __name__ == "__main__":
    configurar_saida_utf8()
    print("=== BATERIA DE TESTES DO AFD — LINHA DECIMAL ===")
    resultados = executar_bateria_testes(incluir_extras=True)
    total = len(resultados)
    aprovados = 0
    for item in resultados:
        if item["passou"]:
            aprovados += 1
        cadeia_repr = repr(item["cadeia"])
        esp = "Aceita" if item["esperado"] else "Rejeitada"
        obt = "Aceita" if item["obtido"] else "Rejeitada"
        status = "OK" if item["passou"] else "FALHA"
        print(
            f"{cadeia_repr:<12} | Esperado: {esp:<9} | Obtido: {obt:<9} | "
            f"Final: {item['estado_final']:<6} | {status:<5} | {item['justificativa']}"
        )
    print(f"\nResumo: {aprovados}/{total} casos aprovados.")
    # Código de saída ≠ 0 quando algum caso falha, para scripts e CI detectarem a falha
    sys.exit(0 if aprovados == total else 1)
