// 本地检查与无损卡牌包测试：node tests/check.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "..");

const store = new Map();
const arts = new Map();

function loadEnv() {
  const ctx = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Map,
    Set,
    Promise,
    Uint8Array,
    Uint32Array,
    DataView,
    ArrayBuffer,
    TextEncoder,
    TextDecoder,
    Blob,
    Response,
    CompressionStream,
    DecompressionStream,
    btoa,
    atob,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    fetch: async (u) => {
      const b = arts.get(u);
      if (!b) throw new Error("missing mock blob: " + u);
      return { blob: async () => b };
    },
  });
  ctx.window = ctx;
  ctx.globalThis = ctx;
  for (const f of ["src/util.js", "src/check.js", "src/mock.js", "src/forge.js"]) {
    vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
  }
  ctx.CF.art = {
    async put(k, blob) {
      arts.set("blob:" + k, blob);
    },
    async url(k) {
      return arts.has("blob:" + k) ? "blob:" + k : null;
    },
    async del(k) {
      arts.delete("blob:" + k);
    },
  };
  return ctx.CF;
}

const CF = loadEnv();
const C = CF.check;
const F = CF.forge;
const plain = (x) => JSON.parse(JSON.stringify(x));
const sampleCard = () => F.normalize({
  rarity: "R",
  name: "测试角色",
  title: "测试称号",
  job: "旅人",
  tags: ["测试"],
  stats: { str: 30, agi: 40, con: 35, int: 50, spi: 45, pow: 0, cha: 40, luck: 50 },
  skills: [{ n: "基础技能", t: "主动", r: "R", canon: true, d: "她能迅速判断周围环境并做出反应。" }],
  feats: [],
  figure: { h: 165, kg: 52 },
  profile: [
    { c: "外貌", n: "头发", s: [{ t: "她的黑发齐肩。", canon: true }] },
    { c: "性格", n: "沉稳", s: [{ t: "她做事有条理。", canon: true }] },
  ],
  speech: { self: ["我"], callYou: ["你"], habits: "语速平缓。", lines: ["准备好了就出发。"] },
  bio: "她常年在外旅行。",
  persona: "【性情】沉稳。\n【对玩家】友好。",
}, { id: "t-1", source: { kind: "original", work: "", ask: "" } });

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log("  ok:", name);
}

console.log("Waifu TCG tests");

await test("local mock returns a blank card without preset content", () => {
  const blank = CF.mock.card({});
  assert.equal(blank.name, "");
  assert.equal(blank.bio, "");
  assert.equal(blank.persona, "");
  assert.equal(blank.skills.length, 0);
  assert.equal(blank.profile.length, 0);
});

await test("bannedHits & scrubCard remove clichés", () => {
  const card = sampleCard();
  card.bio = "她嘴角露出一丝不易察觉的微笑，随后走向灯塔。";
  assert.ok(C.bannedHits(card).length > 0);
  const scrubbed = C.scrubCard(card);
  assert.equal(C.bannedHits(scrubbed).length, 0);
  assert.ok(scrubbed.bio.includes("走向灯塔"));
});

await test("gaps detects missing height/weight and required sections", () => {
  const card = sampleCard();
  assert.equal(C.gaps(card).missing.length, 0);
  card.figure = { h: 165 };
  assert.ok(C.gaps(card).missing.some((m) => m.includes("体重")));
  card.profile = card.profile.filter((g) => g.c !== "外貌");
  assert.ok(C.gaps(card).missing.includes("外貌"));
});

await test("dupFigure & gameTerms & playerGroups checks work", () => {
  const card = sampleCard();
  card.profile.push({ c: "外貌", n: "身姿", s: [{ t: "她身高 165 cm。", canon: false }] });
  assert.equal(C.dupFigure(card).length, 1);
  card.skills.push({ n: "斩击", t: "主动", r: "R", canon: false, d: "消耗 20 点法力值，造成 150 点伤害。" });
  assert.deepEqual(plain(C.gameTerms(card)), ["斩击"]);
  card.profile.push({ c: "关系", n: "玩家", s: [{ t: "她信任玩家。", canon: true }] });
  assert.deepEqual(plain(C.playerGroups(card)), ["玩家"]);
});

await test("cleanCard & normalize filter unknown categories, extra figure fields, and map 8th stat", () => {
  const incoming = {
    id: "ext-1",
    name: "测试角色",
    rarity: "SSR",
    stats: [
      { k: "力量", v: 60 }, { k: "敏捷", v: 70 }, { k: "体质", v: 65 }, { k: "智力", v: 75 },
      { k: "精神", v: 80 }, { k: "异能", v: 50 }, { k: "魅力", v: 85 }, { k: "其他第八项", v: 42 },
    ],
    figure: { h: 168, kg: 52, b: 90, w: 60, hip: 92, cup: "D", guess: ["h", "b"] },
    profile: [
      { c: "外貌", n: "头发", s: [{ t: "她的长发垂到腰际。", canon: true }] },
      { c: "未知分类", n: "测试", s: [{ t: "应被过滤。", canon: false }] },
    ],
    speech: { self: ["我"], callYou: ["你"], habits: "平缓", lines: ["你好。"] },
    bio: "来自远方。",
    persona: "【性情】冷静。",
  };
  const clean = F.normalize(F.cleanCard(incoming), incoming);
  assert.equal(clean.profile.length, 1);
  assert.equal(clean.profile[0].c, "外貌");
  assert.deepEqual(plain(clean.figure), { h: 168, kg: 52, guess: ["h"] });
  assert.equal(clean.stats[7].k, "幸运");
  assert.equal(clean.stats[7].v, 42);
});

await test("lossless .wtcg.zip export & import preserves full-res art, bg, sign, spatial layers and slab", async () => {
  store.clear();
  arts.clear();
  const card = sampleCard();
  card.id = "zip-card-1";
  card.slab = { grade: 10, cert: "12345678", label: "TEST CARD", series: "SET1" };
  card.spatial = {
    on: true,
    art: { z: 0.3, p: 1.1, blur: 0 },
    bg: { z: -0.7, p: 1.0, blur: 1.5 },
    layers: [{ id: "fg1", name: "前景层", z: 0.6, x: 0.05, y: -0.02, s: 1.08, blur: 2, p: 1.2 }],
  };
  F.put(card);

  const artBytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5, 6]);
  const bgBytes = new Uint8Array([255, 216, 255, 224, 9, 8, 7]);
  const signBytes = new Uint8Array([137, 80, 78, 71, 11, 22, 33]);
  const spBytes = new Uint8Array([137, 80, 78, 71, 44, 55, 66, 77]);
  await CF.art.put(card.id, new Blob([artBytes], { type: "image/png" }));
  await CF.art.put(card.id + "#bg", new Blob([bgBytes], { type: "image/jpeg" }));
  await CF.art.put(card.id + "#sign", new Blob([signBytes], { type: "image/png" }));
  await CF.art.put(card.id + "#sp:fg1", new Blob([spBytes], { type: "image/png" }));

  const zipBlob = await F.exportZip([card.id]);
  assert.ok(zipBlob.size > 100);

  store.clear();
  arts.clear();
  const imported = await F.importZip(new Uint8Array(await zipBlob.arrayBuffer()));
  assert.equal(imported.length, 1);
  const got = imported[0];
  assert.equal(got.name, card.name);
  assert.equal(got.slab.cert, "12345678");
  assert.equal(got.spatial.on, true);
  assert.equal(got.spatial.layers.length, 1);

  const checkBytes = async (key, expected) => {
    const u = await CF.art.url(key);
    assert.ok(u, "missing asset " + key);
    const b = arts.get(u);
    assert.deepEqual(new Uint8Array(await b.arrayBuffer()), expected);
  };
  await checkBytes(got.id, artBytes);
  await checkBytes(got.id + "#bg", bgBytes);
  await checkBytes(got.id + "#sign", signBytes);
  await checkBytes(got.id + "#sp:fg1", spBytes);
});

await test("exportJSON & exportZip replace sharer player name with 玩家 without mutating local card", async () => {
  store.clear();
  arts.clear();
  CF.gemini = { settings: () => ({ user: "分享者ID" }) };
  const card = sampleCard();
  card.id = "anon-1";
  card.persona = "【性情】沉稳。\n【对玩家】她信任分享者ID，愿意和分享者ID同行。";
  card.bio = "她曾与分享者ID相遇。";
  card.speech.callYou = ["分享者ID", "你"];
  card.speech.lines = ["分享者ID，准备出发了。"];
  card.profile[1].s.push({ t: "她在分享者ID面前从不慌乱。", canon: true });
  F.put(card);

  const exportedJson = F.exportJSON([card.id]).cards[0];
  assert.ok(!exportedJson.persona.includes("分享者ID"));
  assert.ok(exportedJson.persona.includes("她信任玩家，愿意和玩家同行。"));
  assert.ok(!exportedJson.bio.includes("分享者ID"));
  assert.deepEqual(plain(exportedJson.speech.callYou), ["玩家", "你"]);
  assert.ok(exportedJson.speech.lines[0].startsWith("玩家"));
  assert.ok(exportedJson.profile[1].s[1].t.includes("在玩家面前"));

  const zipBlob = await F.exportZip([card.id]);
  store.clear();
  const [imported] = await F.importZip(new Uint8Array(await zipBlob.arrayBuffer()));
  assert.ok(!imported.persona.includes("分享者ID"));
  assert.ok(imported.persona.includes("她信任玩家"));

  // Local card was not mutated
  assert.ok(card.persona.includes("分享者ID"));
  delete CF.gemini;
});

await test("real-card rarity: built-in BD2 table, fx priority, travels with .wtcg.zip and merges", async () => {
  store.clear();
  arts.clear();
  const R = CF.util.realRar;
  // 内置表：不用导入就有，系列名大小写、别名都认得
  assert.equal(R.get("Brown Dust II").find((x) => x.c === "TSP").fx, "SP");
  assert.deepEqual(plain(R.get("BD2")), plain(R.get("BROWN DUST II")));
  assert.equal(R.get("没有这个系列").length, 0);
  const card = F.normalize({ name: "鋼の君主", rarity: "SP", cleanFace: true, realRar: " tsp ", from: "BROWN DUST II", stats: [] }, { id: "bd2-1" });
  assert.equal(card.realRar, "TSP");
  // 特效音效：实卡罕贵度 → 纯净卡 SEC → 本体稀有度
  assert.equal(F.fxRare(card), "SP");
  assert.equal(F.fxRare({ ...card, realRar: "C" }), "N");
  assert.equal(F.fxRare({ ...card, realRar: "XYZ" }), "SEC"); // 不在表里：照纯净卡
  assert.equal(F.fxRare({ ...card, realRar: undefined }), "SEC");
  assert.equal(F.fxRare({ ...card, cleanFace: false, realRar: undefined }), "SP");
  // 本机改过的表盖过内置；改回内置
  R.set("BROWN DUST II", [{ c: "TSP", fx: "SEC" }, { c: "TSP", fx: "N" }, { c: "", fx: "SR" }]);
  assert.deepEqual(plain(R.get("BROWN DUST II")), [{ c: "TSP", fx: "SEC" }]);
  assert.equal(F.fxRare(card), "SEC");
  assert.ok(R.reset("BROWN DUST II"));
  assert.equal(F.fxRare(card), "SP");
  // 自己建的系列表跟着卡包走；收到的那边有表就只补缺的代号、顺序不动
  R.set("MY SET", [{ c: "UR", fx: "SEC" }, { c: "N", fx: "N" }]);
  const own = F.normalize({ name: "x", rarity: "R", realRar: "UR", from: "my set", stats: [] }, { id: "my-1" });
  F.put(card);
  F.put(own);
  const zipBlob = await F.exportZip([card.id, own.id]);
  store.clear();
  R.set("MY SET", [{ c: "N", fx: "R" }]);
  const got = await F.importZip(new Uint8Array(await zipBlob.arrayBuffer()));
  assert.equal(got.find((c) => c.name === "鋼の君主").realRar, "TSP");
  assert.deepEqual(plain(R.get("MY SET")), [{ c: "N", fx: "R" }, { c: "UR", fx: "SEC" }]);
  assert.equal(R.get("BROWN DUST II").length, 16);
});

await test("real-card rarity: old cards get filled once from the card number", async () => {
  store.clear();
  const R = CF.util.realRar;
  assert.equal(R.guess("BROWN DUST II", "BRD/W139-T11SP TSP"), "TSP");
  assert.equal(R.guess("BROWN DUST II", "BRD/W139-T11SP TDSP"), "TSP"); // 代号不在表里：按卡号
  assert.equal(R.guess("BD2", "BRD/W139-P02EX PR+"), "PR+");
  assert.equal(R.guess("BROWN DUST II", "BRD/W139-122S"), "PR");
  assert.equal(R.guess("BROWN DUST II", "BRD/W139-999 XX"), "");
  assert.equal(R.guess("MY SET", "BRD/W139-T11SP"), "");
  const old = [
    { v: 2, id: "a", name: "a", title: "BRD/W139-T11SP TSP", from: "BROWN DUST II", cleanFace: true },
    { v: 2, id: "b", name: "b", title: "BRD/W139-077S SR", from: "BROWN DUST II", cleanFace: true, realRar: "SP" }, // 手选过：不动
    { v: 2, id: "c", name: "c", title: "BRD/W139-999", from: "BROWN DUST II" },
    { v: 2, id: "d", name: "d", title: "XYZ-1 SR", from: "MY SET" },
  ];
  store.set("cf.cards", JSON.stringify(old));
  assert.equal(F.get("a").realRar, "TSP");
  const list = F.all();
  assert.deepEqual(list.map((c) => c.realRar), ["TSP", "SP", undefined, undefined]);
  // 只跑一次：之后清掉的不会被补回来
  store.set("cf.cards", JSON.stringify(list.map((c) => ({ ...c, realRar: undefined }))));
  assert.equal(F.all()[0].realRar, undefined);
  // 改过名的代号：已经补成 TDSP 的卡、自己的表里的 TDSP 都换成 TSP，只换一次
  store.delete("cf.rrFill2");
  store.set("cf.cards", JSON.stringify([{ ...old[0], realRar: "TDSP" }, old[1]]));
  store.set("cf.realRar", JSON.stringify({ "BROWN DUST II": [{ c: "TDSP", fx: "SEC" }, { c: "SP", fx: "SP" }] }));
  assert.deepEqual(F.all().map((c) => c.realRar), ["TSP", "SP"]);
  assert.deepEqual(plain(R.get("BROWN DUST II")), [{ c: "TSP", fx: "SEC" }, { c: "SP", fx: "SP" }]);
});

console.log(`\nAll ${passed} tests passed.`);
