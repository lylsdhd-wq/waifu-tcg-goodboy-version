// 轻量 Web Audio 合成音效（零音频文件、零网络请求；默认开启，可在设置里随时静音）
window.CF = window.CF || {};
CF.sfx = (() => {
  let ctx = null;
  const on = () => {
    try { return JSON.parse(localStorage.getItem("cf.sfx")) !== false; } catch (e) { return true; }
  };
  const ac = () => {
    if (!on()) return null;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!ctx) ctx = new C();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  };
  const noiseBuf = (c, sec) => {
    const n = Math.max(1, Math.floor(c.sampleRate * sec));
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  };
  function tear() {
    try {
      const c = ac();
      if (!c) return;
      const t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noiseBuf(c, 0.3);
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.setValueAtTime(1.8, t);
      bp.frequency.setValueAtTime(1100, t);
      bp.frequency.exponentialRampToValueAtTime(4600, t + 0.24);
      const hp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(700, t);
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.03);
      g.gain.setValueAtTime(0.18, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.connect(bp).connect(hp).connect(g).connect(c.destination);
      src.start(t);
      src.stop(t + 0.3);
    } catch (e) {}
  }
  function reveal(rarity) {
    try {
      const c = ac();
      if (!c) return;
      const t = c.currentTime;
      const tier = CF.view?.tierOf ? CF.view.tierOf(rarity) : 3;
      const notes = tier >= 6
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : tier >= 4
          ? [523.25, 659.25, 987.77]
          : [523.25, 783.99];
      notes.forEach((hz, i) => {
        const st = t + i * 0.055;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = i === notes.length - 1 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(hz, st);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.085, st + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, st + (tier >= 6 ? 0.65 : 0.42));
        osc.connect(g).connect(c.destination);
        osc.start(st);
        osc.stop(st + 0.7);
      });
    } catch (e) {}
  }
  function flip() {
    try {
      const c = ac();
      if (!c) return;
      const t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noiseBuf(c, 0.06);
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(2200, t);
      bp.frequency.exponentialRampToValueAtTime(900, t + 0.05);
      bp.Q.setValueAtTime(1.4, t);
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      src.connect(bp).connect(g).connect(c.destination);
      src.start(t);
      src.stop(t + 0.06);
    } catch (e) {}
  }
  function page() {
    try {
      const c = ac();
      if (!c) return;
      const t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noiseBuf(c, 0.09);
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1500, t);
      bp.frequency.exponentialRampToValueAtTime(680, t + 0.08);
      bp.Q.setValueAtTime(1.1, t);
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      src.connect(bp).connect(g).connect(c.destination);
      src.start(t);
      src.stop(t + 0.09);
    } catch (e) {}
  }
  return { on, tear, reveal, flip, page };
})();
