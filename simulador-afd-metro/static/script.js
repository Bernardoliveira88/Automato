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

  const els = {
    input: document.getElementById("cadeia-input"),
    btnPlay: document.getElementById("btn-play"),
    btnPrev: document.getElementById("btn-prev"),
    btnNext: document.getElementById("btn-next"),
    btnInstant: document.getElementById("btn-instant"),
    btnReset: document.getElementById("btn-reset"),
    speedRange: document.getElementById("speed-range"),
    speedLabel: document.getElementById("speed-label"),
    presetChips: document.getElementById("preset-chips"),
    tapeContainer: document.getElementById("tape-container"),
    tapeProgress: document.getElementById("tape-progress"),
    statusPill: document.getElementById("station-status-pill"),
    train: document.getElementById("metro-train"),
    verdictBanner: document.getElementById("verdict-banner"),
    verdictTitle: document.getElementById("verdict-title"),
    verdictDetail: document.getElementById("verdict-detail"),
    narratorList: document.getElementById("narrator-list"),
    deltaBody: document.querySelector("#delta-table tbody"),
    testsBody: document.querySelector("#tests-table tbody"),
    testsSummary: document.getElementById("tests-summary"),
    btnRunTests: document.getElementById("btn-run-tests"),
    btnToggleFormal: document.getElementById("btn-toggle-formal"),
    formalPanel: document.getElementById("formal-panel"),
    stationInfoBadge: document.getElementById("station-info-badge"),
    tabBtnDelta: document.getElementById("tab-btn-delta"),
    tabBtnTests: document.getElementById("tab-btn-tests"),
    tabDelta: document.getElementById("tab-delta"),
    tabTests: document.getElementById("tab-tests"),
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

  let metro = null; // maquete 3D (static/js/metro3d.js); null se WebGL indisponível
  let viewMode = "3d";
  let lastAnimMs = 0; // duração da última viagem do trem na maquete

  const INPUT_DEBOUNCE_MS = 150;
  // Extras da bateria de testes exibidos como chips (os dados vêm de CASOS_TESTE_EXTRAS no servidor)
  const EXTRAS_EM_DESTAQUE = ["-12.345", "", "-12a"];

  function getSpeedConfig() {
    return SPEED_MAP[els.speedRange.value] || SPEED_MAP[2];
  }

  function stopPlayback() {
    isPlaying = false;
    if (playTimer) {
      clearTimeout(playTimer);
      playTimer = null;
    }
    els.btnPlay.textContent = "▶ Executar";
  }

  // Rola apenas o contêiner (lista do diário ou fita) até o item, sem mover a página.
  // `scrollIntoView` rolaria também a janela e tiraria a fita e os controles de vista.
  function scrollWithinContainer(container, item, axis) {
    const box = container.getBoundingClientRect();
    const target = item.getBoundingClientRect();
    if (axis === "x") {
      const delta =
        target.left < box.left
          ? target.left - box.left
          : target.right > box.right
            ? target.right - box.right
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
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Easing suave cúbico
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
    els.verdictBanner.className = "verdict-banner verdict-reject";
    els.verdictBanner.querySelector(".verdict-icon").textContent = "⚠";
    els.verdictTitle.textContent = "Erro ao consultar o servidor Flask";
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
    highlightActiveChip(cadeia);
    updateVisualState(false);
    return true;
  }

  // Garante que `simData` corresponde ao texto atual do campo antes de animar.
  async function ensureSimulation() {
    if (simData && simData.cadeia === els.input.value && !inputTimer) return true;
    return loadSimulationForInput();
  }

  function highlightActiveChip(cadeia) {
    document.querySelectorAll(".preset-chip").forEach((chip) => {
      chip.classList.toggle("active-chip", chip.dataset.cadeia === cadeia);
    });
  }

  function renderTape() {
    els.tapeContainer.innerHTML = "";
    if (!simData) return;

    if (simData.vazia) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "tape-empty-badge";
      emptyEl.textContent = "ε (cadeia vazia — 0 símbolos)";
      els.tapeContainer.appendChild(emptyEl);
      els.tapeProgress.textContent = "Passo 0 / 0";
      return;
    }

    simData.passos.forEach((passo, idx) => {
      const cell = document.createElement("div");
      cell.className = "tape-cell";
      if (idx < currentStep) {
        cell.classList.add(passo.destino_erro ? "cell-error" : "cell-done");
      } else if (idx === currentStep && currentStep < simData.comprimento) {
        cell.classList.add("cell-active");
      }

      const idxSpan = document.createElement("span");
      idxSpan.className = "cell-idx";
      idxSpan.textContent = `[${idx}]`;

      const charSpan = document.createElement("span");
      charSpan.className = "cell-char";
      charSpan.textContent = passo.simbolo === " " ? "␣" : passo.simbolo;

      const catSpan = document.createElement("span");
      catSpan.className = "cell-cat";
      catSpan.textContent = passo.categoria || "∉ Σ";

      cell.append(idxSpan, charSpan, catSpan);
      els.tapeContainer.appendChild(cell);
    });

    els.tapeProgress.textContent = `Passo ${currentStep} / ${simData.comprimento}`;

    // Mantém a cabeça de leitura visível em cadeias longas
    const activeCell =
      els.tapeContainer.querySelector(".cell-active") ||
      els.tapeContainer.lastElementChild;
    if (activeCell && currentStep > 0) {
      scrollWithinContainer(els.tapeContainer, activeCell, "x");
    } else {
      els.tapeContainer.scrollLeft = 0;
    }
  }

  function renderNarrator() {
    els.narratorList.innerHTML = "";
    if (!simData) return;

    if (simData.vazia) {
      const li = document.createElement("li");
      li.className = "narrator-item step-current step-err";
      li.textContent = "Cadeia vazia (ε): nenhum símbolo na fita; o trem permanece em q0 (Estação Partida).";
      els.narratorList.appendChild(li);
      return;
    }

    simData.passos.forEach((passo, idx) => {
      const li = document.createElement("li");
      li.className = "narrator-item " + (passo.destino_erro ? "step-err" : "step-ok");
      if (idx + 1 === currentStep) {
        li.classList.add("step-current");
      }
      li.textContent = passo.narracao;
      li.title = "Clique para ir para este passo";
      li.addEventListener("click", () => {
        stopPlayback();
        const prevStep = currentStep;
        currentStep = idx + 1;
        updateVisualState(currentStep === prevStep + 1);
      });
      els.narratorList.appendChild(li);
    });

    const activeItem = els.narratorList.querySelector(".step-current");
    if (activeItem) {
      scrollWithinContainer(els.narratorList, activeItem, "y");
    }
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

  function highlightDeltaTable(activeState, activeColKey) {
    document.querySelectorAll("#delta-table tbody tr").forEach((tr) => {
      tr.classList.toggle("delta-row-active", tr.dataset.state === activeState);
    });
    document.querySelectorAll("#delta-table tbody td").forEach((td) => {
      const match =
        activeState &&
        activeColKey &&
        td.dataset.state === activeState &&
        td.dataset.col === activeColKey;
      td.classList.toggle("delta-cell-active", Boolean(match));
    });
  }

  function updateVisualState(animateMove) {
    if (!simData || !formalDef) return;

    clearSvgHighlights();
    renderTape();
    renderNarrator();

    const activeState = simData.caminho_estados[currentStep] || "q0";
    const stationMeta = formalDef.estacoes[activeState];
    const atEnd = currentStep === simData.comprimento;

    // Atualiza posição do trem
    if (animateMove && currentStep > 0) {
      const lastPasso = simData.passos[currentStep - 1];
      animateTrainAlongEdge(
        lastPasso.estado_origem,
        lastPasso.estado_destino,
        getSpeedConfig().animMs
      );
    } else {
      const coords = STATION_COORDS[activeState];
      setTrainPosition(coords.x, coords.y);
    }

    // Destaca trilha da transição recém-executada
    if (currentStep > 0) {
      const lastPasso = simData.passos[currentStep - 1];
      const edgeId = `edge-${lastPasso.estado_origem}-${lastPasso.estado_destino}`;
      const edgeEl = document.getElementById(edgeId);
      if (edgeEl) {
        edgeEl.classList.add(
          lastPasso.destino_erro ? "track-active-error" : "track-active"
        );
      }
      const badgeEl = document.querySelector(`.edge-badge[data-edge="${edgeId}"]`);
      if (badgeEl) {
        badgeEl.classList.add("badge-active");
      }
      highlightDeltaTable(lastPasso.estado_origem, lastPasso.chave_tabela);
    } else {
      highlightDeltaTable(activeState, null);
    }

    // Destaca estação atual
    const nodeEl = document.getElementById(`node-${activeState}`);
    if (nodeEl) {
      if (atEnd) {
        nodeEl.classList.add(simData.aceita ? "node-accepted" : "node-rejected");
      } else {
        nodeEl.classList.add("node-active");
      }
    }

    // Cor do trem e pílula de status da estação
    els.statusPill.className = "station-status-pill";
    if (activeState === "q_erro" || (atEnd && !simData.aceita)) {
      els.train.classList.add("train-error");
      els.statusPill.classList.add("status-error");
    } else if (stationMeta.final) {
      els.train.classList.add("train-accept");
      els.statusPill.classList.add("status-accept");
    } else {
      els.statusPill.classList.add("status-transit");
    }
    els.statusPill.textContent = `${activeState} · ${stationMeta.nome} · ${stationMeta.portas}`;

    // Atualiza banner de veredito
    els.verdictBanner.className = "verdict-banner";
    if (atEnd && (simData.comprimento > 0 || simData.vazia)) {
      if (simData.aceita) {
        els.verdictBanner.classList.add("verdict-accept");
        els.verdictBanner.querySelector(".verdict-icon").textContent = "✔";
        els.verdictTitle.textContent = `ACEITA em ${simData.estado_final} (${stationMeta.nome})`;
      } else {
        els.verdictBanner.classList.add("verdict-reject");
        els.verdictBanner.querySelector(".verdict-icon").textContent = "✘";
        els.verdictTitle.textContent = `REJEITADA em ${simData.estado_final} (${stationMeta.nome})`;
      }
      els.verdictDetail.textContent = simData.motivo;
    } else if (currentStep === 0) {
      els.verdictBanner.classList.add("verdict-idle");
      els.verdictBanner.querySelector(".verdict-icon").textContent = "🚇";
      els.verdictTitle.textContent = "Trem estacionado em q0 (Estação Partida)";
      els.verdictDetail.textContent =
        "Clique em Executar ou Próximo para iniciar a leitura da fita.";
    } else {
      const passo = simData.passos[currentStep - 1];
      els.verdictBanner.classList.add("verdict-running");
      els.verdictBanner.querySelector(".verdict-icon").textContent = "🚆";
      els.verdictTitle.textContent = `Em trânsito — ${stationMeta.nome} (${activeState})`;
      els.verdictDetail.textContent = passo.narracao;
    }

    // Estado dos botões de navegação
    els.btnPrev.disabled = currentStep === 0;
    els.btnNext.disabled = currentStep >= simData.comprimento;

    updateMetro(animateMove);
  }

  // Maquete 3D: anima o trem pela mesma transição δ que o servidor calculou.
  // A maquete só desenha; quem decide o caminho é sempre a resposta de /api/simular.
  function updateMetro(animateMove) {
    lastAnimMs = 0;
    if (!metro || !simData) return;
    lastAnimMs = metro.update({
      state: simData.caminho_estados[currentStep] || "q0",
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

    if (currentStep >= simData.comprimento) {
      currentStep = 0;
      updateVisualState(false);
    }

    if (simData.vazia) {
      updateVisualState(false);
      return;
    }

    isPlaying = true;
    els.btnPlay.textContent = "⏸ Pausar";
    // Avança primeiro passo imediatamente para resposta ágil
    currentStep += 1;
    updateVisualState(true);
    if (currentStep < simData.comprimento) {
      scheduleNextStep();
    } else {
      stopPlayback();
    }
  }

  function renderDeltaTable() {
    if (!formalDef) return;
    els.deltaBody.innerHTML = "";
    const cols = ["sinal", "digito", "ponto", "fora"];

    formalDef.estados.forEach((estado) => {
      const tr = document.createElement("tr");
      tr.dataset.state = estado;
      const meta = formalDef.estacoes[estado];

      const tdState = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = "state-pill";
      if (meta.final) badge.classList.add("is-final");
      if (meta.erro) badge.classList.add("is-erro");
      badge.textContent = meta.final ? `${estado} ★` : estado;
      badge.title = meta.nome;
      tdState.appendChild(badge);
      tr.appendChild(tdState);

      cols.forEach((col) => {
        const td = document.createElement("td");
        td.dataset.state = estado;
        td.dataset.col = col;
        const dest = formalDef.transicoes[estado][col];
        const destMeta = formalDef.estacoes[dest];
        const pill = document.createElement("span");
        pill.className = "state-pill";
        if (destMeta.final) pill.classList.add("is-final");
        if (destMeta.erro) pill.classList.add("is-erro");
        pill.textContent = dest;
        td.appendChild(pill);
        tr.appendChild(td);
      });

      els.deltaBody.appendChild(tr);
    });
  }

  function renderPresetChips() {
    if (!formalDef) return;
    els.presetChips.innerHTML = "";

    const extras = EXTRAS_EM_DESTAQUE.map((cadeia) =>
      formalDef.casos_extras.find((c) => c.cadeia === cadeia)
    ).filter(Boolean);
    const items = [...formalDef.casos_fase1, ...extras].map((c) => ({
      ...c,
      label: c.cadeia === "" ? "ε (vazia)" : c.cadeia,
    }));

    items.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `preset-chip ${item.esperado ? "chip-accept" : "chip-reject"}`;
      btn.dataset.cadeia = item.cadeia;
      btn.textContent = item.label;
      btn.title = `${item.esperado ? "Aceita" : "Rejeitada"} — ${item.justificativa}`;
      btn.addEventListener("click", () => {
        els.input.value = item.cadeia;
        loadSimulationForInput().catch(showError);
      });
      els.presetChips.appendChild(btn);
    });
  }

  async function runServerTests() {
    els.btnRunTests.disabled = true;
    els.testsSummary.textContent = "Executando casos de teste no servidor...";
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

  function renderTestResults(data) {
    els.testsSummary.textContent = `${data.aprovados}/${data.total} casos aprovados (Fase 1 + extras)`;
    els.testsBody.innerHTML = "";

    data.resultados.forEach((r) => {
      const tr = document.createElement("tr");

      const tdCadeia = document.createElement("td");
      tdCadeia.textContent = r.cadeia === "" ? "ε (vazia)" : r.cadeia;

      const tdEsp = document.createElement("td");
      tdEsp.innerHTML = `<span class="status-tag ${r.esperado ? "ok" : "bad"}">${
        r.esperado ? "Aceita" : "Rejeitada"
      }</span>`;

      const tdObt = document.createElement("td");
      tdObt.innerHTML = `<span class="status-tag ${r.obtido ? "ok" : "bad"}">${
        r.obtido ? "Aceita" : "Rejeitada"
      }</span>`;

      const tdFinal = document.createElement("td");
      tdFinal.innerHTML = `<code>${r.estado_final}</code>`;

      const tdAction = document.createElement("td");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-ghost btn-sm";
      btn.textContent = "Carregar";
      btn.addEventListener("click", () => {
        els.input.value = r.cadeia;
        loadSimulationForInput().catch(showError);
      });
      tdAction.appendChild(btn);

      tr.append(tdCadeia, tdEsp, tdObt, tdFinal, tdAction);
      els.testsBody.appendChild(tr);
    });
  }

  // ── Palco: maquete 3D × diagrama, câmeras, som e modo apresentação ─────────

  function showStationInfo(estado) {
    if (!formalDef) return;
    const meta = formalDef.estacoes[estado];
    els.stationInfoBadge.textContent = `${estado} (${meta.nome}): ${meta.descricao}`;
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
    els.btnSound.textContent = muted ? "🔇 Mudo" : "🔊 Som";
    els.btnSound.setAttribute("aria-pressed", String(!muted));
  }

  function unlockAudio() {
    if (metro) metro.unlockAudio();
  }

  function setPresentation(on) {
    document.body.classList.toggle("apresentacao", on);
    els.btnFullscreen.textContent = on ? "✕ Sair" : "⛶ Apresentar";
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
        startPlay().catch(showError);
      }
    });

    els.speedRange.addEventListener("input", () => {
      els.speedLabel.textContent = getSpeedConfig().label;
    });

    els.btnToggleFormal.addEventListener("click", () => {
      els.formalPanel.classList.toggle("hidden");
    });

    els.tabBtnDelta.addEventListener("click", () => {
      els.tabBtnDelta.classList.add("active");
      els.tabBtnTests.classList.remove("active");
      els.tabDelta.classList.add("active");
      els.tabTests.classList.remove("active");
    });

    els.tabBtnTests.addEventListener("click", () => {
      els.tabBtnTests.classList.add("active");
      els.tabBtnDelta.classList.remove("active");
      els.tabTests.classList.add("active");
      els.tabDelta.classList.remove("active");
    });

    els.btnRunTests.addEventListener("click", runServerTests);

    document.querySelectorAll(".station-node").forEach((node) => {
      node.addEventListener("click", () => showStationInfo(node.dataset.state));
    });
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
    renderPresetChips();
    const metroPronto = initMetro3D();
    await loadSimulationForInput();
    await metroPronto;
    await runServerTests();
  }

  init().catch(showError);
})();
