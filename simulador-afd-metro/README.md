# Simulador Visual de AFD — "Linha Decimal" (Metáfora do Metrô)

Aplicação web educacional desenvolvida para a disciplina de **Teoria da Computação (Fase 2)** que simula visualmente um **Autômato Finito Determinístico (AFD)** para reconhecimento de números decimais utilizando a metáfora de uma linha de metrô.

> **Restrição Acadêmica:** Toda a validação ocorre **exclusivamente** por meio da máquina de estados formalizada ($M = (Q, \Sigma, \delta, q_0, F)$) e de sua tabela de transição explícita. É estritamente proibido o uso de expressões regulares (`re`), `float()`, `int()` ou blocos `try/except` de conversão numérica.

---

## 1. Visão Geral do Projeto

O sistema traduz o funcionamento formal de um AFD em uma viagem de metrô interativa:

* **Percurso da fita:** a cadeia aparece como uma linha de metrô: cada símbolo é um trecho de trilho (com sua categoria em $\Sigma$) e cada estado visitado é uma estação, colorida pelo papel do estado (azul = inicial, âmbar = passagem, verde = final, vermelho = poço). As estações só aparecem conforme o trem avança, e logo abaixo fica a transição do passo atual no formato $\delta(q, c) = q'$.
* **Maquete 3D da "Linha Decimal" (visão padrão):** um trem de metrô modelado em 3D percorre uma linha em que **cada aresta do AFD é um trilho de verdade**: a linha principal liga `q0 → q1 → q2 → q3 → q4`, um viaduto expresso faz `q0 → q2` (dígito sem sinal), os túneis `q1` e `q3` são as passagens obrigatórias e todos os desvios de erro convergem para o Pátio de Desvio (`q_erro`). Os laços $\delta(q, \text{dígito}) = q$ aparecem como anéis luminosos sobre `q2` e `q4`. Ao aceitar, o trem abre as portas na estação final (com som e confete); ao rejeitar, a estação pisca em vermelho com alarme.
* **Diagrama de estados (SVG):** a mesma linha como mapa de metrô em 2D, com o trem animado sobre a curva exata de cada transição $\delta(q_i, c) \to q_j$. Um botão no palco alterna entre a maquete e o diagrama.
* **Veredito:** ao fim da fita, o painel de veredito mostra *Aceita* ou *Rejeitada* com o motivo, e um carimbo aparece no palco quando o trem chega à última estação.
* **Painel Estudo:** reúne a tabela de transição ($\delta$) sincronizada com o passo atual, a 5-tupla, o diário de bordo (narração de cada transição) e a bateria de testes.
* **Casos de teste:** o menu da barra superior lista os 10 casos oficiais da Fase 1 (7 aceitos e 3 rejeitados) e 10 casos extras de borda, separados em aceitas e rejeitadas; um clique carrega o caso na fita.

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
│   └── index.html         # Estrutura HTML, palco (3D/SVG), HUD e importmap do Three.js
└── static/
    ├── style.css          # Tema visual de mapa de metrô, HUD e modo apresentação
    ├── script.js          # Controle de reprodução, fita, SVG, atalhos e chamadas à API
    ├── js/
    │   ├── metro3d.js     # Maquete 3D: trilhos, estações, trem, câmeras e efeitos
    │   └── sound.js       # Efeitos sonoros sintetizados (Web Audio, sem arquivos)
    └── vendor/three/      # Three.js r187 (licença MIT) servido localmente: funciona offline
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
* **`executar_bateria_testes(incluir_extras=True)`**: roda automaticamente os 10 casos da Fase 1 (`7`, `42`, `+42`, `-42`, `3.14`, `-0.5`, `007.250`, `3.`, `.5`, `1.2.3`) e, opcionalmente, os 10 casos extras (`""`, `+`, `-`, `.`, `--5`, `-12.345`, `-12a`, `12a`, `3,14`, `4+2`).

### Servidor Flask ([`app.py`](app.py))

* **`GET /`**: renderiza a página principal (`templates/index.html`).
* **`GET /api/definicao`**: retorna a 5-tupla formal, os metadados das estações, a tabela $\delta$ e as listas de casos pré-definidos.
* **`POST /api/simular`**: recebe `{"cadeia": "..."}` via JSON (preservando espaços e cadeia vazia sem limpeza indevida) e retorna o resultado completo de `simular_afd(cadeia)`. Cadeias com mais de `TAMANHO_MAXIMO_CADEIA` (100) símbolos recebem `400`: é um limite técnico da visualização (uma célula de fita por símbolo), não uma regra da linguagem.
* **`GET /api/testes`**: executa `executar_bateria_testes` no servidor e retorna o resumo de aprovação e os detalhes de cada caso.

### Interface Interativa ([`static/script.js`](static/script.js))

* **Controles de reprodução**: botões **Executar/Pausar**, **Anterior**, **Próximo**, **Instantâneo** e **Reiniciar**, além de seletor de velocidade (`0.5×` a `3.5×`).
* **Animação do trem (`animateTrainAlongEdge`)**: interpola a posição do trem em SVG usando `getTotalLength()` e `getPointAtLength()` ao longo da curva exata da transição percorrida.
* **Inspeção e navegação**: clicar em qualquer estação (na maquete ou no diagrama) exibe sua descrição; clicar em qualquer item do diário de bordo posiciona a simulação diretamente naquele passo.
* **Casos e validação**: menu **Casos de teste** na barra superior e aba **Bateria** no painel Estudo, com botão para reexecutar todos os casos no servidor.
* **Segurança**: todo texto vindo da cadeia digitada entra na página por `textContent`, nunca como HTML.

### Maquete 3D ([`static/js/metro3d.js`](static/js/metro3d.js))

A maquete **não valida nada**: ela só desenha a resposta de `/api/simular`. A cada passo, `script.js` chama `metro.update(...)` com o estado atual e a transição que o servidor calculou, e o trem percorre o trilho daquela aresta.

* **Modelagem procedural** com [Three.js](https://threejs.org): carroceria extrudada a partir do perfil lateral, portas deslizantes, truques com rodas que giram, letreiro de LED com o estado atual, faróis e janelas iluminadas. Nenhum modelo externo é baixado.
* **Trilhos por aresta:** cada transição é um caminho (retas e curvas de Bézier) amostrado por comprimento de arco; o trem se orienta pelos truques dianteiro e traseiro de cada carro, como um trem real numa curva. Um rastro luminoso amarelo (ou vermelho, para desvios de erro) marca a aresta percorrida.
* **Câmeras:** *Seguir trem* (acompanha o trem e permite girar/aproximar com o mouse), *Visão geral* (a linha inteira, enquadrada conforme o tamanho da tela) e *Cabine* (vista do maquinista).
* **Desempenho:** a resolução de renderização é limitada a ~2,2 megapixels para manter a fluidez em projetores 1080p com GPU integrada, e o laço de desenho pausa quando a aba fica oculta ou o diagrama 2D está em uso.
* **Sem WebGL:** se o navegador não suportar WebGL 2, a página segue funcionando com o diagrama 2D.

### Controles do palco e atalhos de teclado

| Tecla | Ação |
| :---: | :--- |
| `Espaço` | Executar / pausar |
| `←` `→` | Passo anterior / próximo |
| `1` `2` `3` | Câmera: seguir trem · visão geral · cabine |
| `F` | Modo apresentação (tela cheia) |
| `M` | Liga/desliga o som |
| `Esc` | Fecha o menu de casos ou o painel Estudo |

Os atalhos ficam desativados enquanto o cursor está no campo da cadeia. O som só começa depois do primeiro clique (exigência dos navegadores) e a preferência fica salva no navegador.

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
* **Bibliotecas:** [Flask](https://flask.palletsprojects.com) (servidor) e [Three.js](https://threejs.org) r187 (maquete 3D, licença MIT, cópia em [`static/vendor/three/LICENSE`](static/vendor/three/LICENSE))
