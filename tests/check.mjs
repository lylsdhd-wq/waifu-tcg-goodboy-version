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
const demoCard = () => F.normalize(CF.mock.card({}), { id: "demo-1", source: { kind: "original", work: "", ask: "示范" } });
let passed = 0;

async function test(name, fn) {
  await fn();
  passed++;
  console.log("  ok:", name);
}

console.log("Waifu TCG · Goodboy Version tests");

await test("mock demo card passes all SFW checks cleanly", () => {
  const card = demoCard();
  assert.equal(C.gaps(card).missing.length, 0);
  assert.equal(C.bannedHits(card).length, 0);
  assert.equal(C.dupFigure(card).length, 0);
  assert.equal(C.gameTerms(card).length, 0);
  assert.equal(card.stats.length, 8);
  assert.equal(card.stats[7].k, "幸运");
  assert.deepEqual(Object.keys(card.figure).filter((k) => !["guess", "fan"].includes(k)).sort(), ["h", "kg"]);
});

await test("bannedHits & scrubCard remove AI-slop clichés", () => {
  const card = demoCard();
  card.bio = "她嘴角露出一丝不易察觉的微笑，随后走向灯塔。";
  assert.ok(C.bannedHits(card).length > 0);
  const scrubbed = C.scrubCard(card);
  assert.equal(C.bannedHits(scrubbed).length, 0);
  assert.ok(scrubbed.bio.includes("走向灯塔"));
});

await test("gaps detects missing height/weight and required sections", () => {
  const card = demoCard();
  card.figure = { h: 165 };
  assert.ok(C.gaps(card).missing.some((m) => m.includes("体重")));
  card.profile = card.profile.filter((g) => g.c !== "外貌");
  assert.ok(C.gaps(card).missing.includes("外貌"));
});

const plain = (x) => JSON.parse(JSON.stringify(x));

await test("dupFigure & gameTerms & playerGroups checks work", () => {
  const card = demoCard();
  card.profile.push({ c: "外貌", n: "身姿", s: [{ t: "她身高 165 cm。", canon: false }] });
  assert.equal(C.dupFigure(card).length, 1);
  card.skills.push({ n: "斩击", t: "主动", r: "R", canon: false, d: "消耗 20 点法力值，造成 150 点伤害。" });
  assert.deepEqual(plain(C.gameTerms(card)), ["斩击"]);
  card.profile.push({ c: "关系", n: "玩家", s: [{ t: "她信任玩家。", canon: true }] });
  assert.deepEqual(plain(C.playerGroups(card)), ["玩家"]);
});

await test("sanitizeSFW & normalize strip non-SFW categories, extra figure fields, and map 8th stat", () => {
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
      { c: "非全年龄分类", n: "测试", s: [{ t: "应被过滤。", canon: false }] },
    ],
    speech: { self: ["我"], callYou: ["你"], habits: "平缓", lines: ["你好。"] },
    bio: "来自远方。",
    persona: "【性情】冷静。",
  };
  const clean = F.normalize(F.sanitizeSFW(incoming), incoming);
  assert.equal(clean.profile.length, 1);
  assert.equal(clean.profile[0].c, "外貌");
  assert.deepEqual(plain(clean.figure), { h: 168, kg: 52, guess: ["h"] });
  assert.equal(clean.stats[7].k, "幸运");
  assert.equal(clean.stats[7].v, 42);
});

await test("lossless .wtcg.zip export & import preserves full-res art, bg, sign, spatial layers and slab", async () => {
  store.clear();
  arts.clear();
  const card = demoCard();
  card.id = "zip-card-1";
  card.slab = { grade: 10, cert: "12345678", label: "MIST HARBOR", series: "DEMO" };
  card.spatial = {
    on: true,
    art: { z: 0.3, p: 1.1, blur: 0 },
    bg: { z: -0.7, p: 1.0, blur: 1.5 },
    layers: [{ id: "fg1", name: "前景雾气", z: 0.6, x: 0.05, y: -0.02, s: 1.08, blur: 2, p: 1.2 }],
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

  // Import into a clean collection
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

console.log(`\nAll ${passed} tests passed.`);
