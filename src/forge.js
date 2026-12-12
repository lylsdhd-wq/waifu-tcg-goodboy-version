// 生成流程：整理原作资料 → 生成卡 → 本地检查（少了就补一次）→ 改稿一次（禁用写法、套话、组名对不上……；改不掉的禁用写法与套话句子拿掉）→ 存进收藏
//   卡的格式（v2）：特征 feats 与技能 skills 有稀有度；档案 profile 是 [{ c: 分类, n: 组名, r?: 稀有度（只有出众的组）, s: [{ t: 一句, canon }] }]
//   改写也走同一套检查。onStep(文字)：画面显示现在在做哪一步。
CF.forge = (() => {
  const U = CF.util, C = CF.check;
  const KEY = "cf.cards";
  // 收藏：旧格式的卡（v1：traits、look、front）读出来时换成新格式，存回去一次
  //   实卡罕贵度出来前的卡：第一次读收藏时按卡号补上（只补空的，补过记 cf.rrFill，不再扫）；
  //   改过名的代号（TDSP → TSP）也在这里换一次（cf.rrFill2）
  function all() {
    let list = U.store.get(KEY) || [], dirty = false;
    if (list.some((c) => !(c?.v >= 2))) {
      list = list.map((c) => (c?.v >= 2 ? c : normalize(c, c)));
      dirty = true;
    }
    if (!U.store.peek("cf.rrFill")) {
      list = list.map((c) => {
        if (!c || c.realRar) return c;
        const r = U.realRar.guess(seriesOf(c), c.title);
        if (!r) return c;
        dirty = true;
        CF.rev = (CF.rev || 0) + 1;
        return { ...c, realRar: r };
      });
      U.store.set("cf.rrFill", 1);
    }
    if (!U.store.peek("cf.rrFill2")) {
      U.realRar.renameOwn();
      list = list.map((c) => {
        const r = c?.realRar && U.realRar.renamed(seriesOf(c), c.realRar);
        if (!r) return c;
        dirty = true;
        CF.rev = (CF.rev || 0) + 1;
        return { ...c, realRar: r };
      });
      U.store.set("cf.rrFill2", 1);
    }
    if (dirty) U.store.set(KEY, list);
    return list;
  }
  const save = (list) => {
    CF.rev = (CF.rev || 0) + 1; // CF.rev：收藏改过几次（换页时判断留着的旧页还能不能用）
    const ok = U.store.set(KEY, list);
    // 存不进去（手机给网页的空间满了）：通知画面说一声，不要让人以为存好了
    if (!ok && typeof dispatchEvent === "function") dispatchEvent(new CustomEvent("cf-store-full"));
    return ok;
  };
  // 拿一张：从只读快取里找（不用每次把整份收藏解析一遍），找到了给一份拷贝（拿去改不会动到快取）
  const get = (id) => {
    if (!U.store.peek("cf.rrFill2")) all();
    const c = (U.store.peek(KEY) || []).find((x) => x?.id === id);
    if (!c) return null;
    if (!(c.v >= 2)) return all().find((x) => x.id === id) || null;
    return U.clone(c);
  };
  function put(card) {
    const list = all();
    const i = list.findIndex((c) => c.id === card.id);
    if (i >= 0) list[i] = card;
    else list.unshift(card);
    save(list);
    return card;
  }
  // 一次换好几张卡的卡背（map：卡的 id → back，空字串＝跟随默认），只存一次
  function setBacks(map) {
    let hit = 0;
    const list = all().map((c) => {
      if (!(c.id in map)) return c;
      hit++;
      const n = { ...c };
      if (map[c.id]) n.back = map[c.id];
      else delete n.back;
      return n;
    });
    if (hit) save(list);
    return hit;
  }
  // 先拿掉、晚一点才清图：删了马上能「撤销」。等着清图的卡记在 cf.trash，
  //   撤销时间内关掉网页的话，下次打开再清（不留下没卡要的图）
  const TRASH = "cf.trash";
  const timers = new Map();
  function removeSoft(id, ms = 6000) {
    const list = all(), at = list.findIndex((c) => c.id === id);
    if (at < 0) return null;
    const old = list[at];
    save(list.filter((c) => c.id !== id));
    U.store.set(TRASH, [...(U.store.get(TRASH) || []).filter((x) => x.id !== id), { id, layers: (old.spatial?.layers || []).map((l) => l.id) }]);
    const forget = () => U.store.set(TRASH, (U.store.get(TRASH) || []).filter((x) => x.id !== id));
    timers.set(id, setTimeout(() => (timers.delete(id), forget(), purge(id, old)), ms));
    return {
      undo() {
        if (!timers.has(id)) return false;
        clearTimeout(timers.get(id));
        timers.delete(id);
        forget();
        const now = all();
        if (!now.some((c) => c.id === id)) now.splice(Math.min(at, now.length), 0, old);
        save(now);
        return true;
      },
    };
  }
  // 一次删好几张：只存一次、一个撤销整批放回原位
  function removeSoftMany(ids, ms = 6000) {
    const want = new Set(ids), list = all();
    const gone = list.map((c, at) => ({ c, at })).filter((x) => want.has(x.c.id));
    if (!gone.length) return null;
    const keys = new Set(gone.map((x) => x.c.id));
    save(list.filter((c) => !keys.has(c.id)));
    U.store.set(TRASH, [...(U.store.get(TRASH) || []).filter((x) => !keys.has(x.id)), ...gone.map(({ c }) => ({ id: c.id, layers: (c.spatial?.layers || []).map((l) => l.id) }))]);
    const forget = () => U.store.set(TRASH, (U.store.get(TRASH) || []).filter((x) => !keys.has(x.id)));
    const t = setTimeout(() => { for (const { c } of gone) timers.delete(c.id); forget(); for (const { c } of gone) purge(c.id, c); }, ms);
    for (const { c } of gone) timers.set(c.id, t);
    return {
      n: gone.length,
      undo() {
        if (!gone.every(({ c }) => timers.get(c.id) === t)) return false;
        clearTimeout(t);
        for (const { c } of gone) timers.delete(c.id);
        forget();
        const now = all(), have = new Set(now.map((c) => c.id));
        for (const { c, at } of gone) if (!have.has(c.id)) now.splice(Math.min(at, now.length), 0, c);
        save(now);
        return true;
      },
    };
  }
  function sweepTrash() {
    const t = U.store.get(TRASH);
    if (!t?.length) return;
    const have = new Set(all().map((c) => c.id));
    for (const x of t) if (!have.has(x.id) && !timers.has(x.id)) purge(x.id, { spatial: { layers: x.layers.map((id) => ({ id })) } });
    U.store.set(TRASH, t.filter((x) => timers.has(x.id)));
  }
  function remove(id) {
    const old = get(id);
    save(all().filter((c) => c.id !== id));
    purge(id, old);
  }
  function purge(id, old) {
    CF.art.del(id).catch(() => {});
    CF.art.del(id + "#bg").catch(() => {}); // 出框卡的背景
    CF.art.del(id + "#thumb").catch(() => {}); // 收藏的静态小图
    CF.art.del(id + "#sign").catch(() => {}); // 烫金签名
    CF.art.del(id + "#back").catch(() => {}); // 单卡自定义卡背
    for (const l of old?.spatial?.layers || []) CF.art.del(id + "#sp:" + l.id).catch(() => {}); // 空间场景的独立图层
  }
  function removeAll() {
    const list = all();
    save([]);
    for (const old of list) {
      CF.art?.del(old.id).catch(() => {});
      CF.art?.del(old.id + "#bg").catch(() => {});
      CF.art?.del(old.id + "#thumb").catch(() => {});
      CF.art?.del(old.id + "#sign").catch(() => {});
      CF.art?.del(old.id + "#back").catch(() => {});
      for (const l of old?.spatial?.layers || []) CF.art?.del(old.id + "#sp:" + l.id).catch(() => {});
    }
    U.store.del("cf.thumbs");
    U.store.del("cf.order");
    U.store.del("cf.sealed");
    U.store.del("cf.opened");
    return list.length;
  }

  // 玩家的名字（设置里填的），每个任务都带上，卡里提到玩家就写这个名字
  const player = () => U.str(CF.gemini?.settings?.().user, 20);

  // 稀有度：九档之一就转大写；自己写的照留
  const rar = (v) => {
    const x = U.str(v, 8);
    return U.RARITY.includes(x.toUpperCase()) ? x.toUpperCase() : x;
  };
  // 属性：模型回的是 { str: 60, … }，存成 [{ k: "力量", v: 60 }, …]；兼容旧版/其他客户端的第八项属性名
  const STD_NAMES = new Set(U.STATS.map(([, n]) => n));
  function stats(v) {
    if (Array.isArray(v)) {
      return v.map((x, idx) => {
        let k = U.str(x?.k, 12);
        if (idx === 7 && k && !STD_NAMES.has(k) && v.length === 8 && v.slice(0, 7).every((y, i) => y?.k === U.STATS[i][1])) k = U.STATS[7][1];
        return { k, v: Number.isFinite(+x?.v) ? Math.round(+x.v) : 0 };
      }).filter((x) => x.k);
    }
    if (!v || typeof v !== "object") return [];
    return U.STATS.map(([k, n]) => {
      const val = v[k] ?? v[n] ?? (k === "luck" ? (v.sp ?? 50) : 0);
      return { k: n, v: Number.isFinite(+val) ? Math.round(+val) : 0 };
    });
  }
  // 推出来的（原作没写）才记 canon: false；原作有的不记，旧卡没有这个字段也当原作
  // 粉丝推测（fan: true）：不是官方数据，也算推出来的
  const guessed = (x) => (x?.fan === true ? { canon: false, fan: true } : x?.canon === false ? { canon: false } : {});
  // 体格（身高、体重）：空的拿掉；guess 只留推出来、而且有数字的那几项
  const FIG = ["h", "kg"];
  function figure(f) {
    const o = Object.fromEntries(Object.entries(f || {}).filter(([k, v]) => FIG.includes(k) && v !== "" && v != null));
    const g = (Array.isArray(f?.guess) ? f.guess : []).filter((k) => FIG.includes(k) && k in o);
    if (g.length) o.guess = [...new Set(g)];
    const fan = (Array.isArray(f?.fan) ? f.fan : []).filter((k) => FIG.includes(k) && k in o);
    if (fan.length) {
      o.fan = [...new Set(fan)];
      if (o.guess) o.guess = o.guess.filter((k) => !o.fan.includes(k));
      if (!o.guess?.length) delete o.guess;
    }
    return o;
  }
  const fitOk = (f) => {
    if (!f || typeof f !== "object") return null;
    const n = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
    const o = { x: n(f.x, -2, 2, 0), y: n(f.y, -2, 2, 0), s: n(f.s, 0.3, 5, 1) };
    return o.x || o.y || o.s !== 1 ? o : null;
  };
  // 档案稀有度「拔高」：档案每一组、每个技能、每个特征都挂稀有度，而且不低于整张卡的稀有度。
  //   玩家在抽卡页自己定的身高、体重（opts.fig）也在这里钉上去
  function pinFig(card) {
    const f = U.effOpts(card.source?.opts).fig;
    if (!f) return card;
    const fig = { ...(card.figure || {}), ...figure(f) };
    for (const k of ["guess", "fan"]) {
      const left = (fig[k] || []).filter((x) => !FIG.includes(x));
      left.length ? (fig[k] = left) : delete fig[k];
    }
    return { ...card, figure: fig };
  }
  function lift(card, pin = true) {
    if (pin) card = pinFig(card);
    if (U.opts(card.source?.opts).prof !== "up") return card;
    const R = U.RARITY, floor = R.indexOf(String(card.rarity || "").toUpperCase());
    if (floor < 0) return card;
    const up = (r) => R[Math.max(floor, R.indexOf(String(r || "").toUpperCase()))];
    return {
      ...card,
      skills: (card.skills || []).map((x) => ({ ...x, r: up(x.r) })),
      feats: (card.feats || []).map((x) => ({ ...x, r: up(x.r) })),
      profile: (card.profile || []).map((g) => { const r = up(g.r); return r === "N" ? g : { ...g, r }; }),
    };
  }
  // 评级盒：评分 1～10 的整数（CGC 锁 10）、8～10 位编号、英文标签、系列名（大写）；CGC 另存四行自定义标签文字
  const slabOk = (x) => {
    if (!x || typeof x !== "object") return null;
    const look = ["white", "psa", "cgc"].includes(x.look) ? x.look : "";
    const g = Math.round(+x.grade);
    const cgcFields = {};
    for (const k of ["cgc1", "cgc2", "cgc3", "cgc4"]) {
      const v = U.str(x[k], 48);
      if (v) cgcFields[k] = v;
    }
    // PSA / 原创标签：第一行（系列）和第三行（工艺）可以自己写，空着就自动
    for (const k of ["top", "craft"]) {
      const v = U.str(x[k], 48);
      if (v) cgcFields[k] = v;
    }
    return {
      grade: look === "cgc" ? 10 : g >= 1 && g <= 10 ? g : 10,
      cert: /^\d{8,10}$/.test(String(x.cert || "")) ? String(x.cert) : newCert(),
      label: U.str(x.label, 48).toUpperCase(),
      series: U.str(x.series, 40).toUpperCase(),
      ...(look ? { look } : {}),
      ...cgcFields,
    };
  };
  // 市场价（玩家自己填）：大于 0 的数字、币别 CNY / USD / JPY / EUR；没填就没有这个键
  const priceOk = (x) => {
    const v = Math.round(+x?.v * 100) / 100;
    if (!(v > 0) || v > 1e12) return null;
    return { v, c: ["CNY", "USD", "JPY", "EUR"].includes(x.c) ? x.c : "CNY" };
  };
  const newCert = () => String(10000000 + Math.floor(Math.random() * 90000000));
  // 评级盒标签的英文名（模型起）：「NAME - TITLE」
  async function slabLabel(card) {
    const r = await CF.gemini.run("label", { name: card.name, title: card.title, job: card.job, work: card.source?.work || "", kind: card.source?.kind || "" });
    const clean = (t) => U.str(t, 40).toUpperCase().replace(/[^A-Z0-9 '\-.]/g, "").replace(/\s+/g, " ").trim();
    const n = clean(r?.name), t = clean(r?.title);
    return [n, t].filter(Boolean).join(" - ");
  }
  const optsOf = (card) => ({ ...U.effOpts(card.source?.opts), fig: null });
  const terms = (card) => (card.source?.terms || []).map((t) => ({ n: t.n, d: t.d }));
  const preOk = (v) => U.str(v, 20).replace(/^[\s·•・.]+|[\s·•・.]+$/g, "");
  const focusOf = (card) => (card.source?.kind === "canon" && U.str(card.source?.focus, 100)) || "";
  const themeOf = (card) => (card.source?.kind === "canon" && U.str(card.source?.theme, 200)) || "";
  const selfOf = (card) => (card.source?.kind === "canon" && U.str(card.source?.self, 20)) || "";
  const standard = (list) => list.length === U.STATS.length && list.every((x, i) => x.k === U.STATS[i][1]);

  // 句子：照句号、问号、叹号切开
  const sentences = (d) => (String(d || "").match(/[^。！？!?\n]+[。！？!?]?/g) || []).map((x) => x.trim()).filter(Boolean);
  const ALLOWED_CATS = new Set(U.SECTIONS);
  function group(g) {
    const s = (Array.isArray(g?.s) ? g.s : typeof g?.s === "string" ? sentences(g.s) : [])
      .map((x) => (typeof x === "string" ? { t: U.str(x, 400) } : { t: U.str(x?.t, 400), ...guessed(x) }))
      .filter((x) => x.t);
    const r = rar(g?.r);
    const c = U.str(g?.c, 6) || "性格";
    return { c, n: U.str(g?.n, 24), ...(r && r !== "N" ? { r } : {}), s };
  }
  // 同一类同一个组名的合成一组
  function merge(list) {
    const out = [];
    for (const g of list) {
      if (!ALLOWED_CATS.has(g.c)) continue;
      const o = out.find((x) => x.c === g.c && x.n === g.n);
      if (o) {
        o.s.push(...g.s.filter((x) => !o.s.some((y) => y.t === x.t)));
        if (!o.r && g.r) o.r = g.r;
      }
      else out.push({ ...g, s: [...g.s] });
    }
    return out.filter((g) => g.n && g.s.length);
  }
  const OLD_CAT = { 身体: "外貌", 身體: "外貌", 身形: "外貌", 身材: "外貌", 喜歡: "喜好", 厭惡: "厌恶", 關係: "关系", 習慣: "习惯" };
  function migrate(c) {
    if (Array.isArray(c.profile) || (!Array.isArray(c.traits) && !c.look)) return c;
    const names = C.canonNames({ ...c, feats: [] });
    const feats = Array.isArray(c.feats) ? [...c.feats] : [];
    const profile = [];
    if (c.look) profile.push({ c: "外貌", n: "外貌", s: sentences(c.look) });
    for (const t of Array.isArray(c.traits) ? c.traits : []) {
      if (!t?.n) continue;
      const cat = OLD_CAT[t.c] || U.str(t.c, 6) || "性格";
      if (!ALLOWED_CATS.has(cat) && cat !== "特征") continue;
      const tier = U.RARITY.indexOf(String(t.r || "").toUpperCase());
      if (/^(?:能力|外貌|特征)$/.test(cat) && !C.isPart(t.n) && (names.some((x) => x === t.n || t.n.includes(x)) || tier >= 3)) feats.push({ n: t.n, r: t.r, d: t.d, ...guessed(t) });
      else if (ALLOWED_CATS.has(cat)) profile.push({ c: cat, n: t.n, s: sentences(t.d).map((x) => ({ t: x, ...guessed(t) })) });
    }
    const { traits, look, front, ...rest } = c;
    return { ...rest, feats, profile };
  }

  // 空间场景（Spatial Scene）：每张卡可选，开关 + 主立绘/主背景的空间参数 + 额外独立景深图层（图存 IndexedDB：id#sp:layerId）
  const spClamp = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.round(Math.min(hi, Math.max(lo, +v)) * 1000) / 1000 : d);
  const spParam = (o, defZ) => {
    const x = o && typeof o === "object" ? o : {};
    return { z: spClamp(x.z, -1, 1, defZ), p: spClamp(x.p, 0, 2, 1), blur: spClamp(x.blur, 0, 12, 0) };
  };
  function spatialOk(sp) {
    if (!sp || typeof sp !== "object") return null;
    const on = !!sp.on;
    const art = spParam(sp.art, 0.25);
    const bg = spParam(sp.bg, -0.65);
    const seen = new Set();
    const layers = (Array.isArray(sp.layers) ? sp.layers : [])
      .filter((l) => l && typeof l === "object" && U.str(l.id, 24))
      .map((l) => {
        const id = U.str(l.id, 24).replace(/[^a-zA-Z0-9_-]/g, "");
        if (!id || seen.has(id)) return null;
        seen.add(id);
        const fx = ["holo", "gold", "chrome", "emboss"].includes(l.fx) ? l.fx : "";
        const jb = spClamp(l.jb, 0, 1, 0);
        const jy = spClamp(l.jy, 0, 1, 0.5);
        return {
          id,
          name: U.str(l.name, 16) || "图层",
          z: spClamp(l.z, -1, 1, 0),
          x: spClamp(l.x, -1.5, 1.5, 0),
          y: spClamp(l.y, -1.5, 1.5, 0),
          s: spClamp(l.s, 0.3, 3, 1.06),
          blur: spClamp(l.blur, 0, 12, 0),
          p: spClamp(l.p, 0, 2, 1),
          ...(fx ? { fx } : {}),
          ...(jb > 0 ? { jb, ...(Math.abs(jy - 0.5) > 0.001 ? { jy } : {}) } : {}),
        };
      })
      .filter(Boolean)
      .slice(0, 12);
    const zones = (Array.isArray(sp.zones) ? sp.zones : [])
      .filter((z) => z && typeof z === "object")
      .map((z) => ({
        x: spClamp(z.x, 0, 1, 0.5),
        y: spClamp(z.y, 0, 1, 0.5),
        rx: spClamp(z.rx, 0.03, 0.45, 0.14),
        ry: spClamp(z.ry, 0.03, 0.45, 0.1),
        s: spClamp(z.s, -2, 1.5, 1),
      }))
      .filter((z) => Math.abs(z.s) > 0.01)
      .slice(0, 4);
    const mode = sp.mode === "drag" ? "drag" : "gyro";
    if (!on && !layers.length && !zones.length && mode === "gyro" && art.z === 0.25 && art.p === 1 && !art.blur && bg.z === -0.65 && bg.p === 1 && !bg.blur) return null;
    return { on, ...(mode !== "gyro" ? { mode } : {}), art, bg, layers, ...(zones.length ? { zones } : {}) };
  }

  // 模型回来的卡（或旧卡、玩家改过的卡）：补上必有的字段、去掉空的
  function normalize(raw, meta = {}) {
    const c = migrate(raw && typeof raw === "object" ? U.clone(raw) : {});
    const arr = (v) => (Array.isArray(v) ? v : []);
    const s = (v, n) => U.str(v, n);
    const out = {
      format: "card-forge",
      v: 2,
      id: meta.id || U.uid(),
      created: meta.created || Date.now(),
      source: meta.source || { kind: "original", work: "", ask: "" },
      rarity: rar(c.rarity) || "SR",
      name: s(c.name, 40),
      title: s(c.title, 60),
      job: s(c.job, 20),
      tags: arr(c.tags).map((t) => s(t, 20)).filter(Boolean),
      stats: stats(c.stats),
      skills: arr(c.skills).map((x) => ({ n: s(x?.n, 30), t: s(x?.t, 6) || "主动", r: rar(x?.r), ...guessed(x), d: s(x?.d, 300) })).filter((x) => x.n),
      feats: arr(c.feats).map((x) => ({ n: s(x?.n, 30), r: rar(x?.r), ...guessed(x), d: s(x?.d, 800) })).filter((x) => x.n),
      figure: figure(c.figure),
      profile: merge(arr(c.profile).map(group)),
      speech: {
        self: arr(c.speech?.self).map((t) => s(t, 12)).filter(Boolean),
        callYou: arr(c.speech?.callYou).map((t) => s(t, 12)).filter(Boolean),
        habits: s(c.speech?.habits, 400),
        lines: arr(c.speech?.lines).map((t) => s(t, 300)).filter(Boolean),
      },
      bio: s(c.bio, 2000),
      persona: s(c.persona, 3000),
      art: null,
      ...((f) => (f ? { artFit: f } : {}))("artFit" in c ? fitOk(c.artFit) : fitOk(meta.artFit)),
      ...((f) => (f ? { bgFit: f } : {}))("bgFit" in c ? fitOk(c.bgFit) : fitOk(meta.bgFit)),
      ...((f) => (f ? { signFit: f } : {}))("signFit" in c ? fitOk(c.signFit) : fitOk(meta.signFit)),
      ...((x) => (x ? { spatial: x } : {}))("spatial" in c ? spatialOk(c.spatial) : spatialOk(meta.spatial)),
      ...((x) => (x ? { slab: x } : {}))("slab" in c ? slabOk(c.slab) : slabOk(meta.slab)),
      ...((x) => (x ? { slabPrev: x } : {}))("slabPrev" in c ? slabOk(c.slabPrev) : slabOk(meta.slabPrev)),
      ...((x) => (x ? { pre: x } : {}))(preOk("pre" in meta ? meta.pre : c.pre)),
      ...((x) => (x ? { from: x } : {}))(U.str("from" in meta ? meta.from : c.from, 40)),
      ...((x) => (x ? { back: x } : {}))(((b) => ["def", "eva00", "eva", "eva02", "mtg", "ua", "own"].includes(b) || /^lib:[a-z0-9]{4,24}$/.test(b))("back" in c ? c.back : meta.back) ? ("back" in c ? c.back : meta.back) : ""), // lib:id＝卡背库里的一张
      ...((x) => (x ? { foil: x } : {}))(["rainbow", "prism", "cross", "cosmos", "cosmos-lite", "cracked", "sunburst", "hex", "wave", "gold", "none"].includes("foil" in c ? c.foil : meta.foil) ? ("foil" in c ? c.foil : meta.foil) : ""),
      ...((x) => (x ? { border: x } : {}))(["fractured"].includes("border" in c ? c.border : meta.border) ? ("border" in c ? c.border : meta.border) : ""),
      ...((x) => (x && x !== "top" ? { popMode: x } : {}))(["top", "all", "inner", "none"].includes("popMode" in c ? c.popMode : meta.popMode) ? ("popMode" in c ? c.popMode : meta.popMode) : ""),
      ...(("cleanFace" in c ? c.cleanFace : meta.cleanFace) ? { cleanFace: true } : {}),
      ...((x) => (x ? { price: x } : {}))("price" in c ? priceOk(c.price) : priceOk(meta.price)),
      ...((x) => (x ? { realRar: x } : {}))(U.realRar.code("realRar" in c ? c.realRar : meta.realRar)), // 实卡罕贵度（系列表里的代号）
    };
    if (out.source?.opts) {
      const o = U.effOpts(out.source.opts);
      if (o.prof === "off") out.profile = out.profile.map(({ r, ...g }) => g);
    }
    return out;
  }

  // 少了的补上：一轮一轮补，补到齐为止（最多 MAX_FILL 轮）；哪一轮什么都没补上就不再试
  const MAX_FILL = 4;
  function addFill(card, add) {
    const c = U.clone(card);
    for (const x of (add.profile || []).map(group)) {
      if (!x.n || !x.s.length || !ALLOWED_CATS.has(x.c)) continue;
      const o = c.profile.find((y) => y.c === x.c && y.n === x.n);
      if (!o) c.profile.push(x);
    }
    if (!c.speech.lines.length) c.speech.lines = (add.lines || []).map((x) => U.str(x, 300)).filter(Boolean);
    for (const k of ["bio", "persona"]) if (!c[k] && add[k]) c[k] = U.str(add[k], 3000);
    if (!c.skills.length && add.skills) c.skills = normalize({ skills: add.skills }).skills;
    if (!c.stats.length && add.stats) c.stats = normalize({ stats: add.stats }).stats;
    if (add.figure && typeof add.figure === "object") {
      const f = { ...(c.figure || {}) }, got = figure(add.figure), guess = new Set(f.guess || []);
      for (const k of FIG) if ((f[k] == null || f[k] === "") && got[k] != null) (f[k] = got[k]), (got.guess || []).includes(k) && guess.add(k);
      if (guess.size) f.guess = [...guess];
      c.figure = f;
    }
    return normalize(c, c);
  }
  async function fillGaps(card, { onStep, onText, signal, onCard, onThought, onRetry } = {}) {
    let c = card;
    for (let round = 1; round <= MAX_FILL; round++) {
      const miss = C.gaps(c).missing;
      if (!miss.length) break;
      const batches = [miss.filter((m) => !m.startsWith("体格")), miss.filter((m) => m.startsWith("体格"))]
        .flatMap((b) => Array.from({ length: Math.ceil(b.length / 10) }, (_, i) => b.slice(i * 10, i * 10 + 10)));
      const before = miss.length;
      for (const need of batches) {
        onStep?.(`补齐少了的部分${round > 1 ? `（第 ${round} 轮）` : ""}：${need.slice(0, 3).join("、")}${need.length > 3 ? ` 等 ${need.length} 样` : ""}`);
        try {
          const add = await CF.gemini.run("fill", { user: player(), self: selfOf(c), focus: focusOf(c), theme: themeOf(c), pre: c.pre || "", cast: c.source?.cast || "", terms: terms(c), card: bare(c), need: { missing: need }, opts: optsOf(c) }, { onText, signal, onThought, onRetry });
          c = addFill(c, add);
          onCard?.(c);
        } catch (e) {
          if (e.name === "AbortError") throw e;
        }
      }
      if (C.gaps(c).missing.length >= before) break;
    }
    return c;
  }

  // 本地检查点出来的问题，一起改稿一次
  const count = (c) => c.profile.reduce((n, g) => n + g.s.length, 0);
  function problems(card) {
    return {
      hits: C.bannedHits(card),
      names: C.slopNames(card),
      descs: C.slopDesc(card).map(({ n, t }) => ({ n, t })),
      off: C.offTopic(card),
      dups: C.dupFigure(card),
      player: C.playerGroups(card, player(), selfOf(card)),
      game: C.gameTerms(card),
      refs: C.refDesc(card),
    };
  }
  async function review(card, { onStep, onText, signal, onThought, onRetry } = {}) {
    const p = problems(card);
    if (!Object.values(p).some((x) => x.length)) return card;
    onStep?.(p.hits.length || p.descs.length ? "改掉套话" : "整理档案");
    let c = card;
    try {
      const got = normalize(await CF.gemini.run("fix", { user: player(), self: selfOf(card), focus: focusOf(card), theme: themeOf(card), pre: card.pre || "", terms: terms(card), card: bare(card), ...p, opts: optsOf(card) }, { onText, signal, onThought, onRetry }), card);
      got.stats = card.stats;
      const may = p.descs.length + p.dups.length + p.refs.length + card.profile.filter((g) => p.player.includes(g.n)).reduce((n, g) => n + g.s.length, 0);
      if (count(got) >= count(card) - may && got.skills.length >= card.skills.length && got.feats.length >= card.feats.length) c = got;
    } catch (e) {
      if (e.name === "AbortError") throw e;
    }
    if (C.bannedHits(c).length) c = C.scrubCard(c);
    if (C.slopDesc(c).some((x) => !x.canon)) c = C.scrubDesc(c);
    if (C.refDesc(c).length) c = C.scrubRef(c);
    const pl = C.playerGroups(c, player(), selfOf(c));
    if (pl.length) c = { ...c, profile: c.profile.filter((g) => !(g.c === "关系" && pl.includes(g.n))) };
    return normalize(c, c);
  }

  async function polish(card, h) {
    h.onCard?.(card);
    let c = await fillGaps(card, h);
    c = await review(c, h);
    return c;
  }

  // 原作资料整理
  function cleanNotes(n, input = {}) {
    const o = n && typeof n === "object" ? n : {};
    const s = (v, k) => U.str(v, k);
    const item = (x) => (typeof x === "string" ? { text: s(x, 400), sure: true } : { text: s(x?.text, 400), sure: x?.sure !== false && x?.fan !== true, ...(x?.fan === true ? { fan: true } : {}) });
    return {
      known: o.known !== false,
      work: s(o.work, 60) || input.work || "",
      typed: s(o.typed, 60) || s(input.work, 60) || "",
      name: s(o.name, 40) || input.name || "",
      version: s(o.version, 200),
      age: s(o.age, 40) || "不明",
      player: s(o.player, 20).replace(/^(无|没有|不是|null|none|false)$/i, ""),
      sections: (Array.isArray(o.sections) ? o.sections : []).map((x) => ({ title: s(x?.title, 20) || "其他", items: (Array.isArray(x?.items) ? x.items : []).map(item).filter((i) => i.text) })).filter((x) => x.items.length),
      lines: (Array.isArray(o.lines) ? o.lines : []).map(item).filter((i) => i.text),
      terms: (Array.isArray(o.terms) ? o.terms : []).map((x) => (typeof x === "string" ? { n: s(x, 30), d: "", sure: true } : { n: s(x?.n, 30), d: s(x?.d, 200), sure: x?.sure !== false })).filter((x) => x.n),
      sources: (Array.isArray(o._sources) ? o._sources : []).filter((x) => /^https?:/.test(x?.uri || "")).map((x) => ({ uri: x.uri, title: s(x.title, 120) || x.uri })),
      searched: o._searched === true || (Array.isArray(o._sources) && o._sources.length > 0) || o.searched === true,
      queries: (Array.isArray(o._queries) ? o._queries : Array.isArray(o.queries) ? o.queries : []).map((q) => s(q, 80)).filter(Boolean).slice(0, 20),
    };
  }
  async function notes(input, opts = {}) {
    let r = await CF.gemini.run("notes", input, opts);
    const u = CF.gemini.use("notes");
    if (u.key && CF.gemini.canSearch(u.p, u.m) && !r._searched) {
      opts.onStep?.("它没去搜索，叫它先搜再写");
      try {
        const r2 = await CF.gemini.run("notes", { ...input, again: true }, opts);
        if (r2._searched || !r._searched) r = r2;
      } catch (e) {
        if (e.name === "AbortError") throw e;
      }
    }
    return cleanNotes(r, input);
  }

  // 原创卡的联网搜索
  async function world(input, opts = {}) {
    let r = await CF.gemini.run("world", input, opts);
    const u = CF.gemini.use("world");
    if (u.key && CF.gemini.canSearch(u.p, u.m) && !r._searched) {
      opts.onStep?.("它没去搜索，叫它先搜再写");
      try {
        const r2 = await CF.gemini.run("world", { ...input, again: true }, opts);
        if (r2._searched || !r._searched) r = r2;
      } catch (e) {
        if (e.name === "AbortError") throw e;
      }
    }
    return {
      items: (Array.isArray(r.items) ? r.items : []).map((x) => U.str(x?.text ?? x, 300)).filter(Boolean).slice(0, 60),
      terms: (Array.isArray(r.terms) ? r.terms : []).filter((t) => t?.n).slice(0, 80).map((t) => ({ n: U.str(t.n, 30), d: U.str(t.d, 200) })),
      sources: (r._sources || []).slice(0, 20),
    };
  }

  const bare = (c) => {
    const { id, created, source, art, format, v, pre, from, slab, slabPrev, price, artFit, bgFit, signFit, spatial, back, foil, ...body } = c;
    return { ...body, work: source?.work || "" };
  };

  // 系列：评级盒上写了系列就是它，没有就看照参考卡归进的系列 from，再没有是原作卡的作品名
  const seriesOf = (c) => String(c?.slab?.series || c?.from || (c?.source?.kind === "canon" ? c?.source?.work : "") || "").trim();
  // 实卡罕贵度：这张卡的代号在它系列表里的那一项（不在表里就是 null）
  const realOf = (c) => (c?.realRar ? U.realRar.get(seriesOf(c)).find((x) => x.c === c.realRar) || null : null);
  // 特效音效用哪一档：标了实卡罕贵度的照表上的档；没标的纯净卡照 SEC；其他照本体稀有度（抽卡概率不走这里）
  const fxRare = (c) => realOf(c)?.fx || (c?.cleanFace ? "SEC" : c?.rarity);

  async function make(input, { onStep, onText, signal, onCard, onThought, onRetry } = {}) {
    onStep?.("写卡");
    const self = input.mode === "canon" ? U.str(input.notes?.player, 20) : "";
    const theme = input.mode === "canon" ? U.str(input.theme, 200) : "";
    const focus = input.mode === "canon" ? U.str(input.focus, 100) : "";
    const pre = preOk(input.pre);
    const eo = U.effOpts(input.opts);
    const lock = { ...(input.lock || {}), ...(eo.fig ? { figure: figure(eo.fig) } : {}) };
    const raw = await CF.gemini.run("card", { ...input, focus, theme, pre, user: player(), self, lock, opts: { ...eo, fig: null }, ...(input.notes ? { notes: { ...input.notes, sources: undefined, queries: undefined, searched: undefined, ...(theme || pre ? { lines: undefined } : {}) } } : {}), world: input.mode === "original" && input.world ? { items: input.world.items, terms: input.world.terms } : undefined, ref: input.ref ? bare(input.ref) : undefined }, { onText, signal, onThought, onRetry });
    const typed = U.str(input.notes?.typed || input.work, 60).trim();
    const source = { kind: input.mode, work: input.mode === "canon" ? (typed || input.notes?.work || "") : "", ask: input.mode === "canon" ? `${typed || input.work} · ${pre ? pre + "·" : ""}${input.name}${focus ? ` · ${focus}` : ""}${theme ? ` · ${theme}` : ""}` : input.wish };
    let from = "";
    if (input.ref) {
      from = seriesOf(input.ref);
      const one = get(input.ref.id);
      if (!from && one) {
        from = U.str(CF.view?.fullName ? CF.view.fullName(one) : one.name, 40);
        put({ ...one, from });
      }
      source.ref = input.ref.id;
    }
    const refs = input.notes?.sources || (input.mode === "original" && input.world?.sources) || [];
    if (refs.length) source.refs = refs.slice(0, 20);
    const nt = (input.notes?.terms || (input.mode === "original" && input.world?.terms) || []).filter((t) => t?.n).slice(0, 80);
    if (input.opts) source.opts = { ...eo, fig: eo.fig };
    if (self) source.self = self;
    if (focus) source.focus = focus;
    if (theme) source.theme = theme;
    if (input.cast === "male" || input.cast === "monster") source.cast = input.cast;
    if (input.mode === "canon" && input.notes) source.notes = { work: U.str(input.work, 60), name: U.str(input.name, 60), ...(focus ? { focus } : {}), t: Date.now(), data: input.notes };
    if (nt.length) source.terms = nt.map((t) => ({ n: U.str(t.n, 30), d: U.str(t.d, 200), ...(t.sure === false ? { sure: false } : {}) }));
    let card = normalize({ ...raw, ...(input.lock || {}) }, { source, pre, ...(from ? { from } : {}) });
    card = pinFig(card);
    return anonymizePlayer(lift(await polish(card, { onStep, onText, signal, onThought, onRetry, onCard: onCard && ((c) => onCard(lift(c))) })));
  }

  async function rewrite(card, ask, { onStep, onText, signal, onThought, onRetry, onCard } = {}) {
    onStep?.("照你的话改");
    const raw = await CF.gemini.run("edit", { user: player(), self: selfOf(card), focus: focusOf(card), theme: themeOf(card), pre: card.pre || "", terms: terms(card), card: bare(card), ask, opts: optsOf(card) }, { onText, signal, onThought, onRetry });
    let c = normalize(raw, card);
    if (!standard(card.stats) && card.stats.length) c.stats = card.stats;
    onCard?.(lift(c, false));
    return anonymizePlayer(lift(await review(c, { onStep, onText, signal, onThought, onRetry }), false));
  }

  // 把指定玩家名统一换回通用占位词「玩家」（展示时再按当前客户端设置动态渲染），避免卡数据里写死个人称呼
  function anonymizePlayer(card, targetName = player()) {
    const u = U.str(targetName, 20);
    if (!u || u === "玩家") return U.clone(card);
    const c = U.clone(card);
    const sub = (t) => (typeof t === "string" ? t.split(u).join("玩家") : t);
    for (const k of ["title", "bio", "persona"]) if (c[k]) c[k] = sub(c[k]);
    if (c.speech) {
      if (Array.isArray(c.speech.callYou)) c.speech.callYou = c.speech.callYou.map(sub);
      if (c.speech.habits) c.speech.habits = sub(c.speech.habits);
      if (Array.isArray(c.speech.lines)) c.speech.lines = c.speech.lines.map(sub);
    }
    for (const x of c.skills || []) if (x?.d) x.d = sub(x.d);
    for (const x of c.feats || []) if (x?.d) x.d = sub(x.d);
    for (const g of c.profile || []) for (const s of g?.s || []) if (s?.t) s.t = sub(s.t);
    return c;
  }
  // 批量把当前存档所有老卡里写死的旧玩家名统一换回「玩家」
  function replacePlayerName(oldName) {
    const u = U.str(oldName, 20);
    if (!u || u === "玩家") return 0;
    const list = all();
    let changed = 0;
    const out = list.map((c) => {
      const next = anonymizePlayer(c, u);
      if (JSON.stringify(next) !== JSON.stringify(c)) {
        changed++;
        return next;
      }
      return c;
    });
    if (changed) save(out);
    return changed;
  }

  // 导出、导入（只有自己的 JSON；立绘不在里面）
  const exportJSON = (ids) => ({ format: "card-forge", v: 2, t: Date.now(), cards: all().filter((c) => !ids || ids.includes(c.id)).map((c) => anonymizePlayer(c)) });
  function importJSON(o) {
    const list = Array.isArray(o) ? o : o?.cards || (o?.name ? [o] : null);
    if (!list) throw new Error("没找到卡");
    let n = 0;
    const have = all();
    for (const raw of list) {
      if (!raw || typeof raw !== "object" || !raw.name) continue;
      const c = cleanCard(raw);
      const card = normalize(c, { id: have.some((x) => x.id === c.id) ? U.uid() : c.id || U.uid(), created: c.created, source: c.source });
      put(card);
      n++;
    }
    return n;
  }

  // ── 传到别的设备：整张卡（连立绘，缩小过）压成一串字，直接复制；不经过任何服务器 ──
  //   格式：WTCG1.<base64url( deflate-raw( JSON {f, v, card, art} ) )>；链接是网址后面接 #c=<同一串>
  const PREFIX = "WTCG1.";
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64 = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const zip = async (u8, how) => {
    if (typeof CompressionStream === "undefined") return how === "c" ? u8 : null;
    const st = new Blob([u8]).stream().pipeThrough(how === "c" ? new CompressionStream("deflate-raw") : new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(st).arrayBuffer());
  };
  // 立绘缩到长边 720px：有透明的（出框）存 webp/png，不透明的存 jpeg
  async function shrinkArt(blob, max = 720) {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    const g = cv.getContext("2d");
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    const px = g.getImageData(0, 0, cv.width, cv.height).data;
    let alpha = false;
    for (let i = 3; i < px.length; i += 4 * 37) if (px[i] < 250) { alpha = true; break; }
    const webp = cv.toDataURL("image/webp", 0.82);
    if (webp.startsWith("data:image/webp")) return webp;
    return alpha ? cv.toDataURL("image/png") : cv.toDataURL("image/jpeg", 0.82);
  }
  async function pack(id, { art = true } = {}) {
    const card = get(id);
    if (!card) throw new Error("找不到这张卡");
    let pic = null, bg = null, sign = null, sp = null;
    if (art && CF.art?.url) {
      const u = await CF.art.url(id);
      if (u) pic = await shrinkArt(await (await fetch(u)).blob());
      const b = await CF.art.url(id + "#bg"); // 出框卡的背景
      if (b) bg = await shrinkArt(await (await fetch(b)).blob());
      const g = await CF.art.url(id + "#sign"); // 烫金签名
      if (g) sign = await shrinkArt(await (await fetch(g)).blob());
      for (const l of card.spatial?.layers || []) {
        const lu = await CF.art.url(id + "#sp:" + l.id);
        if (lu) ((sp ||= {}), (sp[l.id] = await shrinkArt(await (await fetch(lu)).blob())));
      }
    }
    const raw = new TextEncoder().encode(JSON.stringify({ f: "card-forge", v: 1, card: anonymizePlayer(card), art: pic, ...(bg ? { bg } : {}), ...(sign ? { sign } : {}), ...(sp ? { sp } : {}) }));
    const z = await zip(raw, "c");
    return PREFIX + (z === raw ? "0" : "1") + b64(z);
  }
  // 收卡：贴上链接或那一串字都认；回传还没存的卡和立绘（让玩家先看一眼再收）
  async function unpack(text) {
    const t = String(text || "").trim();
    const m = t.match(/(?:#c=|^)WTCG1\.([01])([A-Za-z0-9_-]+)/) || t.match(/WTCG1\.([01])([A-Za-z0-9_-]+)/);
    if (!m) throw new Error("这不是 Waifu TCG 的卡");
    let u8 = unb64(m[2]);
    if (m[1] === "1") {
      u8 = await zip(u8, "d");
      if (!u8) throw new Error("这个浏览器打不开压缩过的卡");
    }
    const o = JSON.parse(new TextDecoder().decode(u8));
    if (!o?.card?.name) throw new Error("这不是 Waifu TCG 的卡");
    const pic = (x) => (typeof x === "string" && x.startsWith("data:image/") ? x : null);
    let sp = null;
    if (o.sp && typeof o.sp === "object") {
      for (const [k, v] of Object.entries(o.sp)) if (pic(v)) ((sp ||= {}), (sp[k] = v));
    }
    return { card: o.card, art: pic(o.art), bg: pic(o.bg), sign: pic(o.sign), sp };
  }
  // 收下：同一张卡（同 id）已经在收藏里就当新的一张，不盖掉
  // 复制一张：内容整张照抄，新的 id、建立时间；立绘也复制一份；装在评级盒里的换一个新编号（两张盒子不会同号）
  async function copy(id) {
    const c = get(id);
    if (!c) return null;
    const src = U.clone(c);
    if (src.slab) src.slab = { ...src.slab, cert: newCert() };
    const n = normalize(src, { ...c, id: U.uid(), created: Date.now() });
    const keys = ["", "#bg", "#sign", "#back", ...(c.spatial?.layers || []).map((l) => "#sp:" + l.id)];
    for (const k of keys) { // 立绘、背景、烫金签名、空间图层
      const u = CF.art?.url && (await CF.art.url(id + k));
      if (u) await CF.art.put(n.id + k, await (await fetch(u)).blob());
    }
    return put(n);
  }
  async function receive({ card, art, bg, sign, sp }) {
    const have = all();
    const clean = cleanCard(card);
    const c = normalize(clean, { id: have.some((x) => x.id === clean.id) ? U.uid() : clean.id || U.uid(), created: clean.created, source: clean.source });
    if (art && CF.art?.put) await CF.art.put(c.id, await (await fetch(art)).blob());
    if (bg && CF.art?.put) await CF.art.put(c.id + "#bg", await (await fetch(bg)).blob());
    if (sign && CF.art?.put) await CF.art.put(c.id + "#sign", await (await fetch(sign)).blob());
    if (sp && CF.art?.put) {
      for (const [lid, data] of Object.entries(sp)) {
        if (typeof data === "string" && data.startsWith("data:image/")) await CF.art.put(c.id + "#sp:" + lid, await (await fetch(data)).blob());
      }
    }
    return put(c);
  }

  // ── 无损卡牌包（.wtcg.zip，标准 ZIP STORE 模式，零依赖）：原图立绘、背景、签名、空间场景全部分层原样打包，零压缩、零缩水 ──
  const SAFE_NOTE_CATS = new Set(["身份", "外貌", "体型", "身材", "性格", "能力与招式", "经历", "人际关系", "说话方式", "喜好与厌恶", "其他"]);
  function cleanCard(card) {
    const c = U.clone(card);
    if (Array.isArray(c.profile)) c.profile = c.profile.filter((g) => ALLOWED_CATS.has(g?.c || ""));
    if (c.figure) c.figure = figure(c.figure);
    if (c.stats) c.stats = stats(c.stats);
    delete c.adult;
    if (c.source?.opts) {
      c.source = { ...c.source, opts: U.opts(c.source.opts) };
    }
    if (c.source?.notes?.data?.sections && Array.isArray(c.source.notes.data.sections)) {
      c.source.notes.data.sections = c.source.notes.data.sections.filter((sec) => SAFE_NOTE_CATS.has(sec?.title || ""));
    }
    if (c.source?.notes?.data?.items && Array.isArray(c.source.notes.data.items)) {
      c.source.notes.data.items = c.source.notes.data.items.filter((it) => ALLOWED_CATS.has(it?.c || ""));
    }
    return c;
  }

  // 标准 CRC32 与 ZIP 打包/解包（STORE 原样封装，兼容 macOS/Windows/iOS 文件/Python zipfile；读取同时兼容 STORE 和 DEFLATE）
  const CRC_T = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();
  const crc32 = (u8) => {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  function makeZip(entries) {
    // entries: [{ name: string, data: Uint8Array }]
    const enc = new TextEncoder();
    const parts = [], cds = [];
    let off = 0;
    for (const { name, data } of entries) {
      const nb = enc.encode(name), crc = crc32(data), len = data.length;
      const lf = new Uint8Array(30 + nb.length);
      const lv = new DataView(lf.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 文件名
      lv.setUint16(8, 0, true); // STORE 无损原样
      lv.setUint32(14, crc, true);
      lv.setUint32(18, len, true);
      lv.setUint32(22, len, true);
      lv.setUint16(26, nb.length, true);
      lf.set(nb, 30);
      parts.push(lf, data);

      const cd = new Uint8Array(46 + nb.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, len, true);
      cv.setUint32(24, len, true);
      cv.setUint16(28, nb.length, true);
      cv.setUint32(42, off, true);
      cd.set(nb, 46);
      cds.push(cd);
      off += lf.length + len;
    }
    const cdSize = cds.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, off, true);
    // 直接把一段段交给 Blob 去拼，不在 JS 里再复制出一整份（整包立绘很大，手机上省一倍内存）
    return [...parts, ...cds, eocd];
  }
  async function readZip(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("这不是有效的 ZIP 文件");
    const count = dv.getUint16(eocd + 10, true);
    let pos = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    const map = new Map();
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) throw new Error("ZIP 目录损坏");
      const method = dv.getUint16(pos + 10, true);
      const compSize = dv.getUint32(pos + 20, true);
      const nameLen = dv.getUint16(pos + 28, true);
      const extraLen = dv.getUint16(pos + 30, true);
      const commLen = dv.getUint16(pos + 32, true);
      const localOff = dv.getUint32(pos + 42, true);
      const name = dec.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commLen;
      if (name.endsWith("/")) continue;
      if (dv.getUint32(localOff, true) !== 0x04034b50) throw new Error("ZIP 条目损坏");
      const lName = dv.getUint16(localOff + 26, true), lExtra = dv.getUint16(localOff + 28, true);
      const start = localOff + 30 + lName + lExtra;
      const slice = u8.subarray(start, start + compSize);
      if (method === 0) map.set(name, slice);
      else if (method === 8) {
        const raw = await zip(slice, "d");
        if (!raw) throw new Error("这个浏览器不支持解压此 ZIP");
        map.set(name, raw);
      }
    }
    return map;
  }

  const extOf = (mime) => ({ "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg", "image/gif": "gif", "image/avif": "avif" }[mime] || "bin");
  async function readArtBytes(key) {
    if (!CF.art?.url) return null;
    const u = await CF.art.url(key).catch(() => null);
    if (!u) return null;
    const b = await (await fetch(u)).blob();
    return { u8: new Uint8Array(await b.arrayBuffer()), type: b.type || "application/octet-stream" };
  }
  async function exportZip(ids) {
    const list = all().filter((c) => !ids || ids.includes(c.id));
    if (!list.length) throw new Error("没有可导出的卡");
    const cards = list.map((c) => anonymizePlayer(cleanCard(c)));
    const entries = [], assets = [];
    // 卡背库的图：用到的跟着卡走（写成那张卡自己的卡背，收的人那边再收进库里）；跟随默认的卡带上这边的默认卡背
    const B = CF.backs, libOf = (k) => (B?.idOf(k) ? readArtBytes(B.key(B.idOf(k))) : null);
    const nOf = (k) => B?.list().find((x) => x.id === B.idOf(k))?.n || ""; // 自己取过的名字（没取过的不带，收的人那边照顺序叫）
    const d = B?.def?.();
    const globalBack = d && !B.idOf(d) ? null : (await libOf(d)) || (await readArtBytes("__back__"));
    for (const c of cards) {
      if (!c.back && d && !B.idOf(d)) c.back = d; // 默认是预设的：照样写进卡里
      const slots = [
        ["", "art"],
        ["#bg", "bg"],
        ["#sign", "sign"],
        ["#back", "back"],
        ...(c.spatial?.layers || []).map((l) => ["#sp:" + l.id, "sp_" + l.id]),
      ];
      let hasOwnBack = false;
      for (const [sfx, tag] of slots) {
        const got = await readArtBytes(c.id + sfx);
        if (!got) continue;
        if (sfx === "#back") hasOwnBack = true;
        const path = `assets/${c.id}/${tag}.${extOf(got.type)}`;
        entries.push({ name: path, data: got.u8 });
        assets.push({ cardId: c.id, sfx, path, type: got.type });
      }
      const lib = !hasOwnBack && B?.idOf(c.back) ? await libOf(c.back) : null;
      const give = lib || (!hasOwnBack && (c.back === "own" || !c.back) ? globalBack : null);
      if (give) {
        const path = `assets/${c.id}/back.${extOf(give.type)}`;
        entries.push({ name: path, data: give.u8 });
        assets.push({ cardId: c.id, sfx: "#back", path, type: give.type, ...((n) => (n ? { n } : {}))(B && (lib || globalBack === give) ? nOf(lib ? c.back : d) : "") });
        c.back = "own";
      } else if (B?.idOf(c.back)) delete c.back;
    }
    // 整份备份（没指定哪几张）：卡背库里没卡在用的也带上
    if (!ids && B) {
      for (const x of B.list()) {
        const got = await readArtBytes(B.key(x.id));
        if (!got) continue;
        const path = `assets/__lib__/${x.id}.${extOf(got.type)}`;
        entries.push({ name: path, data: got.u8 });
        assets.push({ cardId: "__lib__", path, type: got.type, ...(x.n ? { n: x.n } : {}) });
      }
    }
    const backNames = !ids && U.store.get("cf.backNames"); // 整份备份：预设卡背改过的名字也带上
    const shelves = !ids && CF.shelves ? CF.shelves.dump() : []; // 整份备份：展示柜也带上
    // 卡用到的系列罕贵度表跟着走（内置表也带，旧版 app 收到照样有）
    const realRar = {};
    for (const c of cards) {
      const k = U.realRar.key(seriesOf(c)), t = k && !realRar[k] && U.realRar.get(k);
      if (t?.length) realRar[k] = t;
    }
    const manifest = { format: "card-forge-bundle", v: 1, t: Date.now(), cards, assets, ...(backNames && Object.keys(backNames).length ? { backNames } : {}), ...(shelves.length ? { shelves } : {}), ...(Object.keys(realRar).length ? { realRar } : {}) };
    entries.unshift({ name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(manifest)) });
    return new Blob(makeZip(entries), { type: "application/zip" });
  }
  async function importZip(buf) {
    const files = await readZip(buf);
    const mfBytes = files.get("manifest.json");
    if (!mfBytes) throw new Error("这不是 Waifu TCG 的卡牌包");
    const mf = JSON.parse(new TextDecoder().decode(mfBytes));
    if (mf?.format !== "card-forge-bundle" || !Array.isArray(mf.cards)) throw new Error("这不是 Waifu TCG 的卡牌包");
    const have = all();
    const idMap = new Map();
    const imported = [];
    for (const raw of mf.cards) {
      if (!raw || typeof raw !== "object" || !raw.name) continue;
      const src = cleanCard(raw);
      const newId = have.some((x) => x.id === src.id) || imported.some((x) => x.id === src.id) ? U.uid() : src.id || U.uid();
      idMap.set(raw.id, newId);
      const card = normalize(src, { id: newId, created: src.created, source: src.source });
      put(card);
      imported.push(card);
    }
    if (mf.realRar && typeof mf.realRar === "object") for (const [k, t] of Object.entries(mf.realRar)) U.realRar.merge(k, t);
    if (mf.shelves && CF.shelves) CF.shelves.load(mf.shelves, idMap);
    if (mf.backNames && typeof mf.backNames === "object" && CF.backs) {
      const have = U.store.get("cf.backNames") || {};
      for (const [k, n] of Object.entries(mf.backNames)) if (typeof n === "string" && !have[k]) CF.backs.rename(k, n);
    }
    const backMap = {};
    if (CF.art?.put && Array.isArray(mf.assets)) {
      for (const a of mf.assets) {
        const data = files.get(a.path);
        if (!data) continue;
        const b = new Blob([data], { type: a.type || "application/octet-stream" });
        if (a.cardId === "__lib__") {
          await CF.backs?.add(b, { n: a.n });
          continue;
        }
        // 卡自己的卡背：收进卡背库（带着名字），卡就用库里那张
        if (a.sfx === "#back" && CF.backs && idMap.get(a.cardId)) {
          const nid = idMap.get(a.cardId), c = imported.find((x) => x.id === nid);
          const { id } = await CF.backs.add(b, { n: a.n });
          if (c && (!c.back || c.back === "own")) backMap[nid] = CF.backs.ref(id);
          continue;
        }
        if (a.cardId === "__back__") {
          for (const c of imported) if (c.back === "own" || !c.back) await CF.art.put(c.id + "#back", b);
          const cur = CF.art.url && (await CF.art.url("__back__").catch(() => null));
          if (!cur) await CF.art.put("__back__", b);
          continue;
        }
        const nid = idMap.get(a.cardId);
        if (nid) await CF.art.put(nid + (a.sfx || ""), b);
      }
    }
    if (Object.keys(backMap).length) {
      setBacks(backMap);
      for (const c of imported) if (backMap[c.id]) c.back = backMap[c.id];
    }
    await CF.backs?.adopt().catch(() => {}); // 旧格式带来的全局卡背也收进卡背库
    return imported;
  }

  if (typeof setTimeout === "function") setTimeout(sweepTrash, 1500);
  return { all, get, put, setBacks, remove, removeSoft, removeSoftMany, removeAll, replacePlayerName, anonymizePlayer, lift, pack, unpack, receive, copy, slabLabel, newCert, normalize, migrate, problems, stats, standard, cleanNotes, notes, world, seriesOf, realOf, fxRare, make, rewrite, polish, exportJSON, importJSON, cleanCard, exportZip, importZip };
})();
