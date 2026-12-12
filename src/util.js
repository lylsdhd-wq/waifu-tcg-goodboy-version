// 公用的小工具：命名空间、本地存储、立绘存储（IndexedDB）、建元素、线条图示
window.CF = window.CF || {};
CF.rev = CF.rev || 0; // 收藏、立绘改过几次（app 换页时判断留着的旧页还能不能用）

CF.util = (() => {
  const memo = new Map(); // 键 → { 存的字串, 解析好的值 }（store.peek 用）
  const store = {
    get(k, fallback = null) {
      try {
        const v = localStorage.getItem(k);
        return v == null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    // 只读的快取：同一个值只解析一次（收藏页每张卡都要查小图表、封包名单、整份收藏，以前一次刷新解析几十上百次）。
    //   拿到的东西不能改（要改用 get 拿一份新的再 set）；存的字串变了（自己 set、别的分页改了）就重新解析
    peek(k, fallback = null) {
      try {
        const raw = localStorage.getItem(k);
        if (raw == null) return fallback;
        const m = memo.get(k);
        if (m && m.raw === raw) return m.val;
        const val = JSON.parse(raw);
        memo.set(k, { raw, val });
        return val;
      } catch (e) {
        return fallback;
      }
    },
    set(k, v) {
      memo.delete(k);
      try {
        localStorage.setItem(k, JSON.stringify(v));
        return true;
      } catch (e) {
        return false;
      }
    },
    del(k) {
      memo.delete(k);
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    },
  };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const str = (v, n = 4000) => (typeof v === "string" ? v : v == null ? "" : String(v)).trim().slice(0, n);
  // 稀有度从低到高；也能在编辑页自己写别的
  const RARITY = ["N", "R", "SR", "SSR", "UR", "LR", "SP", "SSP", "SEC"];
  // 八项属性：所有角色同一套
  const STATS = [
    ["str", "力量"], ["agi", "敏捷"], ["con", "体质"], ["int", "智力"],
    ["spi", "精神"], ["pow", "异能"], ["cha", "魅力"], ["luck", "幸运"],
  ];
  // 档案的分类，照这个顺序排
  const SECTIONS = ["外貌", "性格", "能力", "习惯", "喜好", "厌恶", "关系"];
  const HOT = ["外貌"];

  // ── 抽卡时玩家选的（存在卡的 source.opts，补齐、改稿、改写都照它） ──
  //   prof 档案稀有度：off 不标、canon 照原作、up 拔高；role 她是你的谁；feel 她对你的感情；parts 一定要写的外貌特征
  const PICK_PARTS = [];
  const SEX_PARTS = [];
  const KINKS = [];
  const ROLES = [];
  const FEELS = [];
  const THEMES = [["sakura", "夜樱", "SAKURA NIGHT"], ["chrome", "液态铬", "LIQUID CHROME"], ["acid", "酸性", "ACID"], ["noir", "黑金", "NOIR GOLD"], ["cream", "奶霜", "CREAM"], ["glacier", "冰川", "GLACIER"], ["washi", "和纸", "WASHI"], ["matcha", "抹茶", "MATCHA"], ["abyss", "深海", "ABYSS"], ["oled", "纯黑", "OLED"], ["auto", "跟随系统", "AUTO"]];
  const OPTS = { prof: "canon", heat: 0, role: "", feel: "", parts: [], want: [], avoid: [], fig: null };
  const CUPS = [];
  const FIG_RANGE = { h: [120, 220], kg: [30, 120] };
  const FIG_DEF = { h: 160, kg: 50 };
  function figOk(f) {
    if (!f || typeof f !== "object") return null;
    f = { ...FIG_DEF, ...f };
    const o = {};
    for (const [k, [lo, hi]] of Object.entries(FIG_RANGE)) {
      if (!Number.isFinite(+f[k])) return null;
      o[k] = Math.min(hi, Math.max(lo, Math.round(+f[k])));
    }
    return o;
  }
  const shape = () => "";
  const isSexPart = () => false;
  const RENAME = {};
  function opts(o) {
    const x = o && typeof o === "object" ? o : {};
    const list = (v) => [...new Set((Array.isArray(v) ? v : []).map((t) => str(t, 12).replace(/[\s,，、。]+/g, "")).filter(Boolean))].slice(0, 20);
    return {
      prof: ["off", "canon", "up"].includes(x.prof) ? x.prof : OPTS.prof,
      heat: 0,
      role: str(x.role, 20),
      feel: str(x.feel, 20),
      parts: list(x.parts),
      want: [],
      avoid: [],
      fig: figOk(x.fig),
    };
  }
  function effOpts(o) {
    return opts(o);
  }
  // PSAC 评级盒的系列：玩家装盒时当场建，只存名字（大写英文），存在 cf.series
  const series = {
    all: () => (store.get("cf.series") || []).filter((x) => typeof x === "string" && x),
    add(name) {
      const n = str(name, 40).toUpperCase().replace(/\s+/g, " ").trim();
      if (!n) return "";
      const list = series.all();
      if (!list.includes(n)) store.set("cf.series", [...list, n]);
      return n;
    },
  };
  // 实卡罕贵度：每个系列一张表（从高到低的代号，每个代号对一档本体特效音效 fx），只管显示和特效音效，不管抽卡概率。
  //   内置表跟着 app 走（不用导入就有）；自己改过的表存在 cf.realRar（{ 系列: [{ c, fx }] }），盖过内置表
  const BD2 = [
    ["AGR", "SEC"], ["SEC", "SEC"], ["SSP", "SSP"], ["SP", "SP"], ["RRR", "LR"], ["SR", "SR"], ["RR", "R"], ["R", "R"], ["U", "N"], ["C", "N"], ["CR", "R"],
    ["TSP", "SP"], ["TDP", "SSR"], ["TD", "N"],
    ["PR+", "SEC"], ["PR", "SSR"],
  ].map(([c, fx]) => ({ c, fx }));
  const RR_BUILTIN = { "BROWN DUST II": BD2 };
  // 卡号 → 代号（给没标的旧卡自动补用）：官方卡表逐张核对过的号，加上预组固定的 T 号规则（无后缀 TD、S＝TDP、SP＝TSP，照卡面印的）
  const RR_NUM = {
    "BROWN DUST II": (n) =>
      ({ "077": "RR", "077S": "SR", "077SP": "SP", "077EX": "SEC", P02S: "PR", P02EX: "PR+", "122S": "PR" })[n] ||
      ((m) => (m ? { "": "TD", S: "TDP", SP: "TSP" }[m[1]] : ""))(/^T\d+([A-Z]*)$/.exec(n)) || "",
  };
  // 改过名的代号（旧名 → 新名）：读收藏时把卡和自己的表跟着换一次
  const RR_RENAME = { "BROWN DUST II": { TDSP: "TSP" } };
  const RR_ALIAS = { "BROWN DUST 2": "BROWN DUST II", BROWNDUST2: "BROWN DUST II", BD2: "BROWN DUST II", "ブラウンダスト2": "BROWN DUST II" };
  const rrKey = (name) => ((k) => RR_ALIAS[k] || k)(str(name, 40).toUpperCase().replace(/\s+/g, " "));
  const rrCode = (v) => str(v, 12).toUpperCase().replace(/\s+/g, "");
  const rrList = (list) => {
    const out = [], seen = new Set();
    for (const x of Array.isArray(list) ? list : []) {
      const c = rrCode(x?.c);
      if (!c || seen.has(c)) continue;
      seen.add(c);
      out.push({ c, fx: RARITY.includes(x?.fx) ? x.fx : "SR" });
    }
    return out.slice(0, 40);
  };
  const realRar = {
    key: rrKey,
    code: rrCode,
    builtin: (name) => !!RR_BUILTIN[rrKey(name)],
    // 这个系列的表（新的一份，可以改）；没有就是空的
    get(name) {
      const k = rrKey(name);
      if (!k) return [];
      const own = (store.peek("cf.realRar") || {})[k];
      return clone(own ? rrList(own) : RR_BUILTIN[k] || []);
    },
    set(name, list) {
      const k = rrKey(name);
      if (!k) return;
      const all = store.get("cf.realRar") || {};
      all[k] = rrList(list);
      store.set("cf.realRar", all);
    },
    // 改回内置表（自己那份拿掉）；回传拿掉的那份，撤销用
    reset(name) {
      const k = rrKey(name), all = store.get("cf.realRar") || {}, was = all[k];
      delete all[k];
      store.set("cf.realRar", all);
      return was || null;
    },
    own: (name) => !!(store.peek("cf.realRar") || {})[rrKey(name)],
    // 换掉改过名的代号：给一张卡（回新代号或 ""）；不给卡就把自己的表里的旧名换掉
    renamed(name, code) {
      const map = RR_RENAME[rrKey(name)];
      return (map && map[code]) || "";
    },
    renameOwn() {
      const all = store.get("cf.realRar") || {};
      let hit = false;
      for (const [k, map] of Object.entries(RR_RENAME)) {
        if (!all[k]) continue;
        all[k] = rrList(all[k].map((x) => (map[rrCode(x?.c)] ? { ...x, c: map[rrCode(x.c)] } : x)));
        hit = true;
      }
      if (hit) store.set("cf.realRar", all);
    },
    // 按卡名里的卡号猜代号：卡号后面写的代号在表里就用它，不在就查 RR_NUM；都没有回 ""
    guess(name, title) {
      const k = rrKey(name), t = realRar.get(k);
      if (!t.length) return "";
      const m = /[A-Z0-9]+\/[A-Z0-9]+-([A-Z0-9]+)(?:\s+(\S+))?/.exec(str(title, 80).toUpperCase());
      if (!m) return "";
      const has = (c) => (c && t.some((x) => x.c === c) ? c : "");
      return has(rrCode(m[2])) || has(RR_NUM[k]?.(m[1]) || "");
    },
    // 卡包带来的表：本机有的照本机的顺序，只把没有的代号接在后面
    merge(name, list) {
      const k = rrKey(name), add = rrList(list);
      if (!k || !add.length) return;
      const have = realRar.get(k);
      const more = add.filter((x) => !have.some((h) => h.c === x.c));
      if (!more.length && have.length) return;
      realRar.set(k, [...have, ...more]);
    },
  };
  return { store, el, uid, clone, str, series, realRar, THEMES, RARITY, STATS, SECTIONS, HOT, PICK_PARTS, SEX_PARTS, isSexPart, KINKS, ROLES, FEELS, OPTS, RENAME, CUPS, FIG_RANGE, figOk, shape, opts, effOpts };
})();

// 立绘：图片太大放不进 localStorage，存在 IndexedDB（卡的 id → Blob）
CF.art = (() => {
  let dbp = null;
  const db = () =>
    (dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open("card-forge", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("art");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction("art", mode);
      const req = fn(t.objectStore("art"));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  };
  const urls = new Map();
  const inflight = new Map();
  const dropUrl = (id) => {
    inflight.delete(id);
    const old = urls.get(id);
    urls.delete(id);
    if (old && typeof URL !== "undefined" && URL.revokeObjectURL) setTimeout(() => URL.revokeObjectURL(old), 1500);
  };
  // 超大图按长边缩放到上限以内，防止 iPhone Safari 同时解码多张 4K/8K 原图时爆显存崩溃；未超限的图片原样返回（无损）
  async function slim(blob, { max = 2048 } = {}) {
    if (!blob || typeof document === "undefined" || !blob.type?.startsWith("image/") || blob.type === "image/svg+xml") return blob;
    let src = null, isBm = false, u = null;
    try {
      if (typeof createImageBitmap === "function") {
        src = await createImageBitmap(blob);
        isBm = true;
      } else {
        u = URL.createObjectURL(blob);
        src = await new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = u;
        });
      }
      const w = src.width || src.naturalWidth || 0;
      const h = src.height || src.naturalHeight || 0;
      if (!w || !h || Math.max(w, h) <= max) return blob;
      const k = max / Math.max(w, h);
      const nw = Math.max(1, Math.round(w * k));
      const nh = Math.max(1, Math.round(h * k));
      const cv = Object.assign(document.createElement("canvas"), { width: nw, height: nh });
      const g = cv.getContext("2d");
      if (!g) return blob;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(src, 0, 0, nw, nh);
      // 先释放源图再编码输出，压低峰值内存
      if (isBm) { src.close?.(); src = null; }
      if (u) { URL.revokeObjectURL(u); u = null; }
      const mime = blob.type === "image/jpeg" ? "image/jpeg" : "image/png";
      const out = await new Promise((res) => cv.toBlob(res, mime, mime === "image/jpeg" ? 0.92 : undefined));
      cv.width = cv.height = 0;
      return out || blob;
    } catch {
      return blob;
    } finally {
      if (isBm && src) src.close?.();
      if (u) URL.revokeObjectURL(u);
    }
  }
  return {
    slim,
    put: (id, blob) => (dropUrl(id), CF.rev++, tx("readwrite", (s) => s.put(blob, id))),
    del: (id) => (dropUrl(id), CF.rev++, tx("readwrite", (s) => s.delete(id))),
    // 存的图多大（没有是 0）：静态小图拿它判断立绘换过没有
    stamp: (id) => tx("readonly", (s) => s.get(id)).then((b) => b?.size || 0, () => 0),
    get: (id) => tx("readonly", (s) => s.get(id)).catch(() => null), // 存的原档（换图没存时拿来还原）
    keys: () => tx("readonly", (s) => s.getAllKeys()).catch(() => null), // 存了哪些图（只拿名字，不读图）
    peek: (id) => urls.get(id), // 已经拿过的网址（同步），没拿过是 undefined
    async url(id) {
      if (urls.has(id)) return urls.get(id);
      if (inflight.has(id)) return inflight.get(id);
      const p = tx("readonly", (s) => s.get(id))
        .catch(() => null)
        .then((b) => {
          inflight.delete(id);
          if (urls.has(id)) return urls.get(id);
          const u = b ? URL.createObjectURL(b) : null;
          urls.set(id, u);
          return u;
        });
      inflight.set(id, p);
      return p;
    },
  };
})();

// 卡背库：玩家上传的卡背都收在这里，所有卡共用。
//   名单存 cf.backs = [{ id, h（图的指纹，同一张图只存一份）, at }]；图在 CF.art 的「__back__:id」，
//   挑选用的小图在「__back__:id#t」（长边 480，格子里不用解 2048 的大图）。
//   卡的 back 写 "lib:id"；默认卡背存 cf.backDef（预设的 k 或 "lib:id"，没设过＝预设「默认」）。
//   旧版的东西（全局自己的 __back__、单卡自己的 id#back）开机后收进库里（adopt），之后就不再有
CF.backs = (() => {
  const U = CF.util;
  const LIST = "cf.backs", DEF = "cf.backDef";
  const key = (id) => "__back__:" + id;
  const tkey = (id) => key(id) + "#t";
  const list = () => (U.store.peek(LIST) || []).filter((x) => x && x.id);
  const has = (id) => list().some((x) => x.id === id);
  const ref = (id) => "lib:" + id;
  const idOf = (k) => (typeof k === "string" && k.startsWith("lib:") ? k.slice(4) : "");
  const def = () => {
    const d = U.store.get(DEF);
    return typeof d === "string" && d && (!idOf(d) || has(idOf(d))) ? d : null;
  };
  const setDef = (k) => {
    if (k && k !== "def") U.store.set(DEF, k);
    else U.store.del(DEF);
    CF.rev = (CF.rev || 0) + 1;
  };
  // 图的指纹：内容一样的图（同一张传两次）只存一份
  async function digest(blob) {
    const buf = await blob.arrayBuffer();
    try {
      if (typeof crypto !== "undefined" && crypto.subtle) {
        const h = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
        return Array.from(h.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
      }
    } catch {}
    const u = new Uint8Array(buf);
    let h = 2166136261;
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
    return (h >>> 0).toString(16) + "-" + u.length.toString(16);
  }
  // 小图：长边 480（三倍屏上一百多点宽的格子刚好够清楚）；没有透明的存 JPEG（小很多），有透明的存 PNG
  async function thumb(blob) {
    if (typeof document === "undefined" || typeof createImageBitmap !== "function") return null;
    let bm = null;
    try {
      bm = await createImageBitmap(blob);
      const k = Math.min(1, 480 / Math.max(bm.width, bm.height));
      const w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k));
      const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const g = cv.getContext("2d");
      if (!g) return null;
      g.imageSmoothingQuality = "high";
      g.drawImage(bm, 0, 0, w, h);
      let clear = false;
      try {
        const px = g.getImageData(0, 0, w, h).data;
        for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
      } catch {}
      const type = clear ? "image/png" : "image/jpeg";
      const out = await new Promise((res) => cv.toBlob(res, type, clear ? undefined : 0.86));
      cv.width = cv.height = 0;
      return out;
    } catch {
      return null;
    } finally {
      bm?.close?.();
    }
  }
  // 名字：库里的存在名单的 n（没取过叫「我的 第几张」）；预设的可以改，改过的存 cf.backNames（k → 名字），清空就回到原名
  const NAMES = "cf.backNames";
  const clean = (n) => U.str(String(n || "").replace(/\s+/g, " ").trim(), 16).trim();
  const fileName = (f) => clean(String(f?.name || "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " "));
  function name(k) {
    const p = (CF.view?.BACKS || []).find((b) => b.k === (k || "def"));
    if (p) return (U.store.peek(NAMES) || {})[p.k] || p.n;
    const i = list().findIndex((x) => ref(x.id) === k);
    return i < 0 ? "默认" : list()[i].n || "我的 " + (i + 1);
  }
  function rename(k, n) {
    const v = clean(n);
    const id = idOf(k);
    if (id) U.store.set(LIST, list().map((x) => (x.id === id ? (v ? { ...x, n: v } : (({ n: _, ...r }) => r)(x)) : x)));
    else {
      const m = { ...(U.store.get(NAMES) || {}) };
      if (v && v !== (CF.view?.BACKS || []).find((b) => b.k === k)?.n) m[k] = v;
      else delete m[k];
      U.store.set(NAMES, m);
    }
    CF.rev = (CF.rev || 0) + 1;
    return name(k);
  }
  // 收进库里：已经有一样的就直接给那一张（dup: true；那张还没名字的话顺便取上）
  async function add(blob, { n } = {}) {
    const h = await digest(blob);
    const nm = clean(n);
    const same = list().find((x) => x.h === h);
    if (same) {
      if (nm && !same.n) U.store.set(LIST, list().map((x) => (x.id === same.id ? { ...x, n: nm } : x)));
      return { id: same.id, dup: true };
    }
    const id = U.uid();
    await CF.art.put(key(id), blob);
    const t = await thumb(blob);
    if (t) await CF.art.put(tkey(id), t);
    U.store.set(LIST, [...list(), { id, h, ...(nm ? { n: nm } : {}), at: Date.now() }]);
    CF.rev = (CF.rev || 0) + 1;
    return { id, dup: false };
  }
  // 有几张卡在用（指定用它的；当默认的另外算「跟随默认」的卡）
  const users = (k) => (CF.forge?.all() || []).filter((c) => (k ? c.back === k : !c.back || c.back === "own")).map((c) => c.id);
  // 删掉：用它的卡改回跟随默认，它是默认的话默认回到预设。回传 undo（图先留在手上，撤销时放回去）
  async function remove(id) {
    const at = list().findIndex((x) => x.id === id);
    if (at < 0) return null;
    const entry = list()[at];
    const [big, small] = await Promise.all([CF.art.get(key(id)), CF.art.get(tkey(id))]);
    const used = users(ref(id));
    const wasDef = def() === ref(id);
    U.store.set(LIST, list().filter((x) => x.id !== id));
    if (used.length) CF.forge.setBacks(Object.fromEntries(used.map((cid) => [cid, ""])));
    if (wasDef) setDef(null);
    await Promise.all([CF.art.del(key(id)), CF.art.del(tkey(id))]);
    return {
      used: used.length,
      wasDef,
      async undo() {
        if (big) await CF.art.put(key(id), big);
        if (small) await CF.art.put(tkey(id), small);
        const now = list().filter((x) => x.id !== id);
        now.splice(Math.min(at, now.length), 0, entry);
        U.store.set(LIST, now);
        if (used.length) CF.forge.setBacks(Object.fromEntries(used.map((cid) => [cid, ref(id)])));
        if (wasDef) setDef(ref(id));
      },
    };
  }
  // 把旧版的自己的卡背收进库里（只看图的名字，没有旧东西时几乎不花时间）
  let adopting = Promise.resolve();
  function adopt() {
    return (adopting = adopting.catch(() => {}).then(async () => {
      const keys = await CF.art?.keys?.();
      if (!Array.isArray(keys)) return 0;
      const own = keys.filter((k) => typeof k === "string" && k.endsWith("#back") && !k.startsWith("__back__"));
      const legacy = keys.includes("__back__");
      let n = 0;
      if (legacy) {
        const b = await CF.art.get("__back__");
        if (b) {
          const { id } = await add(b);
          if (!U.store.get(DEF)) setDef(ref(id));
          n++;
        }
        await CF.art.del("__back__");
      }
      const map = {};
      for (const k of own) {
        const cid = k.slice(0, -5);
        const c = CF.forge?.get(cid);
        if (!c) continue; // 刚删、还能撤销的卡：先别动
        const b = await CF.art.get(k);
        if (b) {
          const { id } = await add(b);
          if (!c.back || c.back === "own") map[cid] = ref(id);
          n++;
        }
        await CF.art.del(k);
      }
      if (Object.keys(map).length) CF.forge.setBacks(map);
      return n;
    }));
  }
  if (typeof indexedDB !== "undefined" && typeof setTimeout === "function") setTimeout(() => adopt().catch(() => {}), 2500);
  return { list, has, key, tkey, ref, idOf, def, setDef, add, remove, users, adopt, name, rename, fileName };
})();

// 线条图示（路径取自 Lucide，ISC 授权）
// 展示柜：玩家自己挑卡组成的卡单（作者：混搭不同系列的卡去炫耀），可以有好几个，各自截成瀑布流长图。
//   存 cf.shelves = [{ id, n（名字）, ids（卡的 id，照放进来的顺序，可以挪）, at }]。
//   删掉的卡不从名单里拿掉（删卡有 6 秒撤销）：读的时候只留还在的卡
CF.shelves = (() => {
  const U = CF.util, LIST = "cf.shelves";
  const all = () => (U.store.peek(LIST) || []).filter((x) => x && x.id);
  const save = (l) => (U.store.set(LIST, l), (CF.rev = (CF.rev || 0) + 1));
  const get = (id) => all().find((x) => x.id === id) || null;
  const edit = (id, fn) => save(all().map((x) => (x.id === id ? fn({ ...x, ids: [...(x.ids || [])] }) : x)));
  const cards = (id) => (get(id)?.ids || []).map((k) => CF.forge?.get(k)).filter(Boolean);
  const make = (n, ids = []) => {
    const id = "sh" + U.uid();
    save([...all(), { id, n: String(n || "").trim().slice(0, 40) || "展示柜", ids: [...new Set(ids)], at: Date.now() }]);
    return id;
  };
  const rename = (id, n) => (n = String(n || "").trim().slice(0, 40)) && edit(id, (x) => ((x.n = n), x));
  const remove = (id) => {
    const l = all(), i = l.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const was = l[i];
    save(l.filter((x) => x.id !== id));
    return { undo: () => (get(id) ? false : (save([...all().slice(0, i), was, ...all().slice(i)]), true)) };
  };
  const has = (id, cid) => !!get(id)?.ids?.includes(cid);
  const toggle = (id, cid, on = !has(id, cid)) => (edit(id, (x) => ((x.ids = on ? (x.ids.includes(cid) ? x.ids : [...x.ids, cid]) : x.ids.filter((k) => k !== cid)), x)), on);
  const order = (id, ids) => edit(id, (x) => ((x.ids = [...ids, ...x.ids.filter((k) => !ids.includes(k))]), x));
  const of = (cid) => all().filter((x) => x.ids?.includes(cid));
  // 整份备份带上；还原时卡的 id 可能换过（idMap：旧 id → 新 id），同一个柜子（id 一样）已经有了就不重复加
  const dump = () => all().map(({ id, n, ids, at }) => ({ id, n, ids, at }));
  const load = (list, idMap) => {
    if (!Array.isArray(list)) return 0;
    const have = all(), add = [];
    for (const x of list) {
      if (!x || typeof x.id !== "string" || have.some((h) => h.id === x.id)) continue;
      const ids = (Array.isArray(x.ids) ? x.ids : []).map((k) => idMap.get(k)).filter(Boolean);
      add.push({ id: x.id, n: String(x.n || "展示柜").slice(0, 40), ids, at: +x.at || Date.now() });
    }
    if (add.length) save([...have, ...add]);
    return add.length;
  };
  return { all, get, cards, make, rename, remove, has, toggle, order, of, dump, load };
})();

CF.icon = (() => {
  const P = {
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
    move: '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>',
    award: '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    grid: '<rect width="7" height="9" x="3" y="3" rx="1.5"/><rect width="7" height="9" x="14" y="3" rx="1.5"/><rect width="7" height="9" x="14" y="12" rx="1.5"/><rect width="7" height="9" x="3" y="12" rx="1.5"/>',
    palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6 17.46 2 12 2z"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    sparkle: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    wand: '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/>',
    flip: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 3.5a4 4 0 0 1 0 8"/><path d="M18 14.5a7 7 0 0 1 4 6.5"/>',
    body: '<circle cx="12" cy="4.5" r="2.2"/><path d="M8 9h8l-1.2 6H9.2z"/><path d="m10 15-1 7"/><path d="m14 15 1 7"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    more: '<circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/><circle cx="5" cy="12" r="1.4"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
    boltOff: '<path d="m3 3 18 18"/><path d="M12.4 6.6 13 2 9.6 6.5"/><path d="M7.5 9.3 4 14h7l-1 8 4.4-5.9"/><path d="M16.3 12.7 19 10h-4.6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="m3 3 18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2"/><path d="M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a10.8 10.8 0 0 0 5.4-1.4"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    share: '<path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
    layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/>',
    compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  };
  return (name, cls) => {
    const t = document.createElement("template");
    t.innerHTML = `<svg class="ic${cls ? " " + cls : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;
    return t.content.firstChild;
  };
})();

// 字体：卡上名字的字体可以换（设置里选），网页字体可以整套下载存起来离线用（作者要的）。
//   离线：sw.js 把 fonts.googleapis.com、fonts.gstatic.com 的回应存进 Cache「cf-fonts」，以后先拿存的；
//   「下载离线字体」把用到的字体整套（每一段字）先抓下来，没用过的字离线也有。
CF.fonts = (() => {
  const G = "https://fonts.googleapis.com/css2?";
  const BASE = G + "family=Noto+Sans+SC:wght@400;500;700;900&family=Noto+Serif+SC:wght@600;700;900&family=Unbounded:wght@600;700;900&family=Barlow+Condensed:wght@600;700;800&display=swap";
  // [代号, 名字, font-family, 名字用的粗细, 另外要载的 Google 字体, 名字放大几倍]
  //   得意黑（Smiley Sans，atelierAnchor，OFL）放在 fonts/，是默认（作者从四个方案里挑了得意黑）；字形偏窄，名字放大 1.2 倍
  const LIST = [
    ["smiley", "得意黑", '"Smiley Sans", "Noto Sans SC", sans-serif', 400, "", 1.2],
    ["serif", "宋体", '"Noto Serif SC", "Songti SC", serif', 900, ""],
    ["sans", "黑体", '"Noto Sans SC", "PingFang SC", sans-serif', 900, ""],
    ["xiaowei", "小薇", '"ZCOOL XiaoWei", "Noto Serif SC", serif', 400, "ZCOOL+XiaoWei"],
    ["kuaile", "快乐体", '"ZCOOL KuaiLe", "Noto Sans SC", sans-serif', 400, "ZCOOL+KuaiLe"],
    ["brush", "毛笔", '"Ma Shan Zheng", "Noto Serif SC", serif', 400, "Ma+Shan+Zheng"],
  ];
  const cur = () => LIST.find((x) => x[0] === CF.util.store.get("cf.namefont")) || LIST[0];
  const cssOf = (x) => (x[4] ? `${G}family=${x[4]}&display=swap` : "");
  // 套上：CSS 变量 --name-font、--name-w；要另外载的字体加一个 <link>
  function apply(x = cur()) {
    const r = document.documentElement.style;
    r.setProperty("--name-font", x[2]);
    r.setProperty("--name-w", String(x[3]));
    r.setProperty("--name-k", String(x[5] || 1));
    const href = cssOf(x);
    if (href && !document.querySelector(`link[href="${href}"]`)) document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href }));
  }
  const set = (k) => (CF.util.store.set("cf.namefont", k), apply());
  // 整套下载：先抓字体的 CSS，再把里面每一个字体档抓下来存进 Cache；onProgress(已经抓了几个, 一共几个)
  async function download(onProgress) {
    if (!("caches" in window)) throw new Error("这个浏览器不能存离线字体");
    const c = await caches.open("cf-fonts");
    const sheets = [BASE, cssOf(cur())].filter(Boolean);
    const files = [];
    for (const u of sheets) {
      const res = await fetch(u);
      if (!res.ok) throw new Error(`抓不到字体清单（${res.status}）`);
      const css = await res.clone().text();
      await c.put(u, res);
      for (const m of css.matchAll(/url\((https:[^)]+)\)/g)) files.push(m[1]);
    }
    let done = 0;
    const todo = [...new Set(files)];
    const one = async () => {
      for (let u; (u = todo.pop()); ) {
        if (!(await c.match(u))) {
          const r = await fetch(u).catch(() => null);
          if (r?.ok) await c.put(u, r);
        }
        onProgress?.(++done, files.length);
      }
    };
    await Promise.all(Array.from({ length: 6 }, one));
    return files.length;
  }
  // 存了几个字体档、大概多大
  async function stored() {
    if (!("caches" in window)) return { n: 0, mb: 0 };
    const c = await caches.open("cf-fonts");
    const keys = (await c.keys()).filter((r) => /gstatic/.test(r.url));
    let bytes = 0;
    for (const r of keys.slice(0, 2000)) {
      const res = await c.match(r);
      bytes += +(res?.headers.get("content-length") || 0);
    }
    return { n: keys.length, mb: Math.round((bytes / 1048576) * 10) / 10 };
  }
  const clear = () => ("caches" in window ? caches.delete("cf-fonts") : Promise.resolve());
  if (typeof document !== "undefined") {
    apply();
    // 离线：注册 sw.js（网页照常先上网拿、改版马上看得到；没网时才用存的那份，字体先拿存的）
    if ("serviceWorker" in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  return { LIST, cur, set, apply, download, stored, clear };
})();
