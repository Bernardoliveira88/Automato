(() => {
  "use strict";

  const STATION_COORDS = {
    q0: { x: 133, y: 155 },
    q1: { x: 333, y: 155 },
    q2: { x: 533, y: 155 },
    q3: { x: 733, y: 155 },
    q4: { x: 933, y: 155 },
    q_erro: { x: 533, y: 340 },
  };

  // stepMs/animMs: diagrama 2D · anim3dMs: viagem do trem na maquete 3D
  const SPEED_MAP = {
    1: { label: "0.5×", stepMs: 1150, animMs: 650, anim3dMs: 2600 },
    2: { label: "1.0×", stepMs: 700, animMs: 420, anim3dMs: 1500 },
    3: { label: "2.0×", stepMs: 380, animMs: 240, anim3dMs: 850 },
    4: { label: "3.5×", stepMs: 200, animMs: 130, anim3dMs: 480 },
  };

  const CATEGORIA_CURTA = { sinal: "sinal", digito: "dígito", ponto: "ponto", fora: "∉ Σ" };
  const COR_TIPO = {
    inicio: "var(--st-start)",
    passagem: "var(--st-pass)",
    final: "var(--st-final)",
    erro: "var(--st-erro)",
  };

  const els = {
    input: document.getElementById("cadeia-input"),
    btnPlay: document.getElementById("btn-play"),
    btnPlayLabel: document.querySelector("#btn-play .btn-label"),
    btnPrev: document.getElementById("btn-prev"),
    btnNext: document.getElementById("btn-next"),
    btnInstant: document.getElementById("btn-instant"),
    btnReset: document.getElementById("btn-reset"),
    speedRange: document.getElementById("speed-range"),
    speedLabel: document.getElementById("speed-label"),
    tapeContainer: document.getElementById("tape-container"),
    tapeProgress: document.getElementById("tape-progress"),
    deltaCaption: document.getElementById("delta-caption"),
    train: document.getElementById("metro-train"),
    verdict: document.getElementById("verdict-banner"),
    verdictTitle: document.getElementById("verdict-title"),
    verdictDetail: document.getElementById("verdict-detail"),
    verdictStamp: document.getElementById("verdict-stamp"),
    stampWord: document.querySelector("#verdict-stamp .stamp-word"),
    stampState: document.querySelector("#verdict-stamp .stamp-state"),
    narratorList: document.getElementById("narrator-list"),
    deltaBody: document.querySelector("#delta-table tbody"),
    testsBody: document.querySelector("#tests-table tbody"),
    testsSummary: document.getElementById("tests-summary"),
    btnRunTests: document.getElementById("btn-run-tests"),
    btnCasos: document.getElementById("btn-casos"),
    casosPopover: document.getElementById("casos-popover"),
    casosAceitas: document.getElementById("casos-aceitas"),
    casosRejeitadas: document.getElementById("casos-rejeitadas"),
    btnEstudo: document.getElementById("btn-estudo"),
    btnEstudoClose: document.getElementById("btn-estudo-close"),
    drawer: document.getElementById("estudo"),
    stationToast: document.getElementById("station-toast"),
    stage: document.getElementById("stage"),
    stage3d: document.getElementById("stage-3d"),
    stageLoading: document.getElementById("stage-loading"),
    btnView3d: document.getElementById("btn-view-3d"),
    btnView2d: document.getElementById("btn-view-2d"),
    cameraToggle: document.getElementById("camera-toggle"),
    btnSound: document.getElementById("btn-sound"),
    btnFullscreen: document.getElementById("btn-fullscreen"),
  };

  let formalDef = null;
  let simData = null;
  let currentStep = 0; // 0 = estado inicial q0 antes de ler qualquer símbolo
  let isPlaying = false;
  let playTimer = null;
  let trainAnimFrame = null;
  let inputTimer = null; // debounce da digitação
  let requestSeq = 0; // descarta respostas de requisições antigas que chegam fora de ordem
  let revealTimer = null; // veredito só aparece quando o trem chega à última estação
  let stampHideTimer = null;
  let toastTimer = null;

  let metro = null; // maquete 3D (static/js/metro3d.js); null se WebGL indisponível
  let viewMode = "3d";
  let lastAnimMs = 0; // duração da última viagem do trem na maquete

  const INPUT_DEBOUNCE_MS = 150;
  const STAMP_VISIVEL_MS = 3200;
  const TOAST_VISIVEL_MS = 6000;

  // ── Utilitários de DOM ────────────────────────────────────────────────────
  // Todo texto vindo da cadeia digitada entra por textContent (nunca innerHTML).

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function tipoEstado(estado) {
    const meta = formalDef.estacoes[estado];
    if (meta.erro) return "erro";
    if (meta.final) return "final";
    if (estado === formalDef.estado_inicial) return "inicio";
    return "passagem";
  }

  // Estado com a bolinha da cor do seu papel (azul, âmbar, verde, vermelho)
  function stToken(estado) {
    const span = el("span", "st", estado);
    span.dataset.tipo = tipoEstado(estado);
    return span;
  }

  function exibirSimbolo(simbolo) {
    return simbolo === " " ? "␣" : simbolo;
  }

  function rotuloCadeia(cadeia) {
    return cadeia === "" ? "ε" : cadeia;
  }

  function getSpeedConfig() {
    return SPEED_MAP[els.speedRange.value] || SPEED_MAP[2];
  }

  function setPlayingUi(playing) {
    els.btnPlay.classList.toggle("is-playing", playing);
    els.btnPlayLabel.textContent = playing ? "Pausar" : "Executar";
  }

  function stopPlayback() {
    isPlaying = false;
    if (playTimer) {
      clearTimeout(playTimer);
      playTimer = null;
    }
    setPlayingUi(false);
  }

  // Rola apenas o contêiner (percurso ou diário) até o item, sem mover a página.
  function scrollWithinContainer(container, item, axis) {
    const box = container.getBoundingClientRect();
    const target = item.getBoundingClientRect();
    if (axis === "x") {
      const delta =
        target.left < box.left
          ? target.left - box.left - 24
          : target.right > box.right
            ? target.right - box.right + 24
            : 0;
      if (delta) container.scrollBy({ left: delta, behavior: "smooth" });
      return;
    }
    const delta =
      target.top < box.top
        ? target.top - box.top
        : target.bottom > box.bottom
          ? target.bottom - box.bottom
          : 0;
    if (delta) container.scrollBy({ top: delta, behavior: "smooth" });
  }

  // ── Diagrama 2D ───────────────────────────────────────────────────────────

  function setTrainPosition(x, y) {
    els.train.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
  }

  function animateTrainAlongEdge(fromState, toState, durationMs) {
    if (trainAnimFrame) {
      cancelAnimationFrame(trainAnimFrame);
      trainAnimFrame = null;
    }

    const edgeEl = document.getElementById(`edge-${fromState}-${toState}`);
    if (!edgeEl || typeof edgeEl.getTotalLength !== "function" || durationMs <= 0) {
      const dest = STATION_COORDS[toState];
      setTrainPosition(dest.x, dest.y);
      return;
    }

    const totalLen = edgeEl.getTotalLength();
    const startTime = performance.now();

    function frame(now) {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const point = edgeEl.getPointAtLength(eased * totalLen);
      setTrainPosition(point.x, point.y);

      if (t < 1) {
        trainAnimFrame = requestAnimationFrame(frame);
      } else {
        const dest = STATION_COORDS[toState];
        setTrainPosition(dest.x, dest.y);
        trainAnimFrame = null;
      }
    }

    trainAnimFrame = requestAnimationFrame(frame);
  }

  function clearSvgHighlights() {
    document.querySelectorAll(".station-node").forEach((node) => {
      node.classList.remove("node-active", "node-accepted", "node-rejected");
    });
    document.querySelectorAll(".track-main, .track-error").forEach((edge) => {
      edge.classList.remove("track-active", "track-active-error");
    });
    document.querySelectorAll(".edge-badge").forEach((badge) => {
      badge.classList.remove("badge-active");
    });
    els.train.classList.remove("train-error", "train-accept");
  }

  function updateSvg(animateMove, activeState, atEnd) {
    clearSvgHighlights();

    if (animateMove && currentStep > 0) {
      const lastPasso = simData.passos[currentStep - 1];
      animateTrainAlongEdge(lastPasso.estado_origem, lastPasso.estado_destino, getSpeedConfig().animMs);
    } else {
      const coords = STATION_COORDS[activeState];
      setTrainPosition(coords.x, coords.y);
    }

    if (currentStep > 0) {
      const lastPasso = simData.passos[currentStep - 1];
      const edgeId = `edge-${lastPasso.estado_origem}-${lastPasso.estado_destino}`;
      const edgeEl = document.getElementById(edgeId);
      if (edgeEl) edgeEl.classList.add(lastPasso.destino_erro ? "track-active-error" : "track-active");
      const badgeEl = document.querySelector(`.edge-badge[data-edge="${edgeId}"]`);
      if (badgeEl) badgeEl.classList.add("badge-active");
    }

    const nodeEl = document.getElementById(`node-${activeState}`);
    if (nodeEl) {
      if (atEnd) nodeEl.classList.add(simData.aceita ? "node-accepted" : "node-rejected");
      else nodeEl.classList.add("node-active");
    }

    if (activeState === formalDef.estado_erro || (atEnd && !simData.aceita)) {
      els.train.classList.add("train-error");
    } else if (formalDef.estacoes[activeState].final) {
      els.train.classList.add("train-accept");
    }
  }

  // ── Servidor ──────────────────────────────────────────────────────────────

  async function fetchSimulation(cadeia) {
    const resp = await fetch("/api/simular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cadeia }),
    });
    if (!resp.ok) {
      const corpo = await resp.json().catch(() => null);
      throw new Error((corpo && corpo.erro) || "Erro ao simular cadeia no servidor.");
    }
    return resp.json();
  }

  function showError(err) {
    console.error(err);
    stopPlayback();
    clearTimeout(revealTimer);
    hideStamp();
    els.verdict.className = "verdict is-error";
    els.verdictTitle.textContent = "Erro no servidor";
    els.verdictDetail.textContent = err.message;
  }

  // Busca a simulação da cadeia digitada. Retorna false se uma requisição mais nova
  // tomou o lugar desta (a resposta antiga é descartada para não mostrar outra cadeia).
  async function loadSimulationForInput() {
    clearTimeout(inputTimer);
    inputTimer = null;
    stopPlayback();
    const cadeia = els.input.value;
    const seq = ++requestSeq;
    const data = await fetchSimulation(cadeia);
    if (seq !== requestSeq) return false;

    simData = data;
    currentStep = 0;
    highlightActiveCaso(cadeia);
    updateVisualState(false, { silent: true });
    return true;
  }

  // Garante que `simData` corresponde ao texto atual do campo antes de animar.
  async function ensureSimulation() {
    if (simData && simData.cadeia === els.input.value && !inputTimer) return true;
    return loadSimulationForInput();
  }

  // ── Percurso: a fita lida como uma linha de metrô ─────────────────────────
  // Cada símbolo é um trecho de trilho; cada estado visitado é uma estação.
  // Estações ainda não alcançadas ficam vazias: o caminho só aparece conforme o trem anda.

  function railDoPasso(idx) {
    if (idx >= currentStep) return "pending";
    return simData.passos[idx].destino_erro ? "erro" : "done";
  }

  function criarParada(estado, idx, n) {
    const stop = el("div", "stop");
    stop.dataset.tipo = tipoEstado(estado);
    stop.dataset.in = idx === 0 ? "none" : railDoPasso(idx - 1);
    stop.dataset.out = idx >= n ? "none" : railDoPasso(idx);
    if (idx <= currentStep) stop.classList.add("is-reached");
    if (idx === currentStep) stop.classList.add("is-current");
    stop.append(el("span", "stop-dot"), el("span", "stop-name", estado));
    return stop;
  }

  function criarTrecho(passo, idx) {
    const hop = el("div", "hop");
    hop.dataset.rail = railDoPasso(idx);
    if (idx < currentStep) hop.classList.add("is-done");
    if (idx === currentStep - 1) hop.classList.add("is-last");
    if (idx === currentStep) hop.classList.add("is-next");
    if (passo.chave_tabela === "fora") hop.classList.add("is-fora");
    hop.title = `${idx + 1}º símbolo: ${passo.categoria_rotulo}`;
    hop.append(
      el("span", "hop-sym", exibirSimbolo(passo.simbolo)),
      el("span", "hop-cat", CATEGORIA_CURTA[passo.chave_tabela])
    );
    return hop;
  }

  function renderTrace() {
    const trace = els.tapeContainer;
    trace.replaceChildren();
    if (!simData) return;

    const n = simData.comprimento;
    trace.appendChild(criarParada(simData.caminho_estados[0], 0, n));
    simData.passos.forEach((passo, idx) => {
      trace.appendChild(criarTrecho(passo, idx));
      trace.appendChild(criarParada(passo.estado_destino, idx + 1, n));
    });

    if (simData.vazia) {
      trace.appendChild(el("span", "trace-empty", "ε: fita vazia, o trem não sai de q0"));
    }

    els.tapeProgress.textContent = `passo ${currentStep} de ${n}`;

    // Mantém a cabeça de leitura visível em cadeias longas
    const foco = trace.querySelector(".hop.is-next") || trace.querySelector(".stop.is-current");
    if (foco && currentStep > 0) scrollWithinContainer(trace, foco, "x");
    else trace.scrollLeft = 0;
  }

  function renderDeltaCaption() {
    const cap = els.deltaCaption;
    cap.replaceChildren();
    if (!simData) return;

    const n = simData.comprimento;
    const atEnd = currentStep === n;

    if (currentStep === 0) {
      const formula = el("span", "formula");
      formula.appendChild(stToken(simData.caminho_estados[0]));
      cap.appendChild(formula);
      cap.appendChild(
        el(
          "span",
          "caption-note",
          simData.vazia ? "nenhum símbolo para ler" : `estado inicial · próximo símbolo: '${exibirSimbolo(simData.passos[0].simbolo)}'`
        )
      );
    } else {
      const passo = simData.passos[currentStep - 1];
      const formula = el("span", "formula");
      formula.append(
        "δ(",
        stToken(passo.estado_origem),
        ", ",
        el("span", "sym", `'${exibirSimbolo(passo.simbolo)}'`),
        ") = ",
        stToken(passo.estado_destino)
      );
      cap.append(formula, el("span", "caption-note", passo.categoria_rotulo));
    }

    if (atEnd) {
      const final = simData.estado_final;
      const fim = el(
        "span",
        `caption-end ${simData.aceita ? "is-accept" : "is-reject"}`,
        `fim da fita: ${final} ${simData.aceita ? "∈" : "∉"} F`
      );
      cap.appendChild(fim);
    }
  }

  function renderNarrator() {
    els.narratorList.replaceChildren();
    if (!simData) return;

    if (simData.vazia) {
      els.narratorList.appendChild(
        el("li", "narrator-item step-current step-err", "Cadeia vazia (ε): nenhum símbolo na fita; o trem permanece em q0.")
      );
      return;
    }

    simData.passos.forEach((passo, idx) => {
      const li = el("li", `narrator-item ${passo.destino_erro ? "step-err" : "step-ok"}`, passo.narracao);
      if (idx + 1 === currentStep) li.classList.add("step-current");
      li.addEventListener("click", () => {
        stopPlayback();
        const prevStep = currentStep;
        currentStep = idx + 1;
        updateVisualState(currentStep === prevStep + 1);
      });
      els.narratorList.appendChild(li);
    });

    const activeItem = els.narratorList.querySelector(".step-current");
    if (activeItem && !els.drawer.hidden) scrollWithinContainer(els.narratorList, activeItem, "y");
  }

  function highlightDeltaTable(activeState, activeColKey) {
    els.deltaBody.querySelectorAll("tr").forEach((tr) => {
      tr.classList.toggle("delta-row-active", tr.dataset.state === activeState);
    });
    els.deltaBody.querySelectorAll("td").forEach((td) => {
      const match = activeColKey && td.dataset.state === activeState && td.dataset.col === activeColKey;
      td.classList.toggle("delta-cell-active", Boolean(match));
    });
  }

  // ── Veredito ──────────────────────────────────────────────────────────────

  // Tira o prefixo "Cadeia ACEITA: " do motivo do servidor (o título já diz isso)
  function motivoSemPrefixo(motivo) {
    const i = motivo.indexOf(": ");
    if (i < 0 || i > 20) return motivo;
    const resto = motivo.slice(i + 2);
    return resto.charAt(0).toUpperCase() + resto.slice(1);
  }

  function renderVerdict(fase) {
    const activeState = simData.caminho_estados[currentStep];
    const meta = formalDef.estacoes[activeState];
    let classe = "is-idle";
    let titulo = "Pronto";
    let detalhe = `Trem parado em ${activeState}. Executar lê a fita símbolo a símbolo.`;

    if (fase === "fim") {
      classe = simData.aceita ? "is-accept" : "is-reject";
      titulo = simData.aceita ? "Aceita" : "Rejeitada";
      detalhe = motivoSemPrefixo(simData.motivo);
    } else if (fase === "chegando") {
      classe = "is-running";
      titulo = "Em viagem";
      detalhe = `Último símbolo lido. Chegando a ${activeState} (${meta.nome})…`;
    } else if (currentStep > 0) {
      classe = "is-running";
      titulo = "Em viagem";
      detalhe = `${activeState} · ${meta.nome}`;
    }

    els.verdict.className = `verdict ${classe}`;
    els.verdictTitle.textContent = titulo;
    els.verdictDetail.textContent = detalhe;
  }

  function hideStamp() {
    clearTimeout(stampHideTimer);
    els.verdictStamp.classList.remove("show");
  }

  function showStamp() {
    const final = simData.estado_final;
    const meta = formalDef.estacoes[final];
    els.verdictStamp.className = `verdict-stamp ${simData.aceita ? "aceita" : "rejeitada"}`;
    els.stampWord.textContent = simData.aceita ? "Aceita" : "Rejeitada";
    els.stampState.textContent = `${final} · ${meta.nome} ${simData.aceita ? "∈" : "∉"} F`;
    void els.verdictStamp.offsetWidth; // reinicia a transição de entrada
    els.verdictStamp.classList.add("show");
    clearTimeout(stampHideTimer);
    stampHideTimer = setTimeout(hideStamp, STAMP_VISIVEL_MS);
  }

  // ── Estado visual de um passo ─────────────────────────────────────────────
  // `silent`: cadeia recém-carregada (sem carimbo de veredito na tela)

  function updateVisualState(animateMove, { silent = false } = {}) {
    if (!simData || !formalDef) return;

    const activeState = simData.caminho_estados[currentStep] || formalDef.estado_inicial;
    const atEnd = currentStep === simData.comprimento;

    renderTrace();
    renderDeltaCaption();
    renderNarrator();
    updateSvg(animateMove, activeState, atEnd);

    if (currentStep > 0) {
      const lastPasso = simData.passos[currentStep - 1];
      highlightDeltaTable(lastPasso.estado_origem, lastPasso.chave_tabela);
    } else {
      highlightDeltaTable(activeState, null);
    }

    els.btnPrev.disabled = currentStep === 0;
    els.btnNext.disabled = currentStep >= simData.comprimento;

    updateMetro(animateMove);

    clearTimeout(revealTimer);
    hideStamp();
    if (!atEnd) {
      renderVerdict("passo");
      return;
    }

    // O veredito espera o trem chegar à última estação
    const chegada = animateMove ? (is3dActive() ? lastAnimMs : getSpeedConfig().animMs) : 0;
    const revelar = () => {
      renderVerdict("fim");
      if (!silent) showStamp();
    };
    if (chegada > 0) {
      renderVerdict("chegando");
      revealTimer = setTimeout(revelar, chegada);
    } else {
      revelar();
    }
  }

  // Maquete 3D: anima o trem pela mesma transição δ que o servidor calculou.
  // A maquete só desenha; quem decide o caminho é sempre a resposta de /api/simular.
  function updateMetro(animateMove) {
    lastAnimMs = 0;
    if (!metro || !simData) return;
    lastAnimMs = metro.update({
      state: simData.caminho_estados[currentStep] || formalDef.estado_inicial,
      passo: currentStep > 0 ? simData.passos[currentStep - 1] : null,
      animate: Boolean(animateMove && currentStep > 0 && is3dActive()),
      atEnd: currentStep === simData.comprimento,
      aceita: simData.aceita,
      vazia: simData.vazia,
      step: currentStep,
      durationMs: getSpeedConfig().anim3dMs,
    });
  }

  function is3dActive() {
    return Boolean(metro) && viewMode === "3d";
  }

  // Na maquete, o próximo passo espera o trem chegar (+ uma pausa na estação)
  function nextStepDelay() {
    const cfg = getSpeedConfig();
    if (is3dActive()) return Math.max(cfg.stepMs, lastAnimMs + cfg.anim3dMs * 0.3);
    return cfg.stepMs;
  }

  function scheduleNextStep() {
    if (!isPlaying || !simData) return;

    if (currentStep >= simData.comprimento) {
      stopPlayback();
      return;
    }

    playTimer = setTimeout(() => {
      if (!isPlaying) return;
      currentStep += 1;
      updateVisualState(true);
      if (currentStep < simData.comprimento) {
        scheduleNextStep();
      } else {
        stopPlayback();
      }
    }, nextStepDelay());
  }

  async function startPlay() {
    if (isPlaying) {
      stopPlayback();
      return;
    }

    if (!(await ensureSimulation())) return;

    if (simData.vazia) {
      updateVisualState(false);
      return;
    }

    if (currentStep >= simData.comprimento) {
      currentStep = 0;
      updateVisualState(false, { silent: true });
    }

    isPlaying = true;
    setPlayingUi(true);
    // Avança o primeiro passo imediatamente para resposta ágil
    currentStep += 1;
    updateVisualState(true);
    if (currentStep < simData.comprimento) {
      scheduleNextStep();
    } else {
      stopPlayback();
    }
  }

  // ── Painel de estudo ──────────────────────────────────────────────────────

  function renderDeltaTable() {
    els.deltaBody.replaceChildren();
    const cols = ["sinal", "digito", "ponto", "fora"];

    formalDef.estados.forEach((estado) => {
      const tr = el("tr");
      tr.dataset.state = estado;
      const tdState = el("td");
      tdState.title = formalDef.estacoes[estado].nome;
      tdState.appendChild(stToken(estado));
      tr.appendChild(tdState);

      cols.forEach((col) => {
        const td = el("td");
        td.dataset.state = estado;
        td.dataset.col = col;
        td.appendChild(stToken(formalDef.transicoes[estado][col]));
        tr.appendChild(td);
      });

      els.deltaBody.appendChild(tr);
    });
  }

  function setDrawerOpen(open) {
    els.drawer.hidden = !open;
    els.btnEstudo.setAttribute("aria-expanded", String(open));
    els.stage.classList.toggle("drawer-open", open);
    if (open) {
      const activeItem = els.narratorList.querySelector(".step-current");
      if (activeItem) scrollWithinContainer(els.narratorList, activeItem, "y");
    }
  }

  function selectDrawerTab(tabId) {
    els.drawer.querySelectorAll(".drawer-tab").forEach((tab) => {
      const ativa = tab.dataset.tab === tabId;
      tab.classList.toggle("active", ativa);
      tab.setAttribute("aria-selected", String(ativa));
    });
    els.drawer.querySelectorAll(".drawer-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === tabId);
    });
    if (tabId === "tab-diario") {
      const activeItem = els.narratorList.querySelector(".step-current");
      if (activeItem) scrollWithinContainer(els.narratorList, activeItem, "y");
    }
  }

  async function runServerTests() {
    els.btnRunTests.disabled = true;
    els.testsSummary.textContent = "Executando no servidor…";
    try {
      const resp = await fetch("/api/testes?extras=1");
      if (!resp.ok) {
        throw new Error(`Servidor respondeu ${resp.status} ao executar os testes.`);
      }
      renderTestResults(await resp.json());
    } catch (err) {
      console.error(err);
      els.testsSummary.textContent = `Falha ao executar os testes: ${err.message}`;
    } finally {
      els.btnRunTests.disabled = false;
    }
  }

  function statusTag(aceita) {
    return el("span", `status-tag ${aceita ? "ok" : "bad"}`, aceita ? "Aceita" : "Rejeitada");
  }

  function renderTestResults(data) {
    els.testsSummary.textContent = `${data.aprovados} de ${data.total} casos conferem`;
    els.testsBody.replaceChildren();

    data.resultados.forEach((r) => {
      const tr = el("tr");
      const tdCadeia = el("td", "", rotuloCadeia(r.cadeia));
      tdCadeia.title = r.justificativa;
      const tdEsp = el("td");
      tdEsp.appendChild(statusTag(r.esperado));
      const tdObt = el("td");
      tdObt.appendChild(statusTag(r.obtido));
      const tdFinal = el("td");
      tdFinal.appendChild(stToken(r.estado_final));
      const tdAction = el("td");
      const btn = el("button", "btn-link", "Carregar");
      btn.type = "button";
      btn.addEventListener("click", () => carregarCadeia(r.cadeia));
      tdAction.appendChild(btn);
      tr.append(tdCadeia, tdEsp, tdObt, tdFinal, tdAction);
      els.testsBody.appendChild(tr);
    });
  }

  // ── Casos de teste (menu da barra superior) ───────────────────────────────

  function carregarCadeia(cadeia) {
    els.input.value = cadeia;
    loadSimulationForInput().catch(showError);
  }

  function renderCasos() {
    const vistos = new Set();
    const casos = [...formalDef.casos_fase1, ...formalDef.casos_extras].filter((c) => {
      if (vistos.has(c.cadeia)) return false;
      vistos.add(c.cadeia);
      return true;
    });

    els.casosAceitas.replaceChildren();
    els.casosRejeitadas.replaceChildren();
    casos.forEach((caso) => {
      const btn = el("button", "caso");
      btn.type = "button";
      btn.dataset.cadeia = caso.cadeia;
      btn.append(el("span", "caso-cadeia", rotuloCadeia(caso.cadeia)), el("span", "caso-motivo", caso.justificativa));
      btn.addEventListener("click", () => {
        setCasosOpen(false);
        carregarCadeia(caso.cadeia);
      });
      const li = el("li");
      li.appendChild(btn);
      (caso.esperado ? els.casosAceitas : els.casosRejeitadas).appendChild(li);
    });
  }

  function highlightActiveCaso(cadeia) {
    els.casosPopover.querySelectorAll(".caso").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.cadeia === cadeia);
    });
  }

  function setCasosOpen(open) {
    els.casosPopover.hidden = !open;
    els.btnCasos.setAttribute("aria-expanded", String(open));
  }

  // ── Palco: maquete 3D × diagrama, câmeras, som e tela cheia ───────────────

  function hideStationToast() {
    clearTimeout(toastTimer);
    els.stationToast.hidden = true;
  }

  function showStationInfo(estado) {
    if (!formalDef) return;
    const meta = formalDef.estacoes[estado];
    els.stationToast.replaceChildren(el("strong", "", `${estado} · ${meta.nome}`), el("span", "", meta.descricao));
    els.stationToast.style.setProperty("--toast-cor", COR_TIPO[tipoEstado(estado)]);
    els.stationToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideStationToast, TOAST_VISIVEL_MS);
  }

  function setViewMode(mode) {
    viewMode = mode === "3d" && metro ? "3d" : "2d";
    const is3d = viewMode === "3d";
    els.stage.classList.toggle("view-3d", is3d);
    els.stage.classList.toggle("view-2d", !is3d);
    els.btnView3d.classList.toggle("active", is3d);
    els.btnView2d.classList.toggle("active", !is3d);
    els.btnView3d.setAttribute("aria-selected", String(is3d));
    els.btnView2d.setAttribute("aria-selected", String(!is3d));
    if (metro) metro.setActive(is3d);
  }

  function setCamera(mode) {
    if (!metro) return;
    if (viewMode !== "3d") setViewMode("3d");
    metro.setCameraMode(mode);
    els.cameraToggle.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.cam === mode);
    });
  }

  function updateSoundButton() {
    const muted = !metro || metro.muted;
    els.btnSound.classList.toggle("is-alt", muted);
    els.btnSound.setAttribute("aria-pressed", String(!muted));
    els.btnSound.title = muted ? "Som desligado (M)" : "Som ligado (M)";
  }

  function unlockAudio() {
    if (metro) metro.unlockAudio();
  }

  function setPresentation(on) {
    document.body.classList.toggle("apresentacao", on);
    els.btnFullscreen.classList.toggle("is-alt", on);
    els.btnFullscreen.title = on ? "Sair da tela cheia (F)" : "Tela cheia (F)";
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => setPresentation(false));
      return;
    }
    if (document.body.classList.contains("apresentacao")) {
      setPresentation(false);
      return;
    }
    // Sem API de tela cheia (ou bloqueada): aplica só o layout de apresentação
    const root = document.documentElement;
    if (!root.requestFullscreen) {
      setPresentation(true);
      return;
    }
    root.requestFullscreen().catch(() => setPresentation(true));
  }

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
  }

  function onShortcut(e) {
    if (e.key === "Escape") {
      if (!els.casosPopover.hidden) setCasosOpen(false);
      else if (!els.drawer.hidden) setDrawerOpen(false);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
    const cameras = { 1: "seguir", 2: "geral", 3: "cabine" };
    let handled = true;
    if (e.key === " ") {
      // Tira o foco do botão para o Espaço não "clicar" nele também ao soltar a tecla
      if (e.target && e.target.tagName === "BUTTON") e.target.blur();
      els.btnPlay.click();
    } else if (e.key === "ArrowRight") {
      els.btnNext.click();
    } else if (e.key === "ArrowLeft") {
      els.btnPrev.click();
    } else if (cameras[e.key]) {
      setCamera(cameras[e.key]);
    } else if (e.key === "f" || e.key === "F") {
      toggleFullscreen();
    } else if (e.key === "m" || e.key === "M") {
      els.btnSound.click();
    } else {
      handled = false;
    }
    if (handled) e.preventDefault();
  }

  function bindStageEvents() {
    els.btnView3d.addEventListener("click", () => setViewMode("3d"));
    els.btnView2d.addEventListener("click", () => setViewMode("2d"));

    els.cameraToggle.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => setCamera(btn.dataset.cam));
    });

    els.btnSound.addEventListener("click", () => {
      if (!metro) return;
      metro.setMuted(!metro.muted);
      unlockAudio();
      updateSoundButton();
    });

    els.btnFullscreen.addEventListener("click", toggleFullscreen);
    document.addEventListener("fullscreenchange", () => {
      setPresentation(Boolean(document.fullscreenElement));
    });

    els.stationToast.addEventListener("click", hideStationToast);
    document.querySelectorAll(".station-node").forEach((node) => {
      node.addEventListener("click", () => showStationInfo(node.dataset.state));
    });

    document.addEventListener("keydown", onShortcut);
  }

  // Carrega a maquete sob demanda: se o WebGL não estiver disponível (ou o módulo
  // falhar), o simulador continua funcionando só com o diagrama 2D.
  async function initMetro3D() {
    try {
      const { createMetro3D } = await import(document.body.dataset.metro3dSrc);
      metro = createMetro3D(els.stage3d, {
        estacoes: formalDef.estacoes,
        transicoes: formalDef.transicoes,
        onStationClick: showStationInfo,
      });
      setViewMode(viewMode);
      updateMetro(false);
    } catch (err) {
      console.error("Maquete 3D indisponível; usando o diagrama 2D.", err);
      metro = null;
      els.stage.classList.add("sem-3d");
      els.btnSound.disabled = true;
      els.btnSound.title = "Os efeitos sonoros acompanham a maquete 3D";
      setViewMode("2d");
    } finally {
      els.stageLoading.classList.add("done");
      updateSoundButton();
    }
  }

  function bindEvents() {
    bindStageEvents();

    els.btnPlay.addEventListener("click", () => {
      unlockAudio();
      startPlay().catch(showError);
    });

    els.btnNext.addEventListener("click", async () => {
      unlockAudio();
      stopPlayback();
      try {
        if (!(await ensureSimulation())) return;
      } catch (err) {
        showError(err);
        return;
      }
      if (currentStep < simData.comprimento) {
        currentStep += 1;
        updateVisualState(true);
      }
    });

    els.btnPrev.addEventListener("click", () => {
      stopPlayback();
      if (!simData) return;
      if (currentStep > 0) {
        currentStep -= 1;
        updateVisualState(false);
      }
    });

    els.btnInstant.addEventListener("click", async () => {
      unlockAudio();
      stopPlayback();
      try {
        if (!(await ensureSimulation())) return;
      } catch (err) {
        showError(err);
        return;
      }
      currentStep = simData.comprimento;
      updateVisualState(false);
    });

    els.btnReset.addEventListener("click", () => {
      loadSimulationForInput().catch(showError);
    });

    // Espera uma pausa curta na digitação antes de consultar o servidor
    els.input.addEventListener("input", () => {
      clearTimeout(inputTimer);
      inputTimer = setTimeout(() => {
        loadSimulationForInput().catch(showError);
      }, INPUT_DEBOUNCE_MS);
    });

    els.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        unlockAudio();
        startPlay().catch(showError);
      }
    });

    els.speedRange.addEventListener("input", () => {
      els.speedLabel.textContent = getSpeedConfig().label;
    });

    els.btnCasos.addEventListener("click", () => setCasosOpen(els.casosPopover.hidden));
    document.addEventListener("click", (e) => {
      if (!els.casosPopover.hidden && !els.btnCasos.parentElement.contains(e.target)) {
        setCasosOpen(false);
      }
    });

    els.btnEstudo.addEventListener("click", () => setDrawerOpen(els.drawer.hidden));
    els.btnEstudoClose.addEventListener("click", () => setDrawerOpen(false));
    els.drawer.querySelectorAll(".drawer-tab").forEach((tab) => {
      tab.addEventListener("click", () => selectDrawerTab(tab.dataset.tab));
    });

    els.btnRunTests.addEventListener("click", runServerTests);
  }

  async function init() {
    bindEvents();
    els.speedLabel.textContent = getSpeedConfig().label;
    const resp = await fetch("/api/definicao");
    if (!resp.ok) {
      throw new Error(`Servidor respondeu ${resp.status} ao carregar a definição do AFD.`);
    }
    formalDef = await resp.json();
    els.input.maxLength = formalDef.tamanho_maximo_cadeia;
    renderDeltaTable();
    renderCasos();
    const metroPronto = initMetro3D();
    await loadSimulationForInput();
    await metroPronto;
    await runServerTests();
  }

  init().catch(showError);
})();
