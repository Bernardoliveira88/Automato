# Autômato — AFD de Números Decimais

Trabalho da disciplina de **Teoria da Computação** (2026.2): um Autômato Finito Determinístico
$M = (Q, \Sigma, \delta, q_0, F)$ que reconhece números decimais com sinal opcional, como
`7`, `+42`, `-0.5` e `007.250`, e rejeita cadeias como `3.`, `.5` e `1.2.3`.

Toda a validação acontece pela tabela de transição do autômato, sem expressões regulares,
`float()`, `int()` ou `try/except` de conversão numérica. A expressão regular equivalente,
`(+ | - | ε) d d* (ε | . d d*)` com `d = (0|1|…|9)`, serve só para conferir que diagrama,
expressão e código reconhecem a mesma linguagem.

## Entrega da Parte 2

| Arquivo | Conteúdo |
| :--- | :--- |
| [`entrega/ENTREGA.pdf`](entrega/ENTREGA.pdf) | Documento para o Classroom: gramática, 5-tupla, diagrama, expressão regular, coerência e testes (fonte em [`ENTREGA.html`](entrega/ENTREGA.html)) |
| [`entrega/diagrama_afd.svg`](entrega/diagrama_afd.svg) / [`.png`](entrega/diagrama_afd.png) | Diagrama de estados, gerado por [`gerar_diagrama.py`](entrega/gerar_diagrama.py) a partir da tabela `TRANSICOES` |
| [`expressao_regular.py`](expressao_regular.py) | Expressão regular e conferência com `re.fullmatch` contra os dois simuladores |

```powershell
python expressao_regular.py              # bateria + conferência em 141.626 cadeias
python expressao_regular.py 3,14 12a     # confere cadeias digitadas na hora
python entrega/gerar_diagrama.py         # regenera o diagrama a partir de δ
```

## Estrutura

| Caminho | Conteúdo |
| :--- | :--- |
| [`automato.py`](automato.py) | **Fase 1** — simulador de terminal com menu, passo a passo e os 10 casos de teste |
| [`simulador-afd-metro/`](simulador-afd-metro/) | **Fase 2** — simulador visual em Flask com a metáfora da linha de metrô: maquete 3D com um trem que percorre cada transição, mais o diagrama de estados em 2D ([documentação completa](simulador-afd-metro/README.md)) |
| [`tests/`](tests/) | Testes automatizados (pytest) das duas fases e da API |

## Como executar

Fase 1 (terminal, sem dependências):

```powershell
python automato.py
```

Fase 2 (interface web):

```powershell
cd simulador-afd-metro
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

Depois abra `http://127.0.0.1:5000`. A maquete 3D usa o Three.js incluído no repositório, então a
apresentação funciona sem internet. Atalhos: `Espaço` executa, `←`/`→` andam um passo, `1`/`2`/`3`
trocam a câmera e `F` entra no modo apresentação.

## Testes automatizados

Na raiz do repositório:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
```

A suíte cobre:

- os 10 casos oficiais da Fase 1 e os 10 casos extras de borda, nos motores das duas fases e na
  expressão regular;
- a equivalência entre a expressão regular (`re.fullmatch`) e os dois simuladores em 141.626 cadeias;
- o diagrama de entrega: o SVG versionado precisa ser igual ao gerado a partir de δ;
- uma comparação exaustiva de todas as cadeias de até 6 símbolos sobre `{0, +, -, ., a}` com uma
  implementação de referência independente, também sem regex;
- a totalidade da função δ e o estado poço `q_erro`;
- os endpoints da API Flask, incluindo entradas inválidas;
- o carregamento offline da maquete 3D: todo `import` dos módulos (inclusive os internos do Three.js)
  precisa resolver para um arquivo local servido pelo Flask;
- a execução de `afd.py` com saída redirecionada em uma codificação não UTF-8.

Os testes rodam a cada push e pull request pelo GitHub Actions
([`.github/workflows/testes.yml`](.github/workflows/testes.yml)).

## Créditos

- **Professor:** Prof. Me. Júlio César Andrade
- **Integrantes:** Bernardo Santos Araujo & Isaac Fonseca Gonçalves dos Santos
