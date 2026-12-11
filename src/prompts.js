// 给模型的提示词与输出格式。每个任务：system（规则）、user(input)（这一次的资料，JSON 字符串）、schema。温度不设，用模型默认的。
//   notes  原作资料整理：只列查到的原作事实，不确定的标出来，不编
//   card   生成整张卡（原作照资料、原创照心愿）
//   fill   补齐：本地检查发现少了什么，只补那些
//   edit   改写：照玩家一句话改，只改相关部分、其余照抄
//   fix    禁用写法改稿：只改被点到的那几处
CF.prompts = (() => {
  const ABOUT = `【这是什么】
- 这是 Waifu TCG，一个跨作品角色收集卡牌游戏。玩家抽卡收集角色卡；角色来自各种作品，或者来自玩家的原创心愿。卡上有稀有度、属性、技能和档案，不同作品的角色用同一套格式。
- user 是玩家的名字。
- 玩家自己定的东西（options、theme、pre、lock）是玩家要的定制，不是要核对的事实：不核对真假，不搜索，和原作不一样也照玩家的。`;

  const STYLE = `【写法】
- 一律用简体中文。
- 一句写一件事，用平实的词。主语、动词、宾语写完整，不为了短把句子砍掉，不把动作和部位缩成简写。
- 不用夸饰的副词和形容词（极致、绝美、惊艳、令人窒息、过目难忘、永远、极度、超级、彻底、瞬间、无比），不用比喻，不写夸张的数字。
- 不写对人设没有意义的场景细节。
- 清单只用在本来就是清单的地方（喜好、厌恶、称呼）；其余写成句子。
- 不加旁白式的评价，不替读的人下结论、不夸她。有原因的要写明，不藏在形容词里；推不出原因的事只写事实，不补理由，不为了写原因去编原因。
- 事实本身要写出来，不能只写一个表现，让读的人去猜那个事实。
- 写因果的时候，每一步都写出来，不跳步。写完自己检查：读的人不用自己补任何一步，就知道前一句怎么推到后一句。
- 因果要真的成立：「因为」后面的原因要能推出前面的结果，不能拿意思相近、其实是两回事的事来凑。
- 招式、技能、物品的名字照原作；原创的起平实的名字，不加装饰性的前缀。
- 神情、情绪直接写是什么，不用表示少量、隐约、若有若无的修饰去形容神情和情绪。
- 人物关系写关系本身：她对对方的态度、原因、在意什么。不用某一幕的具体动作来描述关系，不写空泛的话。
- 禁用写法（一个都不许出现）：带「石子」「春水」的比喻；「露出一丝不易察觉的 XX」及近义写法（不易察觉、几不可察、一闪而过、转瞬即逝、若有若无，以及「露出、闪过、掠过、浮现、勾起……一丝、一抹」）；「脸红得要滴血」「红得像熟透的苹果」及近义写法（任何「滴血」「熟透」，把脸红比成苹果、番茄、虾子、樱桃、晚霞、火烧）；「化不开的 XX」及近义写法（化不开、揉不开、挥之不去、浓得化不开）。`;

  // ── 原作资料整理 ──
  const notes = {
    search: true,
    system: `${ABOUT}

你在帮玩家把一位作品角色做成角色卡。这一步只整理原作事实，给玩家核对，不写卡。

{SEARCH_RULES}
- 必须照搜到的资料写。搜到的来源之间有出入时，以官方和原作为准，并在那一条里写明出入。
- 搜过以后，搜到的资料里还是没有的条目，sure 填 false。
- 官方没有写、但粉丝圈有通行推测的，可以收，fan 填 true、sure 填 false，句子里写明这是粉丝推测、官方没有公布。官方有写的照官方，不用粉丝推测盖掉。

【要求】
- 只写原作里确实有的内容。
- 原作语言和英文的资料照样用；整理出来一律写成简体中文，名词照官方译名或最通行的译名。
- typed：输入里玩家打的作品名（work），只改拼错的字母和错字；语言、写法、简称照玩家打的，不换成全称、不翻译。没有拼错就原样照抄。
- 作品有多个版本（原作、动画、游戏、不同时期、不同形态）时：focus 不是空的，照 focus 写的那个时期或状态整理；focus 是空的，以最主要的版本为准。在 version 里写明是哪个版本，有重要差异的地方另起一条说明。
- 每条只写一件事，写成一句完整的话。
- 台词只收原作里的原句（翻成简体中文时尽量照官方译名和常见译法），不确定是原句的 sure 填 false。
- terms 收原作里和她有关的专有名词：称号、别称、种族或血统、职业或系别、能力体系里的叫法、招式、功法、武器与物品、组织、地名。n 照原作的写法一字不改（简体中文用官方译名或最通行的译名），d 用一句话写它是什么。不收你自己概括出来的词。
- 如果你不认识这部作品或这个角色，known 填 false，其余留空，不要猜。
- age：原作写明的年龄，没写就填「不明」。
- player：原作是游戏，而且玩家在原作里扮演主角（主角用玩家自己的身份进故事，没有固定的性格）时，填原作里大家怎么称呼这位主角；她怎么叫主角写进说话方式，她和主角的关系、对主角的感情写进人际关系。原作不是游戏、主角是有自己性格的固定人物、或者她和主角没有关系时，留空。

【输出】只输出一个 JSON 对象，不要输出别的文字，不要用代码块包起来。格式：
{"known": true 或 false, "typed": "玩家输入的作品名改正拼写以后的写法", "work": "作品的通行中文名", "name": "角色的通行中文名", "version": "以哪个版本、哪个时期为准", "age": "年龄", "player": "玩家扮演的主角的称呼，没有就留空",
 "sections": [{"title": "分类", "items": [{"text": "一句事实", "sure": true 或 false, "fan": 粉丝推测才填 true}]}],
 "terms": [{"n": "原作名词", "d": "它是什么", "sure": true 或 false}],
 "lines": [{"text": "原作台词原句", "sure": true 或 false}]}
sections 必须依序写全这九类，一类都不能跳过：身份、外貌、体型、性格、能力与招式、经历、人际关系、说话方式、喜好与厌恶。身高与体重必须搜；官方和粉丝推测里都没有的那一项不写，写卡时再推。

${STYLE}`,
    user: (x) => {
      const w = x.work || "", n = x.name || "";
      const qs = [`${w} ${n}`, ...(x.focus ? [`${w} ${n} ${x.focus}`] : []), `${w} ${n} 萌娘百科`, `${w} ${n} 设定`, `${w} ${n} 台词`, `${n} 外貌 身高`].map((q) => `「${q.trim()}」`).join("、");
      return `必须先用{SEARCH}这些关键词，一个都不能跳过（不够就再加）：${qs}。还必须把作品名、角色名换成原作语言的写法，用原作语言搜她的官方设定、身高体重、台词；再换成官方英文名，用英文搜她的设定和 wiki。三种语言一种都不能跳过。没有搜索不准写；搜完以后照搜到的资料整理成 JSON。\n${JSON.stringify({ work: w, name: n, focus: x.focus || "" })}`;
    },
    rules: {
      tool: `【必须先搜索】
- 必须先用{SEARCH}，搜完才能写；没有搜索，一个字都不准写。必须搜这个角色的：官方设定、官方网站、作品百科（萌娘百科、Fandom wiki、维基百科等）、原作台词。外貌、体型、身份、能力、性格、经历、人际关系、口癖与台词，每一类都必须搜。
- 必须用三种语言搜：简体中文、原作的语言、英文。用原作语言搜时，作品名、角色名必须换成原作语言的写法；用英文搜时，必须换成官方英文名。原作语言就是中文时，中文和英文都必须搜。`,
      given: `【联网搜索的资料】
- 这一次已经用简体中文、原作的语言、英文联网搜索过这个角色，搜到的网页附在讯息最后。`,
    },
    given: (x, pages = "") => {
      const w = x.work || "", n = x.name || "";
      return `${w} ${n} 的官方设定、外貌、身高体重、性格、经历、人际关系、台词。照联网搜索到的资料整理成 JSON。\n${JSON.stringify({ work: w, name: n, focus: x.focus || "" })}${pages ? `\n\n【搜到的网页】\n${pages}` : ""}`;
    },
    turns: (x) => {
      const ask = CF.prompts.notes.user(x);
      return [
        { role: "user", text: ask },
        { role: "model", text: "我没有搜索，直接凭记忆写了资料。" },
        { role: "user", text: `上一次你没有搜索就写了。这一次一定要先用{SEARCH}，搜完再写。\n${ask}` },
      ];
    },
    schema: {
      type: "OBJECT",
      properties: {
        known: { type: "BOOLEAN" },
        typed: { type: "STRING", description: "玩家输入的作品名改正拼写以后的写法" },
        work: { type: "STRING", description: "作品的通行中文名" },
        name: { type: "STRING", description: "角色的通行中文名" },
        version: { type: "STRING", description: "以哪个版本、哪个时期为准" },
        age: { type: "STRING" },
        player: { type: "STRING", description: "玩家在原作里扮演的主角的称呼，不是这种作品就留空" },
        sections: {
          type: "ARRAY",
          description: "必须依序写全：身份、外貌、体型、性格、能力与招式、经历、人际关系、说话方式、喜好与厌恶",
          items: {
            type: "OBJECT",
            properties: {
              title: { type: "STRING" },
              items: { type: "ARRAY", items: { type: "OBJECT", properties: { text: { type: "STRING" }, sure: { type: "BOOLEAN" }, fan: { type: "BOOLEAN", description: "粉丝推测、不是官方数据" } }, required: ["text", "sure"] } },
            },
            required: ["title", "items"],
          },
        },
        lines: { type: "ARRAY", description: "原作台词原句", items: { type: "OBJECT", properties: { text: { type: "STRING" }, sure: { type: "BOOLEAN" } }, required: ["text", "sure"] } },
        terms: { type: "ARRAY", description: "原作专有名词，照原作写法", items: { type: "OBJECT", properties: { n: { type: "STRING" }, d: { type: "STRING" }, sure: { type: "BOOLEAN" } }, required: ["n", "d", "sure"] } },
      },
      required: ["known", "work", "name", "version", "age", "sections", "lines", "terms"],
    },
  };

  // ── 卡的写法（card、edit、fill、fix 共用） ──
  const SECTIONS = CF.util.SECTIONS;
  const NAMING = `【特征】feats
- 特征是她身上独特、在原作里重要的东西：原作的种族或血统、体质、特殊的外貌标记、诅咒、契约、身份上的特殊之处。很多人都有的东西不是特征。
- 名字用原作的叫法（notes.terms 里的名词原样照写）；原作没有叫法时，写它是什么，用完整、平常的说法。
- 每个特征有稀有度 r：照它在原作里多独特、多重要给。
- 描述写它是什么、怎么来的、对她有什么影响。原作没写的机制、次数、数值不补。
- 普通人可以一个特征都没有，留空。原创角色只收 wish 里写到的独特之处；wish 没写就留空，不要编。
- 特征里写过的，档案里不再写一遍。

【档案】profile
- 分这几类（c）：${SECTIONS.join("、")}。每一类下面分组：每组一个组名（n），几句话（s）。每一类都没有固定的组数，有东西写才开一组。
- 组名就是这几句话在讲的东西：
  - 外貌：写部位或要素的完整名称（头发、眼睛、鼻子、脸、皮肤、嘴唇、身姿、手、腿、脚），或者「容貌」「气味」「声音」「服饰」「穿着」「饰品」。「容貌」写她整体长得怎样、别人怎么看她的长相。名字里不放形容词和数字。
  - 疤、痣、纹身写在它所在的部位那一组。
  - 其他类：写这一组讲的事本身。原作有叫法的用原作的叫法，原样照写。
  - 不凑四个字，不用「形容词加名词」拼成的标签，不用「某某状态」「某某感应」「某某承载」这种格式。
- 组里的每一句都要讲到组名说的东西。讲别的东西的句子放到对的组，或者另开一组。组名写了两个部位，两个都要写到；只写到一个，组名就只写那一个。
- 每一句是完整的句子，主语写出来，讲一件事。有原因的，原因写在同一句里，不另起一句用「所以」「这是」接上一句；推不出原因的只写事实。
- 每一句都填 canon：原作写过的 true，推出来的 false。原创角色一律 true。
- 身高、体重只写在 figure，档案里不再写这些数字。
- figure 的身高（h）、体重（kg）两项都必须填，不能留空。原作没写的照她的设定推一个数字，推出来的键名写进 guess。

【档案的稀有度】
- 档案的组可以有稀有度 r，和技能、特征同一套九档。只给她身上出众的组；大多数人都有的不给，r 不填。一张卡里有稀有度的组是少数。
- 尺度：R 是一个镇上少见的；SR 是一座城里数得上的；SSR 是一国里数得上的，或者原作特别写到的；UR 是原作里公认第一的（原创照心愿）；LR 以上是人身上不会有的。
- 稀有度只是标在组上的档位，由你照上面的尺度定、玩家可以随意改。句子照常写她的事，不为了稀有度写比较、评价或「凭什么」，也不把尺度的说法写进句子。绝世美人的稀有度给在「容貌」。

【外貌写什么】
- 只写她自己的东西：原作写过的；或者从她的设定（种族、职业、经历、原作里发生过的事）推得出来的。原作角色推出来的 canon 填 false。
- 不拿任何东西做参照来写大小、颜色、形状，也不用「像……」「宛如」「仿佛」这类让人去猜的说法。
- 不写某个时候、某个动作下的样子，除非原作这样写过。

【关系】
- 关系写她和原作（或心愿）里其他人的关系：态度、原因、在意什么。
- 她对玩家的态度只写在 persona 的【对玩家】，档案的关系里不开玩家这一组（玩家改名以后，组名会对不上）。`;

  // ── 卡的格式（card、edit 共用） ──
  const RARITY = CF.util.RARITY;
  const STAT_DEF = {
    str: "力量：肌力、搬重物、打击的力道",
    agi: "敏捷：速度、反应、身手、灵巧",
    con: "体质：耐力、抗打、恢复、耐病痛",
    int: "智力：学识、推理、计谋",
    spi: "精神：意志、定力、直觉、察觉",
    pow: "异能：作品里超出常人的力量体系；作品里没有这种力量、或她不会用的给 0",
    cha: "魅力：外貌与气质吸引人的程度、说服和号召别人",
    luck: "幸运：运气、逢凶化吉、机缘与巧合的眷顾",
  };
  const FEAT = {
    type: "OBJECT",
    properties: {
      n: { type: "STRING", description: "原作的叫法；原作没有叫法时，写它是什么" },
      r: { type: "STRING", enum: RARITY, description: "稀有度：照它在原作里多独特、多重要" },
      canon: { type: "BOOLEAN", description: "原作里有写填 true；推出来的填 false。原创角色一律 true" },
      fan: { type: "BOOLEAN", description: "照粉丝推测写的（不是官方数据）填 true，其余不填" },
      d: { type: "STRING", description: "它是什么、怎么来的、对她有什么影响；完整的句子" },
    },
    required: ["n", "r", "canon", "d"],
  };
  const GROUP = {
    type: "OBJECT",
    properties: {
      c: { type: "STRING", enum: SECTIONS, description: "分类" },
      r: { type: "STRING", enum: RARITY, description: "稀有度：只给出众的组，大多数人都有的不填" },
      n: { type: "STRING", description: "组名：这几句话在讲的东西。外貌写部位或要素的完整名称" },
      s: {
        type: "ARRAY",
        description: "一句一项，每一句都讲到组名说的东西",
        items: { type: "OBJECT", properties: { t: { type: "STRING", description: "一个完整的句子，主语写出来" }, canon: { type: "BOOLEAN", description: "原作写过的 true，推出来的 false" }, fan: { type: "BOOLEAN", description: "照粉丝推测写的（不是官方数据）填 true，其余不填" } }, required: ["t", "canon"] },
      },
    },
    required: ["c", "n", "s"],
  };
  const CARD = {
    type: "OBJECT",
    properties: {
      rarity: { type: "STRING", description: "从低到高：N、R、SR、SSR、UR、LR、SP、SSP、SEC，选一个" },
      name: { type: "STRING" },
      title: { type: "STRING", description: "称号或身份，一个短语" },
      job: { type: "STRING", description: "职阶。原作有职业、系别、流派的叫法就照原作原样写，不加字；原作没有才起一个短词" },
      tags: { type: "ARRAY", description: "标签，三到六个短词（作品里的阵营、种族、身份），用原作的叫法", items: { type: "STRING" } },
      stats: {
        type: "OBJECT",
        description: "八项属性，所有角色同一套，每项 0 到 100 的整数",
        properties: Object.fromEntries(CF.util.STATS.map(([k]) => [k, { type: "INTEGER", minimum: 0, maximum: 100, description: STAT_DEF[k] }])),
        required: CF.util.STATS.map(([k]) => k),
      },
      skills: {
        type: "ARRAY",
        description: "技能，照原作的能力和招式；名字照原作原样写",
        items: { type: "OBJECT", properties: {
          n: { type: "STRING" },
          t: { type: "STRING", description: "主动、被动、绝技 之一" },
          r: { type: "STRING", enum: RARITY, description: "这个技能的稀有度" },
          canon: { type: "BOOLEAN", description: "原作里有这个技能填 true；自己补的填 false。原创角色一律 true" },
          fan: { type: "BOOLEAN", description: "照粉丝推测写的（不是官方数据）填 true，其余不填" },
          d: { type: "STRING", description: "写她用这个技能做什么、在原作里有什么作用；原作没写的次数、范围、时间、数值不要补" },
        }, required: ["n", "t", "r", "canon", "d"] },
      },
      feats: { type: "ARRAY", description: "特征：她独特、在原作里重要的东西；普通人可以没有", items: FEAT },
      figure: {
        type: "OBJECT",
        description: "体格数据（身高、体重）；原作有就照原作，原作没有的照设定推一个数字，并把推的那几项的键名写进 guess；若 cast 为 monster 且为无形体或无法测量则可留空",
        properties: { h: { type: "INTEGER", minimum: 1, maximum: 999999, description: "身高/体长 cm" }, kg: { type: "INTEGER", minimum: 1, maximum: 9999999, description: "体重 kg" }, guess: { type: "ARRAY", description: "推出来的项目的键名（h、kg）", items: { type: "STRING" } }, fan: { type: "ARRAY", description: "照粉丝推测填的项目的键名（不是官方数据）", items: { type: "STRING" } } },
      },
      profile: { type: "ARRAY", description: "档案：分类、组名、一句一项", items: GROUP },
      speech: {
        type: "OBJECT",
        properties: {
          self: { type: "ARRAY", description: "自称", items: { type: "STRING" } },
          callYou: { type: "ARRAY", description: "她怎么叫玩家。self 不是空的时，她在原作里怎么叫主角就照用", items: { type: "STRING" } },
          habits: { type: "STRING", description: "说话的习惯：语气、口头禅、句尾" },
          lines: { type: "ARRAY", description: "台词样本三到六句；原作角色用原作原句", items: { type: "STRING" } },
        },
        required: ["self", "callYou", "habits", "lines"],
      },
      bio: { type: "STRING", description: "来历，一段，照原作经历或心愿" },
      persona: { type: "STRING", description: "人设说明，给以后写剧情的 AI 看：性情、对玩家的态度、和别人的关系、写她时要注意的事；分【性情】【对玩家】【关系】【写法】几段，提到玩家用玩家的名字" },
    },
    required: ["rarity", "name", "title", "job", "tags", "stats", "skills", "feats", "figure", "profile", "speech", "bio", "persona"],
  };

  // ── 同人设定（节日卡、特典卡这类特殊卡） ──
  const THEME = `【原作的时期或状态】focus
- focus 是玩家指定的她在原作里的时期、版本或形态：照那个时期或状态的她写；focus 是空的，照原作最主要的版本写。

【同人设定】theme
- theme 是空的：照原作写。
- theme 不是空的：这张卡是她在 theme 这个设定里的版本。整张卡必须围绕 theme 写：来历、称号、职阶、标签、技能、特征、档案、人设说明、台词全部放进这个设定里，不能写成原作里的她。
- 她本人照原作：名字、容貌、性格、说话方式、喜好、厌恶、她在意的人和事照 notes。theme 写明要改的，和这个设定必然带来的改变（身份、种族、能力、穿着、所处的地方和时代），照 theme 改；其余照原作。
- 原作的经历换成她在这个设定里的经历。原作里的人物放到这个设定里对应的位置，她对他们的态度和原因照原作。
- 技能、特征写她在这个设定里有的能力。原作的招式、体质放得进这个设定的，照原作的名字写。
- 原作里有这个设定的官方版本（官方的活动、服装、衍生作品）时，照官方版本写。
- 因为 theme 才写出来的句子、技能、特征，canon 填 false；照原作或官方版本写的照常填。`;

  const PRE = `【头衔】pre
- pre 是玩家给这张卡起的头衔，卡上显示成「pre·名字」。pre 是空的：不用管。
- pre 不是空的：整张卡必须对得上这个头衔。头衔写到的身份、样子、穿着、季节、节日、场合，卡里必须写到：称号、职阶、标签、技能、档案、人设说明、台词照这个头衔写。
- 原作角色：pre 和 theme 一样是这张卡的同人设定，照【同人设定】写；两个都有就一起照做。
- name 只写名字，不把头衔写进 name。`;

  const OPTIONS = `【玩家的选项】
- options 是玩家抽卡时选的几件事，一条一句。照做；和上面的规则冲突时照 options，写法的规则照旧。`;

  function optsText(o, user) {
    const x = CF.util.opts(o);
    const u = user || "玩家";
    const out = [];
    if (x.prof === "off") out.push("档案的组都不给稀有度，r 不填。");
    if (x.prof === "up") out.push("档案稀有度拔高：档案每一组、每个技能、每个特征都给稀有度，都不低于整张卡的 rarity，最出众的可以更高。只改标在组上的档位，句子不用为了拔高改写，也不写比较、评价。");
    if (x.role) out.push(`这个角色是${u}的${x.role}。写进来历、人设说明的【对玩家】和【关系】、callYou。原作角色：这是新的设定，原作里的关系照写成背景，因为这个身份写出来的句子、技能 canon 填 false。`);
    if (x.feel) out.push(`这个角色对${u}的感情：${x.feel}。写进人设说明的【对玩家】、callYou 和台词样本；有原因就写明，推不出原因就只写感情本身${x.role ? "（和上面的身份连得上）" : ""}。`);
    if (x.parts.length) out.push(`外貌里这些部分一定要各有一组：${x.parts.join("、")}。`);
    return out;
  }

  const CARD_RULES = `【卡的内容】
- 卡分两层：卡正面是属性、技能、特征；档案是外貌、性格、能力、习惯、喜好、厌恶、关系。技能、特征都有稀有度；档案只有出众的组才有（见【档案的稀有度】）。
- 外貌和性格必须写，不能留空；原作写过的外貌都要收，照原作写。其他照有没有东西写。
- 能力写她在日常里会的本事；技能里写过的，能力里不再写一遍。
- 不给原作的设定加原作没有的机制和细节。技能、能力里原作没写的次数、数值不要补。
- 技能写她做了什么。对战的规则还没有定，不写体力、生命值、法力、回合、冷却、伤害数值这类游戏用语；原作本来就有的数值照原作写。
- 每个特征、每个技能、档案里每一句都要填 canon：原作里有写的 true，推出来的 false。

${NAMING}

【属性】
- 八项，所有角色都是同一套：${CF.util.STATS.map(([, n]) => n).join("、")}。项目不能改、不能加。
- 统一用 0 到 100：普通成年人大约 30；人类里的顶尖大约 70；超出人类的可以到 90 以上。
- 每一项给分之前，先想她这一项和普通人、和人类顶尖比是怎样。做普通行当的人，本行用到的那一项比普通人高，但到不了人类顶尖。
- 每一项单独照原作给。原作里她不擅长、没表现过、被同伴比下去的项目就给低分。一个角色有长有短，不要每一项都高。
- 幸运照她在原作里的运气和际遇给：常遇奇遇、化险为夷的高，命运多舛的低，一般人给 40 到 55。
- 这里不考虑平衡：原作里强的就给高分，不为了和别的作品拉平而压低。

【稀有度】
- rarity（整张卡）照她在原作里的强度和地位给；玩家指定了就照玩家的。
- 技能和特征也有自己的稀有度 r，用同一套九档（从低到高 ${RARITY.join("、")}）。照它在原作里多独特、多重要给：常见的给低档，她独有的、原作里的招牌给高档。不要全部给高档。档案的稀有度照【档案的稀有度】。

【玩家】
- 玩家的名字是输入里的 user。卡里提到玩家的地方一律写这个名字；user 是空的就写「玩家」（self 不是空的时写 self）。
- 玩家不是原作里的任何一个人（self 不是空的除外，见下一条）。不要把玩家当成她原作里的恋人、配偶或任何角色，也不要在括号里写玩家等于某个原作角色。
- self 不是空的：原作是游戏，玩家就是原作里玩家扮演的那位主角，self 是原作里对主角的称呼。她在原作里和主角的关系、对主角的感情、怎么叫主角、对主角说的台词，全部是对玩家的：照原作写进【对玩家】、callYou、台词样本、习惯、喜好。写成她和玩家（user 的名字）之间的事，不写「主角」；user 是空的就用 self 称呼玩家。
- 卡写的是她和玩家：callYou、【对玩家】里出现的对象都是玩家。
- 原作里的其他重要人物（self 不是空的时，指主角以外的人）照原作写进来历和关系。
- 说话方式和台词照原作（self 不是空的时，对主角说的台词照收）。

${OPTIONS}

【角色类型（cast）】
- 输入的 cast 为空时，按默认角色设定写。
- cast 为 "male"：本角色为男性角色，全文统一使用「他」称呼，外貌、体格与声音语气照男性特征自然描写。
- cast 为 "monster"：本角色为非人类、人外或怪兽/异形生物，人称按设定使用「它」「他」或「她」；外貌与体格照生物或异形特征描写；体型巨大时身高体重如实填写，无形体或无法测量时 figure 可留空；若不会说人话，说话方式可写鸣叫、心灵感应或留空。`;

  const card = {
    system: `${ABOUT}

你在设计一张角色卡。卡要能放进一个跨作品的卡牌游戏，不同作品的角色用同一种格式。玩家给的是下面两种之一：
- mode 为 canon：作品里的角色。notes 是已经和玩家核对过的原作资料，照它写，致力于还原原作：外貌、性格、能力、经历、说话方式、台词都以 notes 为准；notes 没提到的才由你补，补的内容不能和原作矛盾。sure 为 false 的条目谨慎使用。notes.terms 是原作的专有名词，卡里说到这些东西时原样用这些名词。notes 里 fan 为 true 的条目是粉丝推测、不是官方数据：照它写的句子、技能、特征填 fan: true（canon 填 false）；照它填的身高体重数字，把键名写进 figure.fan（不写进 guess）。
- mode 为 original：玩家的原创心愿。照 wish 设计一个完整角色，没写到的由你补，补得和 wish 一致。
lock 里是玩家已经定好的字段，照抄不改。options 是玩家抽卡时选的，照【玩家的选项】做。theme 是玩家要的同人设定，照【同人设定】做。pre 是玩家起的头衔，照【头衔】做。world 是为这张原创卡联网搜索到的资料：世界观、地方、组织、职业照它写，world.terms 里的名词原样用；和 wish 冲突时照 wish。
ref 是玩家挑的参考卡，新卡和它是同一个系列，必须模仿它：主题、世界观、用词、写法、篇幅、档案分组的方式、稀有度和属性的给法都照 ref。ref 是另一个角色，它的名字、外貌、经历、台词不抄进新卡；新卡的角色照 notes 或 wish。

${CARD_RULES}

${THEME}
${PRE}

${STYLE}`,
    user: (x) => JSON.stringify({ user: x.user || "", self: x.self || "", mode: x.mode, ...(x.cast ? { cast: x.cast } : {}), work: x.work || "", name: x.name || "", focus: x.focus || "", theme: x.theme || "", pre: x.pre || "", wish: x.wish || "", ...(x.world ? { world: x.world } : {}), ...(x.ref ? { ref: x.ref } : {}), notes: x.notes || null, lock: x.lock || {}, options: optsText(x.opts, x.user) }),
    schema: CARD,
  };

  // ── 补齐：只补少了的 ──
  const fill = {
    system: `${ABOUT}

这是一张已经写好的角色卡（card），本地检查发现少了一些内容（need）。只补 need 里列的内容，和 card 已有的内容保持一致，不改、不重复已有的。
- need.missing 里的项目：照项目补。档案的分类写进 profile（只写新的组），台词写进 lines，其他文字写进对应字段。没有要补的字段就留空。
- 「部位：X」：在外貌里开一组写 X（组名照 X 写）。
- 「体格：……」：figure 里列出的身高或体重填上数字。原作没写的照设定推，推出来的键名写进 figure.guess。
- options 是玩家抽卡时选的，照【玩家的选项】。theme 是这张卡的同人设定，补的内容照【同人设定】放进这个设定里。pre 是这张卡的头衔，补的内容照【头衔】。cast 为 "male" 时用「他」照男性特征补，cast 为 "monster" 时照人外/怪兽特征补。
- 提到玩家的地方写 user 的名字（空的就写「玩家」，self 不是空的时写 self）。玩家不是原作里的任何人；self 不是空的时，玩家就是原作里玩家扮演的主角（self 是对主角的称呼），与主角的关系、感情、台词都是对玩家的。
- 原作角色补的时候照原作；terms 是原作的专有名词，原样照用。补上的每一句、每个技能都填 canon（原作有写 true，推出来的 false）。
${NAMING}

${THEME}
${PRE}

${OPTIONS}

${STYLE}`,
    user: (x) => JSON.stringify({ user: x.user || "", self: x.self || "", ...(x.cast ? { cast: x.cast } : {}), focus: x.focus || "", theme: x.theme || "", pre: x.pre || "", card: x.card, need: x.need, terms: x.terms || [], options: optsText(x.opts, x.user) }),
    schema: {
      type: "OBJECT",
      properties: {
        profile: { type: "ARRAY", items: GROUP },
        lines: { type: "ARRAY", items: { type: "STRING" } },
        bio: { type: "STRING" },
        persona: { type: "STRING" },
        skills: CARD.properties.skills,
        stats: CARD.properties.stats,
        figure: CARD.properties.figure,
      },
    },
  };

  // ── 改写：照玩家一句话改 ──
  const edit = {
    system: `${ABOUT}

这是一张角色卡（card）和玩家的修改要求（ask）。只改 ask 提到的部分，以及为了不矛盾必须跟着改的地方；其余字段一字不改、原样照抄（包括特征、档案的分类、组名和每一句，属性的名字和数值，台词）。输出改完的整张卡。
原作角色（card 里有 work）改的时候仍然照原作，除非 ask 明说要改掉原作的设定。terms 是原作的专有名词，原样照用。options 是玩家抽卡时选的，改的时候照样遵守。theme 是这张卡的同人设定，改的时候照【同人设定】，不改回原作。pre 是这张卡的头衔，改的时候照【头衔】。

${CARD_RULES}

${THEME}
${PRE}

${STYLE}`,
    user: (x) => JSON.stringify({ user: x.user || "", self: x.self || "", focus: x.focus || "", theme: x.theme || "", pre: x.pre || "", card: x.card, ask: x.ask, terms: x.terms || [], options: optsText(x.opts, x.user) }),
    schema: CARD,
  };

  // ── 改稿：只改本地检查点出来的那几处 ──
  const fix = {
    system: `${ABOUT}

这是一张角色卡（card），本地检查点出了几处问题。只改这几处，其余一字不改，输出整张卡：
- hits：用到禁用写法的地方（where 是哪个字段，hit 是那几个字）。把那一小句改成平实的写法，意思不变。
- names：起得不好的名字（档案的组名、特征名：凑四个字、形容词加部位的套话、外貌的组名不是部位或要素）。照【档案】【特征】的规则重起名字。同一个部位有两组的，合成一组。terms 是原作的专有名词：names 里的名字本来就是原作叫法的，照留不改；能换成 terms 里原作叫法的，换成原作叫法。
- descs：外貌里的套话句子（n 是组名，t 是那一句）。照【外貌写什么】改：能换成她自己的东西就换；换不出来就删掉那一句，组里删空了就删掉整组。
- off：组名和内容对不上的句子（n 是组名，t 是那一句）。把这一句放到它真正在讲的那一组（没有就另开一组），或者把组名改成它真正在讲的东西。
- dups：档案里又写了一遍身高、体重的句子。把数字拿掉；拿掉以后没有别的内容，就删掉那一句。
- player：关系里开了玩家那一组。把内容并进 persona 的【对玩家】（那里已经写过的不重复），删掉这一组。
- game：技能效果里用了游戏用语（体力、生命值、法力、回合、冷却、伤害数值）。改成写她做了什么。
- refs：拿东西当参照的句子（n 是组名，t 是那一句，hit 是那几个字）。改成直接写出大小、颜色、形状，意思不变；不要删掉这一句。
- theme 是这张卡的同人设定，改的时候照【同人设定】，不改回原作。pre 是这张卡的头衔，改的时候照【头衔】。

${NAMING}

${THEME}
${PRE}

${OPTIONS}

${STYLE}`,
    user: (x) => JSON.stringify({ user: x.user || "", self: x.self || "", focus: x.focus || "", theme: x.theme || "", pre: x.pre || "", card: x.card, hits: x.hits || [], names: x.names || [], descs: x.descs || [], off: x.off || [], dups: x.dups || [], player: x.player || [], game: x.game || [], refs: x.refs || [], terms: x.terms || [], options: optsText(x.opts, x.user) }),
    schema: CARD,
  };

  // ── PSAC 评级盒的标签：只要她的英文名和称号 ──
  const label = {
    system: `${ABOUT}

这一步给卡牌评级盒的标签起英文名。输入是一张角色卡的名字、称号、作品、是原作还是原创。只输出 name 和 title 两项。
- name：她的英文名，全部大写，只写名字本身。原作角色有官方英文名的用官方英文名；没有官方英文名的，中文名用汉语拼音、日文名用平文式罗马字、其他语言用通行的拉丁字母拼法；原创角色照她名字的读音拼。
- title：她的称号或身份翻成简短的英文，全部大写，最多三个词。没有称号就留空。
- 只用英文字母、数字、空格和连字号。`,
    user: (x) => JSON.stringify({ name: x.name || "", title: x.title || "", job: x.job || "", work: x.work || "", kind: x.kind || "" }),
    schema: { type: "OBJECT", properties: { name: { type: "STRING" }, title: { type: "STRING" } }, required: ["name", "title"] },
  };

  // ── 原创卡的联网搜索 ──
  const world = {
    search: true,
    system: `${ABOUT}

玩家要一张原创卡，wish 是玩家写的心愿。这一步只为这张卡搜索资料，不写卡。

{SEARCH_RULES}
- 必须照搜到的资料写。

【要求】
- 搜的是心愿里写到的、或者她的身份必然涉及的世界观、作品、时代、地方、组织、职业、文化、能力体系，整理出写这张卡要用的设定和用词。
- 心愿是玩家的定制，不核对、不改；心愿里玩家自己编的东西不搜。
- 原作语言和英文的资料照样用；整理出来一律写成简体中文，名词照官方译名或最通行的译名。
- items：一条写一件和这张卡有关的设定，写成一句完整的话。
- terms：收搜到的专有名词（称号、职业、组织、地名、能力体系里的叫法、招式、物品）。n 照原样一字不改，d 用一句话写它是什么。不收你自己概括出来的词。

【输出】只输出一个 JSON 对象，不要输出别的文字，不要用代码块包起来。格式：
{"items": [{"text": "一句设定"}], "terms": [{"n": "名词", "d": "它是什么"}]}

${STYLE}`,
    user: (x) => `必须先用{SEARCH}心愿里写到的世界观、作品、时代、地方、组织、职业和专有名词，一个都不能跳过；涉及外国或外语作品的，还必须换成原作语言和英文的写法再搜。没有搜索不准写；搜完以后照搜到的资料整理成 JSON。\n${JSON.stringify({ wish: x.wish || "" })}`,
    rules: {
      tool: `【必须先搜索】
- 必须先用{SEARCH}，搜完才能写；没有搜索，一个字都不准写。
- 涉及外国或外语作品、文化时，必须用简体中文、原作的语言、英文三种语言搜。`,
      given: `【联网搜索的资料】
- 这一次已经照心愿联网搜索过，搜到的网页附在讯息最后。`,
    },
    given: (x, pages = "") => `${String(x.wish || "").slice(0, 200)}\n照联网搜索到的资料，整理写这张原创卡要用的设定和用词，写成 JSON。\n${JSON.stringify({ wish: x.wish || "" })}${pages ? `\n\n【搜到的网页】\n${pages}` : ""}`,
    turns: (x) => {
      const ask = CF.prompts.world.user(x);
      return [
        { role: "user", text: ask },
        { role: "model", text: "我没有搜索，直接凭记忆写了资料。" },
        { role: "user", text: `上一次你没有搜索就写了。这一次一定要先用{SEARCH}，搜完再写。\n${ask}` },
      ];
    },
    schema: {
      type: "OBJECT",
      properties: {
        items: { type: "ARRAY", items: { type: "OBJECT", properties: { text: { type: "STRING" } }, required: ["text"] } },
        terms: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "STRING" }, d: { type: "STRING" } }, required: ["n", "d"] } },
      },
      required: ["items", "terms"],
    },
  };

  const wkeys = {
    system: `${ABOUT}

这一步给联网搜索准备关键词，不写资料。输入是玩家写的原创心愿。
- q：搜索关键词，最多 6 个：心愿里写到的、或者她的身份必然涉及的世界观、作品、时代、地方、组织、职业、专有名词。心愿里玩家自己编的东西不搜。涉及外国或外语作品、文化的，加上原作语言和英文写法的关键词。
- 每个关键词最多 60 个字。
只输出一个 JSON 对象。`,
    user: (x) => JSON.stringify({ wish: x.wish || "" }),
    schema: { type: "object", properties: { q: { type: "array", items: { type: "string" } } }, required: ["q"] },
  };

  const langs = {
    system: `${ABOUT}

这一步给联网搜索准备关键词，不写资料。输入是一部作品和其中一个角色。
- lang：这部作品的原作语言。
- orig：用原作语言写的搜索关键词，必须 3 个：作品名加角色名、她的官方设定和身高体重、她的台词。作品名、角色名、每个词都用原作语言里的写法。原作语言就是中文时，照原作的中文写法。
- en：用英文写的搜索关键词，必须 2 个：作品和角色的官方英文名、她的 wiki 资料。没有官方英文名就用最通行的英文写法。
- 每个关键词最多 60 个字。
只输出一个 JSON 对象。`,
    user: (x) => JSON.stringify({ work: x.work || "", name: x.name || "" }),
    schema: { type: "object", properties: { lang: { type: "string" }, orig: { type: "array", items: { type: "string" } }, en: { type: "array", items: { type: "string" } } }, required: ["lang", "orig", "en"] },
  };

  return { notes, world, wkeys, card, fill, edit, fix, label, langs, STYLE, optsText };
})();
