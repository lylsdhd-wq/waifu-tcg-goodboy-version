// 音效：Web Audio 现场合成（零音频文件、零网络请求；默认开启，可在设置里随时静音）
//   总线：每个声音 → master → 压缩器（叠在一起也不爆音）→ 喇叭；亮的声音另外送一份进空间混响（脉冲响应开机时现算一次）。
//   开包按时间线走：按住卡包 crinkle（铝箔沙沙）→ 撕开 tear（纤维撕裂 + 封口「啵」+ 按稀有度溅出的火花叮）
//   → SSR 起蓄力 charge（越来越高、越来越抖的上升音）→ 抽卡 pull（卡从包里滑出的摩擦声）→ 翻面 reveal（按稀有度九档递进）。
//   reveal：N 一声铃 → R 两音 → SR 三和弦琶音 → SSR 加低频冲击和混响尾巴 → UR 加和声铺底 → LR 加上行闪光滑音
//   → SP 白闪那下加爆裂冲击和镲 → SSP 棱镜：利底亚音阶、高八度叠加 → SEC 再加一记深沉的锣、最后一颗高音铃拖长。
//   iPhone：第一次点屏幕时解锁 AudioContext（顺手播一帧无声）；audioSession 设成 ambient，跟着静音键走、不打断正在听的音乐；
//   切到后台就暂停，回来再恢复（来电打断后 state 会是 interrupted，下次点屏幕或出声时一并恢复）。
window.CF = window.CF || {};
CF.sfx = (() => {
  let ctx = null, bus = null, NB = null, RIP = null;
  const on = () => {
    try { return JSON.parse(localStorage.getItem("cf.sfx")) !== false; } catch (e) { return true; }
  };
  try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch (e) {}

  // ── 底层 ──
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hz = (semi) => 261.6256 * Math.pow(2, semi / 12); // 以 C4 为 0 的半音数
  const impulse = (c, sec, decay) => {
    const n = Math.floor(c.sampleRate * sec);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return b;
  };
  // 撕裂纹理：白噪声按 2–7ms 一段随机起伏，听起来是一根根纤维断开，而不是平平的「嘶」
  const ripBuf = (c) => {
    const n = Math.floor(c.sampleRate * 0.36);
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    let amp = 1, left = 0;
    for (let i = 0; i < n; i++) {
      if (left-- <= 0) (left = Math.floor(c.sampleRate * rnd(0.002, 0.007))), (amp = Math.random() < 0.18 ? rnd(0.9, 1.4) : rnd(0.12, 0.65));
      d[i] = (Math.random() * 2 - 1) * amp;
    }
    return b;
  };
  const make = () => {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { ctx = new C({ latencyHint: "interactive" }); } catch (e) { ctx = new C(); }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 6;
    comp.attack.value = 0.002;
    comp.release.value = 0.22;
    const master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(comp).connect(ctx.destination);
    const verb = ctx.createConvolver();
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    verb.connect(wet).connect(master);
    bus = { master, verb };
    // 混响脉冲、白噪声、撕裂纹理这几块缓冲要现算几十万个样本：不挤在第一下点屏幕里算，点完空下来再算（真要出声时还没算好就当场补）
    setTimeout(prep, 30);
    return ctx;
  };
  const prep = () => {
    if (!ctx || NB) return;
    bus.verb.buffer = impulse(ctx, 2.4, 2.8);
    const n = ctx.sampleRate * 2;
    const nb = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    RIP = ripBuf(ctx);
    NB = nb;
    setTimeout(pump, 200);
  };
  const ac = () => {
    if (!on()) return null;
    if (!ctx && !make()) return null;
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  };
  // 第一次触碰就解锁（iOS 只认手势里的 resume）；之后被来电/后台打断，下一次触碰再恢复
  const unlock = () => {
    if (ctx && ctx.state === "running") return;
    const c = ac();
    if (!c) return;
    try {
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, 22050);
      s.connect(c.destination);
      s.start(0);
    } catch (e) {}
  };
  ["touchend", "pointerup", "click", "keydown"].forEach((ev) => addEventListener(ev, unlock, { capture: true, passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (on()) ctx.resume().catch(() => {}), pump();
  });

  // 声音 → (声像) → master，另送 send 份量进混响；回传入口节点
  const out = (node, pan = 0, send = 0) => {
    prep();
    let n = node;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      n.connect(p);
      n = p;
    }
    n.connect(voice ? voice.g : bus.master);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      n.connect(s).connect(bus.verb);
      if (voice) voice.sends.push(s);
    }
    return node;
  };
  const env = (t, peak, att, dur) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(att + 0.01, dur));
    return g;
  };
  const filt = (type, f, q = 0.707) => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  };
  const noise = (t, dur, rip) => {
    prep();
    const s = ctx.createBufferSource();
    s.buffer = rip ? RIP : NB;
    if (!rip) (s.loop = true), s.start(t, Math.random() * 1.5);
    else s.start(t);
    s.stop(t + dur + 0.05);
    return s;
  };
  const osc = (t, type, f, dur) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  };
  // 每次出声是一个「声部」：自己一个音量节点接 master，放完（或被挤掉）就整串断开，节点才回收得掉。
  //   疯狂连点时（爽一爽一路点、整排翻开）声音会叠成几十个声部把 iPhone 的音频线程压垮（爆音、整个没声）：
  //   同一种声音太密就跳过，同种最多几个同时响、全部最多 MAX 个，超了把最早的那个快速淡掉让位；
  //   音频还没跑起来（刚解锁、来电刚结束）时不排队，免得恢复那一刻全部一起炸出来。
  let voice = null;
  const live = [];
  const MAX = 7;
  const KIND = { // 最短间隔（秒）、同种最多几个、整段多长（秒，放完就断开）
    crinkle: [0.05, 2, 0.5], tear: [0.15, 1, 1.6], charge: [0.15, 1, 1.8], pull: [0.15, 1, 1.5],
    reveal: [0.25, 2, 7.5], flip: [0.045, 3, 0.6], page: [0.05, 3, 0.7],
    scrub: [0.04, 3, 0.25], swipe: [0.06, 2, 0.5], land: [0.03, 4, 0.9],
  };
  const lastAt = {};
  const drop = (v, fade) => {
    if (v.gone) return;
    v.gone = true;
    clearTimeout(v.timer);
    const i = live.indexOf(v);
    if (i >= 0) live.splice(i, 1);
    const cut = () => {
      try { v.g.disconnect(); } catch (e) {}
      v.sends.forEach((s) => { try { s.disconnect(); } catch (e) {} });
    };
    if (!fade) {
      const rest = v.end ? v.end - performance.now() / 1000 : 0; // 预合成的那块里混响尾巴还在响：从声部名单里拿掉，放完再断开
      return rest > 0 ? setTimeout(cut, rest * 1000 + 100) : cut();
    }
    try { v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.025); } catch (e) {}
    setTimeout(cut, 160);
  };
  // key：这个声音的「配方」名（同 key 的参数完全一样）。有 key 的重声音第一次现场合成，空下来时在 OfflineAudioContext 里
  //   用同一段代码预先合成成一块音频（混响尾巴一起烤进去），之后再放就只要一个 BufferSource（节点从几百个降到 2 个）。
  //   nv：烤几份不同的随机版本轮流放（翻卡这种连着响的，每次略有不同才不像机关枪）
  let grab = null; // warm() 收集配方用：此时不出声
  const play = (fn, kind, key, nv = 1) => {
    if (grab) return void (key && grab.push([fn, kind, key, nv]));
    try {
      const c = ac();
      if (!c) return;
      const [gap, per, len] = KIND[kind] || [0.05, 2, 3];
      const now = performance.now() / 1000;
      if (now - (lastAt[kind] || -9) < gap) return;
      if (c.state !== "running" && live.length >= 2) return;
      lastAt[kind] = now;
      const same = live.filter((v) => v.kind === kind);
      if (same.length >= per) drop(same[0], true);
      while (live.length >= MAX) drop(live[0], true);
      const v = { kind, g: c.createGain(), sends: [], gone: false };
      v.g.connect(bus.master);
      live.push(v);
      const b = key && BAKED.get(key);
      if (b) {
        BAKED.delete(key), BAKED.set(key, b); // 最近用过的排到最后，超出上限时先丢最久没用的
        const buf = b.bufs[b.i++ % b.bufs.length];
        const s = c.createBufferSource();
        s.buffer = buf;
        s.connect(v.g);
        s.start(c.currentTime + 0.012);
        v.end = now + 0.012 + buf.duration;
        if (b.bufs.length < nv) want([fn, kind, key, nv]);
      } else {
        voice = v;
        try { fn(c.currentTime + 0.012); } finally { voice = null; }
        if (key) want([fn, kind, key, nv]);
      }
      v.timer = setTimeout(() => drop(v, false), (len + 0.3) * 1000);
      lastPlay = now;
    } catch (e) { voice = null; }
  };

  // ── 预合成 ──
  //   同一段乐器代码，暂时把 ctx / bus / 噪声缓冲换成离线的一套跑一遍，渲染出来的就是现场会听到的那一段（压缩器仍在现场 master 上）。
  //   一次只烤一个；刚出过声的 0.25 秒内不开烤，不跟正在响的声音抢；总量超过 CAP 字节就丢最久没用的
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const BAKED = new Map(); // key → { bufs: [AudioBuffer], i, bytes }
  const CAP = 24e6;
  let bakedBytes = 0, baking = false, lastPlay = -9;
  const queue = [], pending = new Set();
  const want = (job) => {
    if (!OAC || pending.has(job[2])) return;
    pending.add(job[2]);
    queue.push(job);
    pump();
  };
  const pump = () => {
    if (baking || !queue.length || !ctx || !NB) return;
    baking = true;
    setTimeout(() => {
      const now = performance.now() / 1000;
      if (document.hidden) return void (baking = false); // 切回前台时再接着烤
      if (now - lastPlay < 0.25) return (baking = false), setTimeout(pump, 300);
      const job = queue.shift();
      bake(job).then((buf) => {
        pending.delete(job[2]);
        if (buf) keep(job, buf);
      }, () => pending.delete(job[2])).then(() => ((baking = false), pump()));
    }, 60);
  };
  const copyBuf = (c, src) => {
    const b = c.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
    for (let ch = 0; ch < src.numberOfChannels; ch++) b.getChannelData(ch).set(src.getChannelData(ch));
    return b;
  };
  const bake = ([fn, kind]) => new Promise((ok, no) => {
    const sr = ctx.sampleRate, len = (KIND[kind] || [0, 0, 3])[2] + 0.3 + 2.4; // + 混响脉冲长度
    const off = new OAC(2, Math.ceil(len * sr), sr);
    const master = off.createGain();
    master.connect(off.destination);
    const verb = off.createConvolver(), wet = off.createGain();
    verb.buffer = copyBuf(off, bus.verb.buffer);
    wet.gain.value = 0.55;
    verb.connect(wet).connect(master);
    const live0 = [ctx, bus, NB, RIP];
    ctx = off, bus = { master, verb }, NB = copyBuf(off, live0[2]), RIP = copyBuf(off, live0[3]), voice = null;
    try { fn(0); } catch (e) { return no(e); } finally { [ctx, bus, NB, RIP] = live0; }
    off.oncomplete = (e) => ok(e.renderedBuffer);
    const p = off.startRendering();
    if (p && p.then) p.then(ok, no);
  });
  // 尾巴上 -80dB 以下的部分剪掉再存，省内存
  const keep = ([, , key, nv], r) => {
    const L = r.getChannelData(0), R = r.getChannelData(1);
    let n = r.length;
    while (n > 0 && Math.abs(L[n - 1]) < 1e-4 && Math.abs(R[n - 1]) < 1e-4) n--;
    if (!n || !ctx) return;
    n = Math.min(r.length, n + 64);
    const buf = ctx.createBuffer(2, n, r.sampleRate);
    buf.getChannelData(0).set(L.subarray(0, n));
    buf.getChannelData(1).set(R.subarray(0, n));
    const b = BAKED.get(key) || { bufs: [], i: 0, bytes: 0 };
    if (b.bufs.length >= nv) return;
    b.bufs.push(buf);
    b.bytes += n * 8;
    bakedBytes += n * 8;
    BAKED.set(key, b);
    for (const [k, o] of BAKED) {
      if (bakedBytes <= CAP || k === key) break;
      BAKED.delete(k);
      bakedBytes -= o.bytes;
    }
  };
  // 先把接下来要响的声音烤好（看卡包、要翻面之前调）：list 是 [["reveal", "SSR"], ["tear", 6, 10], ...]
  const warm = (list) => {
    if (!on() || !OAC) return;
    grab = [];
    try { list.forEach(([name, ...args]) => api[name]?.(...args)); } finally {
      const jobs = grab;
      grab = null;
      jobs.forEach((j) => !BAKED.has(j[2]) && want(j));
    }
  };

  // ── 乐器 ──
  // 钟琴 / 钢片琴：几个泛音各自衰减，高的先消失
  //   lite：只留两个泛音（星星、影子这种又小又多的点缀用，省节点）
  const PARTS = [[1, 1, 1], [2, 0.3, 0.5], [3, 0.11, 0.3], [4.17, 0.045, 0.16]];
  const bell = (t, f, peak, dur, pan = 0, send = 0.35, lite = false) => {
    const sum = out(ctx.createGain(), pan, send);
    (lite ? PARTS.slice(0, 2) : PARTS).forEach(([r, a, k]) => {
      if (f * r > 15000) return;
      osc(t, "sine", f * r, dur * k).connect(env(t, peak * a, 0.003, dur * k)).connect(sum);
    });
  };
  // 和声铺底：每个音两支微微走音的锯齿波，左右分开，低通慢慢打开再合上
  const pad = (t, notes, peak, att, len, bright = 2600) => {
    const lp = filt("lowpass", 400, 0.6);
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.linearRampToValueAtTime(bright, t + att);
    lp.frequency.exponentialRampToValueAtTime(600, t + len);
    const g = ctx.createGain();
    const p = peak / Math.max(1, notes.length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(p, t + att);
    g.gain.setValueAtTime(p, t + att + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    lp.connect(g);
    out(g, 0, 0.75);
    notes.forEach((f) => [-1, 1].forEach((side) => {
      const o = osc(t, "sawtooth", f, len);
      o.detune.setValueAtTime(side * rnd(5, 9), t);
      if (ctx.createStereoPanner) {
        const pn = ctx.createStereoPanner();
        pn.pan.value = side * 0.45;
        o.connect(pn).connect(lp);
      } else o.connect(lp);
    }));
  };
  // 低频冲击：正弦往下掉 + 一小团低通噪声当「咚」的皮
  const impact = (t, peak, len = 0.7, from = 130) => {
    const o = osc(t, "sine", from, len);
    o.frequency.exponentialRampToValueAtTime(38, t + len * 0.7);
    o.connect(env(t, peak, 0.004, len)).connect(out(ctx.createGain(), 0, 0.15));
    const lp = filt("lowpass", 1400, 0.8);
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + 0.2);
    noise(t, 0.25).connect(lp).connect(env(t, peak * 0.55, 0.002, 0.22)).connect(out(ctx.createGain(), 0, 0.2));
    knock(t, peak * 0.8, from > 200 ? 1500 : 820, 0.14);
  };
  // 手机喇叭的「咚」：iPhone 外放 300Hz 以下几乎出不来，impact 的低频在手机上听不见。
  //   同一下再叠一层中频的「嗒」（三角波往下掉 + 带通噪声），外放也有打击感，戴耳机时和低频合成一记
  const knock = (t, peak, f = 900, len = 0.12) => {
    const o = osc(t, "triangle", f * 0.42, len);
    o.frequency.exponentialRampToValueAtTime(f * 0.2, t + len * 0.8);
    o.connect(env(t, peak * 0.7, 0.002, len)).connect(out(ctx.createGain(), 0, 0.12));
    const bp = filt("bandpass", f, 1.4);
    bp.frequency.setValueAtTime(f * 1.6, t);
    bp.frequency.exponentialRampToValueAtTime(f * 0.7, t + len * 0.5);
    noise(t, len * 0.6).connect(bp).connect(env(t, peak, 0.001, len * 0.55)).connect(out(ctx.createGain(), 0, 0.18));
  };
  // 闪光镲：高通噪声长长地散开，大半送进混响
  const crash = (t, peak, len) => {
    const hp = filt("highpass", 5200, 0.6);
    const pk = filt("peaking", 9000, 1.2);
    pk.gain.value = 6;
    noise(t, len).connect(hp).connect(pk).connect(env(t, peak, 0.004, len)).connect(out(ctx.createGain(), 0, 0.8));
  };
  // 撒星星：一串高音小铃随机落在 span 秒里，左右散开
  const sparkles = (t, n, span, notes, peak) => {
    for (let i = 0; i < n; i++) {
      const f = hz(notes[Math.floor(Math.random() * notes.length)]);
      bell(t + Math.random() * span, f, peak * rnd(0.5, 1), rnd(0.25, 0.5), rnd(-0.8, 0.8), 0.5, true);
    }
  };
  // 上行闪光滑音
  const gliss = (t, from, to, dur, peak) => {
    const o = osc(t, "triangle", from, dur + 0.12);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
    o.connect(g).connect(out(ctx.createGain(), 0, 0.7));
  };
  // 锣：不成整数比的泛音、很长的尾巴、起音时音高微微下沉
  const gong = (t, f, peak, len) => {
    const sum = out(ctx.createGain(), 0, 0.5);
    [[1, 1], [1.483, 0.6], [1.932, 0.45], [2.546, 0.3], [3.087, 0.2], [4.13, 0.1]].forEach(([r, a], i) => {
      const o = osc(t, "sine", f * r * 1.012, len);
      o.frequency.exponentialRampToValueAtTime(f * r, t + 0.25);
      o.connect(env(t, peak * a, 0.01 + i * 0.004, len * (1 - i * 0.12))).connect(sum);
    });
    // 锣的基音在手机外放出不来：高两个八度再叠一层，外放听到的是锣「嗡」的那圈金属声
    [[4, 0.35], [5.93, 0.18]].forEach(([r, a]) => {
      const o = osc(t, "sine", f * r * 1.008, len * 0.6);
      o.frequency.exponentialRampToValueAtTime(f * r, t + 0.3);
      o.connect(env(t, peak * a, 0.015, len * 0.6)).connect(sum);
    });
  };
  // 翻卡的「嗖」：带通噪声往下扫 + 一点点低频
  const swish = (t, peak, hi = 2600, lo = 800, dur = 0.08) => {
    const bp = filt("bandpass", hi, 1.3);
    bp.frequency.setValueAtTime(hi, t);
    bp.frequency.exponentialRampToValueAtTime(lo, t + dur);
    noise(t, dur).connect(bp).connect(env(t, peak, 0.008, dur)).connect(out(ctx.createGain(), rnd(-0.15, 0.15), 0.08));
    const o = osc(t, "sine", 210, 0.06);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.05);
    o.connect(env(t, peak * 0.45, 0.003, 0.06)).connect(out(ctx.createGain()));
  };

  const tierFrom = (r) => (typeof r === "number" ? r : CF.view?.tierOf ? CF.view.tierOf(r) : 2);
  const clampT = (tier) => Math.max(0, Math.min(8, tier));

  // ── 开包 ──
  let lastCrinkle = 0;
  function crinkle() {
    play((t) => {
      if (t - lastCrinkle < 0.25) return;
      lastCrinkle = t;
      const n = 4 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const st = t + Math.random() * 0.12;
        const bp = filt("bandpass", rnd(3200, 8000), rnd(1.5, 3.5));
        noise(st, 0.02).connect(bp).connect(env(st, rnd(0.04, 0.09), 0.001, rnd(0.008, 0.02))).connect(out(ctx.createGain(), rnd(-0.3, 0.3)));
      }
    }, "crinkle");
  }
  // n：一起撕几包（爽一爽十包一起撕）。多包时撕裂声叠成几层、前后错开几十毫秒、左右散开，听起来是一排包同时裂开，不是一包变大声
  function tear(rarity, n = 1) {
    const tier = clampT(tierFrom(rarity));
    const layers = n >= 4 ? 3 : n >= 2 ? 2 : 1;
    play((t) => {
      // 起手：铝箔被扯断那一下的脆响（高频短促的「咔」+ 一点金属回音），撕裂声跟在它后面
      const ck = filt("highpass", 2600, 0.8);
      noise(t, 0.012).connect(ck).connect(env(t, 0.22, 0.0008, 0.012)).connect(out(ctx.createGain(), -0.2, 0.15));
      bell(t + 0.002, 3150, 0.03, 0.09, -0.2, 0.2, true);
      for (let L = 0; L < layers; L++) {
        const st = t + 0.008 + L * rnd(0.018, 0.04);
        const k = 1 + L * 0.18; // 后面几层音色稍低一点
        // 撕裂：纤维纹理 + 带通往上扫，声音从左划到右，跟手指一样
        const bp = filt("bandpass", 900 / k, 0.9);
        bp.frequency.setValueAtTime(900 / k, st);
        bp.frequency.exponentialRampToValueAtTime(4400 / k, st + 0.24);
        const hp = filt("highpass", 500 / k);
        const g = ctx.createGain();
        const pk = L ? 0.2 : 0.32;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(pk, st + 0.02);
        g.gain.setValueAtTime(pk * 0.8, st + 0.15);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.34);
        let tail = g;
        if (ctx.createStereoPanner) {
          const pn = ctx.createStereoPanner();
          const sp = L ? (L % 2 ? -0.6 : 0.6) : 0;
          pn.pan.setValueAtTime(Math.max(-1, -0.35 + sp * 0.5), st);
          pn.pan.linearRampToValueAtTime(Math.min(1, 0.4 + sp * 0.5), st + 0.3);
          g.connect(pn);
          tail = pn;
        }
        noise(st, 0.36, true).connect(bp).connect(hp).connect(g);
        tail.connect(voice ? voice.g : bus.master);
      }
      // 封口一松的「啵」和一口气；外放听不到低频，再叠一记中频的「嗒」
      const pop = osc(t + 0.02, "sine", 170, 0.1);
      pop.frequency.exponentialRampToValueAtTime(58, t + 0.1);
      pop.connect(env(t + 0.02, 0.28, 0.003, 0.1)).connect(out(ctx.createGain()));
      knock(t + 0.02, 0.09 + (layers - 1) * 0.03, 1100, 0.1);
      const air = filt("lowpass", 700, 0.5);
      noise(t + 0.05, 0.3).connect(air).connect(env(t + 0.05, 0.07 + (layers - 1) * 0.02, 0.04, 0.3)).connect(out(ctx.createGain(), 0, 0.1));
      // 一摞封口条一条接一条翻着飞走：一串越来越高、往右上散开的「咻」，和 pkLidFly 每条错开 45ms 对齐
      if (n >= 4) for (let k = 0, m = Math.min(5, Math.ceil(n / 2)); k < m; k++) {
        const st = t + 0.06 + k * 0.09, f = 1400 + k * 380;
        const bp = filt("bandpass", f, 1.6);
        bp.frequency.setValueAtTime(f * 0.7, st);
        bp.frequency.exponentialRampToValueAtTime(f * 1.8, st + 0.16);
        noise(st, 0.2).connect(bp).connect(env(st, 0.06 - k * 0.006, 0.03, 0.18)).connect(out(ctx.createGain(), 0.15 + k * 0.12, 0.1));
      }
      // 火花：跟撕口迸出的火花一起，档位越高越多越亮
      if (tier >= 1) sparkles(t + 0.06, 2 + tier * 2, 0.4, [31, 33, 36, 38, 40, 43, 45], 0.035 + tier * 0.006);
      if (tier >= 5) crash(t + 0.04, 0.05 + (tier - 5) * 0.015, 0.9);
    }, "tear", `tear:${tier}:${layers}:${n >= 4 ? Math.min(5, Math.ceil(n / 2)) : 0}`);
  }
  // 手指沿封口划的时候一路响：p 是撕开了多少（0–1），每次手指移动调一次（自带限频）。
  //   一小段撕裂纹理，越往后音越高、越响，快撕开时最紧——像拉拉链，手指停了声音就停
  let lastScrub = -1;
  function scrub(p) {
    const q = Math.max(0, Math.min(1, +p || 0));
    if (Math.abs(q - lastScrub) < 0.035) return;
    lastScrub = q;
    play((t) => {
      prep();
      const f = 1200 + q * q * 3400;
      const bp = filt("bandpass", f, 1.1);
      const hp = filt("highpass", 450);
      const s = ctx.createBufferSource();
      s.buffer = RIP;
      s.playbackRate.value = 0.85 + q * 0.5;
      s.start(t, Math.random() * 0.25);
      s.stop(t + 0.09);
      s.connect(bp).connect(hp).connect(env(t, 0.05 + q * 0.09, 0.006, 0.07)).connect(out(ctx.createGain(), -0.45 + q * 0.9, 0.05));
    }, "scrub");
  }
  // 新的一次撕包从头算（手指放开没撕开、重新按下时调）
  function scrubReset() { lastScrub = -1; }
  // 一摞里把当前那张划走：卡片擦过空气的「咻」，往哪边划声音就往哪边走；v 是划的速度（0–1），越快越短越亮
  function swipe(dir = 1, v = 0.5) {
    play((t) => {
      const d = dir < 0 ? -1 : 1, q = Math.max(0, Math.min(1, v)), len = 0.2 - q * 0.07;
      const bp = filt("bandpass", 900, 1.2);
      bp.frequency.setValueAtTime(900, t);
      bp.frequency.exponentialRampToValueAtTime(2600 + q * 1800, t + len * 0.45);
      bp.frequency.exponentialRampToValueAtTime(1100, t + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1 + q * 0.05, t + len * 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      noise(t, len + 0.02).connect(bp).connect(g);
      if (ctx.createStereoPanner) {
        const pn = ctx.createStereoPanner();
        pn.pan.setValueAtTime(-0.1 * d, t);
        pn.pan.linearRampToValueAtTime(0.65 * d, t + len);
        g.connect(pn);
        out(pn, 0, 0.06);
      } else out(g, 0, 0.06);
      // 指尖离开卡面那一下轻「嗒」
      const fk = filt("bandpass", 3800, 2);
      noise(t, 0.01).connect(fk).connect(env(t, 0.05, 0.001, 0.01)).connect(out(ctx.createGain(), -0.2 * d));
    }, "swipe");
  }
  // 十张总览一张张落下：i 是第几张（0 起），音一张比一张高（大调音阶往上走），最后一张收在主音上；
  //   tier 高的那张多一颗亮铃。一排落完听起来是「嗒嗒嗒嗒……叮」
  const LAND = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19];
  function land(i = 0, rarity) {
    const k = Math.max(0, Math.min(LAND.length - 1, i | 0));
    const tier = rarity == null ? 0 : clampT(tierFrom(rarity));
    play((t) => {
      const lp = filt("bandpass", 2200, 1.3);
      noise(t, 0.02).connect(lp).connect(env(t, 0.06, 0.001, 0.018)).connect(out(ctx.createGain(), (k / 9 - 0.5) * 0.8));
      const f = hz(12 + LAND[k]);
      bell(t + 0.004, f, 0.045, 0.22, (k / 9 - 0.5) * 0.8, 0.15, true);
      if (tier >= 3) bell(t + 0.03, f * 2, 0.03 + Math.min(5, tier - 3) * 0.006, 0.5 + tier * 0.06, (k / 9 - 0.5) * 0.8, 0.5);
    }, "land", `land:${k}:${tier >= 3 ? tier : 0}`);
  }
  // SSR 起：卡包抖着蓄力——上升的噪声 + 走音的锯齿和弦往上爬，带着跟卡包抖动一样快的颤音
  function charge(rarity, sec = 0.4) {
    play((t) => {
      const tier = clampT(tierFrom(rarity));
      const d = Math.max(0.2, sec);
      const nb = filt("bandpass", 400, 2.2);
      nb.frequency.setValueAtTime(400, t);
      nb.frequency.exponentialRampToValueAtTime(2800 + tier * 500, t + d);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.16, t + d);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.08);
      noise(t, d + 0.1).connect(nb).connect(ng).connect(out(ctx.createGain(), 0, 0.3));
      const lp = filt("lowpass", 300, 3);
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.exponentialRampToValueAtTime(2200 + tier * 300, t + d);
      const trem = ctx.createGain();
      trem.gain.value = 0.7;
      const depth = ctx.createGain();
      depth.gain.value = 0.3;
      osc(t, "sine", 14, d + 0.1).connect(depth).connect(trem.gain);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1, t + d);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.1);
      lp.connect(trem).connect(g);
      out(g, 0, 0.35);
      const end = 12 + Math.max(0, Math.min(5, tier - 3)) * 2; // 终点音越高档越高
      [0, 7, 12].forEach((iv) => [-8, 8].forEach((dt) => {
        const o = osc(t, "sawtooth", hz(-12 + iv), d + 0.1);
        o.frequency.exponentialRampToValueAtTime(hz(end + iv - 12), t + d);
        o.detune.setValueAtTime(dt, t);
        o.connect(lp);
      }));
    }, "charge");
  }
  // 卡从撕口里抽出来：纸面摩擦的「唰——」，抽得越来越慢就越来越轻；UR 起带一缕往上飘的光
  function pull(rarity) {
    play((t) => {
      const tier = clampT(tierFrom(rarity));
      const bp = filt("bandpass", 1700, 0.8);
      bp.frequency.setValueAtTime(1700, t);
      bp.frequency.exponentialRampToValueAtTime(650, t + 0.8);
      noise(t, 0.85).connect(bp).connect(env(t, 0.1, 0.04, 0.8)).connect(out(ctx.createGain(), 0, 0.15));
      const hp = filt("highpass", 6000);
      noise(t, 0.6).connect(hp).connect(env(t, 0.025, 0.02, 0.55)).connect(out(ctx.createGain(), 0, 0.4));
      if (tier >= 4) gliss(t + 0.15, 500, 1600 + tier * 120, 0.8, 0.03 + (tier - 4) * 0.006);
    }, "pull");
  }
  // 翻到正面：按稀有度九档递进
  const ARP = [
    [24],
    [19, 24],
    [12, 16, 19, 24],
    [12, 16, 19, 24, 28],
    [12, 16, 19, 23, 24, 28, 31],
    [12, 16, 19, 23, 24, 28, 31, 36],
    [7, 12, 16, 19, 23, 24, 28, 31, 35, 36],
    [7, 12, 16, 18, 19, 23, 24, 28, 30, 31, 35, 36],
    [0, 7, 12, 16, 18, 19, 23, 24, 28, 30, 31, 35, 36, 40],
  ];
  const STEP = [0, 0.09, 0.075, 0.065, 0.055, 0.05, 0.045, 0.042, 0.04];
  function reveal(rarity) {
    const tier = clampT(tierFrom(rarity));
    play((t) => {
      swish(t, 0.09);
      const fl = t + 0.06; // 正面露出来那一下
      const hit = t + 0.15; // 光晕、冲击环、SP 起的白闪比翻面晚 0.14 秒，SP 起的主体对齐白闪
      const arp = ARP[tier], step = STEP[tier];
      const start = tier >= 6 ? hit : fl;
      const vol = 0.13 + Math.min(tier, 5) * 0.006;
      arp.forEach((s, i) => {
        const last = i === arp.length - 1;
        const pan = arp.length > 1 ? (i / (arp.length - 1) - 0.5) * 0.7 : 0;
        const dur = last ? 1.1 + tier * 0.22 : 0.55 + tier * 0.05;
        bell(start + i * step, hz(s), last ? vol * 1.15 : vol, dur, pan, 0.25 + tier * 0.05);
        if (tier >= 7) bell(start + i * step + 0.012, hz(s + 12), vol * 0.32, dur * 0.7, -pan, 0.6, true); // 棱镜：高八度的影子
      });
      const arpEnd = start + (arp.length - 1) * step;
      if (tier >= 3) {
        impact(start, 0.26 + (tier - 3) * 0.04, 0.6 + tier * 0.05);
        crash(start, 0.03 + (tier - 3) * 0.012, 0.9 + tier * 0.15);
      }
      if (tier >= 4) {
        const chord = tier >= 7 ? [-12, -5, 0, 4, 6, 11] : tier >= 6 ? [-12, 0, 4, 7, 11, 14] : [-12, 0, 4, 7, 11];
        pad(start, chord.map(hz), 0.1 + (tier - 4) * 0.018, 0.22, 1.6 + (tier - 4) * 0.35, 2200 + tier * 300);
      }
      if (tier >= 5) {
        gliss(start + 0.05, 700, 2600 + tier * 150, 0.45, 0.025 + (tier - 5) * 0.006);
        sparkles(arpEnd - 0.1, 6 + (tier - 5) * 6, 0.9 + (tier - 5) * 0.25, tier >= 7 ? [36, 40, 42, 43, 47, 48, 52] : [36, 38, 40, 43, 45, 48], 0.04);
      }
      if (tier >= 6) impact(hit + 0.02, 0.2, 0.35, 320); // 白闪的「啪」
      if (tier >= 8) {
        gong(fl, hz(-17), 0.16, 3.6); // SEC：先一声沉锣，再出光
        bell(arpEnd + 0.18, hz(48), 0.07, 3.2, 0, 0.9);
      }
    }, "reveal", "reveal:" + tier);
  }
  // 点卡翻面：时间对齐卡页的弹簧（约 65ms 侧立、120ms 翻平、200ms 冲过头再回弹）
  //   指尖一弹的「嗒」→ 卡片划过空气的「呼」（侧立时最响，声音从左甩到右）→ 翻平那一下卡纸的轻「啪」
  function flip() {
    play((t) => {
      const v = rnd(0.92, 1.08); // 每次略有不同，连着翻不会像机关枪
      const fk = filt("bandpass", 4600 * v, 2.2);
      noise(t, 0.012).connect(fk).connect(env(t, 0.07, 0.001, 0.012)).connect(out(ctx.createGain(), -0.1));
      const air = filt("bandpass", 1200 * v, 1.1);
      air.frequency.setValueAtTime(1200 * v, t);
      air.frequency.exponentialRampToValueAtTime(3200 * v, t + 0.065);
      air.frequency.exponentialRampToValueAtTime(900 * v, t + 0.16);
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(0.0001, t);
      ag.gain.exponentialRampToValueAtTime(0.1, t + 0.065);
      ag.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      noise(t, 0.18).connect(air).connect(ag);
      if (ctx.createStereoPanner) {
        const pn = ctx.createStereoPanner();
        pn.pan.setValueAtTime(-0.3, t);
        pn.pan.linearRampToValueAtTime(0.3, t + 0.16);
        ag.connect(pn).connect(voice ? voice.g : bus.master);
      } else ag.connect(voice ? voice.g : bus.master);
      const st = t + 0.12;
      const sn = filt("bandpass", 1900 * v, 1.5);
      noise(st, 0.02).connect(sn).connect(env(st, 0.06, 0.002, 0.018)).connect(out(ctx.createGain(), 0.1, 0.06));
      const o = osc(st, "sine", 330 * v, 0.04);
      o.frequency.exponentialRampToValueAtTime(170, st + 0.03);
      o.connect(env(st, 0.05, 0.002, 0.035)).connect(out(ctx.createGain()));
    }, "flip", "flip", 3);
  }
  // 卡册翻页：纸页被掀起 → 翻过去时纸面抖动的沙沙 → 落下贴平的一声闷「噗」；dir 1 下一页（声音从右扫到左），-1 上一页反过来
  function page(dir = 1) {
    const d = dir < 0 ? -1 : 1;
    play((t) => {
      const v = rnd(0.9, 1.1);
      const lift = filt("lowpass", 2000, 0.6);
      noise(t, 0.1).connect(lift).connect(env(t, 0.04, 0.05, 0.1)).connect(out(ctx.createGain(), 0.35 * d));
      const bp = filt("bandpass", 1100 * v, 0.9);
      bp.frequency.setValueAtTime(1100 * v, t + 0.03);
      bp.frequency.exponentialRampToValueAtTime(2400 * v, t + 0.11);
      bp.frequency.exponentialRampToValueAtTime(800 * v, t + 0.23);
      const flutter = ctx.createGain();
      flutter.gain.value = 0.65;
      const depth = ctx.createGain();
      depth.gain.value = 0.35;
      osc(t, "sine", rnd(18, 26), 0.26).connect(depth).connect(flutter.gain);
      const g = env(t + 0.03, 0.085, 0.06, 0.22);
      noise(t + 0.03, 0.22).connect(bp).connect(flutter).connect(g);
      if (ctx.createStereoPanner) {
        const pn = ctx.createStereoPanner();
        pn.pan.setValueAtTime(0.4 * d, t);
        pn.pan.linearRampToValueAtTime(-0.4 * d, t + 0.24);
        g.connect(pn);
        out(pn, 0, 0.06);
      } else out(g, 0, 0.06);
      const st = t + 0.22;
      const o = osc(st, "sine", 150 * v, 0.05);
      o.frequency.exponentialRampToValueAtTime(85, st + 0.04);
      o.connect(env(st, 0.07, 0.003, 0.05)).connect(out(ctx.createGain(), -0.3 * d));
      const lp = filt("lowpass", 650, 0.7);
      noise(st, 0.04).connect(lp).connect(env(st, 0.04, 0.003, 0.035)).connect(out(ctx.createGain(), -0.3 * d));
    }, "page", "page:" + d, 2);
  }
  const api = { on, unlock, warm, crinkle, tear, scrub, scrubReset, charge, pull, reveal, flip, page, swipe, land };
  return api;
})();
