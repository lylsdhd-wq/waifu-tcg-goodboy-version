// 未配置 API Key 时的本地模拟：返回空白卡牌结构
CF.mock = (() => {
  const emptyCard = (x = {}) => ({
    rarity: "N",
    name: x.name || "",
    title: "",
    job: "",
    tags: [],
    stats: { str: 0, agi: 0, con: 0, int: 0, spi: 0, pow: 0, cha: 0, luck: 0 },
    skills: [],
    feats: [],
    figure: {},
    profile: [],
    speech: { self: [], callYou: [], habits: "", lines: [] },
    bio: "",
    persona: "",
  });

  return {
    notes: (x = {}) => ({
      known: true,
      typed: x.work || "",
      work: x.work || "",
      name: x.name || "",
      version: "",
      age: "",
      player: "",
      sections: [],
      lines: [],
      terms: [],
      _sources: [],
    }),
    world: () => ({ items: [], terms: [], _sources: [] }),
    wkeys: () => ({ q: [] }),
    langs: () => ({ lang: "", orig: [], en: [] }),
    card: emptyCard,
    fill: () => ({}),
    edit: (x = {}) => x.card || emptyCard(),
    fix: (x = {}) => x.card || emptyCard(),
    label: (x = {}) => ({ name: /^[\x20-\x7e]+$/.test(x.name || "") ? x.name.toUpperCase() : "", title: "" }),
  };
})();
