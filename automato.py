import sys

DIGITOS = set("0123456789")
SINAIS = set("+-")
ALFABETO = DIGITOS | SINAIS | {"."}

# Formalização: M = (Q, Σ, δ, q0, F)
ESTADO_INICIAL = "q0"
ESTADOS_FINAIS = {"q2", "q4"}
ESTADO_ERRO = "q_erro"

# Função de transição δ usando categorias de símbolo ('sinal', 'digito', 'ponto')
TRANSICOES = {
    "q0": {"sinal": "q1", "digito": "q2", "ponto": ESTADO_ERRO},
    "q1": {"sinal": ESTADO_ERRO, "digito": "q2", "ponto": ESTADO_ERRO},
    "q2": {"sinal": ESTADO_ERRO, "digito": "q2", "ponto": "q3"},
    "q3": {"sinal": ESTADO_ERRO, "digito": "q4", "ponto": ESTADO_ERRO},
    "q4": {"sinal": ESTADO_ERRO, "digito": "q4", "ponto": ESTADO_ERRO},
    ESTADO_ERRO: {"sinal": ESTADO_ERRO, "digito": ESTADO_ERRO, "ponto": ESTADO_ERRO},
}


def classificar_simbolo(char: str) -> str | None:
    if char in SINAIS:
        return "sinal"
    if char in DIGITOS:
        return "digito"
    if char == ".":
        return "ponto"
    return None  # Símbolo fora do alfabeto Σ


def simular_afd(cadeia: str, mostrar_passos: bool = False) -> tuple[bool, str]:
    estado_atual = ESTADO_INICIAL

    if mostrar_passos:
        print(f"\nCadeia: '{cadeia}' | Estado inicial: {estado_atual}")

    if cadeia == "":
        motivo = "Cadeia vazia (ε): permaneceu em q0 (não é estado final)."
        if mostrar_passos:
            print(f"  -> {motivo}")
        return False, motivo

    for i, simbolo in enumerate(cadeia):
        categoria = classificar_simbolo(simbolo)

        if categoria is None:
            motivo = f"Símbolo '{simbolo}' na posição {i} não pertence ao alfabeto Σ."
            if mostrar_passos:
                print(f"  [{i}] '{simbolo}' -> ERRO ({motivo})")
            return False, motivo

        proximo_estado = TRANSICOES[estado_atual][categoria]

        if mostrar_passos:
            print(f"  [{i}] δ({estado_atual}, '{simbolo}') -> {proximo_estado}")

        estado_atual = proximo_estado

    aceita = estado_atual in ESTADOS_FINAIS
    if aceita:
        return True, f"Parou em {estado_atual} ∈ F."
    return False, f"Parou em {estado_atual} ∉ F."


def executar_testes_fase1():
    casos_teste = [
        ("7", True),
        ("42", True),
        ("+42", True),
        ("-42", True),
        ("3.14", True),
        ("-0.5", True),
        ("007.250", True),
        ("3.", False),
        (".5", False),
        ("1.2.3", False),
    ]

    print("\n=== TESTES DA FASE 1 ===")
    print(f"{'Cadeia':<12} | {'Esperado':<10} | {'Obtido':<10} | {'Status'} | Detalhe")
    print("-" * 72)

    for cadeia, esperado in casos_teste:
        obtido, detalhe = simular_afd(cadeia, mostrar_passos=False)
        esp_txt = "Aceita" if esperado else "Rejeitada"
        obt_txt = "Aceita" if obtido else "Rejeitada"
        ok = "OK" if obtido == esperado else "FALHA"
        print(f"{cadeia:<12} | {esp_txt:<10} | {obt_txt:<10} | {ok:<6} | {detalhe}")


def main():
    while True:
        print("\n--- Simulador AFD: Números Decimais ---")
        print("1 - Executar todos os casos de teste da Fase 1")
        print("2 - Testar uma cadeia manualmente (com passo a passo)")
        print("0 - Sair")
        opcao = input("Escolha uma opção: ").strip()

        if opcao == "1":
            executar_testes_fase1()
        elif opcao == "2":
            cadeia = input("Digite a cadeia de entrada: ")
            aceita, detalhe = simular_afd(cadeia, mostrar_passos=True)
            resultado = "ACEITA ✔" if aceita else "REJEITADA ✘"
            print(f"Resultado: {resultado} ({detalhe})")
        elif opcao == "0":
            break
        else:
            print("Opção inválida.")


if __name__ == "__main__":
    # Evita UnicodeEncodeError ao imprimir ε, Σ, δ e ✔ quando a saída não é UTF-8
    for fluxo in (sys.stdout, sys.stderr):
        if hasattr(fluxo, "reconfigure"):
            fluxo.reconfigure(encoding="utf-8")
    main()