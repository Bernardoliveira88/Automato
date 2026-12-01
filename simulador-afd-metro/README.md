# Simulador Visual de AFD — "Linha Decimal" (Metáfora do Metrô)

Aplicação web educacional desenvolvida para a disciplina de **Teoria da Computação (Fase 2)** que simula visualmente um **Autômato Finito Determinístico (AFD)** para reconhecimento de números decimais utilizando a metáfora de uma linha de metrô.

> **Restrição Acadêmica:** Toda a validação ocorre **exclusivamente** por meio da máquina de estados formalizada ($M = (Q, \Sigma, \delta, q_0, F)$) e de sua tabela de transição explícita. É estritamente proibido o uso de expressões regulares (`re`), `float()`, `int()` ou blocos `try/except` de conversão numérica.

---

## 1. Visão Geral do Projeto

O sistema traduz o funcionamento formal de um AFD em uma viagem de metrô interativa:

* **Fita de entrada e cabeça de leitura:** cada caractere da cadeia é exibido em uma célula indexada com sua classificação ($\Sigma$), destacando o símbolo sendo lido no momento.
* **Mapa SVG da "Linha Decimal":** mostra as estações (`q0` a `q4`), o pátio de desvio (`q_erro`), os trilhos principais/expressos e um trem animado que percorre exatamente o caminho de cada transição $\delta(q_i, c) \to q_j$.
* **Diário de bordo (narrador):** descreve em linguagem natural cada transição executada e o motivo final de aceitação ou rejeição.
* **Tabela de transição ($\delta$) sincronizada:** destaca em tempo real o estado atual e a coluna da categoria do símbolo lido.
* **Bateria de testes integrada:** executa no servidor os 10 casos oficiais da Fase 1 (7 aceitos e 3 rejeitados) mais 8 casos extras de borda, permitindo carregar qualquer caso diretamente na fita.

---

## 2. Formalização Matemática & Metáfora do Metrô

**5-Tupla:** $M = (Q, \Sigma, \delta, q_0, F)$

* **Alfabeto ($\Sigma$):** `{'0','1','2','3','4','5','6','7','8','9','+','-','.'}`
* **Estados ($Q$):** `{'q0', 'q1', 'q2', 'q3', 'q4', 'q_erro'}`
* **Estado Inicial ($q_0$):** `'q0'`
* **Estados Finais ($F$):** `{'q2', 'q4'}`

### Estações da Linha

| Estado | Estação no Metrô | Papel Formal | Portas |
| :--- | :--- | :--- | :--- |
| `q0` | **Estação Partida** | Estado Inicial ($q_0 \notin F$) | Portas fechadas (rejeita cadeia vazia $\varepsilon$) |
| `q1` | **Túnel de Sinal** | Passagem obrigatória após `+` ou `-` | Portas fechadas (exige dígito) |
| `q2` | **Estação Inteiros** | **Estado Final ✔** ($q_2 \in F$) | Portas abrem para desembarque (loop `0–9`) |
| `q3` | **Túnel Decimal** | Passagem obrigatória após `.` | Portas fechadas (exige dígito) |
| `q4` | **Estação Decimais** | **Estado Final ✔** ($q_4 \in F$) | Portas abrem para desembarque (loop `0–9`) |
| `q_erro` | **Pátio de Desvio** | **Estado Poço ✘** ($q_{\text{erro}} \notin F$) | Via bloqueada — uma vez aqui, o trem não sai mais |

### Função de Transição ($\delta$)

| Estado Atual | `sinal` (`+`, `-`) | `digito` (`0–9`) | `ponto` (`.`) | Fora de $\Sigma$ |
| :--- | :---: | :---: | :---: | :---: |
| `q0` | `q1` | `q2` | `q_erro` | `q_erro` |
| `q1` | `q_erro` | `q2` | `q_erro` | `q_erro` |
| `q2` | `q_erro` | `q2` | `q3` | `q_erro` |
| `q3` | `q_erro` | `q4` | `q_erro` | `q_erro` |
| `q4` | `q_erro` | `q4` | `q_erro` | `q_erro` |
| `q_erro` | `q_erro` | `q_erro` | `q_erro` | `q_erro` |

---

## 3. Estrutura de Arquivos

```text
simulador-afd-metro/
├── afd.py                 # Motor puro do AFD, narrador e bateria de testes
├── app.py                 # Servidor Flask (interface + API JSON)
├── requirements.txt       # Dependência única: Flask
├── README.md              # Documentação do projeto
├── templates/
│   └── index.html         # Estrutura HTML e diagrama SVG da Linha Decimal
└── static/
    ├── style.css          # Tema visual de mapa de metrô e animações
    └── script.js          # Controle de reprodução, fita, SVG e chamadas à API
```

---

## 4. Explicação das Funções do Aplicativo

### Motor do AFD ([`afd.py`](afd.py))

* **`classificar_simbolo(simbolo)`**: recebe um único caractere e retorna `'sinal'`, `'digito'`, `'ponto'` ou `None` (quando o símbolo está fora de $\Sigma$).
* **`obter_proximo_estado(estado_atual, simbolo)`**: consulta diretamente o dicionário `TRANSICOES` aplicando $\delta(\text{estado\_atual}, \text{simbolo})$ e devolve `(proximo_estado, categoria, chave_tabela)`.
* **`narrar_transicao(indice, simbolo, categoria, origem, destino)`**: gera a descrição textual de cada passo da viagem (entrada em túnel, loop em estação, desvio por erro específico ou retenção no estado poço `q_erro`).
* **`diagnosticar_resultado(cadeia, estado_final)`**: produz a justificativa final de aceitação ou rejeição, tratando explicitamente a cadeia vazia (`""` permanecendo em `q0`) e paradas em estados não finais (`q1`, `q3`, `q_erro`).
* **`simular_afd(cadeia)`**: executa o autômato sobre toda a cadeia, registrando `caminho_estados`, a lista completa de `passos`, o `estado_final`, o status booleano `aceita` e o `motivo`.
* **`obter_definicao_formal()`**: retorna a formalização completa ($Q, \Sigma, \delta, q_0, F$) e os metadados das estações para alimentar a interface web.
* **`executar_bateria_testes(incluir_extras=True)`**: roda automaticamente os 10 casos da Fase 1 (`7`, `42`, `+42`, `-42`, `3.14`, `-0.5`, `007.250`, `3.`, `.5`, `1.2.3`) e, opcionalmente, os 8 casos extras (`""`, `+`, `-`, `.`, `--5`, `-12.345`, `-12a`, `4+2`).

### Servidor Flask ([`app.py`](app.py))

* **`GET /`**: renderiza a página principal (`templates/index.html`).
* **`GET /api/definicao`**: retorna a 5-tupla formal, os metadados das estações, a tabela $\delta$ e as listas de casos pré-definidos.
* **`POST /api/simular`**: recebe `{"cadeia": "..."}` via JSON (preservando espaços e cadeia vazia sem limpeza indevida) e retorna o resultado completo de `simular_afd(cadeia)`. Cadeias com mais de `TAMANHO_MAXIMO_CADEIA` (100) símbolos recebem `400`: é um limite técnico da visualização (uma célula de fita por símbolo), não uma regra da linguagem.
* **`GET /api/testes`**: executa `executar_bateria_testes` no servidor e retorna o resumo de aprovação e os detalhes de cada caso.

### Interface Interativa ([`static/script.js`](static/script.js))

* **Controles de reprodução**: botões **Executar/Pausar**, **Anterior**, **Próximo**, **Instantâneo** e **Reiniciar**, além de seletor de velocidade (`0.5×` a `3.5×`).
* **Animação do trem (`animateTrainAlongEdge`)**: interpola a posição do trem em SVG usando `getTotalLength()` e `getPointAtLength()` ao longo da curva exata da transição percorrida.
* **Inspeção e navegação**: clicar em qualquer estação no mapa exibe sua descrição; clicar em qualquer item do diário de bordo posiciona a simulação diretamente naquele passo.
* **Atalhos rápidos e validação**: chips de teste rápido acima da fita e aba **Bateria de Testes (Fase 1)** com botão para reexecutar todos os casos no servidor.

---

## 5. Como Executar

### 1. Criar ambiente e instalar dependências (caso ainda não tenha `.venv`)

```powershell
cd simulador-afd-metro
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

*(Se estiver usando o ambiente `.venv` já criado com `uv`, basta usar diretamente `.\.venv\Scripts\python.exe`.)*

### 2. Executar os testes do motor no terminal

```powershell
.\.venv\Scripts\python.exe afd.py
```

O script termina com código de saída `1` se algum caso falhar. A suíte automatizada (pytest) fica na raiz do repositório; veja o [README principal](../README.md#testes-automatizados).

### 3. Iniciar o servidor web Flask

```powershell
.\.venv\Scripts\python.exe app.py
```

Abra o navegador em `http://127.0.0.1:5000`.

---

## 6. Créditos

* **Disciplina:** Teoria da Computação · 2026.2 (Fase 2)
* **Professor:** Prof. Me. Júlio César Andrade
* **Integrantes:** Bernardo Santos Araujo & Isaac Fonseca Gonçalves dos Santos
