// 生成后的本地检查：禁用写法、必填、套话的名字和句子、组名和内容对不上、重复写的身高体重数字、关系里的玩家、技能里的游戏用语。浏览器和 node 测试共用。
(function (root) {
  const CF = (root.CF = root.CF || {});

  // 禁用写法（繁简都认）
  const BANNED = [
    { re: /石子/, what: "带「石子」的比喻" },
    { re: /春水/, what: "带「春水」的比喻" },
    { re: /(?:不易|難以|难以|不太容易|不容易|很難|很难|幾乎無法|几乎无法|無法|无法|不可|幾不可|几不可|微不可)被?(?:察覺|察觉|發覺|发觉|覺察|觉察)|(?:幾不可|几不可|微不可)(?:察|見|见|聞|闻)|(?:不易|難以|难以)被?(?:發現|发现|看出)/, what: "「不易察觉」一类" },
    { re: /幾乎(?:察覺|察觉|看|聽|听)不(?:到|出|見|见)|几乎(?:察觉|看|听)不(?:到|出|见)/, what: "「几乎察觉不到」一类" },
    { re: /一閃而(?:過|逝)|一闪而(?:过|逝)|轉瞬即逝|转瞬即逝|稍縱即逝|稍纵即逝|若有若無|若有若无|若隱若現的(?:笑|弧度|神色|情緒|情绪|光)|若隐若现的(?:笑|弧度|神色|情绪|光)/, what: "「一闪而过」「若有若无」一类" },
    { re: /(?:露出|閃過|闪过|掠過|掠过|劃過|划过|浮現|浮现|浮起|揚起|扬起|勾起|泛起|透出|帶著|带着|帶上|带上)了?一(?:絲|丝|抹)/, what: "「露出一丝」「勾起一抹」" },
    { re: /滴(?:出|下)?(?:血|血來|血来)|滴得出血/, what: "「脸红得要滴血」一类" },
    { re: /熟透/, what: "「熟透的苹果」一类" },
    { re: /化不開|化不开|溶不開|溶不开|融不開|融不开|揉不開|揉不开|散不開的|散不开的|揮之不去|挥之不去|(?:濃|浓)得(?:化|散|融|溶)/, what: "「化不开的 XX」一类" },
    { re: /(?:紅|红|燙|烫|燒|烧)[^，。！？；\n]{0,8}(?:像|如|似|宛如|宛若|彷彿|仿佛|好像|好似|跟|有如|猶如|犹如)[^，。！？；\n]{0,8}(?:蘋果|苹果|番茄|西紅柿|西红柿|柿子|蝦|虾|螃蟹|櫻桃|樱桃|晚霞|紅布|红布|猴子|火燒|火烧|烙鐵|烙铁)/, what: "「脸红得像苹果」一类" },
  ];
  const bad = (t) => BANNED.some((r) => r.re.test(String(t || "")));

  // 拿掉含禁用写法的那一小句（逗号、句号之间）
  function scrub(text) {
    const src = String(text ?? "");
    if (!bad(src)) return src;
    const parts = src.split(/([，。！？；、…,.!?;～~\n]+)/);
    let out = "";
    for (let i = 0; i < parts.length; i += 2) {
      const clause = parts[i], delim = parts[i + 1] || "";
      if (bad(clause)) {
        if (/[。！？!?…\n]/.test(delim) && /[，、,;；]+$/.test(out)) out = out.replace(/[，、,;；]+$/, delim);
        continue;
      }
      out += clause + delim;
    }
    return out.replace(/^[，、,;；]+/, "").trim();
  }

  // 档案：[{ c: 分类, n: 组名, s: [{ t: 一句, canon }] }]
  const groups = (card) => (Array.isArray(card.profile) ? card.profile : []);
  const lines = (g) => (Array.isArray(g?.s) ? g.s : []);
  const fromCanon = (card, x) => card.source?.kind === "canon" && x?.canon !== false;

  // 一张卡里所有的文字（检查禁用写法用），带位置，改稿时告诉模型哪里有问题
  function texts(card) {
    const out = [];
    const add = (where, t) => t && out.push({ where, text: String(t) });
    add("称号", card.title);
    add("来历", card.bio);
    add("人设说明", card.persona);
    add("口头禅", card.speech?.habits);
    (card.speech?.lines || []).forEach((l, i) => add(`台词 ${i + 1}`, l));
    (card.skills || []).forEach((x) => add(`技能「${x.n}」`, x.d));
    (card.feats || []).forEach((x) => add(`特征「${x.n}」`, x.d));
    for (const g of groups(card)) lines(g).forEach((x) => add(`${g.c}「${g.n}」`, x.t));
    return out;
  }
  function bannedHits(card) {
    const hits = [];
    for (const x of texts(card)) for (const r of BANNED) {
      const m = r.re.exec(x.text);
      if (m) hits.push({ where: x.where, hit: m[0], what: r.what });
    }
    return hits;
  }
  function scrubCard(card) {
    const c = JSON.parse(JSON.stringify(card));
    for (const k of ["title", "bio", "persona"]) if (c[k]) c[k] = scrub(c[k]);
    if (c.speech) {
      if (c.speech.habits) c.speech.habits = scrub(c.speech.habits);
      c.speech.lines = (c.speech.lines || []).map(scrub).filter(Boolean);
    }
    for (const x of c.skills || []) x.d = scrub(x.d);
    for (const x of c.feats || []) x.d = scrub(x.d);
    c.profile = groups(c).map((g) => ({ ...g, s: lines(g).map((x) => ({ ...x, t: scrub(x.t) })).filter((x) => x.t) })).filter((g) => g.s.length);
    return c;
  }

  const eff = (card) => (CF.util?.effOpts ? CF.util.effOpts(card.source?.opts) : { parts: [] });
  const bodyNames = (card) => groups(card).filter((g) => g.c === "外貌" && lines(g).length).flatMap((g) => splitName(g.n));
  function missingParts(card) {
    const have = new Set(bodyNames(card));
    const want = [...new Set(eff(card).parts || [])];
    return want.map((p) => splitName(p).filter((x) => !have.has(x))).filter((x) => x.length).map((x) => x.join("和"));
  }

  function gaps(card) {
    const miss = [];
    const monster = card.source?.cast === "monster";
    if (!card.name) miss.push("名字");
    if (!card.bio) miss.push("来历");
    if (!card.persona) miss.push("人设说明");
    if (!(card.stats || []).length) miss.push("属性");
    if (!(card.skills || []).length) miss.push("技能");
    if (!monster && !(card.speech?.lines || []).length) miss.push("台词样本");
    const has = (c) => groups(card).some((g) => g.c === c && lines(g).length);
    if (!has("外貌")) miss.push("外貌");
    if (!has("性格")) miss.push("性格");
    if (!monster) {
      const f = card.figure || {};
      const lack = [["h", "身高"], ["kg", "体重"]].filter(([k]) => f[k] == null || f[k] === "").map(([, n]) => n);
      if (lack.length) miss.push("体格：" + lack.join("、"));
    }
    for (const p of missingParts(card)) miss.push("部位：" + p);
    return { missing: miss };
  }

  // 名字的套话：凑成四个字的无意义标签
  const SLOP = /[玉娇嬌嫩媚极極]|修长|修長|小巧|柔韧|柔韌|纤细|纖細|白皙|曼妙|状态|狀態|感应|感應|承载|承載|体质|體質/;
  const four = (n) => /^[㐀-鿿]{4}$/.test(String(n || ""));
  function canonNames(card) {
    const out = new Set();
    for (const t of card.source?.terms || []) if (t?.n) out.add(String(t.n));
    for (const x of card.skills || []) if (x?.n) out.add(String(x.n));
    if (card.source?.kind === "canon") for (const x of card.feats || []) if (x?.n) out.add(String(x.n));
    for (const t of card.tags || []) out.add(String(t));
    if (card.title) out.add(String(card.title));
    if (card.job) out.add(String(card.job));
    return [...out].filter((n) => n.length >= 2);
  }
  const isCanon = (n, names) => names.some((x) => x === n || (x.length >= 3 && n.includes(x)) || (n.length >= 3 && x.includes(n)));

  // 外貌的组名只写部位或外貌要素的完整名称
  const ALIAS = {
    容貌: "容貌|长相|相貌|长得|好看|美|貌", 头发: "头发|发|髻|辫|刘海", 发型: "头发|发|髻|辫|刘海", 刘海: "刘海|发",
    眼睛: "眼|瞳|视", 鼻子: "鼻", 眉毛: "眉", 睫毛: "睫毛",
    脸: "脸|面|鼻|颊|下巴|五官|嘴|唇|眉|眼", 脸颊: "脸|颊", 五官: "五官|脸|鼻|嘴|唇|眉|眼",
    皮肤: "皮肤|肤", 肤色: "肤", 嘴: "嘴|唇", 嘴唇: "唇|嘴", 牙齿: "牙|獠", 獠牙: "牙|獠", 耳朵: "耳",
    脖子: "脖子|颈", 肩膀: "肩", 胸膛: "胸", 后背: "背", 背: "背", 手臂: "手臂|胳膊|臂",
    手: "手|指|掌|腕", 手指: "指", 指甲: "指甲|甲", 爪子: "爪",
    腰: "腰", 腿: "腿|膝", 脚: "脚|足|趾|踝",
    身高: "身高|个子|高", 身姿: "身姿|体态|站姿|仪态|体型|身形", 体型: "体型|身形|个子|胖|瘦|骨架|体长|庞大", 体重: "体重|重|胖|瘦",
    气味: "味|香|气", 声音: "声|嗓|鸣|吼|嚎",
    疤痕: "疤", 痣: "痣", 纹身: "纹", 兽耳: "耳", 尾巴: "尾", 角: "角", 翅膀: "翅|翼", 鳞片: "鳞",
    触手: "触手|触须", 甲壳: "甲|壳", 皮毛: "毛|皮", 羽毛: "羽|毛", 躯干: "躯|体|身", 头部: "头|颅",
  };
  const PARTS = new Set(Object.keys(ALIAS));
  const OTHER = new Set(["穿着", "衣着", "打扮", "服饰", "饰品", "外貌"]);
  const splitName = (n) => String(n || "").split(/和|与|與|、|及/).map((x) => x.trim()).filter(Boolean);
  const isPart = (n) => { const p = splitName(n); return p.length > 0 && p.every((x) => PARTS.has(x)); };
  const BODYISH = /^外貌$/;

  function slopNames(card) {
    const names = canonNames(card);
    const out = new Set();
    const mine = new Set(eff(card).parts || []);
    const ok = (n) => isPart(n) || splitName(n).every((x) => PARTS.has(x) || mine.has(x));
    for (const g of groups(card)) if (BODYISH.test(g.c || "") && !ok(g.n) && !OTHER.has(g.n) && !mine.has(g.n) && !isCanon(g.n, names)) out.add(g.n);
    const list = groups(card).filter((g) => g.c === "能力");
    const quads = list.filter((g) => four(g.n) && !isCanon(g.n, names));
    const most = quads.length >= 4 && quads.length >= list.length * 0.6;
    for (const g of quads) if (most || SLOP.test(g.n)) out.add(g.n);
    for (const x of card.feats || []) if (SLOP.test(x.n) && !isCanon(x.n, canonNames({ ...card, feats: [] }))) out.add(x.n);
    return [...out];
  }

  function offTopic(card) {
    const out = [];
    for (const g of groups(card)) {
      if (!BODYISH.test(g.c || "") || !isPart(g.n)) continue;
      const parts = splitName(g.n);
      const re = new RegExp(parts.map((p) => ALIAS[p]).join("|"));
      for (const x of lines(g)) if (!re.test(x.t)) out.push({ n: g.n, t: x.t });
      if (parts.length > 1) for (const p of parts) if (!lines(g).some((x) => new RegExp(ALIAS[p]).test(x.t))) out.push({ n: g.n, t: `（组名里的「${p}」没有一句写到）` });
    }
    return out;
  }

  // 身高、体重数字写了两遍：figure 里已经有，档案里不再写
  const FIGNUM = /\d+\s*(?:cm|CM|厘米|公分|公斤|kg|KG|千克)|(?:身高|体重)[是有为约大概]*\s*\d/;
  function dupFigure(card) {
    const out = [];
    for (const g of groups(card)) for (const x of lines(g)) if (FIGNUM.test(x.t)) out.push({ n: g.n, t: x.t });
    return out;
  }

  function playerGroups(card, user = "", self = "") {
    const me = new Set(["玩家", "你", "主人公", "主角", user, self].filter(Boolean));
    return groups(card).filter((g) => g.c === "关系" && me.has(String(g.n || "").trim())).map((g) => g.n);
  }

  const GAME = /体力|生命值|血量|HP|MP|SP值|法力值|魔力值|蓝量|回合|冷却|点伤害|伤害值|\d+\s*%/;
  function gameTerms(card) {
    return (card.skills || []).filter((x) => !fromCanon(card, x) && GAME.test(x.d || "")).map((x) => x.n);
  }

  // 外貌里的套话场景句子
  const SCENE = /(?:走路|走动|坐下|坐着|站着|弯腰|跑步|跑动|躺下|在家)(?:的)?(?:时候|时)/;
  const HOT = /^外貌$/;
  function slopDesc(card) {
    const out = [];
    for (const g of groups(card)) {
      if (!HOT.test(g.c || "")) continue;
      for (const x of lines(g)) if (SCENE.test(x.t)) out.push({ n: g.n, t: x.t, canon: fromCanon(card, x) });
    }
    return out;
  }
  function scrubDesc(card) {
    const c = JSON.parse(JSON.stringify(card));
    c.profile = groups(c).map((g) => (!HOT.test(g.c || "") ? g : { ...g, s: lines(g).filter((x) => fromCanon(c, x) || !SCENE.test(x.t)) })).filter((g) => g.s.length);
    return c;
  }

  const OBJ = "硬币|铜钱|铜板|葡萄|樱桃|红豆|黄豆|绿豆|豆子|花生|米粒|珍珠|鸡蛋|鹅蛋|拳头|巴掌|手掌|苹果|橙子|橘子|碗|杯口|酒杯|茶杯|指甲盖|花苞|花蕾|花瓣|樱花|玫瑰|奶油|牛奶|蜂蜜|白瓷|象牙|羊脂|白玉|美玉|丝绸|绸缎|婴儿";
  const REF = new RegExp([
    `(?:比|有|和|跟|如|似)[^，。；、]{0,4}?(?:${OBJ})(?:还|一样|一般|差不多|那么|似的)?(?:大|小|粗|细|长|短|圆|宽)`,
    `(?:${OBJ})(?:大小|般大|那么大|一样大|一般大|似的)`,
    `像[^，。；]{0,6}?(?:${OBJ})`,
    `(?:${OBJ})(?:色|般|一般的|一样的)`,
    `宛如|仿佛|犹如|好似|恍如|如同|像[^，。；]{1,8}(?:一样|一般|似的)`,
  ].join("|"));
  function refDesc(card) {
    const names = canonNames(card);
    const out = [];
    for (const g of groups(card)) {
      if (!HOT.test(g.c || "")) continue;
      for (const x of lines(g)) {
        const m = names.reduce((t, n) => t.split(n).join("□"), x.t).match(REF);
        if (m) out.push({ n: g.n, t: x.t, hit: m[0] });
      }
    }
    return out;
  }
  function scrubRef(card) {
    const bad = new Set(refDesc(card).map((x) => x.t));
    const c = JSON.parse(JSON.stringify(card));
    c.profile = groups(c).map((g) => (!HOT.test(g.c || "") ? g : { ...g, s: lines(g).filter((x) => !bad.has(x.t)) })).filter((g) => g.s.length);
    return c;
  }

  CF.check = { missingParts, BANNED, bad, scrub, bannedHits, scrubCard, gaps, slopNames, slopDesc, scrubDesc, SCENE, REF, refDesc, scrubRef, offTopic, dupFigure, playerGroups, gameTerms, fromCanon, canonNames, isPart, PARTS, ALIAS };
  if (typeof module !== "undefined") module.exports = CF.check;
})(typeof window !== "undefined" ? window : globalThis);
