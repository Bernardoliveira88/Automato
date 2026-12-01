/**
 * Maquete 3D da "Linha Decimal" — visualização do AFD com Three.js.
 *
 * Este módulo só DESENHA o que o servidor calculou: cada chamada de `update()` recebe
 * o passo produzido por `simular_afd()` (afd.py) e anima o trem pela aresta
 * δ(origem, símbolo) → destino. Nenhuma decisão de aceitação acontece aqui.
 *
 * Mapa da maquete (vista de cima, x → direita, z → para a câmera):
 *   - Linha principal em z = 0: q0 (Partida) → q1 (Túnel) → q2 (Inteiros) → q3 (Túnel) → q4 (Decimais)
 *   - Expresso elevado q0 → q2 (dígito logo no início), por trás do Túnel de Sinal
 *   - Desvios vermelhos de cada estação convergem para o Pátio de Desvio (q_erro), à frente
 *   - Laços δ(q2, dígito) = q2 e δ(q4, dígito) = q4 aparecem como anéis acima das estações finais
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createSound } from "./sound.js";

// ─────────────────────────────────────────────────────────────────────────────
// Dimensões e traçado
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const PX = V(1, 0, 0);
const NX = V(-1, 0, 0);
const PZ = V(0, 0, 1);

const CAR_LEN = 6.0;
const CAR_GAP = 0.32;
const N_CARS = 2;
const TRAIN_LEN = N_CARS * CAR_LEN + (N_CARS - 1) * CAR_GAP;
const CAR_W = 1.9;
const BOGIE_OFFSET = CAR_LEN / 2 - 1.15;
const WHEEL_R = 0.3;
const GAUGE = 1.0;

const ESTADOS_LINHA = ["q0", "q1", "q2", "q3", "q4"];
const STATION_X = { q0: -44, q1: -22, q2: 0, q3: 22, q4: 44 };
const TIPO = { q0: "inicio", q1: "tunel", q2: "final", q3: "tunel", q4: "final", q_erro: "erro" };
const COR = { inicio: 0x38bdf8, tunel: 0xf59e0b, final: 0x22c55e, erro: 0xef4444 };
const COR_CSS = { inicio: "#38bdf8", tunel: "#f59e0b", final: "#22c55e", erro: "#ef4444" };
const NOME_CURTO = {
  q0: "PARTIDA",
  q1: "TÚNEL DE SINAL",
  q2: "INTEIROS",
  q3: "TÚNEL DECIMAL",
  q4: "DECIMAIS",
  q_erro: "PÁTIO",
};
const SIMBOLOS = { sinal: "+ −", digito: "0–9", ponto: "." };

// Âncora = posição da frente do trem parado em cada estação (o trem fica centrado nela)
const ANCORA = Object.fromEntries(
  ESTADOS_LINHA.map((s) => [s, V(STATION_X[s] + TRAIN_LEN / 2, 0, 0)])
);
const YARD_THROAT = V(0, 0, 13);
const YARD_STOP = V(0, 0, 13 + TRAIN_LEN + 0.6);
const YARD_END = YARD_STOP.z + 2.4;
const K_L = V(-4, 0, 8);
const K_R = V(4, 0, 8);

// Posição dos rótulos de cada aresta (símbolos lidos)
const POS_ROTULO = {
  "q0-q1": V(-33, 0.4, -2.3),
  "q1-q2": V(-11, 0.4, -2.3),
  "q2-q3": V(11, 0.4, -2.3),
  "q3-q4": V(33, 0.4, -2.3),
  "q0-q2": V(-22, 5.4, -6.5),
  "q2-q2": V(0, 7.6, 0),
  "q4-q4": V(44, 7.6, 0),
  "q0-q_erro": V(-31.2, 0.4, 4.8),
  "q1-q_erro": V(-8.6, 0.4, 4.8),
  "q2-q_erro": V(13.9, 0.4, 4.0),
  "q3-q_erro": V(35.9, 0.4, 4.0),
  "q4-q_erro": V(57.9, 0.4, 4.0),
  "q_erro-q_erro": V(3.6, 0.4, YARD_STOP.z - 3),
};

// ─────────────────────────────────────────────────────────────────────────────
// Caminhos: sequências de curvas percorridas por distância (comprimento de arco)
// ─────────────────────────────────────────────────────────────────────────────

const line = (a, b) => new THREE.LineCurve3(a.clone(), b.clone());

function bez(a, ta, b, tb, k1, k2 = k1) {
  return new THREE.CubicBezierCurve3(
    a.clone(),
    a.clone().addScaledVector(ta, k1),
    b.clone().addScaledVector(tb, -k2),
    b.clone()
  );
}

// Retorno em "U": sai para +X, contorna e volta em −X, deslocado 2r para a frente
function uTurn(b, r) {
  const k = 0.5523 * r;
  const p1 = b.clone().add(V(r, 0, r));
  const p2 = b.clone().add(V(0, 0, 2 * r));
  return [
    new THREE.CubicBezierCurve3(b.clone(), b.clone().add(V(k, 0, 0)), p1.clone().add(V(0, 0, -k)), p1),
    new THREE.CubicBezierCurve3(p1.clone(), p1.clone().add(V(0, 0, k)), p2.clone().add(V(k, 0, 0)), p2),
  ];
}

function buildPath(curves) {
  const lengths = curves.map((c) => c.getLength());
  return { curves, lengths, total: lengths.reduce((a, b) => a + b, 0) };
}

// Ponto e tangente a `dist` do início; fora do intervalo, prolonga em linha reta
function samplePath(path, dist, outP, outT) {
  const { curves, lengths, total } = path;
  if (dist <= 0) {
    curves[0].getPointAt(0, outP);
    curves[0].getTangentAt(0, outT);
    outP.addScaledVector(outT, dist);
    return;
  }
  if (dist >= total) {
    const c = curves[curves.length - 1];
    c.getPointAt(1, outP);
    c.getTangentAt(1, outT);
    outP.addScaledVector(outT, dist - total);
    return;
  }
  let d = dist;
  for (let i = 0; i < curves.length; i++) {
    if (d <= lengths[i] || i === curves.length - 1) {
      const u = lengths[i] > 0 ? Math.min(1, d / lengths[i]) : 0;
      curves[i].getPointAt(u, outP);
      curves[i].getTangentAt(u, outT);
      return;
    }
    d -= lengths[i];
  }
}

class PathCurve extends THREE.Curve {
  constructor(path) {
    super();
    this.path = path;
    this._t = V();
  }

  getPoint(t, target = V()) {
    samplePath(this.path, t * this.path.total, target, this._t);
    return target;
  }
}

function definirLinha() {
  const A = ANCORA;
  const arestas = {};
  const pecas = []; // trechos de via desenhados uma única vez

  pecas.push({ curve: line(V(-58, 0, 0), V(64, 0, 0)), tipo: "principal" });
  for (let i = 0; i < ESTADOS_LINHA.length - 1; i++) {
    const a = ESTADOS_LINHA[i];
    const b = ESTADOS_LINHA[i + 1];
    arestas[`${a}-${b}`] = buildPath([line(A[a], A[b])]);
  }

  // Expresso elevado: dígito lido em q0 vai direto para q2
  const eIni = V(-34, 0, 0);
  const eTopo = V(-22, 3.8, -6.5);
  const eFim = V(-9, 0, 0);
  const sobe = bez(eIni, PX, eTopo, PX, 6.5);
  const desce = bez(eTopo, PX, eFim, PX, 6.5);
  arestas["q0-q2"] = buildPath([line(A.q0, eIni), sobe, desce, line(eFim, A.q2)]);
  pecas.push({ curve: sobe, tipo: "expresso" }, { curve: desce, tipo: "expresso" });

  // Desvios para o Pátio de Desvio (q_erro)
  const wyeL = bez(K_L, PX, YARD_THROAT, PZ, 3.4);
  const wyeR = bez(K_R, NX, YARD_THROAT, PZ, 3.4);
  const patio = line(YARD_THROAT, YARD_STOP);
  pecas.push(
    { curve: wyeL, tipo: "erro" },
    { curve: wyeR, tipo: "erro" },
    { curve: line(YARD_THROAT, V(0, 0, YARD_END)), tipo: "erro" }
  );

  const coletorL = V(-27, 0, 8);
  const b0 = A.q0.clone().add(V(3, 0, 0));
  const s0 = bez(b0, PX, coletorL, PX, 4.2);
  const retaL = line(coletorL, K_L);
  arestas["q0-q_erro"] = buildPath([line(A.q0, b0), s0, retaL, wyeL, patio]);

  const b1 = A.q1.clone().add(V(3, 0, 0));
  const s1 = bez(b1, PX, K_L, PX, 4.2);
  arestas["q1-q_erro"] = buildPath([line(A.q1, b1), s1, wyeL, patio]);
  pecas.push({ curve: s0, tipo: "erro" }, { curve: retaL, tipo: "erro" }, { curve: s1, tipo: "erro" });

  let coletorRx = 0;
  for (const s of ["q2", "q3", "q4"]) {
    const b = A[s].clone().add(V(3, 0, 0));
    const [u1, u2] = uTurn(b, 4);
    const fimU = b.clone().add(V(0, 0, 8));
    arestas[`${s}-q_erro`] = buildPath([line(A[s], b), u1, u2, line(fimU, K_R), wyeR, patio]);
    pecas.push({ curve: u1, tipo: "erro" }, { curve: u2, tipo: "erro" });
    coletorRx = Math.max(coletorRx, fimU.x);
  }
  pecas.push({ curve: line(V(coletorRx, 0, 8), K_R), tipo: "erro" });

  return { arestas, pecas };
}

// Caminho reto que termina na posição de repouso de cada estado
function caminhoRepouso(estado) {
  if (estado === "q_erro") return buildPath([line(YARD_STOP.clone().add(V(0, 0, -20)), YARD_STOP)]);
  const a = ANCORA[estado];
  return buildPath([line(a.clone().add(V(-20, 0, 0)), a)]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Texturas desenhadas em canvas
// ─────────────────────────────────────────────────────────────────────────────

function canvasTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function texturaPlaca(id, nome, papel, cor) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#0a101c";
  roundRect(g, 4, 4, 1016, 248, 30);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = cor;
  g.stroke();

  g.font = "800 78px 'Segoe UI', system-ui, sans-serif";
  const largura = Math.max(150, g.measureText(id).width + 64);
  g.fillStyle = cor;
  roundRect(g, 34, 46, largura, 164, 80);
  g.fill();
  g.fillStyle = "#06101d";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(id, 34 + largura / 2, 132);

  const x = 34 + largura + 36;
  g.textAlign = "left";
  g.fillStyle = "#f8fafc";
  g.font = "700 70px 'Segoe UI', system-ui, sans-serif";
  g.fillText(nome, x, 100, 1000 - x);
  g.fillStyle = cor;
  g.font = "700 44px 'Segoe UI', system-ui, sans-serif";
  g.fillText(papel, x, 180, 1000 - x);
  return canvasTexture(c);
}

function texturaInterior() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, "#fff1cf");
  grd.addColorStop(0.14, "#b9a983");
  grd.addColorStop(0.55, "#3b3936");
  grd.addColorStop(1, "#141416");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 5, 256, 5);
  // passageiros em silhueta
  g.fillStyle = "rgba(12, 14, 18, 0.88)";
  [30, 96, 170, 226].forEach((x, i) => {
    const y = 60 + (i % 2) * 6;
    g.beginPath();
    g.ellipse(x, y, 11, 14, 0, 0, Math.PI * 2);
    g.fill();
    roundRect(g, x - 22, y + 14, 44, 70, 14);
    g.fill();
  });
  // balaústres
  g.fillStyle = "rgba(225, 225, 225, 0.6)";
  [62, 134, 200].forEach((x) => g.fillRect(x, 0, 4, 128));
  return canvasTexture(c);
}

function texturaJanelasPredio(seed) {
  const rnd = mulberry32(seed);
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#000000";
  g.fillRect(0, 0, 128, 256);
  const cores = ["#ffd48a", "#ffe9b8", "#9ecbff", "#fff6e0"];
  for (let y = 6; y < 250; y += 12) {
    for (let x = 6; x < 124; x += 15) {
      if (rnd() < 0.33) {
        g.fillStyle = cores[Math.floor(rnd() * cores.length)];
        g.globalAlpha = 0.45 + rnd() * 0.55;
        g.fillRect(x, y, 9, 6);
      }
    }
  }
  g.globalAlpha = 1;
  return canvasTexture(c);
}

function texturaListras() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d");
  for (let i = -2; i < 12; i++) {
    g.fillStyle = i % 2 ? "#f5f5f5" : "#d62828";
    g.beginPath();
    g.moveTo(i * 32, 64);
    g.lineTo(i * 32 + 32, 64);
    g.lineTo(i * 32 + 64, 0);
    g.lineTo(i * 32 + 32, 0);
    g.closePath();
    g.fill();
  }
  return canvasTexture(c);
}

function criarLetreiro() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d");
  const tex = canvasTexture(c);
  let ultimo = "";
  function set(texto, cor = "#ffb020") {
    const chave = texto + cor;
    if (chave === ultimo) return;
    ultimo = chave;
    g.fillStyle = "#040404";
    g.fillRect(0, 0, 512, 96);
    g.fillStyle = "rgba(255, 176, 32, 0.07)";
    for (let x = 3; x < 512; x += 7) for (let y = 3; y < 96; y += 7) g.fillRect(x, y, 3, 3);
    g.font = "700 50px Consolas, 'Cascadia Code', 'Courier New', monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = cor;
    g.shadowBlur = 14;
    g.fillStyle = cor;
    g.fillText(texto, 256, 51, 492);
    g.shadowBlur = 0;
    tex.needsUpdate = true;
  }
  return { tex, set };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Materiais
// ─────────────────────────────────────────────────────────────────────────────

function criarMateriais() {
  const emissivo = (cor, intensidade) =>
    new THREE.MeshStandardMaterial({ color: 0x111111, emissive: cor, emissiveIntensity: intensidade });
  return {
    pintura: new THREE.MeshPhysicalMaterial({
      color: 0xe8eef4,
      metalness: 0.55,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.14,
    }),
    porta: new THREE.MeshPhysicalMaterial({
      color: 0xcbd4de,
      metalness: 0.6,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.18,
    }),
    faixa: new THREE.MeshStandardMaterial({
      color: 0x0b63e5,
      metalness: 0.35,
      roughness: 0.32,
      emissive: 0x0a3d99,
      emissiveIntensity: 0.35,
    }),
    janela: new THREE.MeshStandardMaterial({
      color: 0x0b121e,
      metalness: 0.15,
      roughness: 0.05,
      emissive: 0xffffff,
      emissiveMap: texturaInterior(),
      emissiveIntensity: 1.05,
    }),
    parabrisa: new THREE.MeshPhysicalMaterial({
      color: 0x060a12,
      metalness: 0.3,
      roughness: 0.03,
      clearcoat: 1,
    }),
    moldura: new THREE.MeshStandardMaterial({ color: 0x161b23, roughness: 0.55, metalness: 0.3 }),
    chassi: new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.75, metalness: 0.4 }),
    roda: new THREE.MeshStandardMaterial({ color: 0x9aa1aa, roughness: 0.32, metalness: 0.92 }),
    teto: new THREE.MeshStandardMaterial({ color: 0x9aa4af, roughness: 0.45, metalness: 0.6 }),
    farol: emissivo(0xfff3d6, 5),
    lanterna: emissivo(0xff2a2a, 3),
    indicador: emissivo(0x9fb3c8, 0.8),
    trilho: new THREE.MeshStandardMaterial({
      color: 0xc3ccd6,
      metalness: 0.95,
      roughness: 0.22,
      side: THREE.DoubleSide,
    }),
    dormente: new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.9 }),
    leito: new THREE.MeshStandardMaterial({ color: 0x1a2232, roughness: 0.95, side: THREE.DoubleSide }),
    leitoErro: new THREE.MeshStandardMaterial({
      color: 0x2b151b,
      roughness: 0.95,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    viaduto: new THREE.MeshStandardMaterial({
      color: 0x5a6576,
      roughness: 0.75,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    pilar: new THREE.MeshStandardMaterial({ color: 0x6b7585, roughness: 0.8 }),
    neon: emissivo(0x1f7ae0, 1.6),
    neonErro: emissivo(0xe23c3c, 1.5),
    concreto: new THREE.MeshStandardMaterial({ color: 0x8b93a0, roughness: 0.85 }),
    tatil: emissivo(0xfacc15, 0.9),
    vidro: new THREE.MeshPhysicalMaterial({
      color: 0x9fd5ff,
      metalness: 0.1,
      roughness: 0.08,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
    metalEscuro: new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.5, metalness: 0.7 }),
    luzTeto: emissivo(0xf4f7ff, 2.2),
    emissivo,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Via permanente: leito, trilhos, dormentes, pilares
// ─────────────────────────────────────────────────────────────────────────────

function sweepGeometry(curve, perfil, passo = 0.3) {
  const len = curve.getLength();
  const n = Math.max(2, Math.ceil(len / passo) + 1);
  const pos = [];
  const idx = [];
  const P = V();
  const T = V();
  const S = V();
  const U = V();
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    curve.getPointAt(u, P);
    curve.getTangentAt(u, T);
    S.crossVectors(T, UP).normalize();
    U.crossVectors(S, T).normalize();
    for (const [lx, ly] of perfil) {
      pos.push(P.x + S.x * lx + U.x * ly, P.y + S.y * lx + U.y * ly, P.z + S.z * lx + U.z * ly);
    }
  }
  const m = perfil.length;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * m + j;
      const b = i * m + ((j + 1) % m);
      const c = (i + 1) * m + j;
      const d = (i + 1) * m + ((j + 1) % m);
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function dormentes(curve, mat) {
  const len = curve.getLength();
  const n = Math.max(1, Math.floor(len / 0.62));
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.07, GAUGE + 0.7), mat, n);
  const m = new THREE.Matrix4();
  const P = V();
  const T = V();
  const S = V();
  const U = V();
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    curve.getPointAt(u, P);
    curve.getTangentAt(u, T);
    S.crossVectors(T, UP).normalize();
    U.crossVectors(S, T).normalize();
    m.makeBasis(T, U, S);
    m.setPosition(P.x + U.x * 0.085, P.y + U.y * 0.085, P.z + U.z * 0.085);
    mesh.setMatrixAt(i, m);
  }
  mesh.receiveShadow = true;
  return mesh;
}

function pilares(curve, mat) {
  const g = new THREE.Group();
  const len = curve.getLength();
  const P = V();
  const geo = new THREE.CylinderGeometry(0.3, 0.4, 1, 16);
  for (let d = 1.5; d < len; d += 3.2) {
    curve.getPointAt(d / len, P);
    const h = P.y - 0.7;
    if (h < 0.35) continue;
    const col = new THREE.Mesh(geo, mat);
    col.scale.y = h;
    col.position.set(P.x, h / 2 - 0.05, P.z);
    col.castShadow = true;
    g.add(col);
  }
  return g;
}

function construirVia(pecas, mats) {
  const grupo = new THREE.Group();
  for (const { curve, tipo } of pecas) {
    const elevado = tipo === "expresso";
    const erro = tipo === "erro";
    const perfilLeito = elevado
      ? [[-1.5, -0.7], [1.5, -0.7], [1.5, 0.05], [-1.5, 0.05]]
      : [[-1.45, -0.06], [1.45, -0.06], [1.45, 0.05], [-1.45, 0.05]];
    const leito = new THREE.Mesh(
      sweepGeometry(curve, perfilLeito, 0.4),
      erro ? mats.leitoErro : elevado ? mats.viaduto : mats.leito
    );
    leito.receiveShadow = true;
    grupo.add(leito);

    for (const lado of [-GAUGE / 2, GAUGE / 2]) {
      const perfil = [
        [lado - 0.05, 0.12],
        [lado + 0.05, 0.12],
        [lado + 0.035, 0.2],
        [lado - 0.035, 0.2],
      ];
      grupo.add(new THREE.Mesh(sweepGeometry(curve, perfil, 0.35), mats.trilho));
    }
    for (const lado of [-1.38, 1.38]) {
      const perfil = [
        [lado - 0.035, 0.05],
        [lado + 0.035, 0.05],
        [lado + 0.035, 0.085],
        [lado - 0.035, 0.085],
      ];
      grupo.add(new THREE.Mesh(sweepGeometry(curve, perfil, 0.5), erro ? mats.neonErro : mats.neon));
    }
    grupo.add(dormentes(curve, mats.dormente));
    if (elevado) grupo.add(pilares(curve, mats.pilar));
  }

  // Para-choques nas pontas da linha principal
  for (const [x, giro] of [[-57.6, 0], [63.6, Math.PI]]) {
    const pc = paraChoque(mats);
    pc.position.set(x, 0, 0);
    pc.rotation.y = giro;
    grupo.add(pc);
  }
  return grupo;
}

function paraChoque(mats) {
  const g = new THREE.Group();
  const listras = new THREE.MeshStandardMaterial({ map: texturaListras(), roughness: 0.6 });
  const bloco = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.9, 1.9, 2, 0.08), listras);
  bloco.position.set(0, 0.75, 0);
  bloco.castShadow = true;
  g.add(bloco);
  for (const z of [-0.6, 0.6]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), mats.lanterna);
    lamp.position.set(0.05, 1.35, z);
    g.add(lamp);
  }
  return g;
}

// ─────────────────────────────────────────────────────────────────────────────
// Estações, túneis e pátio
// ─────────────────────────────────────────────────────────────────────────────

function placa(textura, largura, altura) {
  const mat = new THREE.MeshBasicMaterial({ map: textura, color: 0xbdbdbd });
  return new THREE.Mesh(new THREE.PlaneGeometry(largura, altura), mat);
}

// Plataformas ficam do lado de trás da via (−z): a câmera, à frente (+z),
// vê o trem inteiro com a estação ao fundo.
const LADO_PLATAFORMA = -1;

function construirPlataforma(estado, meta, mats) {
  const x = STATION_X[estado];
  const tipo = TIPO[estado];
  const cor = COR[tipo];
  const g = new THREE.Group();
  const comp = TRAIN_LEN + 1.6;

  const laje = new THREE.Mesh(new THREE.BoxGeometry(comp, 1.0, 2.9), mats.concreto);
  laje.position.set(x, 0.5, LADO_PLATAFORMA * 2.57);
  laje.castShadow = true;
  laje.receiveShadow = true;
  g.add(laje);

  const tatil = new THREE.Mesh(new THREE.BoxGeometry(comp, 0.014, 0.28), mats.tatil);
  tatil.position.set(x, 1.007, LADO_PLATAFORMA * 1.36);
  g.add(tatil);

  const acento = mats.emissivo(cor, 1.3);
  const face = new THREE.Mesh(new THREE.BoxGeometry(comp, 0.09, 0.02), acento);
  face.position.set(x, 0.86, LADO_PLATAFORMA * 1.115);
  g.add(face);

  const colGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.85, 12);
  for (let i = -2; i <= 2; i++) {
    const col = new THREE.Mesh(colGeo, mats.metalEscuro);
    col.position.set(x + i * 3.3, 2.42, LADO_PLATAFORMA * 3.75);
    col.castShadow = true;
    g.add(col);
  }
  const cobertura = new THREE.Mesh(new THREE.BoxGeometry(comp + 0.6, 0.07, 3.3), mats.vidro);
  cobertura.position.set(x, 3.88, LADO_PLATAFORMA * 2.55);
  g.add(cobertura);
  const viga = new THREE.Mesh(new THREE.BoxGeometry(comp + 0.6, 0.12, 0.12), mats.metalEscuro);
  viga.position.set(x, 3.82, LADO_PLATAFORMA * 3.75);
  g.add(viga);
  const luz = new THREE.Mesh(new THREE.BoxGeometry(comp - 0.6, 0.035, 0.12), mats.luzTeto);
  luz.position.set(x, 3.8, LADO_PLATAFORMA * 2.3);
  g.add(luz);

  const papel = tipo === "final" ? "ESTADO FINAL ✔ · desembarque" : "ESTADO INICIAL · embarque";
  const sinal = placa(texturaPlaca(estado, meta.nome, papel, COR_CSS[tipo]), 5.0, 1.25);
  sinal.position.set(x, 3.1, LADO_PLATAFORMA * 4.1);
  g.add(sinal);

  const pontual = new THREE.PointLight(cor, 12, 16, 1.6);
  // Meia altura, sobre a plataforma: longe da cobertura de vidro e do teto do trem
  // (perto demais, o ponto de luz estoura no bloom)
  pontual.position.set(x, 2.5, LADO_PLATAFORMA * 3.2);
  g.add(pontual);

  return { group: g, acento, luz: pontual, baseLuz: 12, baseAcento: 1.3, cor };
}

function construirTunel(estado, meta, mats) {
  const x = STATION_X[estado];
  const cor = COR.tunel;
  const g = new THREE.Group();
  const acento = mats.emissivo(cor, 1.6);
  const arco = new THREE.TorusGeometry(3.3, 0.2, 10, 44, Math.PI);
  const arcoLuz = new THREE.TorusGeometry(3.05, 0.055, 6, 44, Math.PI);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const px = x - 4 + (i * 8) / (n - 1);
    const a = new THREE.Mesh(arco, mats.metalEscuro);
    a.rotation.y = Math.PI / 2;
    a.position.set(px, 0, 0);
    a.castShadow = true;
    g.add(a);
    const l = new THREE.Mesh(arcoLuz, acento);
    l.rotation.y = Math.PI / 2;
    l.position.set(px, 0, 0);
    g.add(l);
  }
  for (const z of [-3.3, 3.3]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.3, 0.6), mats.concreto);
    base.position.set(x, 0.1, z);
    base.receiveShadow = true;
    g.add(base);
  }
  const longarina = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.16, 0.3), mats.metalEscuro);
  longarina.position.set(x, 3.45, 0);
  g.add(longarina);

  const sinal = placa(texturaPlaca(estado, meta.nome, "passagem obrigatória · exige dígito", COR_CSS.tunel), 5.0, 1.25);
  sinal.position.set(x, 4.35, 0.1);
  g.add(sinal);

  const pontual = new THREE.PointLight(cor, 10, 14, 1.6);
  pontual.position.set(x, 2.6, 0);
  g.add(pontual);

  return { group: g, acento, luz: pontual, baseLuz: 10, baseAcento: 1.6, cor };
}

function construirPatio(meta, mats) {
  const g = new THREE.Group();
  const cor = COR.erro;
  const zc = (YARD_THROAT.z + YARD_END) / 2;
  const comp = YARD_END - YARD_THROAT.z + 2;

  const piso = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.06, comp), mats.concreto);
  piso.position.set(0, 0, zc);
  piso.receiveShadow = true;
  g.add(piso);

  const acento = mats.emissivo(cor, 1.4);
  for (const x of [-3.72, 3.72]) {
    const borda = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, comp), acento);
    borda.position.set(x, 0.04, zc);
    g.add(borda);
  }

  const pc = paraChoque(mats);
  pc.position.set(0, 0, YARD_END + 0.3);
  pc.rotation.y = Math.PI / 2; // lanternas voltadas para o trem que chega (−Z)
  g.add(pc);

  // Pórtico com a placa
  for (const x of [-3.4, 3.4]) {
    const poste = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.2, 0.22), mats.metalEscuro);
    poste.position.set(x, 2.6, YARD_THROAT.z + 1.2);
    poste.castShadow = true;
    g.add(poste);
  }
  const travessa = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, 0.22), mats.metalEscuro);
  travessa.position.set(0, 5.1, YARD_THROAT.z + 1.2);
  g.add(travessa);
  const sinal = placa(texturaPlaca("q_erro", meta.nome, "ESTADO POÇO ✘ · trem retido", COR_CSS.erro), 5.6, 1.4);
  sinal.position.set(0, 4.25, YARD_THROAT.z + 1.36);
  g.add(sinal);

  // Giroflex
  const giroflex = [];
  for (const [x, z] of [[-3.4, YARD_THROAT.z + 1.2], [3.4, YARD_THROAT.z + 1.2], [-3.2, YARD_END], [3.2, YARD_END]]) {
    const gf = new THREE.Group();
    gf.position.set(x, z === YARD_END ? 1.1 : 5.4, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.1, 16), mats.metalEscuro);
    const lente = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mats.emissivo(cor, 2.2));
    lente.position.y = 0.14;
    const refletor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.34), mats.emissivo(0xffffff, 0.6));
    refletor.position.y = 0.14;
    gf.add(base, lente, refletor);
    if (z === YARD_END) {
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), mats.metalEscuro);
      poste.position.y = -0.55;
      gf.add(poste);
    }
    g.add(gf);
    giroflex.push({ grupo: gf, refletor, lente });
  }

  // Alta, acima do pórtico: perto do teto do trem ela estourava no bloom
  const pontual = new THREE.PointLight(cor, 40, 28, 1.5);
  pontual.position.set(0, 7.5, zc);
  g.add(pontual);

  return { group: g, acento, luz: pontual, baseLuz: 40, baseAcento: 1.4, cor, giroflex };
}

function construirAnelLaco(x, mats) {
  const g = new THREE.Group();
  g.position.set(x, 7.6, 0);
  const mat = mats.emissivo(COR.final, 1.4);
  const arco = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 10, 56, Math.PI * 1.72), mat);
  arco.rotation.z = Math.PI * 0.64;
  const seta = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 16), mat);
  const ang = Math.PI * 0.64;
  seta.position.set(Math.cos(ang) * 1.15, Math.sin(ang) * 1.15, 0);
  seta.rotation.z = ang + Math.PI;
  g.add(arco, seta);
  const mastro = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.5, 8), mats.metalEscuro);
  mastro.position.set(0, -2.6, -0.4);
  g.add(mastro);
  return { group: g, mat };
}

function setaInicio(mats) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.35);
  s.lineTo(2.4, -0.35);
  s.lineTo(2.4, -0.8);
  s.lineTo(3.6, 0);
  s.lineTo(2.4, 0.8);
  s.lineTo(2.4, 0.35);
  s.lineTo(0, 0.35);
  s.closePath();
  const geo = new THREE.ShapeGeometry(s);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mats.emissivo(COR.inicio, 1.8));
  m.position.set(-58.5, 0.07, -2.6);
  return m;
}

function construirCidade() {
  const rnd = mulberry32(42);
  const grupo = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let t = 0; t < 3; t++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0c1322,
      roughness: 0.85,
      metalness: 0.15,
      emissive: 0xffffff,
      emissiveMap: texturaJanelasPredio(11 + t),
      emissiveIntensity: 1.15,
    });
    const n = 60;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      let x;
      let z;
      if (rnd() < 0.72) {
        x = -170 + rnd() * 340;
        z = -48 - rnd() * 95;
      } else {
        x = (rnd() < 0.5 ? -1 : 1) * (88 + rnd() * 70);
        z = -40 + rnd() * 110;
      }
      const w = 6 + rnd() * 10;
      const d = 6 + rnd() * 10;
      const h = 8 + Math.pow(rnd(), 1.8) * 58;
      m.compose(V(x, -0.1, z), q, V(w, h, d));
      mesh.setMatrixAt(i, m);
    }
    grupo.add(mesh);
  }
  return grupo;
}

function construirCeu() {
  const geo = new THREE.SphereGeometry(500, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topo: { value: new THREE.Color(0x02040b) },
      horizonte: { value: new THREE.Color(0x1b2b55) },
      baixo: { value: new THREE.Color(0x05070d) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 topo;
      uniform vec3 horizonte;
      uniform vec3 baixo;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 c = h > 0.0 ? mix(horizonte, topo, pow(h, 0.45)) : mix(horizonte, baixo, pow(-h, 0.35));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

// ─────────────────────────────────────────────────────────────────────────────
// Trem (2 carros modelados: casca extrudada, portas, truques, faróis e letreiro)
// ─────────────────────────────────────────────────────────────────────────────

const BISEL = 0.12;
const H = CAR_LEN / 2 - BISEL;
const YB = 0.62 + BISEL;
const YT = 2.62 - BISEL;
// Nariz: queixo → para-choque vertical → para-brisa inclinado → teto
const NARIZ = { queixo: 0.6, yParaChoque: 0.99, yParaBrisa: 1.45, recuoTopo: 0.55, yTopoParaBrisa: 2.32 };

function perfilCarro(frente, traseira) {
  const s = new THREE.Shape();
  const n = NARIZ;
  s.moveTo(traseira ? -H + n.queixo : -H, YB);
  if (frente) {
    s.lineTo(H - n.queixo, YB);
    s.quadraticCurveTo(H - 0.04, YB, H, n.yParaChoque);
    s.lineTo(H, n.yParaBrisa);
    s.lineTo(H - n.recuoTopo, n.yTopoParaBrisa);
    s.quadraticCurveTo(H - n.recuoTopo - 0.12, YT, H - n.recuoTopo - 0.55, YT);
  } else {
    s.lineTo(H, YB);
    s.lineTo(H, YT);
  }
  if (traseira) {
    s.lineTo(-H + n.recuoTopo + 0.55, YT);
    s.quadraticCurveTo(-H + n.recuoTopo + 0.12, YT, -H + n.recuoTopo, n.yTopoParaBrisa);
    s.lineTo(-H, n.yParaBrisa);
    s.lineTo(-H, n.yParaChoque);
    s.quadraticCurveTo(-H + 0.04, YB, -H + n.queixo, YB);
  } else {
    s.lineTo(-H, YT);
    s.lineTo(-H, YB);
  }
  return s;
}

// Peças da cabine montadas para a frente (+X); a traseira usa a mesma peça girada 180°
function construirCabine(mats, letreiro, luzMat) {
  const g = new THREE.Group();
  const n = NARIZ;
  const dx = -n.recuoTopo;
  const dy = n.yTopoParaBrisa - n.yParaBrisa;
  const comp = Math.hypot(dx, dy);
  const normal = V(dy / comp, -dx / comp, 0);
  const ang = Math.atan2(normal.y, normal.x);

  const noPlano = (frac, afastar, largura, altura, mat) => {
    const geo = new THREE.PlaneGeometry(largura, altura);
    geo.rotateY(Math.PI / 2);
    geo.rotateZ(ang);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position
      .set(H + dx * frac, n.yParaBrisa + dy * frac, 0)
      .addScaledVector(normal, BISEL + afastar);
    return mesh;
  };
  g.add(noPlano(0.48, 0.008, CAR_W - 0.42, comp * 0.86, mats.parabrisa));
  g.add(noPlano(0.86, 0.016, 1.12, 0.2, new THREE.MeshBasicMaterial({ map: letreiro.tex })));

  const xf = H + BISEL + 0.004;
  for (const z of [-0.56, 0.56]) {
    const luz = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.15, 0.34, 2, 0.02), luzMat);
    luz.position.set(xf, 1.3, z);
    g.add(luz);
  }
  const faixa = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, CAR_W - 0.34), mats.faixa);
  faixa.position.set(xf, 1.09, 0);
  g.add(faixa);
  const engate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.3), mats.chassi);
  engate.position.set(H + BISEL + 0.1, 0.62, 0);
  g.add(engate);
  return g;
}

function construirPorta(x, lado, mats) {
  const g = new THREE.Group();
  g.position.set(x, 0, lado * (CAR_W / 2 + 0.012));
  const moldura = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.6, 0.012), mats.moldura);
  moldura.position.set(0, 1.53, -lado * 0.004);
  g.add(moldura);
  const folhas = [];
  for (const k of [-1, 1]) {
    const folha = new THREE.Group();
    folha.position.x = k * 0.235;
    folha.userData.k = k;
    const painel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.5, 0.03), mats.porta);
    painel.position.y = 1.53;
    const vidro = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.034), mats.janela);
    vidro.position.y = 1.86;
    const faixa = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 0.034), mats.faixa);
    faixa.position.y = 1.08;
    folha.add(painel, vidro, faixa);
    g.add(folha);
    folhas.push(folha);
  }
  const indicador = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.03), mats.indicador);
  indicador.position.set(0, 2.38, 0);
  g.add(indicador);
  return { group: g, folhas, lado };
}

function intervalosLivres(inicio, fim, ocupados, margem = 0.12) {
  const livres = [];
  let cursor = inicio;
  for (const [a, b] of [...ocupados].sort((p, q) => p[0] - q[0])) {
    if (a - margem > cursor) livres.push([cursor, a - margem]);
    cursor = Math.max(cursor, b + margem);
  }
  if (fim > cursor) livres.push([cursor, fim]);
  return livres;
}

function construirCarro({ frente, traseira, ultimo }, mats, letreiro) {
  const group = new THREE.Group();

  const geo = new THREE.ExtrudeGeometry(perfilCarro(frente, traseira), {
    depth: CAR_W - 2 * BISEL,
    bevelEnabled: true,
    bevelThickness: BISEL,
    bevelSize: BISEL,
    bevelSegments: 5,
    curveSegments: 18,
  });
  geo.translate(0, 0, -(CAR_W - 2 * BISEL) / 2);
  const casca = new THREE.Mesh(geo, mats.pintura);
  casca.castShadow = true;
  casca.receiveShadow = true;
  group.add(casca);

  // Portas, janelas e faixa da identidade visual nas duas laterais
  const portasX = frente ? [-1.45, 0.95] : traseira ? [-0.95, 1.45] : [-1.45, 1.45];
  const limiteMin = traseira ? -1.72 : -H + 0.2;
  const limiteMax = frente ? 1.72 : H - 0.2;
  const vaosPortas = portasX.map((x) => [x - 0.5, x + 0.5]);
  const janelas = intervalosLivres(limiteMin, limiteMax, vaosPortas).filter(([a, b]) => b - a > 0.35);
  const portas = [];
  for (const lado of [-1, 1]) {
    const zFace = lado * (CAR_W / 2 + 0.01);
    for (const x of portasX) {
      const porta = construirPorta(x, lado, mats);
      group.add(porta.group);
      portas.push(porta);
    }
    for (const [a, b] of janelas) {
      const partes = b - a > 1.35 ? [[a, (a + b) / 2 - 0.06], [(a + b) / 2 + 0.06, b]] : [[a, b]];
      for (const [p, q] of partes) {
        const jan = new THREE.Mesh(new RoundedBoxGeometry(q - p, 0.64, 0.03, 2, 0.012), mats.janela);
        jan.position.set((p + q) / 2, 1.86, zFace);
        group.add(jan);
      }
    }
    if (frente) {
      const cab = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.5, 0.03, 2, 0.012), mats.parabrisa);
      cab.position.set(H - 0.86, 1.92, zFace);
      group.add(cab);
    }
    if (traseira) {
      const cab = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.5, 0.03, 2, 0.012), mats.parabrisa);
      cab.position.set(-H + 0.86, 1.92, zFace);
      group.add(cab);
    }
    const faixaMin = traseira ? -H + 0.35 : -H - 0.06;
    const faixaMax = frente ? H - 0.35 : H + 0.06;
    for (const [a, b] of intervalosLivres(faixaMin, faixaMax, vaosPortas, 0.02)) {
      const faixa = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.2, 0.02), mats.faixa);
      faixa.position.set((a + b) / 2, 1.08, zFace);
      group.add(faixa);
    }
  }

  if (frente) group.add(construirCabine(mats, letreiro, mats.farol));
  if (traseira) {
    const cabTras = construirCabine(mats, letreiro, mats.lanterna);
    cabTras.rotation.y = Math.PI;
    group.add(cabTras);
  }

  // Teto: condicionadores de ar
  const arGeo = new RoundedBoxGeometry(1.5, 0.24, 1.15, 2, 0.06);
  for (const x of frente ? [-1.4, 0.4] : traseira ? [-0.4, 1.4] : [-1.2, 1.2]) {
    const ar = new THREE.Mesh(arGeo, mats.teto);
    ar.position.set(x, YT + BISEL + 0.11, 0);
    ar.castShadow = true;
    group.add(ar);
  }

  // Chassi e equipamentos sob o piso
  const chassi = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN - 2.4, 0.26, CAR_W - 0.55), mats.chassi);
  chassi.position.set(0, 0.6, 0);
  group.add(chassi);

  // Truques (bogies) com rodas
  const bogies = [];
  const rodas = [];
  const rodaGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.1, 24);
  rodaGeo.rotateX(Math.PI / 2);
  const eixoGeo = new THREE.CylinderGeometry(0.05, 0.05, GAUGE + 0.2, 8);
  eixoGeo.rotateX(Math.PI / 2);
  for (const bx of [BOGIE_OFFSET, -BOGIE_OFFSET]) {
    const bogie = new THREE.Group();
    bogie.position.set(bx, 0, 0);
    const quadro = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.2, 1.28), mats.chassi);
    quadro.position.y = 0.52;
    bogie.add(quadro);
    for (const z of [-0.62, 0.62]) {
      const lateral = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.28, 0.1), mats.chassi);
      lateral.position.set(0, 0.5, z);
      bogie.add(lateral);
    }
    for (const rx of [-0.6, 0.6]) {
      const eixo = new THREE.Mesh(eixoGeo, mats.roda);
      eixo.position.set(rx, WHEEL_R + 0.2, 0);
      bogie.add(eixo);
      for (const z of [-GAUGE / 2, GAUGE / 2]) {
        const roda = new THREE.Mesh(rodaGeo, mats.roda);
        roda.position.set(rx, WHEEL_R + 0.2, z);
        roda.castShadow = true;
        bogie.add(roda);
        rodas.push(roda);
      }
    }
    group.add(bogie);
    bogies.push(bogie);
  }

  if (!ultimo) {
    const sanfona = new THREE.Mesh(new RoundedBoxGeometry(CAR_GAP + 0.24, 1.85, 1.45, 2, 0.08), mats.moldura);
    sanfona.position.set(-CAR_LEN / 2 - CAR_GAP / 2, 1.62, 0);
    group.add(sanfona);
  }

  return { group, portas, bogies, rodas };
}

function construirTrem(mats, letreiro) {
  const group = new THREE.Group();
  const carros = [];
  for (let i = 0; i < N_CARS; i++) {
    const carro = construirCarro({ frente: i === 0, traseira: i === N_CARS - 1, ultimo: i === N_CARS - 1 }, mats, letreiro);
    group.add(carro.group);
    carros.push(carro);
  }
  const farol = new THREE.SpotLight(0xfff1d0, 70, 42, 0.42, 0.6, 1.3);
  farol.position.set(CAR_LEN / 2 + 0.2, 1.3, 0);
  const alvo = new THREE.Object3D();
  alvo.position.set(CAR_LEN / 2 + 14, 0, 0);
  carros[0].group.add(farol, alvo);
  farol.target = alvo;
  return { group, carros };
}

// ─────────────────────────────────────────────────────────────────────────────
// Partículas (comemoração ao aceitar)
// ─────────────────────────────────────────────────────────────────────────────

function criarParticulas() {
  const N = 320;
  const pos = new Float32Array(N * 3);
  const cor = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(cor, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.24,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pontos = new THREE.Points(geo, mat);
  pontos.frustumCulled = false;
  const vel = new Float32Array(N * 3);
  const vida = new Float32Array(N);
  const base = new Float32Array(N * 3);
  const paleta = [new THREE.Color(0x4ade80), new THREE.Color(0xfacc15), new THREE.Color(0x38bdf8), new THREE.Color(0xffffff)];

  return {
    pontos,
    explodir(origem) {
      for (let i = 0; i < N; i++) {
        pos[i * 3] = origem.x + (Math.random() - 0.5) * 8;
        pos[i * 3 + 1] = origem.y + Math.random() * 1.5;
        pos[i * 3 + 2] = origem.z + (Math.random() - 0.5) * 2;
        vel[i * 3] = (Math.random() - 0.5) * 5;
        vel[i * 3 + 1] = 4 + Math.random() * 6;
        vel[i * 3 + 2] = (Math.random() - 0.5) * 5;
        vida[i] = 1.4 + Math.random() * 1.2;
        const c = paleta[i % paleta.length];
        base[i * 3] = c.r * 2.2;
        base[i * 3 + 1] = c.g * 2.2;
        base[i * 3 + 2] = c.b * 2.2;
      }
    },
    tick(dt) {
      for (let i = 0; i < N; i++) {
        if (vida[i] <= 0) {
          cor[i * 3] = cor[i * 3 + 1] = cor[i * 3 + 2] = 0;
          continue;
        }
        vida[i] -= dt;
        vel[i * 3 + 1] -= 7.5 * dt;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const f = Math.max(0, Math.min(1, vida[i]));
        cor[i * 3] = base[i * 3] * f;
        cor[i * 3 + 1] = base[i * 3 + 1] * f;
        cor[i * 3 + 2] = base[i * 3 + 2] * f;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Utilidades
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

function webglDisponivel() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2"));
  } catch {
    return false;
  }
}

function rotulosDasArestas(transicoes) {
  const mapa = {};
  for (const [origem, linha] of Object.entries(transicoes)) {
    for (const [categoria, destino] of Object.entries(linha)) {
      if (categoria === "fora") continue;
      const chave = `${origem}-${destino}`;
      (mapa[chave] ||= []).push(SIMBOLOS[categoria]);
    }
  }
  return mapa;
}

// ─────────────────────────────────────────────────────────────────────────────
// API pública
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Cria a maquete dentro de `container`.
 * @param {HTMLElement} container
 * @param {{ estacoes: object, transicoes: object, onStationClick?: (estado: string) => void }} opcoes
 */
export function createMetro3D(container, { estacoes, transicoes, onStationClick }) {
  if (!webglDisponivel()) {
    throw new Error("WebGL 2 indisponível neste navegador.");
  }

  const som = createSound();
  const largura = () => Math.max(1, container.clientWidth);
  const altura = () => Math.max(1, container.clientHeight);

  // Renderizador e pós-processamento
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  // Orçamento de pixels: em tela cheia num projetor 1080p com GPU integrada,
  // renderizar acima de ~2,2 MP derruba a taxa de quadros sem ganho visível.
  const MAX_PIXELS = 2.2e6;
  const pixelRatioPara = (w, h) =>
    Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
  const pixelRatio = pixelRatioPara(largura(), altura());
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(largura(), altura());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.className = "metro3d-canvas";
  container.appendChild(renderer.domElement);

  const rotulosRenderer = new CSS2DRenderer();
  rotulosRenderer.setSize(largura(), altura());
  rotulosRenderer.domElement.className = "metro3d-labels";
  container.appendChild(rotulosRenderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);
  scene.fog = new THREE.FogExp2(0x0b1428, 0.0068);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.4;

  const camera = new THREE.PerspectiveCamera(42, largura() / altura(), 0.1, 1200);
  camera.position.set(-20, 70, 120);

  const alvoRender = new THREE.WebGLRenderTarget(largura() * pixelRatio, altura() * pixelRatio, {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  const composer = new EffectComposer(renderer, alvoRender);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(largura(), altura());
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(largura(), altura()), 0.6, 0.5, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 4;
  controls.maxDistance = 190;
  controls.target.set(-44, 1.5, 0);

  // Luzes
  scene.add(new THREE.HemisphereLight(0x7b97d9, 0x0a0d18, 0.7));
  const lua = new THREE.DirectionalLight(0xc4d2ff, 1.6);
  lua.castShadow = true;
  lua.shadow.mapSize.set(2048, 2048);
  lua.shadow.camera.left = -24;
  lua.shadow.camera.right = 24;
  lua.shadow.camera.top = 24;
  lua.shadow.camera.bottom = -24;
  lua.shadow.camera.near = 1;
  lua.shadow.camera.far = 120;
  lua.shadow.bias = -0.0004;
  lua.shadow.normalBias = 0.03;
  scene.add(lua, lua.target);

  // Cenário
  scene.add(construirCeu());
  const chao = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 700),
    new THREE.MeshStandardMaterial({ color: 0x0a101d, roughness: 0.92, metalness: 0.05 })
  );
  chao.rotation.x = -Math.PI / 2;
  chao.position.y = -0.07;
  chao.receiveShadow = true;
  scene.add(chao);
  const grade = new THREE.GridHelper(320, 160, 0x1d3a63, 0x11203a);
  grade.position.y = -0.06;
  grade.material.transparent = true;
  grade.material.opacity = 0.4;
  scene.add(grade);
  scene.add(construirCidade());

  const mats = criarMateriais();
  const { arestas, pecas } = definirLinha();
  scene.add(construirVia(pecas, mats));
  scene.add(setaInicio(mats));

  const estacoes3d = {};
  for (const s of ESTADOS_LINHA) {
    const meta = estacoes[s];
    estacoes3d[s] = TIPO[s] === "tunel" ? construirTunel(s, meta, mats) : construirPlataforma(s, meta, mats);
    scene.add(estacoes3d[s].group);
  }
  estacoes3d.q_erro = construirPatio(estacoes.q_erro, mats);
  scene.add(estacoes3d.q_erro.group);

  const aneis = { q2: construirAnelLaco(STATION_X.q2, mats), q4: construirAnelLaco(STATION_X.q4, mats) };
  Object.values(aneis).forEach((a) => scene.add(a.group));

  // Rastros luminosos de cada aresta (aparecem quando a transição é usada)
  const rastros = {};
  for (const [chave, path] of Object.entries(arestas)) {
    const segmentos = Math.ceil(path.total * 2.2);
    const radiais = 8;
    const geo = new THREE.TubeGeometry(new PathCurve(path), segmentos, 0.08, radiais, false);
    geo.translate(0, 0.27, 0);
    const erro = chave.endsWith("q_erro");
    const cor = erro ? new THREE.Color(2.6, 0.35, 0.3) : new THREE.Color(2.6, 2.0, 0.25);
    const mat = new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.95, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.userData = { porSegmento: radiais * 6, segmentos };
    scene.add(mesh);
    rastros[chave] = mesh;
  }

  const letreiro = criarLetreiro();
  const trem = construirTrem(mats, letreiro);
  scene.add(trem.group);

  const particulas = criarParticulas();
  scene.add(particulas.pontos);

  // Rótulos HTML (estados e símbolos das arestas).
  // O CSS2DRenderer posiciona cada rótulo pelo `transform` inline do elemento;
  // por isso o estilo (escala, transições) fica num elemento interno.
  function rotulo3d(el, pos) {
    const wrap = document.createElement("div");
    wrap.className = "lbl-wrap";
    wrap.appendChild(el);
    const obj = new CSS2DObject(wrap);
    obj.position.copy(pos);
    scene.add(obj);
    return obj;
  }
  const rotulosEstado = {};
  const POS_ESTADO = {
    q0: V(STATION_X.q0, 5.3, LADO_PLATAFORMA * 2.6),
    q1: V(STATION_X.q1, 5.7, 0),
    q2: V(STATION_X.q2, 5.3, LADO_PLATAFORMA * 2.6),
    q3: V(STATION_X.q3, 5.7, 0),
    q4: V(STATION_X.q4, 5.3, LADO_PLATAFORMA * 2.6),
    q_erro: V(0, 6.4, YARD_THROAT.z + 1.2),
  };
  for (const [s, pos] of Object.entries(POS_ESTADO)) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `lbl-estado tipo-${TIPO[s]}`;
    el.innerHTML = `<b>${s}</b><span>${estacoes[s].nome}</span>`;
    el.title = `${s} — ${estacoes[s].papel}: ${estacoes[s].descricao}`;
    el.addEventListener("click", () => onStationClick && onStationClick(s));
    rotulo3d(el, pos);
    rotulosEstado[s] = el;
  }
  const rotulosAresta = {};
  const textos = rotulosDasArestas(transicoes);
  for (const [chave, simbolos] of Object.entries(textos)) {
    const pos = POS_ROTULO[chave];
    if (!pos) continue;
    const el = document.createElement("div");
    el.className = `lbl-aresta${chave.endsWith("q_erro") ? " erro" : ""}`;
    el.textContent = chave === "q_erro-q_erro" ? "∀ símbolo" : simbolos.join("  ");
    rotulo3d(el, pos);
    rotulosAresta[chave] = el;
  }
  const inicioEl = document.createElement("div");
  inicioEl.className = "lbl-aresta inicio";
  inicioEl.textContent = "início";
  rotulo3d(inicioEl, V(-56.5, 0.4, -4.2));

  // ── Estado da animação ────────────────────────────────────────────────────
  let caminho = caminhoRepouso("q0");
  let distancia = caminho.total;
  let anim = null;
  let estadoAtual = "q0";
  let rastroAtivo = null;
  let portasP = 0;
  let portasAlvo = 0;
  let alarme = 0; // 0..1: intensidade dos efeitos de rejeição
  let comemoracao = 0;
  let ativo = true;

  const _pF = V();
  const _pR = V();
  const _tF = V();
  const _tR = V();
  const _x = V();
  const _y = V();
  const _z = V();
  const _m = new THREE.Matrix4();

  function yawRelativo(t, x) {
    return Math.atan2(x.z * t.x - x.x * t.z, x.x * t.x + x.z * t.z);
  }

  function posicionarTrem(path, cabeca) {
    for (let i = 0; i < N_CARS; i++) {
      const centro = cabeca - CAR_LEN / 2 - i * (CAR_LEN + CAR_GAP);
      samplePath(path, centro + BOGIE_OFFSET, _pF, _tF);
      samplePath(path, centro - BOGIE_OFFSET, _pR, _tR);
      _x.subVectors(_pF, _pR).normalize();
      _z.crossVectors(_x, UP).normalize();
      _y.crossVectors(_z, _x).normalize();
      _m.makeBasis(_x, _y, _z);
      const carro = trem.carros[i];
      carro.group.quaternion.setFromRotationMatrix(_m);
      carro.group.position.addVectors(_pF, _pR).multiplyScalar(0.5);
      carro.bogies[0].rotation.y = yawRelativo(_tF, _x);
      carro.bogies[1].rotation.y = yawRelativo(_tR, _x);
    }
  }

  function girarRodas(delta) {
    const ang = -delta / WHEEL_R;
    for (const carro of trem.carros) for (const roda of carro.rodas) roda.rotation.z += ang;
  }

  function centroTrem(out) {
    out.set(0, 0, 0);
    for (const c of trem.carros) out.add(c.group.position);
    out.multiplyScalar(1 / N_CARS);
    out.y += 1.5;
    return out;
  }

  function mostrarRastro(chave, progresso) {
    if (rastroAtivo && rastroAtivo !== rastros[chave]) rastroAtivo.visible = false;
    rastroAtivo = chave ? rastros[chave] || null : null;
    if (!rastroAtivo) return;
    rastroAtivo.visible = true;
    const { porSegmento, segmentos } = rastroAtivo.userData;
    rastroAtivo.geometry.setDrawRange(0, Math.ceil(clamp(progresso, 0, 1) * segmentos) * porSegmento);
  }

  function destacarRotulos(estado, chave, erro) {
    for (const [s, el] of Object.entries(rotulosEstado)) {
      el.classList.toggle("ativo", s === estado);
      el.classList.remove("aceito", "rejeitado");
    }
    for (const [k, el] of Object.entries(rotulosAresta)) {
      el.classList.toggle("ativa", k === chave);
      el.classList.toggle("ativa-erro", k === chave && erro);
    }
  }

  function textoLetreiro(info) {
    if (info.atEnd && (info.step > 0 || info.vazia)) {
      return info.aceita
        ? { texto: `✔ ACEITA · ${info.state}`, cor: "#4ade80" }
        : { texto: `✘ REJEITADA · ${info.state}`, cor: "#f87171" };
    }
    return { texto: `${info.state} · ${NOME_CURTO[info.state]}`, cor: "#ffb020" };
  }

  function aplicarFim(info) {
    if (!(info.atEnd && (info.step > 0 || info.vazia))) return;
    const { texto, cor } = textoLetreiro(info);
    letreiro.set(texto, cor);
    const el = rotulosEstado[info.state];
    if (info.aceita) {
      portasAlvo = 1;
      comemoracao = 1;
      el && el.classList.add("aceito");
      const x = STATION_X[info.state] ?? 0;
      particulas.explodir(V(x, 2.6, 1.6));
      som.accept();
    } else {
      alarme = 1;
      el && el.classList.add("rejeitado");
      som.reject();
    }
  }

  function limparFim() {
    portasAlvo = 0;
    alarme = 0;
    comemoracao = 0;
  }

  // `aplicarEfeitos` = false quando a animação é interrompida por outro passo
  // (ex.: clicar em "Anterior" no meio do trajeto), para não comemorar/alarmar à toa.
  function concluirAnimacao(aplicarEfeitos = true) {
    if (!anim) return;
    const a = anim;
    anim = null;
    if (a.tipo === "aresta") {
      girarRodas(a.path.total - distancia);
      distancia = a.path.total;
      caminho = caminhoRepouso(a.destino);
      distancia = caminho.total;
      posicionarTrem(caminho, distancia);
      mostrarRastro(a.chave, 1);
    } else {
      posicionarTrem(caminho, distancia);
      if (a.anel) a.anel.group.rotation.z = 0;
    }
    if (!aplicarEfeitos) return;
    const { texto, cor } = textoLetreiro(a.info);
    letreiro.set(texto, cor);
    aplicarFim(a.info);
  }

  /**
   * Atualiza a maquete para o passo atual da simulação.
   * @returns {number} duração da animação iniciada (ms), 0 quando não anima
   */
  function update(info) {
    concluirAnimacao(false);
    limparFim();
    const passo = info.passo;
    const chave = passo ? `${passo.estado_origem}-${passo.estado_destino}` : null;
    estadoAtual = info.state;
    destacarRotulos(info.state, chave, Boolean(passo && passo.destino_erro));
    for (const [s, est] of Object.entries(estacoes3d)) {
      const ativa = s === info.state;
      est.luz.intensity = est.baseLuz * (ativa ? 2.2 : 1);
      est.acento.emissiveIntensity = est.baseAcento * (ativa ? 2 : 1);
    }

    if (info.animate && passo) {
      som.unlock();
      const base = info.durationMs;
      const simbolo = passo.simbolo === " " ? "␣" : passo.simbolo;
      letreiro.set(`'${simbolo}' → ${passo.estado_destino} ${NOME_CURTO[passo.estado_destino]}`);
      if (passo.estado_origem === passo.estado_destino) {
        const dur = base * 0.7;
        mostrarRastro(null);
        anim = {
          tipo: passo.estado_destino === "q_erro" ? "retido" : "laco",
          t0: performance.now(),
          dur,
          info,
          anel: aneis[passo.estado_destino],
          destino: passo.estado_destino,
        };
        caminho = caminhoRepouso(passo.estado_destino);
        distancia = caminho.total;
        passo.estado_destino === "q_erro" ? som.clack() : som.blip();
        return dur;
      }
      const path = arestas[chave];
      if (path) {
        const dur = base * clamp(Math.sqrt(path.total / 22), 1, 1.7);
        caminho = path;
        distancia = 0;
        posicionarTrem(path, 0);
        mostrarRastro(chave, 0);
        anim = { tipo: "aresta", t0: performance.now(), dur, path, chave, info, destino: passo.estado_destino };
        som.motor(dur);
        som.clack();
        return dur;
      }
    }

    // Sem animação: trem parado no estado atual
    caminho = caminhoRepouso(info.state);
    distancia = caminho.total;
    posicionarTrem(caminho, distancia);
    mostrarRastro(chave && arestas[chave] ? chave : null, 1);
    const { texto, cor } = textoLetreiro(info);
    letreiro.set(texto, cor);
    aplicarFim(info);
    return 0;
  }

  // ── Câmera ────────────────────────────────────────────────────────────────
  const OFFSET_SEGUIR = V(-9.5, 6.8, 16.5);
  // Visão geral: a distância é calculada pelo aspecto do palco para a linha
  // inteira (x ≈ −60…66) e o pátio (z até ≈ 27) caberem no quadro.
  const POSE_GERAL = { pos: V(), alvo: V(3, 0, 5) };
  const DIR_GERAL = V(0, 0.62, 0.785).normalize();
  function atualizarPoseGeral() {
    const tanV = Math.tan(THREE.MathUtils.degToRad(42 / 2));
    const tanH = tanV * camera.aspect;
    const dist = Math.max(68 / tanH, 18 / tanV);
    POSE_GERAL.pos.copy(POSE_GERAL.alvo).addScaledVector(DIR_GERAL, dist);
  }
  let modoCamera = "seguir";
  let transicao = null;
  const _centro = V();
  const _olhoCab = V();
  const _alvoCab = V();
  const _alvoCabSuave = V();
  const _tmp = V();
  const _tmpT = V();

  function poseCabine(olho, alvo) {
    const lider = trem.carros[0].group;
    olho.set(CAR_LEN / 2 - 0.35, 2.15, 0);
    lider.localToWorld(olho);
    samplePath(caminho, distancia + 12, alvo, _tmpT);
    alvo.y += 1.2;
  }

  function setCameraMode(modo, duracao = 1400) {
    modoCamera = modo;
    // Na cabine os rótulos distantes se amontoariam no ponto de fuga
    rotulosRenderer.domElement.classList.toggle("modo-cabine", modo === "cabine");
    controls.enabled = modo !== "cabine";
    camera.fov = modo === "cabine" ? 64 : 42;
    camera.updateProjectionMatrix();
    transicao = {
      t0: performance.now(),
      dur: duracao,
      dePos: camera.position.clone(),
      deAlvo: controls.target.clone(),
    };
    if (modo === "cabine") {
      poseCabine(_olhoCab, _alvoCab);
      _alvoCabSuave.copy(_alvoCab);
    }
  }

  function atualizarCamera(dt, agora) {
    centroTrem(_centro);
    const p = transicao ? easeInOut(clamp((agora - transicao.t0) / Math.max(1, transicao.dur), 0, 1)) : 1;

    if (modoCamera === "cabine") {
      poseCabine(_olhoCab, _alvoCab);
      _alvoCabSuave.lerp(_alvoCab, 1 - Math.exp(-dt * 6));
      if (transicao) {
        camera.position.lerpVectors(transicao.dePos, _olhoCab, p);
        _tmp.lerpVectors(transicao.deAlvo, _alvoCabSuave, p);
        camera.lookAt(_tmp);
        controls.target.copy(_tmp);
        if (p >= 1) transicao = null;
      } else {
        camera.position.copy(_olhoCab);
        camera.lookAt(_alvoCabSuave);
        controls.target.copy(_alvoCabSuave);
      }
      return;
    }

    if (transicao) {
      if (modoCamera === "geral") atualizarPoseGeral();
      const paraAlvo = modoCamera === "geral" ? POSE_GERAL.alvo : _centro;
      const paraPos = modoCamera === "geral" ? POSE_GERAL.pos : _tmp.copy(_centro).add(OFFSET_SEGUIR);
      camera.position.lerpVectors(transicao.dePos, paraPos, p);
      controls.target.lerpVectors(transicao.deAlvo, paraAlvo, p);
      if (p >= 1) transicao = null;
    } else if (modoCamera === "seguir") {
      // Acompanha o trem preservando a órbita escolhida pelo usuário
      _tmp.subVectors(_centro, controls.target).multiplyScalar(1 - Math.exp(-dt * 3.2));
      controls.target.add(_tmp);
      camera.position.add(_tmp);
    }
    controls.update();
  }

  // ── Laço de renderização ─────────────────────────────────────────────────
  let ultimo = performance.now();

  function tick(dt, agora) {
    if (anim) {
      const p = clamp((agora - anim.t0) / anim.dur, 0, 1);
      if (anim.tipo === "aresta") {
        const d = easeInOut(p) * anim.path.total;
        girarRodas(d - distancia);
        distancia = d;
        posicionarTrem(anim.path, d);
        mostrarRastro(anim.chave, d / anim.path.total);
      } else if (anim.tipo === "laco") {
        const avanco = Math.sin(p * Math.PI) * 0.45;
        posicionarTrem(caminho, distancia + avanco);
        if (anim.anel) {
          anim.anel.group.rotation.z = -easeOutCubic(p) * Math.PI * 2;
          anim.anel.mat.emissiveIntensity = 1.4 + Math.sin(p * Math.PI) * 4;
        }
      } else if (anim.tipo === "retido") {
        posicionarTrem(caminho, distancia);
        const tremor = (1 - p) * 0.06;
        for (const c of trem.carros) {
          c.group.position.x += (Math.random() - 0.5) * tremor;
          c.group.position.y += (Math.random() - 0.5) * tremor;
        }
        alarme = Math.max(alarme, 1 - p);
      }
      if (p >= 1) concluirAnimacao();
    }

    // Portas
    const vel = dt / 0.75;
    portasP = portasAlvo > portasP ? Math.min(portasAlvo, portasP + vel) : Math.max(portasAlvo, portasP - vel);
    const abertura = easeInOut(portasP);
    for (const carro of trem.carros) {
      for (const porta of carro.portas) {
        for (const folha of porta.folhas) {
          folha.position.x = folha.userData.k * (0.235 + 0.43 * clamp((abertura - 0.15) / 0.85, 0, 1));
          folha.position.z = porta.lado * 0.05 * clamp(abertura * 5, 0, 1);
        }
      }
    }
    mats.indicador.emissive.setHex(portasP > 0.02 ? 0x22c55e : alarme > 0.05 ? 0xef4444 : 0x9fb3c8);
    mats.indicador.emissiveIntensity = portasP > 0.02 || alarme > 0.05 ? 2.4 : 0.8;

    // Anéis dos laços giram devagar quando a estação está ativa
    for (const [s, anel] of Object.entries(aneis)) {
      if (anim && anim.anel === anel) continue;
      anel.group.rotation.z *= 0.9;
      const alvo = s === estadoAtual ? 2.4 + Math.sin(agora / 380) * 0.8 : 1.2;
      anel.mat.emissiveIntensity += (alvo - anel.mat.emissiveIntensity) * 0.1;
    }

    // Giroflex do pátio
    const patio = estacoes3d.q_erro;
    const velGiro = estadoAtual === "q_erro" ? 9 : 2.2;
    for (const gf of patio.giroflex) {
      gf.refletor.rotation.y += dt * velGiro;
      gf.lente.material.emissiveIntensity = 1.6 + (Math.sin(agora / (estadoAtual === "q_erro" ? 90 : 260)) + 1) * 1.6;
    }
    patio.luz.intensity =
      patio.baseLuz * (estadoAtual === "q_erro" ? 2.2 + Math.sin(agora / 110) * 1.2 : 1);

    // Efeitos de aceite/rejeição na estação atual
    const est = estacoes3d[estadoAtual];
    if (est && alarme > 0.01 && estadoAtual !== "q_erro") {
      const pisca = (Math.sin(agora / 120) + 1) / 2;
      est.acento.emissive.setHex(0xef4444);
      est.acento.emissiveIntensity = est.baseAcento * (1 + pisca * 2.5);
      est.luz.color.setHex(0xef4444);
    } else if (est) {
      est.acento.emissive.setHex(est.cor);
      est.luz.color.setHex(est.cor);
      if (comemoracao > 0.01) est.acento.emissiveIntensity = est.baseAcento * (3 + Math.sin(agora / 160) * 1.2);
    }
    for (const [s, outra] of Object.entries(estacoes3d)) {
      if (s === estadoAtual) continue;
      outra.acento.emissive.setHex(outra.cor);
      outra.luz.color.setHex(outra.cor);
    }

    if (rastroAtivo) rastroAtivo.material.opacity = 0.7 + Math.sin(agora / 200) * 0.25;
    particulas.tick(dt);

    // Sombra acompanha o trem (mapa de sombra nítido onde importa)
    centroTrem(_centro);
    lua.position.set(_centro.x + 18, 42, _centro.z + 22);
    lua.target.position.copy(_centro);

    atualizarCamera(dt, agora);
  }

  function loop(agora) {
    requestAnimationFrame(loop);
    if (!ativo || document.hidden) {
      ultimo = agora;
      return;
    }
    // Limite alto o bastante para a câmera alcançar o trem mesmo com poucos quadros
    const dt = Math.min(0.25, (agora - ultimo) / 1000);
    ultimo = agora;
    tick(dt, agora);
    composer.render(dt);
    rotulosRenderer.render(scene, camera);
  }

  function resize() {
    const w = largura();
    const h = altura();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const pr = pixelRatioPara(w, h);
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
    renderer.setSize(w, h);
    composer.setSize(w, h);
    rotulosRenderer.setSize(w, h);
  }

  new ResizeObserver(resize).observe(container);
  renderer.domElement.addEventListener("pointerdown", () => som.unlock());

  posicionarTrem(caminho, distancia);
  letreiro.set("q0 · PARTIDA");
  setCameraMode("seguir", 2600); // voo de abertura até o trem
  requestAnimationFrame(loop);

  return {
    update,
    setCameraMode,
    getCameraMode: () => modoCamera,
    setActive(valor) {
      ativo = Boolean(valor);
      if (ativo) resize();
    },
    unlockAudio: () => som.unlock(),
    setMuted: (v) => som.setMuted(v),
    get muted() {
      return som.muted;
    },
  };
}
