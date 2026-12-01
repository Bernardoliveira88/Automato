/**
 * Efeitos sonoros da maquete, sintetizados com Web Audio (nenhum arquivo de áudio).
 * O navegador só libera áudio depois de um gesto do usuário: `unlock()` é chamado
 * pelos botões de reprodução.
 */

const CHAVE_MUDO = "afd-metro-som";

export function createSound() {
  let ctx = null;
  let master = null;
  let muted = localStorage.getItem(CHAVE_MUDO) === "mudo";

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function ready() {
    if (muted) return null;
    const c = ensure();
    return c && c.state === "running" ? c : null;
  }

  function tone(c, freq, start, dur, { type = "sine", gain = 0.18, attack = 0.012, glideTo = null } = {}) {
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + dur);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(amp).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  function noise(c, start, dur, { gain = 0.08, freq = 900, q = 0.8, type = "bandpass" } = {}) {
    const frames = Math.max(1, Math.floor(c.sampleRate * dur));
    const buffer = c.createBuffer(1, frames, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const amp = c.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter).connect(amp).connect(master);
    src.start(start);
    return { src, amp };
  }

  return {
    unlock() {
      ensure();
    },

    get muted() {
      return muted;
    },

    setMuted(value) {
      muted = Boolean(value);
      localStorage.setItem(CHAVE_MUDO, muted ? "mudo" : "som");
    },

    /** Batida das rodas na junta do trilho ("tec-tec"). */
    clack() {
      const c = ready();
      if (!c) return;
      const t = c.currentTime;
      noise(c, t, 0.05, { gain: 0.12, freq: 1800, q: 1.4 });
      noise(c, t + 0.11, 0.05, { gain: 0.1, freq: 1500, q: 1.4 });
    },

    /** Zumbido do motor de tração: sobe na aceleração e desce na frenagem. */
    motor(durationMs) {
      const c = ready();
      if (!c) return;
      const t = c.currentTime;
      const d = Math.max(0.3, durationMs / 1000);
      const osc = c.createOscillator();
      const filter = c.createBiquadFilter();
      const amp = c.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(70, t);
      osc.frequency.exponentialRampToValueAtTime(210, t + d * 0.5);
      osc.frequency.exponentialRampToValueAtTime(75, t + d);
      filter.type = "lowpass";
      filter.frequency.value = 520;
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(0.05, t + d * 0.2);
      amp.gain.setValueAtTime(0.05, t + d * 0.75);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
      osc.connect(filter).connect(amp).connect(master);
      osc.start(t);
      osc.stop(t + d + 0.05);
      noise(c, t, d, { gain: 0.035, freq: 260, q: 0.5, type: "lowpass" });
    },

    /** Leitura em loop (δ(q, dígito) = q). */
    blip() {
      const c = ready();
      if (!c) return;
      const t = c.currentTime;
      tone(c, 880, t, 0.12, { type: "triangle", gain: 0.1 });
      tone(c, 1320, t + 0.08, 0.14, { type: "triangle", gain: 0.08 });
    },

    /** Sinal de portas + acorde de vitória: cadeia ACEITA. */
    accept() {
      const c = ready();
      if (!c) return;
      const t = c.currentTime;
      tone(c, 659.25, t, 0.45, { gain: 0.2 });
      tone(c, 523.25, t + 0.32, 0.6, { gain: 0.2 });
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(c, f, t + 0.85 + i * 0.09, 0.7, { type: "triangle", gain: 0.11 });
      });
    },

    /** Alarme grave: cadeia REJEITADA. */
    reject() {
      const c = ready();
      if (!c) return;
      const t = c.currentTime;
      tone(c, 220, t, 0.28, { type: "square", gain: 0.07, glideTo: 180 });
      tone(c, 220, t + 0.36, 0.42, { type: "square", gain: 0.07, glideTo: 140 });
    },
  };
}
