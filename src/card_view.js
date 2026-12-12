// 卡的画面：正面（C 属性型：稀有度、职阶、名字、属性、技能、特征）、卡背与档案（卡页「⋯」→「档案」打开的一页，不是卡的背面）。
//   稀有度在卡、技能、特征上；档案只有出众的组有（普通的不标）。原作卡里推出来的东西用虚线框，原创卡没有原作，不分。
//   front(card, {mini}) 回传一个元素；立绘读 CF.art（没上传时用名字的第一个字当占位）。
//   稀有度特效分层：光晕 .cv-glow、边框 .cv-frame（LR 起有转动的 .cv-ring）、卡面 .cv-face（彩箔 .cv-foil、扫光 .cv-sheen、
//   跟着手指的反光 .cv-glare）、出框的人物 .cv-pop、上排 .cv-top、装饰线 .cv-orn（UR 起内框，SP 起上下金线与宝石）、抽到时的爆光 .cv-burst。
//   档位越高层越多；小卡只留边框转动与扫光，卡离开画面就暂停。holder(正面, 卡背) 让卡拿在手上转、翻面。
CF.view = (() => {
  const { el } = CF.util;
  const tierOf = (r) => {
    const i = CF.util.RARITY.indexOf(String(r || "").toUpperCase());
    return i < 0 ? 2 : i; // 自己写的稀有度照 SR
  };
  const rclass = (r) => {
    const k = String(r || "").toUpperCase();
    return CF.util.RARITY.includes(k) ? "r-" + k.toLowerCase() : "r-sr r-x";
  };
  // 镭射镀膜图案（空字串表示跟随稀有度默认；none 为无镀膜）
  const FOILS = [
    { k: "", n: "默认" },
    { k: "rainbow", n: "极彩虹光" },
    { k: "prism", n: "棱镜拉丝" },
    { k: "cross", n: "星格十字" },
    { k: "cosmos", n: "宇宙星尘" },
    { k: "cosmos-lite", n: "宇宙星尘·轻" },
    { k: "cracked", n: "碎冰晶面" },
    { k: "sunburst", n: "放射星芒" },
    { k: "hex", n: "蜂巢晶格" },
    { k: "wave", n: "水波流光" },
    { k: "gold", n: "鎏金拉丝" },
    { k: "none", n: "无镀膜" },
  ];
  const foilName = (card) => (FOILS.find((x) => x.k === (card?.foil || "")) || FOILS[0]).n;
  const hasFoil = (card) => (card?.foil === "none" ? false : card?.foil ? true : tierOf(card?.rarity) >= 4);
  const BORDERS = [
    { k: "", n: "默认" },
    { k: "fractured", n: "碎镜镭射" },
  ];
  const POP_MODES = [
    { k: "top", n: "顶部" },
    { k: "all", n: "全向" },
    { k: "inner", n: "破内框" },
    { k: "none", n: "关闭" },
  ];
  const craftSummary = (card) => {
    const parts = [];
    if (card?.cleanFace) parts.push("纯净");
    if (card?.border === "fractured") parts.push("碎镜");
    if (card?.foil) parts.push(foilName(card));
    return parts.length ? parts.join(" · ") : foilName(card);
  };

  // 技能、特征的稀有度小标签；没有就不放
  // 卡面上的技能：最多四个，不足四个全上；稀有度高的先上（从高排到低，一样高的照原来的顺序）。
  //   以前「稀有度低于这张卡的不上卡面」，SEC 卡的技能全被拿掉、卡面一个技能都没有（作者：至少得显示吧），拿掉了
  const rank = (r) => (r ? tierOf(r) : -1);
  const faceList = (card, list) => (list || []).map((x, i) => [x, i]).sort((a, b) => rank(b[0].r) - rank(a[0].r) || a[1] - b[1]).map(([x]) => x).slice(0, 4);
  // 称号 · 职阶：两个一样就只写一次（Karina 的称号、职阶都是 Rocket Puncher）
  // 名字前面的头衔（玩家在编辑页自己写的，做节日卡、特典卡用）：「圣诞小鹿·Karina」
  const fullName = (card) => [card.pre, card.name].filter(Boolean).join("·");
  // 出处（卡面右上那颗）：原作卡写作品名（没写写「原作」），原创卡写「原创」。
  //   照参考卡归进的系列（from）不显示，只给收藏页分组用（作者：系统明白就行）
  const workOf = (card) => (card.source?.kind === "canon" ? String(card.source?.work || "").trim() || "原作" : "原创");
  const subline = (card) => [...new Set([card.title, card.job].map((x) => (x || "").trim()).filter(Boolean))].join(" · ");
  // 标签里和称号、职阶一样的不再写（那一行字比较大，只留那边；作者：卡面上有两个「第一适格者」）
  const tagsOf = (card) => { const sub = new Set([card.title, card.job].map((x) => (x || "").trim())); return (card.tags || []).filter((t) => t && !sub.has(String(t).trim())); };
  // 卡面的属性写英文缩写（作者要的）：STR、AGI……；玩家自己改过名字的照写
  const ABBR = Object.fromEntries(CF.util.STATS.map(([k, n]) => [n, k.toUpperCase()]));
  const abbr = (k) => ABBR[k] || k;
  const rk = (r) => (r ? el("span", `rk ${rclass(r)}`, r) : "");
  // 推出来的（原作没写）：只有原作卡才分
  const guess = (card, x) => card.source?.kind === "canon" && x?.canon === false;
  // 粉丝推测（不是官方数据）：虚线框再加「非官方」
  const gcls = (card, x, g = "guess") => (guess(card, x) ? (x.fan ? `${g} fan` : g) : "");

  // 卡离开画面就暂停动画（收藏页一屏很多张小卡）
  const watched = new Set();
  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((es) => {
        for (const e of es) e.target.classList.toggle("is-off", !e.isIntersecting);
      }, { rootMargin: "80px 0px" })
    : null;
  function watch(c) {
    if (!io) return;
    for (const x of watched) if (!x.isConnected) (io.unobserve(x), watched.delete(x));
    c.classList.add("is-off");
    watched.add(c);
    io.observe(c);
  }

  // 装饰线：viewBox 与卡同为 5:7，不会变形；线宽不随卡缩放
  // 装饰线：UR 起一圈内框，跟卡的边同心（圆角 = 卡的圆角减掉往里缩的距离，四个角都对得上）；SP 起内框上下正中各一颗宝石。
  //   以前是 SVG 画的方框加四角宝石，圆角和卡的边对不上、宝石浮在角外面，作者说难看，改成 CSS 的同心框。
  //   更早 SR 起有「四角线」（只有四个角的方框），像相机取景框，作者不要，拿掉了
  function ornaments(t) {
    if (t < 4) return null;
    // SEC：作者给的烫金线框（双线、角上的缺口和四芒星、上下正中的菱形、两侧的折线、一排小点），一张 SVG 铺满整张卡
    if (t >= 8) {
      const o = el("div", "cv-orn deco");
      o.setAttribute("aria-hidden", "true");
      o.innerHTML = secLines();
      return o;
    }
    const o = el("div", "cv-orn" + (t >= 6 ? " gem" : ""));
    o.setAttribute("aria-hidden", "true");
    return o;
  }
  // SEC 的烫金线（照作者给的图量的，单位是卡宽的 1%，卡 100 × 140）：画左上四分之一，再左右、上下翻出另外三份。
  //   外线 3.7、内线 5.1：角上外线往下折、接一段圆弧到左边，内线交叉的地方一颗四芒星；
  //   上下正中外线折成 V、内线弯上去接一颗菱形；左右正中同一套转个方向；外线中间各有一排四个小点。
  //   网页和分享图共用（分享图读成图片画进 canvas），颜色写在属性里；卡是实物，不跟主题换颜色
  const SEC_GOLD = "#dcb661";
  function secLines(color = SEC_GOLD) {
    const O = 3.7, I = 5.1, dots = (pts) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="0.3"/>`).join("");
    const star = (x, y, r) => `<path d="M${x} ${y - r}Q${x + 0.16 * r} ${y - 0.16 * r} ${x + r} ${y}Q${x + 0.16 * r} ${y + 0.16 * r} ${x} ${y + r}Q${x - 0.16 * r} ${y + 0.16 * r} ${x - r} ${y}Q${x - 0.16 * r} ${y - 0.16 * r} ${x} ${y - r}z"/>`;
    const q = `<g fill="none" stroke="${color}" stroke-width="0.3" stroke-linejoin="round" stroke-linecap="round">` +
      `<path d="M22.4 ${O}H8.6L8.2 ${I}A4.5 4.5 0 0 1 ${O} 9.6V23.5"/>` + // 角：外线往下折、圆弧接到左边
      `<path d="M29.6 ${O}H46.3L50 7.6"/>` + // 上缘外线，到正中折成 V
      `<path d="M${I} ${I}H47.9Q48.5 ${I} 48.85 4.6"/>` + // 上缘内线，弯上去接菱形
      `<path d="M${O} 50.6V66.3L7.6 70"/>` + // 左边外线，到正中折成 V
      `<path d="M${I} ${I}V67.9Q${I} 68.5 4.6 68.85"/>` + // 左边内线
      `</g><g fill="${color}">` +
      dots([[23.8, O], [25.2, O], [26.6, O], [28, O], [O, 25], [O, 26.4], [O, 27.8], [O, 29.2]]) +
      `<path d="M48.85 4.6L50 3.35L51.15 4.6L50 5.85z"/><path d="M4.6 68.85L3.35 70L4.6 71.15L5.85 70z"/>` + // 菱形
      star(I, I, 1.5) + `</g>`;
    return `<svg ${NS} width="500" height="700" viewBox="0 0 100 140" preserveAspectRatio="none">` +
      `<g>${q}</g><g transform="matrix(-1 0 0 1 100 0)">${q}</g><g transform="matrix(1 0 0 -1 0 140)">${q}</g><g transform="matrix(-1 0 0 -1 100 140)">${q}</g></svg>`;
  }

  // ── 立绘 ──
  //   去背的 PNG（四周透明）会「出框」：人物的头从卡的上缘冒出来。做法是同一张图放两份、位置一样：
  //   一份在卡面里（被卡面裁掉），一份盖在边框上、只露出上缘那一条（.cv-pop），接缝在同一个位置，看不出来。
  //   人物的范围（不透明的外框）读一次就记住（fit）；没有透明的就照旧铺满。
  const fits = new Map();
  function fitOf(id, url, given = null) {
    if (fits.has(id)) return fits.get(id);
    // 在后台解码、缩到 96 宽（createImageBitmap）再量：以前 <img> onload 就直接 drawImage，大图要在主线程上同步解码，
    //   打开系列时每张小卡卡 200 多毫秒（6 倍降速量的），换页动画一顿一顿（作者：打开系列时会卡一下）。
    //   img.decode() 以后再 drawImage 也不行：Chromium 画到 canvas 时还是会在主线程上再解一次（量过，一次卡 1.5 秒）
    const measure = (src, nw, nh) => {
      const W = 96, H = Math.max(1, Math.round((96 * nh) / nw));
      const cv = Object.assign(document.createElement("canvas"), { width: W, height: H });
      const g = cv.getContext("2d", { willReadFrequently: true });
      g.drawImage(src, 0, 0, W, H);
      return { W, H, cv, g, ar: nw / nh };
    };
    const viaBitmap = async () => {
      const bm = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: 96, resizeQuality: "low" });
      const nw = given?.naturalWidth || bm.width, nh = given?.naturalHeight || bm.height;
      const m = measure(bm, nw, nh);
      bm.close?.();
      return m;
    };
    const viaImg = () => new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => ok(measure(im, im.naturalWidth, im.naturalHeight));
      im.onerror = no;
      im.src = url;
    });
    const load = () => {
      if (given && given.naturalWidth > 0 && given.naturalHeight > 0) return Promise.resolve(measure(given, given.naturalWidth, given.naturalHeight));
      return typeof createImageBitmap === "function" ? viaBitmap().catch(viaImg) : viaImg();
    };
    const p = load().then(({ W, H, cv, g, ar }) => {
      try {
        let d;
        try { d = g.getImageData(0, 0, W, H).data; } catch { return { pop: false, ar }; }
        const a = (x, y) => d[(y * W + x) * 4 + 3];
        // 四条边上有一成以上是透明的，才当成去背图
        let edge = 0, clear = 0;
        for (let x = 0; x < W; x++) for (const y of [0, H - 1]) (edge++, a(x, y) < 24 && clear++);
        for (let y = 0; y < H; y++) for (const x of [0, W - 1]) (edge++, a(x, y) < 24 && clear++);
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a(x, y) > 40) (x < x0 && (x0 = x), x > x1 && (x1 = x), y < y0 && (y0 = y), y > y1 && (y1 = y));
        const pop = clear / edge > 0.1 && x1 > x0 && y1 > y0;
        return { pop, ar, box: pop ? [x0 / W, y0 / H, (x1 - x0 + 1) / W, (y1 - y0 + 1) / H] : null };
      } finally {
        cv.width = cv.height = 0;
      }
    }).catch(() => ({ pop: false, ar: 1 }));
    if (fits.size > 80) fits.delete(fits.keys().next().value);
    fits.set(id, p);
    return p;
  }
  // 去背图放在哪：人物的头顶高出卡 over（卡高的比例），左右置中。回传 % 座标（以整张卡为准）。
  //   先让整个人从头到卡底；全身立绘这样头太小，就放大到人宽约卡宽的九成（最多放大 1.8 倍），腿留在卡外面，变成半身到大腿；
  //   太宽（张开手、长发）就缩小到卡宽。
  function place(f, over) {
    const [bx, by, bw, bh] = f.box;
    let hi = (1 + over) / bh; // 图的高，以卡高为 1
    let wi = hi * f.ar * 1.4; // 图的宽，以卡宽为 1（卡是 5:7）
    const z = Math.min(1.8, Math.max(1, 0.9 / (bw * wi)));
    (hi *= z), (wi *= z);
    if (bw * wi > 1.02) (hi *= 1.02 / (bw * wi), (wi = hi * f.ar * 1.4));
    return { left: (0.5 - (bx + bw / 2) * wi) * 100, top: (-over - by * hi) * 100, width: wi * 100 };
  }
  // 立绘的两种（作者定的）：
  //   透明背景（去背）的图 → 出框：人物的头从卡的上缘冒出来；
  //   不透明的图 → 就用那张图本身铺满整张卡（卡本来就是全图卡的版式，字叠在图上，不另外设计）。
  //   两种都照玩家调过的位置和大小（card.artFit = { x, y, s }：往右挪几成卡宽、往下挪几成卡高、放大几倍）。
  //   base 是没调之前的位置（以卡宽为 1：左、上（以卡高为 1）、宽），applyFit 套上玩家调的。
  function baseOf(f, mini, popMode = "top") {
    if (f.pop && popMode !== "inner" && popMode !== "none") {
      const at = place(f, 0.085);
      return { l: at.left / 100, t: at.top / 100, w: at.width / 100, ar: f.ar };
    }
    const w = Math.max(1, 1.4 * f.ar); // 铺满：宽至少一张卡宽，高至少一张卡高（破内框/全图与同画布背景像素级对齐）
    const h = w / f.ar / 1.4;
    return { l: (1 - w) / 2, t: (1 - h) / 2, w, ar: f.ar };
  }
  const FIT0 = { x: 0, y: 0, s: 1 };
  function artRect(card, f) {
    const pm = card.popMode || "top";
    const b = baseOf(f, false, pm), fit = card.artFit || FIT0, s = fit.s || 1;
    const h = b.w / b.ar / 1.4;
    const cx = b.l + b.w / 2 + (fit.x || 0), cy = b.t + h / 2 + (fit.y || 0);
    return { l: cx - (b.w * s) / 2, t: cy - (h * s) / 2, w: b.w * s, h: h * s, pop: !!(f.pop && pm !== "inner" && pm !== "none") };
  }
  function applyFit(img, b, fit = FIT0) {
    const s = fit.s || 1;
    const h = b.w / b.ar / 1.4; // 图的高，以卡高为 1
    const cx = b.l + b.w / 2 + (fit.x || 0), cy = b.t + h / 2 + (fit.y || 0);
    const L = cx - (b.w * s) / 2, T = cy - (h * s) / 2, W = b.w * s, H = h * s;
    Object.assign(img.style, { left: L * 100 + "%", top: T * 100 + "%", width: W * 100 + "%" });
    if (img._cv) for (const [k, v] of [["--ml", L], ["--mt", T], ["--mw", W]]) img._cv.style.setProperty(k, v.toFixed(4));
    if (img._glare) Object.assign(img._glare.style, { left: (-L / W) * 100 + "%", top: (-T / H) * 100 + "%", width: (100 / W) + "%", height: (100 / H) + "%" });
  }
  function setFit(cv, fit) {
    for (const img of cv.querySelectorAll(".cv-img")) img._base && applyFit(img, img._base, fit);
  }
  const done = new Map(); // 网址 → 量好的结果
  function place2(card, layer, pop, mini, ph, u, f, now = false) {
    const cv = layer.closest(".cv") || pop.closest(".cv");
    const pm = card.popMode || "top";
    const outerPop = !!(f.pop && pm !== "inner" && pm !== "none");
    const base = baseOf(f, mini, pm);
    const img = Object.assign(el("img", "cv-img" + (now ? " now" : "")), { alt: "", src: u, decoding: "async" });
    img._base = base;
    if (f.pop && pm !== "none" && cv) (img._cv = cv), cv.style.setProperty("--mu", `url("${u}")`);
    applyFit(img, base, card.artFit);
    if (outerPop) {
      const top = img.cloneNode();
      top._base = base;
      applyFit(top, base, card.artFit);
      pop.append(top);
      cv?.classList.add("has-pop");
      if (cv && hasFoil(card)) {
        const fx = el("div", "cv-img cv-pop-fx");
        fx._base = base;
        fx.style.aspectRatio = String(f.ar);
        fx.style.setProperty("--m", `url("${u}")`);
        fx._glare = el("div", "cv-pop-card");
        const popFoil = el("div", "cv-foil");
        const popFoilI = el("i");
        popFoil.append(popFoilI);
        fx._glare.append(popFoil, el("div", "cv-glare"));
        const faceFoilI = cv.querySelector(".cv-face .cv-foil i");
        if (faceFoilI) {
          requestAnimationFrame(() => {
            const [a] = faceFoilI.getAnimations?.({ subtree: true }) || [];
            const [m] = popFoilI.getAnimations?.({ subtree: true }) || [];
            if (a && m && a.currentTime != null) m.currentTime = a.currentTime;
          });
        }
        // 扫光（隔一下「刷——」过来的那道光，出框那截也要有）：和卡面里那道对齐时间，一起扫过去
        const sheen = cv.querySelector(".cv-face .cv-sheen");
        if (sheen) {
          const mine = el("div", "cv-sheen");
          fx._glare.append(mine);
          requestAnimationFrame(() => { const [a] = sheen.getAnimations?.() || [], [m] = mine.getAnimations?.() || []; if (a && m && a.currentTime != null) m.currentTime = a.currentTime; });
        }
        fx.append(fx._glare);
        applyFit(fx, base, card.artFit);
        pop.append(fx);
      }
    }
    ph.remove();
    layer.append(img);
    if (!mini && cv && card.spatial?.on && card.spatial?.zones?.length) mountWarp(cv, layer, img, base, card);
    if (cv && card.spatial) applySpatial(cv, card.spatial, card.bgFit);
  }
  // 局部软体微形变（WebGL 单次绘制；680x952 视网膜上限 + 包围盒早退 + 多项式 smoothstep，无 exp，每像素一次除法）
  // 位移场是「上端固定、越往下晃得越多」：每个区域的支撑范围是 ±2 个半径的方框，顶边（中心上方 2ry）是挂着的那条线，
  // 往下用 smoothstep 渐变到中心下方 1ry 达到满幅，左右在 1.3~2 个半径之间淡出、底部在 1.4~2 之间淡出（淡出带尽量落在透明处）。
  // 这样整块肉像果冻一样整体甩，皮肤中间的高光、纹理不会被一圈钟形梯度挤歪（旧的钟形场在中间一圈拉伸能到 46%）。
  // 多个区域按覆盖度做软并集、强度按覆盖度加权平均：重叠处不会叠出鼓包，也不再有 min(1,w) 的硬截断，强度 >100% 也不出折痕。
  // s<0 的钉子区域照旧（圆形 t^4），用来把不该动的地方按住。
  const WARP_VS = "attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}";
  const WARP_FS = `precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_j;
uniform vec4 u_bb;
uniform vec4 u_z[4];
uniform float u_s[4];
varying vec2 v;
void main(){
  if(v.x<u_bb.x||v.x>u_bb.z||v.y<u_bb.y||v.y>u_bb.w){gl_FragColor=texture2D(u_tex,v);return;}
  float cov=1.,se=0.,swr=0.,sdx=0.,gx=0.,gy=0.,pin=0.;
  for(int i=0;i<4;i++){
    float s=u_s[i];
    if(abs(s)>0.001){
      vec2 d=v-u_z[i].xy;
      vec2 n=d*u_z[i].zw;
      if(s<0.0){
        float d2=dot(n,n);
        if(d2<4.0){float t=1.0-d2*0.25;float t2=t*t;pin+=(-s)*t2*t2;}
      }else if(abs(n.x)<2.0&&abs(n.y)<2.0){
        float ux=clamp(abs(n.x)*1.428571-1.857143,0.0,1.0);
        float ex=1.0-ux*ux*(3.0-2.0*ux);
        float q=clamp(n.y*0.333333+0.666667,0.0,1.0);
        float rp=q*q*(3.0-2.0*q);
        float ub=clamp(n.y*1.666667-2.333333,0.0,1.0);
        float eb=1.0-ub*ub*(3.0-2.0*ub);
        float e=ex*eb;
        float es=e*s;
        cov*=1.0-e;
        se+=e;
        swr+=es*rp;
        sdx+=es*rp*d.x;
        gx-=es*8.571429*ux*(1.0-ux)*sign(n.x)*rp*eb;
        gy+=es*ex*(2.0*q*(1.0-q)*eb-10.0*rp*ub*(1.0-ub));
      }
    }
  }
  float k=clamp(1.0-pin,0.0,1.0);
  float inv=(1.0-cov)*k*k*(3.0-2.0*k)/max(se,0.0001);
  float w=swr*inv;
  vec2 su=v+vec2(sdx*inv*u_j.y*0.05-w*u_j.x*0.030,-w*u_j.y*0.024);
  if(su.x<0.||su.x>1.||su.y<0.||su.y>1.){gl_FragColor=vec4(0.);return;}
  vec4 c=texture2D(u_tex,su);
  float sh=1.0+clamp((gx*u_j.x*0.022+gy*u_j.y*0.026)*inv,-0.045,0.045);
  gl_FragColor=vec4(c.rgb*sh,c.a);
}`;
  // 所有活着的形变画布 / 卡页把玩器：页面换走以后主动收掉（iOS 同时只给约 16 个 WebGL，旧的不还会被系统硬抢、还占显存）
  const warps = new Set(), holders = new Set();
  function sweep() {
    for (const w of warps) if (w.seen && !w.cvs.isConnected) w.cleanup();
    for (const h of holders) if (h.seen() && !h.el.isConnected) (h.destroy(), holders.delete(h));
  }
  function mountWarp(cv, layer, img, base, card) {
    cv._warp?.cleanup?.();
    sweep();
    const cvs = el("canvas", "cv-img cv-warp now");
    cvs._base = base;
    cvs.style.aspectRatio = String(base.ar);
    cvs.style.pointerEvents = "none";
    applyFit(cvs, base, card.artFit);
    cvs.style.zIndex = img.style.zIndex;
    layer.append(cvs);
    let gl = null, dead = false, ready = false, uJ = null, uBB = null, uZ = null, uS = null;
    let curZones = card.spatial.zones || [], lastJx = 99, lastJy = 99;
    const uploadZones = (zs) => {
      curZones = zs || [];
      if (!gl || !ready || dead) return;
      const zv = new Float32Array(16), sv = new Float32Array(4);
      let bx0 = 1, by0 = 1, bx1 = 0, by1 = 0;
      for (let i = 0; i < 4; i++) {
        const z = curZones[i];
        if (z && Math.abs(z.s) > 0.001) {
          zv[i*4] = z.x; zv[i*4+1] = z.y; zv[i*4+2] = 1 / z.rx; zv[i*4+3] = 1 / z.ry; sv[i] = z.s;
          if (z.s > 0) {
            bx0 = Math.min(bx0, z.x - z.rx * 2.02); by0 = Math.min(by0, z.y - z.ry * 2.02);
            bx1 = Math.max(bx1, z.x + z.rx * 2.02); by1 = Math.max(by1, z.y + z.ry * 2.02);
          }
        } else {
          zv[i*4+2] = 1; zv[i*4+3] = 1; sv[i] = 0;
        }
      }
      gl.uniform4f(uBB, bx0, by0, bx1, by1);
      gl.uniform4fv(uZ, zv);
      gl.uniform1fv(uS, sv);
      lastJx = 99; lastJy = 99;
    };
    const draw = (jx, jy, force = false) => {
      if (!gl || !ready || dead) return;
      if (!api.seen && cvs.isConnected) api.seen = true;
      const x = jx || 0, y = jy || 0;
      if (!force && (x || y) && Math.abs(x - lastJx) + Math.abs(y - lastJy) < 0.0025) return;
      if (!force && !x && !y && !lastJx && !lastJy) return;
      lastJx = x; lastJy = y;
      gl.uniform2f(uJ, x, y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const cleanup = () => {
      dead = true;
      warps.delete(api);
      if (gl) {
        try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch {}
        gl = null;
      }
      cvs.remove();
      img.hidden = false;
      if (cv._warp?.cvs === cvs) cv._warp = null;
    };
    const api = { cvs, draw, setZones: (zs) => (uploadZones(zs), draw(0, 0, true)), cleanup, seen: false };
    cv._warp = api;
    warps.add(api);
    // 纹理先缩成和画布一样大再传（画布本来就只有 680×952，原图整张塞进显存是白占：一张 1500×2100 的图要 12MB 显存，上传时还卡一下）。
    //   缩图用浏览器的高品质缩放，画面和原来 GPU 直接拿大图采样一样（大图缩小采样还更容易起锯齿）
    const upload = () => {
      if (cvs.width >= img.naturalWidth) return gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      const c = Object.assign(document.createElement("canvas"), { width: cvs.width, height: cvs.height });
      try {
        const g = c.getContext("2d");
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(img, 0, 0, c.width, c.height);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      } catch {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      } finally {
        c.width = c.height = 0; // 传完就还掉，不多占一份
      }
    };
    const init = () => {
      if (dead || !img.naturalWidth) return;
      // 控制 WebGL 纹理缓冲上限 680x952（手机 350px 卡面仍达 ~2x 视网膜清晰度，像素量减半、合成带宽降 55%）
      const sc = Math.min(1, 680 / img.naturalWidth, 952 / img.naturalHeight);
      cvs.width = Math.max(2, Math.round(img.naturalWidth * sc));
      cvs.height = Math.max(2, Math.round(img.naturalHeight * sc));
      // iOS 在后台或显存吃紧时会收回 WebGL：收回时先露出原图（不会整个人消失），还回来再重新接上
      cvs.addEventListener("webglcontextlost", (e) => { e.preventDefault(); ready = false; if (!dead) img.hidden = false; });
      cvs.addEventListener("webglcontextrestored", () => { if (!dead) setup(); });
      setup();
    };
    const setup = () => {
      gl = cvs.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "high-performance" });
      if (!gl) { cvs.remove(); return; }
      if (gl.isContextLost()) return;
      const comp = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
      const vs = comp(gl.VERTEX_SHADER, WARP_VS), fs = comp(gl.FRAGMENT_SHADER, WARP_FS);
      if (!vs || !fs) { cleanup(); return; }
      const prog = gl.createProgram();
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cleanup(); return; }
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "a");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      upload();
      gl.viewport(0, 0, cvs.width, cvs.height);
      gl.disable(gl.BLEND);
      uJ = gl.getUniformLocation(prog, "u_j");
      uBB = gl.getUniformLocation(prog, "u_bb");
      uZ = gl.getUniformLocation(prog, "u_z[0]");
      uS = gl.getUniformLocation(prog, "u_s[0]");
      ready = true;
      uploadZones(curZones);
      draw(0, 0, true);
      img.hidden = true;
    };
    if (img.complete && img.naturalWidth) init();
    else img.addEventListener("load", init, { once: true });
  }
  // 收藏页闲着的时候（app 叫），把收藏里的立绘一张张先在后台解好、量好：第一次点开系列时就不用在滑动中途解图
  async function warm(cards) {
    for (const c of cards || []) {
      if (!c?.id || !CF.art?.url) continue;
      const u = await CF.art.url(c.id).catch(() => null);
      if (!u || done.has(u)) continue;
      const img = new Image();
      img.src = u;
      await img.decode().catch(() => {});
      done.set(u, await fitOf(c.id + "|" + u, u, img));
      await new Promise((r) => (window.requestIdleCallback || setTimeout)(r, { timeout: 400 }));
    }
  }
  // 出框卡的背景（作者要的：自己抠好人物，背景另外上传）：存在 CF.art 的「卡的 id#bg」，铺满卡里面、压在人物后面；人物照样出框
  const BG = (id) => id + "#bg";
  // 空间场景的独立图层：存在 CF.art 的「卡的 id#sp:图层id」
  const SP = (id, lid) => id + "#sp:" + lid;
  const blurCss = (b) => (b > 0.05 ? `blur(${(b * 0.35).toFixed(2)}cqw)` : "none");
  // 背景的位置和大小：先铺满卡（cover），再照 bgFit 挪、放大（以卡宽、卡高为单位，以卡中间为准）；用 CSS 变量以叠加空间视差
  // 空间视差最远推到几倍：holder 手指把玩模式 spx 上限 1.65（陀螺仪模式 1）。背景、立绘照这个留余量，转到很斜也不露出卡面底色
  const SP_REACH = 1.65;
  function setBgFit(node, fit, sp) {
    const f = fit || {};
    const on = !!sp?.on;
    const dz = on ? (sp.bg?.z ?? -0.65) * (sp.bg?.p ?? 1) : 0;
    const baseS = f.s || 1;
    // 开启空间场景时，背景至少略微放大以覆盖最大视差位移，避免倾斜时露出边缘空白（手指把玩最多推到 SP_REACH 倍）
    const sc = on && baseS >= 0.98 ? baseS + Math.abs(dz) * 0.075 * SP_REACH : baseS;
    for (const b of node.matches?.(".cv-bg") ? [node] : node.querySelectorAll(".cv-bg")) {
      b.style.setProperty("--tx", (f.x || 0) * 100 + "%");
      b.style.setProperty("--ty", (f.y || 0) * 100 + "%");
      b.style.setProperty("--sc", sc.toFixed(4));
      b.style.setProperty("--dz", dz.toFixed(4));
      b.style.setProperty("--bl", on ? blurCss(sp.bg?.blur || 0) : "none");
      b.style.zIndex = on ? String(Math.round(((sp.bg?.z ?? -0.65) + 2) * 100)) : "";
    }
  }
  function applySpatial(cv, sp, bgFit) {
    if (!cv) return;
    const on = !!sp?.on;
    cv.classList.toggle("is-spatial", on);
    const artZ = sp?.art?.z ?? 0.25, artP = sp?.art?.p ?? 1, artBlur = sp?.art?.blur || 0;
    cv.style.setProperty("--art-dz", on ? (artZ * artP).toFixed(4) : "0");
    cv.style.setProperty("--art-bl", on ? blurCss(artBlur) : "none");
    cv.style.setProperty("--art-sc", on ? (1 + Math.abs(artZ * artP) * 0.075 * SP_REACH).toFixed(4) : "1");
    const artZIdx = Math.round((artZ + 2) * 100);
    for (const artImg of cv.querySelectorAll(".cv-art .cv-img")) artImg.style.zIndex = on ? String(artZIdx) : "";
    const fbd = cv.querySelector(".cv-fborder");
    if (fbd) fbd.style.zIndex = on ? (cv.classList.contains("pop-none") ? String(Math.max(200, artZIdx + 1)) : "200") : "";
    if (bgFit !== undefined) setBgFit(cv, bgFit, sp);
    else {
      const b = cv.querySelector(".cv-bg");
      if (b) {
        const dz = on ? (sp?.bg?.z ?? -0.65) * (sp?.bg?.p ?? 1) : 0;
        b.style.setProperty("--dz", dz.toFixed(4));
        b.style.setProperty("--bl", on ? blurCss(sp?.bg?.blur || 0) : "none");
        b.style.zIndex = on ? String(Math.round(((sp?.bg?.z ?? -0.65) + 2) * 100)) : "";
      }
    }
    const map = new Map((sp?.layers || []).map((l) => [l.id, l]));
    let anySpring = false;
    for (const el2 of cv.querySelectorAll(".cv-sp")) {
      const l = map.get(el2.dataset.spId);
      el2.hidden = !on || !l;
      if (!on || !l) continue;
      const dz = (l.z || 0) * (l.p ?? 1);
      const baseS = l.s || 1;
      const sc = baseS >= 0.98 ? baseS + Math.abs(dz) * 0.05 : baseS;
      el2.style.setProperty("--tx", (l.x || 0) * 100 + "%");
      el2.style.setProperty("--ty", (l.y || 0) * 100 + "%");
      el2.style.setProperty("--sc", sc.toFixed(4));
      el2.style.setProperty("--dz", dz.toFixed(4));
      el2.style.setProperty("--bl", blurCss(l.blur || 0));
      el2.style.zIndex = String(Math.round(((l.z || 0) + 2) * 100));
      const jb = Math.max(0, Math.min(1, Number(l.jb) || 0));
      el2.classList.toggle("is-spring", jb > 0);
      if (jb > 0) {
        anySpring = true;
        el2.style.setProperty("--jb", jb.toFixed(3));
        el2.style.setProperty("--jy-o", ((l.jy ?? 0.5) * 100).toFixed(1) + "%");
      } else {
        el2.style.removeProperty("--jb");
        el2.style.removeProperty("--jy-o");
      }
    }
    if (cv._warp && sp?.zones) cv._warp.setZones(sp.zones);
    cv.classList.toggle("has-css-spring", on && anySpring);
    cv.classList.toggle("has-spring", on && (anySpring || !!(sp?.zones?.length)));
  }
  const SP_FX = [
    { k: "", n: "普通" },
    { k: "holo", n: "钻石细闪" },
    { k: "gold", n: "星砂烫金" },
    { k: "chrome", n: "冷烫星银" },
    { k: "emboss", n: "透明压纹" },
  ];
  function spatialInto(card, layer) {
    const sp = card.spatial;
    if (!sp?.layers?.length) return;
    const cv = layer.closest(".cv");
    for (const l of sp.layers) {
      const put = (u) => {
        if (!u) return;
        let node;
        if (l.fx) {
          node = el("div", `cv-sp cv-sp-fx fx-${l.fx}`);
          node.style.setProperty("--m", `url("${u}")`);
          const base = Object.assign(el("img", "cv-sp-base"), { alt: "", src: u, decoding: "async" });
          const sand = el("div", "cv-sp-sand");
          const spark = el("div", "cv-sp-spark");
          spark.innerHTML = "<i></i><b></b>";
          node.append(base, sand, spark);
        } else {
          node = Object.assign(el("img", "cv-sp"), { alt: "", src: u, decoding: "async" });
        }
        node.dataset.spId = l.id;
        layer.append(node);
        if (cv) applySpatial(cv, card.spatial, card.bgFit);
      };
      if (card._sp?.[l.id]) { put(card._sp[l.id]); continue; }
      if (!card.id || !CF.art?.url) continue;
      const known = CF.art.peek?.(SP(card.id, l.id));
      if (known !== undefined) put(known);
      else CF.art.url(SP(card.id, l.id)).then(put);
    }
  }
  function bgInto(card, layer) {
    const cv = layer.closest(".cv");
    const put = (u) => {
      if (!u) return;
      const b = Object.assign(el("img", "cv-bg"), { alt: "", src: u, decoding: "async" });
      setBgFit(b, card.bgFit, card.spatial);
      layer.prepend(b);
    };
    if (card._bg) return put(card._bg);
    if (!card.id || !CF.art?.url) return;
    const known = CF.art.peek?.(BG(card.id));
    if (known !== undefined) return put(known);
    CF.art.url(BG(card.id)).then(put);
  }
  // 烫金签名（作者要的：自己做好的签名图，盖在卡面上）：存在 CF.art 的「卡的 id#sign」，压在立绘和字底的暗色上面、字的下面，
  //   不跟着倾斜视差（签名是印在卡面上的）。位置和大小存在卡的 signFit（和 artFit 同一套）：没调之前宽七成卡宽、左右置中、
  //   上缘在卡高三成；往右几成卡宽 x、往下几成卡高 y、以签名中间为准放大 s
  const SIGN = (id) => id + "#sign";
  const SIGN0 = { l: 0.15, t: 0.3, w: 0.7 };
  function setSignFit(node, fit) {
    const f = fit || {};
    for (const b of node.matches?.(".cv-sign") ? [node] : node.querySelectorAll(".cv-sign")) {
      Object.assign(b.style, { left: (SIGN0.l + (f.x || 0)) * 100 + "%", top: (SIGN0.t + (f.y || 0)) * 100 + "%", width: SIGN0.w * 100 + "%", transform: `scale(${f.s || 1})` });
    }
  }
  function signInto(card, face) {
    const put = (u) => {
      if (!u) return;
      const b = Object.assign(el("img", "cv-sign"), { alt: "", src: u, decoding: "async" });
      setSignFit(b, card.signFit);
      const shade = face.querySelector(".cv-shade");
      if (shade) shade.after(b);
      else face.append(b);
    };
    if (card._sign) return put(card._sign);
    if (!card.id || !CF.art?.url) return;
    const known = CF.art.peek?.(SIGN(card.id));
    if (known !== undefined) return put(known);
    CF.art.url(SIGN(card.id)).then(put);
  }
  // 胶囊里的字上下左右置中：照这几个字实际画出来的上下左右范围（canvas 的 actualBoundingBox）挪，不靠字体的行距。
  //   行距置中是照整个字体的上下空白算的，小写字母（aespa 只有 x 高度和 p 的下伸）就会偏（作者：作品名的字母又没居中）
  const inkCtx = document.createElement("canvas").getContext("2d");
  // 收藏页一次建几十张卡，每张都要量字：以前每张各量各的（读、写、再读），一帧里强制排版几十上百次。
  //   现在排进同一个队，同一帧里先把要读的一次读完、再一起写，排版只算几次；量出来的结果和以前一模一样
  const measQ = new Set();
  let measRaf = 0;
  const measLater = (task) => {
    measQ.add(task);
    if (!measRaf) measRaf = requestAnimationFrame(() => (measRaf = requestAnimationFrame(flushMeas)));
  };
  function flushMeas() {
    measRaf = 0;
    const tasks = [...measQ];
    measQ.clear();
    const inks = [], shrinks = [];
    for (const t of tasks) (t.ink ? inks : shrinks).push(t);
    if (inks.length) inkBatch(inks);
    if (shrinks.length) fitBatch(shrinks);
  }
  function inkBatch(tasks) {
    // 读：字号、字体、框的大小（第一次读排一次版，之后都是现成的）
    const jobs = [];
    for (const { node } of tasks) {
      if (!node.isConnected || !node.textContent || !node.offsetHeight) continue;
      const cs = getComputedStyle(node);
      jobs.push({ node, fs: parseFloat(cs.fontSize), font: `${cs.fontWeight} ${parseFloat(cs.fontSize)}px ${cs.fontFamily}`, oh: node.offsetHeight, ow: node.offsetWidth });
    }
    // 写：网页里这行字的基线实际在哪：放一个 0 大小、贴着基线的小方块量（不靠行距推算；中文回退字体、缩小字号时推算会偏）
    for (const j of jobs) {
      j.mark = document.createElement("i");
      j.mark.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      j.node.append(j.mark);
    }
    // 读：基线位置（这里排一次版）
    for (const j of jobs) {
      const r = j.node.getBoundingClientRect(), k = r.height / j.oh || 1; // 小卡整张缩小过，换回没缩小的大小
      j.base = (j.mark.getBoundingClientRect().bottom - r.top) / k;
    }
    // 写：拿掉小方块、挪字
    for (const j of jobs) {
      j.mark.remove();
      const { node, fs, base } = j;
      inkCtx.font = j.font;
      const m = inkCtx.measureText(node.textContent);
      // 上下只照字本身量，括号、引号、标点不算（全角括号比字高，看起来置中是照字）
      const core = node.textContent.replace(/[()（）「」『』【】\[\]《》〈〉“”‘’"'、，,。.·・\-—_~～!！?？:：;；\s]/g, "") || node.textContent;
      const v = core === node.textContent ? m : inkCtx.measureText(core);
      const sy = (j.oh / 2 - (base - (v.actualBoundingBoxAscent - v.actualBoundingBoxDescent) / 2)) / fs;
      // 左右也照字形：全角括号「）」只占左半格、右半格是空白，照字宽置中会往左偏（作者截图：福音战士新剧场版（EVA新剧场版））
      const sx = (j.ow / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2) / fs;
      node.style.transform = `translate(${sx.toFixed(3)}em, ${sy.toFixed(3)}em)`;
    }
  }
  function inkMid(node) {
    const task = { ink: true, node };
    measLater(task);
    document.fonts?.ready.then(() => node.isConnected && measLater(task));
  }
  // 作品名太长就一格一格缩字（每格 4%，最小到 45%）。以前一格一格试，每试一格排一次版、一张卡最多 14 次；
  //   现在照宽度先猜到差不多的那一格，再往前后各看一格对齐到和以前一模一样的那一格，所有卡一起试，几轮就好
  function fitBatch(tasks) {
    const jobs = tasks.filter(({ src }) => src.isConnected && src.clientWidth);
    for (const { src } of jobs) src.style.fontSize = "";
    for (const j of jobs) {
      j.base = parseFloat(getComputedStyle(j.src).fontSize);
      j.w = j.c.clientWidth || 1;
      j.step = j.base * 0.04;
      const over = j.src.scrollWidth > j.src.clientWidth + 0.5;
      j.k = 0;
      if (!over) { j.done = true; continue; }
      // 字宽大致跟字号成正比：猜到刚好塞得下的那一格
      const est = (j.base * j.src.clientWidth) / j.src.scrollWidth;
      j.k = Math.max(1, Math.min(14, Math.ceil((j.base - est) / j.step)));
      j.lo = 0; // 已知塞不下的最大一格
    }
    const kf = (j, k) => j.base - j.step * k;
    for (let round = 0; round < 16 && jobs.some((j) => !j.done); round++) {
      const live = jobs.filter((j) => !j.done);
      for (const j of live) j.src.style.fontSize = kf(j, j.k) + "px";
      for (const j of live) j.fit = j.src.scrollWidth <= j.src.clientWidth + 0.5;
      for (const j of live) {
        if (j.fit || j.k >= 14) {
          // 塞得下（或已经缩到底）：前一格也塞得下的话还要再往前退（以前是从大到小一格一格找，停在第一格塞得下的）
          if (j.fit && j.k - 1 > j.lo) { j.hi = j.k; j.k--; continue; }
          if (!j.fit && j.hi) j.k = j.hi;
          j.done = true;
        } else {
          j.lo = j.k;
          if (j.hi) { j.k = j.hi; j.done = true; } else j.k++;
        }
      }
    }
    for (const j of jobs) {
      if (!j.k) { j.src.style.fontSize = ""; continue; }
      const f = kf(j, j.k);
      j.src.style.fontSize = ((f / j.w) * 100).toFixed(2) + "cqw";
    }
  }

  function artInto(card, layer, pop, mini) {
    bgInto(card, layer);
    spatialInto(card, layer);
    const cv = layer.closest(".cv");
    if (cv && card.spatial) applySpatial(cv, card.spatial, card.bgFit);
    const ph = el("div", "cv-ph");
    ph.append(el("b", null, (card.name || "?").slice(0, 1)));
    layer.append(ph);
    // card._art：还没存进来的立绘（收卡时先看一眼用的，是 data: 网址）
    if (!card._art && (!card.id || !CF.art?.url)) return;
    const known = card._art || CF.art.peek?.(card.id);
    if (known && done.has(known)) return place2(card, layer, pop, mini, ph, known, done.get(known), true);
    (card._art ? Promise.resolve(card._art) : CF.art.url(card.id)).then(async (u) => {
      if (!u) return;
      const img = new Image();
      img.src = u;
      // 先在后台解码好、量好再放进去：不然图一出现就在画面上解码，换页、翻卡时会顿一下
      await img.decode().catch(() => {});
      const f = await fitOf(card.id + "|" + u, u, img);
      if (!String(u).startsWith("data:")) {
        if (done.size >= 80) done.delete(done.keys().next().value);
        done.set(u, f);
      }
      place2(card, layer, pop, mini, ph, u, f);
    });
  }


  // 卡号：从 id 算一个四位数，像实体卡角落的收藏编号
  const serial = (id) => {
    let h = 0;
    for (const ch of String(id || "x")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return String(h % 10000).padStart(4, "0");
  };

  // ── 正面 ──
  //   上排：左稀有度、右出处，两颗一样高、在同一条线上。
  //   下面一块由下往上：卡号线、特征、技能框、属性（4 × 2）、标签、名字与称号。字最小 3cqw（大卡约 9px）。
  //   小卡只留稀有度、名字和八项属性的长条（看形状，不看数字）。
  function front(card, { mini = false } = {}) {
    const t = tierOf(card.rarity);
    const clean = !!card.cleanFace;
    // 设置里的「卡面」：完整（默认）或只留名字（正面只有稀有度、名字、称号，属性和技能翻到档案看）
    const plain = CF.util.store.peek("cf.face") === "name";
    const fCls = card.foil ? ` f-${card.foil}` : "";
    const bCls = card.border ? ` b-${card.border}` : "";
    const pCls = card.popMode && card.popMode !== "top" ? ` pop-${card.popMode}` : "";
    const c = el("div", `cv ${rclass(card.rarity)}${fCls}${bCls}${pCls}${clean ? " clean" : ""}${mini ? " mini" : ""}${plain ? " plain" : ""}`);
    if (!clean && t >= 2) c.append(el("div", "cv-glow")); // SR 是不动的淡光，SSR 起会呼吸
    const frame = el("div", "cv-frame");
    if (!clean && t >= 5) frame.append(el("div", "cv-ring"));
    c.append(frame);
    const face = el("div", "cv-face");
    const move = el("div", "cv-move"); // 跟着倾斜微微移动（视差）
    const art = el("div", "cv-art");
    if (card.border === "fractured") {
      const fb = el("div", "cv-fborder");
      fb.setAttribute("aria-hidden", "true");
      fb.innerHTML = `<img class="cv-fb-base" src="assets/fractured-border.webp" alt="" decoding="async"/><div class="cv-fb-holo"><i></i><b></b></div>`;
      art.append(fb);
    }
    move.append(art);
    face.append(move);
    if (hasFoil(card)) {
      const foil = el("div", "cv-foil");
      foil.append(el("i"));
      face.append(foil);
    }
    if (!clean) face.append(el("div", "cv-shade"));
    signInto(card, face);

    if (!clean) {
      const p = el("div", "cv-panel");
      const id = el("div", "cv-id");
      id.append(el("b", null, fullName(card) || "（没有名字）"));
      const sub = subline(card);
      if (sub) id.append(el("span", null, sub));
      p.append(id);
      const stats = (card.stats || []).slice(0, 8);
      if (!plain) {
        if (tagsOf(card).length) p.append(el("div", "cv-tags", tagsOf(card).slice(0, 4).join(" · ")));
        const st = el("div", "cv-stats");
        for (const s of stats) {
          const d = el("div");
          d.append(el("span", null, abbr(s.k)), el("b", null, String(s.v)));
          st.append(d);
        }
        p.append(st);
        const sk = faceList(card, card.skills);
        if (sk.length) {
          const box = el("div", "cv-skills");
          for (const s of sk) {
            const r = el("span");
            r.append(rk(s.r), el("b", null, s.n));
            box.append(r);
          }
          p.append(box);
        }
      }
      {
        const foot = el("div", "cv-foot");
        foot.append(el("span", null, "WAIFU TCG"), el("span", null, `${card.rarity || ""} · No.${serial(card.id || card.name)}`));
        p.append(foot);
      }
      face.append(p);
    }
    if (hasFoil(card)) face.append(el("div", "cv-sheen"));
    if (!mini && !clean && t >= 3) face.append(el("div", "cv-burst"));
    if (!mini) face.append(el("div", "cv-glare"));
    c.append(face);

    const popMove = el("div", "cv-move cv-popwrap");
    const pop = el("div", "cv-pop");
    popMove.append(pop);
    c.append(popMove);
    artInto(card, art, pop, mini);

    if (!clean) {
      const top = el("div", "cv-top");
      const rb = el("span", "cv-rar");
      rb.append(el("b", null, card.rarity || ""));
      top.append(rb);
      const src = el("span", "cv-src");
      const srcT = el("span", "cv-src-t", workOf(card));
      src.append(srcT);
      inkMid(srcT);
      top.append(src);
      measLater({ src, c });
      c.append(top);
      const o = ornaments(t);
      if (o) c.append(o);
    }
    watch(c);
    return c;
  }

  // ── 卡背 ──
  //   预设是作者给的图（img/back.webp）；另有作品专用的卡背（BACKS，作者给的 EVA 卡背）；
  //   玩家在设置里上传的存在 CF.art 的「__back__」（own）。每张卡可以在卡页换（存在卡的 back），
  //   没选过的卡：上传过自己的就用自己的，没有就用预设
  const BACK_KEY = "__back__";
  const BACK_IMG = "img/back.webp";
  const BACKS = [
    { k: "def", n: "默认", src: BACK_IMG },
    { k: "eva00", n: "EVA-00", src: "img/back-eva00.webp" },
    { k: "eva", n: "EVA-01", src: "img/back-eva.webp" },
    { k: "eva02", n: "EVA-02", src: "img/back-eva02.webp" },
    { k: "mtg", n: "MTG", src: "img/back-mtg.webp" },
    { k: "ua", n: "UA", src: "img/back-ua.webp" },
  ];
  function reverse({ mini = false, card = null, k } = {}) {
    const c = el("div", "cv rev" + (mini ? " mini" : ""));
    const face = el("div", "rev-face");
    const img = Object.assign(el("img", "rev-img"), { alt: "", decoding: "async" });
    face.append(img);
    c.append(face);
    // 要用哪张：指定的预设 → 卡背库的那张 → 旧版这张卡自己的（id#back，还没收进库里）→ 默认卡背（预设、库里的一张或旧版的 __back__）→ 预设「默认」
    //   小卡先拿库里的小图。已经读过的图同步放上去，没读过的等读到再放（不先闪一下预设）
    const B = CF.backs, preset = (x) => BACKS.find((b) => b.k === x);
    const libKeys = (x) => {
      const id = B?.idOf(x);
      return id && B.has(id) ? (mini ? [B.tkey(id), B.key(id)] : [B.key(id)]) : null;
    };
    const want = k || card?.back;
    let fin = preset(want)?.src || null;
    const chain = [];
    if (!fin) {
      const lk = libKeys(want);
      if (lk) chain.push(...lk);
      else {
        if (card?.id && !k) chain.push(card.id + "#back");
        const d = B?.def?.();
        fin = preset(d)?.src || null;
        if (!fin) chain.push(...(libKeys(d) || [BACK_KEY]));
      }
    }
    const put = (u) => {
      if (u) c.classList.add("own");
      img.src = u || fin || BACK_IMG;
    };
    const go = (i) => {
      for (; i < chain.length; i++) {
        const u = CF.art?.peek?.(chain[i]);
        if (u === undefined) {
          if (!CF.art?.url) break;
          CF.art.url(chain[i]).then((v) => (v ? put(v) : go(i + 1)), () => go(i + 1));
          return;
        }
        if (u) return put(u);
      }
      put(null);
    };
    go(0);
    return c;
  }

  // 立绘是哪一种：出框（去背）、大手绘（不透明），没有立绘是 null
  async function artKind(card) {
    const u = card?._art || (card?.id && (await CF.art?.url?.(card.id)));
    if (!u) return null;
    return (await fitOf(card.id + "|" + u, u)).pop ? "pop" : "full";
  }

  // ── PSAC 评级盒（Professional Sports Authenticator by Claude）──
  //   照 PSA 的比例（约 80 × 136 mm），上面一条标签、下面卡槽；标签是自己的样子，不照抄 PSA 的商标和红色标签。
  //   标签三行全大写英文：年份 WAIFU TCG 系列名 / #卡号 英文名（模型起的）/ 稀有度 OUT OF FRAME 或 FULL ART；
  //   右边评分（GEM MT 10 …），下面 8 位编号；条码（Code 128）、二维码都是真的编出来的。满分的标签是金色。
  //   back: true 是盒子的背面（卡背、标签背面的大二维码和编号）
  const GRADES = [[10, "GEM MT"], [9, "MINT"], [8, "NM-MT"], [7, "NM"], [6, "EX-MT"], [5, "EX"], [4, "VG-EX"], [3, "VG"], [2, "GOOD"], [1, "PR"]];
  const gradeWord = (g) => (GRADES.find(([n]) => n === +g) || GRADES[0])[1];
  // 二维码：真的编出来（src/vendor/qrcode.js，Kazuhiko Arase 的 MIT 开源库），扫得出这张盒子的资料（作者：以前照编号乱画的格子不真实）。
  //   纠错 M、版本照内容自动挑；四周留 4 格空白（标准要求的静区）
  function qr(text, fallback = "PSAC", { clear = false } = {}) {
    let q;
    const make = (t) => {
      const o = qrcode(0, "M");
      o.addData(String(t || "PSAC"));
      o.make();
      return o;
    };
    try {
      q = make(text);
    } catch {
      try { q = make(fallback); } catch { return ""; }
    }
    const n = q.getModuleCount();
    // 在 3D 翻面的背面层（.obj-r，iPhone Safari 下 rotateY(180deg) + visibility 切换）里，
    // 含数百个子路径的内联 SVG 容易在 GPU 合成时丢帧变白；预渲染成单张像素级 PNG <img> 彻底避免消失
    if (typeof document !== "undefined") {
      try {
        const pad = clear ? 0 : 4, total = n + pad * 2;
        const scale = Math.max(2, Math.floor(192 / total));
        const size = total * scale;
        const cv = Object.assign(document.createElement("canvas"), { width: size, height: size });
        const g = cv.getContext("2d");
        if (g) {
          if (!clear) {
            g.fillStyle = "#ffffff";
            g.fillRect(0, 0, size, size);
          }
          g.fillStyle = clear ? "#161310" : "#141019";
          for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + pad) * scale, (y + pad) * scale, scale, scale);
          const url = cv.toDataURL("image/png");
          cv.width = cv.height = 0;
          if (url && url.startsWith("data:image/png")) return `<img class="qr" src="${url}" alt="" decoding="sync" />`;
        }
      } catch {}
    }
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    const pad = clear ? 0 : 4;
    return `<svg class="qr" viewBox="${-pad} ${-pad} ${n + pad * 2} ${n + pad * 2}" shape-rendering="crispEdges" aria-hidden="true">${clear ? "" : `<rect x="${-pad}" y="${-pad}" width="${n + pad * 2}" height="${n + pad * 2}" class="q0"/>`}<path class="q1" d="${d}"/></svg>`;
  }
  const qrText = (card, sl) => [sl.look === "cgc" ? "CGC" : sl.look === "psa" ? "PSA" : "PSAC", sl.cert, sl.look === "cgc" ? "PRISTINE 10" : `${gradeWord(sl.grade)} ${+sl.grade || 10}`, sl.cgc1 || sl.label || "", sl.cgc2 || "WAIFU TCG"].filter(Boolean).join(" | ");
  // 条码：真的 Code 128（C 字集，两位数字一个码），把编号编进去，扫得出来（作者：以前照编号乱画的条码不真实）。
  //   回传 {list: [[起点, 宽], ...] 黑条, n: 总格数}，左右各留 10 格空白（标准要求的静区）
  const C128 = "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232".split(" ");
  const QUIET = 10;
  function bars(cert) {
    let digits = String(cert || "").replace(/\D/g, "");
    if (digits.length % 2) digits = "0" + digits;
    const codes = [105];
    for (let i = 0; i < digits.length; i += 2) codes.push(+digits.slice(i, i + 2));
    codes.push(codes.reduce((sum, c, i) => sum + c * (i || 1), 0) % 103); // 检查码
    const widths = codes.map((c) => C128[c]).join("") + "2331112"; // 最后是结束码
    const list = [];
    let x = QUIET;
    [...widths].forEach((w, i) => {
      if (i % 2 === 0) list.push([x, +w]);
      x += +w;
    });
    return { list, n: x + QUIET, quiet: QUIET };
  }
  const barSvg = (cert) => {
    const { list, n } = bars(cert);
    // 左右的静区不画出来（标签本来就是白底），条码的头尾才和上面的字对齐
    return `<svg class="sl-bars" viewBox="${QUIET} 0 ${n - 2 * QUIET} 10" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><path d="${list.map(([x, w]) => `M${x} 0h${w}v10h-${w}z`).join("")}"/></svg>`;
  };
  // 评级标签的卡名拆成两行（长名字不再把整块字缩得很小；有空格照词断，尽量两行差不多宽，不把孤零零的连字号留在行首）
  function splitLabel(text, measure) {
    const s = String(text || "").trim();
    if (s.length < 4) return null;
    const score = (a, b) => {
      const wa = measure(a), wb = measure(b);
      const pen = /^[-·/:]/.test(b) ? 1.18 : /\s[-·/:]$/.test(a) ? 1.08 : 1;
      return Math.max(wa, wb) * pen + Math.abs(wa - wb) * 0.02;
    };
    let best = null, bestS = Infinity;
    const trySplit = (a, b) => {
      a = a.trim(); b = b.trim();
      if (!a || !b) return;
      const sc = score(a, b);
      if (sc < bestS) { bestS = sc; best = [a, b]; }
    };
    for (let i = 0; i < s.length; i++) if (/\s/.test(s[i])) trySplit(s.slice(0, i), s.slice(i + 1));
    if (!best) for (let i = 1; i < s.length - 1; i++) if (/[-·/:]/.test(s[i])) trySplit(s.slice(0, i + 1), s.slice(i + 1));
    if (!best) for (let i = 1; i < s.length; i++) trySplit(s.slice(0, i), s.slice(i));
    return best;
  }
  // 决定标签左边是用单行还是卡名拆两行，以及统一字号（网页 fitLabel 和分享图 drawSlab 共用）
  //   sz: 默认字号；maxWrap: 拆两行时的上限字号（4 行放进 12.8mm）；min: 最小字号
  function planLabel(lines, tw, sz, maxWrap, min, measure) {
    const [l0, l1, l2] = lines.map((t) => String(t || "").trim());
    const w0 = measure(l0, false), w1 = measure(l1, true), w2 = measure(l2, false);
    const wide1 = Math.max(w0, w1, w2);
    const f1 = wide1 > tw ? Math.max(min, (sz * tw) / wide1) : sz;
    const parts = splitLabel(l1, (t) => measure(t, true));
    if (parts && w1 > tw) {
      const wide2 = Math.max(w0, measure(parts[0], true), measure(parts[1], true), w2);
      const f2 = Math.min(maxWrap, wide2 > tw ? Math.max(min, (sz * tw) / wide2) : maxWrap);
      if (f2 > f1 + 0.05) return { wrap: true, nameLines: parts, fs: f2 };
    }
    return { wrap: false, nameLines: [l1], fs: f1 };
  }
  // 标签左边的字一样大：卡名太长时拆成两行，不然三行一起缩到放得下（以前不换行，长名字把整块字缩得很小，作者说难看）
  function fitLabel(box) {
    const run = () => {
      if (!box.isConnected) return;
      const left = box.querySelector(".sl-left");
      if (!left) return;
      const sEl = left.querySelector(".sl-series"), nEl = left.querySelector(".sl-name"), vEl = left.querySelector(".sl-var");
      const ls = [sEl, nEl, vEl];
      const rawName = nEl.dataset.raw ?? nEl.textContent;
      left.classList.remove("wrap");
      nEl.textContent = rawName;
      ls.forEach((d) => (d.style.fontSize = ""));
      const tw = left.clientWidth;
      if (!tw) return;
      const cs = getComputedStyle(sEl), sz = parseFloat(cs.fontSize);
      const fam = cs.fontFamily;
      const measure = (t, bold) => {
        inkCtx.font = `${bold ? 700 : 400} ${sz}px ${fam}`;
        return inkCtx.measureText(t).width;
      };
      const plan = planLabel([sEl.textContent, rawName, vEl.textContent], tw, sz, sz * (3.55 / 4.32), 3, measure);
      left.classList.toggle("wrap", plan.wrap);
      nEl.textContent = plan.wrap ? plan.nameLines.join("\n") : rawName;
      let f = plan.fs;
      if (plan.wrap || f < sz - 0.05) ls.forEach((d) => (d.style.fontSize = f + "px"));
      // 以实际排版的 scrollWidth 兜底（防止不同平台字体度量和 canvas 差一两个像素）
      const over = () => ls.some((d) => d.scrollWidth > d.clientWidth + 0.5);
      while (over() && f > 3) {
        f -= 0.25;
        ls.forEach((d) => (d.style.fontSize = f + "px"));
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(run));
    document.fonts?.ready.then(run);
  }
  // ── 评级盒的壳和标签上的装饰线（照作者自己设计的卡砖画；单位是毫米，盒 80.3 × 135.8）──
  //   网页和分享图共用这两张 SVG（分享图当成图片画进 canvas，所以颜色、字都写在属性里，不靠 CSS）
  const NS = 'xmlns="http://www.w3.org/2000/svg"';
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);
  const INK2 = "#b4bbc5";
  // 壳有两种（作者要的，评级面板里切换，存在 slab.look）：透明（默认：半透明的壳、半透明的白线，底下透出来）、白色（照设计图的白色压克力、灰线）
  const CASE = {
    clear: { line: "rgba(236,241,248,0.6)", line2: "rgba(236,241,248,0.34)", seat: 0.1, notch: "rgba(236,241,248,0.4)", tx: "#ffffff", txo: 0.34 },
    white: { line: "#c2c8d1", line2: "#d7dce3", seat: 0.45, notch: "#d7dce3", tx: "#8d96a3", txo: 0.5 },
  };
  function caseSvg(card) {
    const sl = card.slab || {};
    const year = new Date(card.created || Date.now()).getFullYear();
    const batch = `BATCH // ${year}_SPECIMEN_${+sl.grade || 10}`;
    const spec = `PSAC // CLEAR ACRYLIC CASE // SPECIMEN NO. ${sl.cert || ""}`;
    const P = CASE[sl.look === "white" ? "white" : "clear"];
    const plus = (x, y) => `<path d="M${x - 0.9} ${y}h1.8M${x} ${y - 0.9}v1.8"/>`;
    const screw = (x, y) => `<circle cx="${x}" cy="${y}" r="0.32"/>`;
    const rail = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}"/>`;
    const txt = (x, y, deg, t, end) => `<text transform="translate(${x} ${y}) rotate(${deg})"${end ? ' text-anchor="end"' : ""}>${esc(t)}</text>`;
    return `<svg class="sl-case" ${NS} width="803" height="1358" viewBox="0 0 80.3 135.8" aria-hidden="true">` +
      `<g fill="none" stroke="${P.line}" stroke-width="0.18">` +
      `<rect x="2.5" y="2.5" width="75.3" height="130.8" rx="2.4"/>` + // 外圈的内框线
      `<rect x="5.15" y="4.3" width="70" height="23" rx="1.1" fill="#ffffff" fill-opacity="${P.seat}"/>` + // 标签的座
      `<rect x="3.4" y="30.7" width="73.5" height="101.1" rx="1.6"/>` + // 卡槽那一块
      `<rect x="4.1" y="31.4" width="72.1" height="99.7" rx="1.2" stroke="${P.line2}"/>` +
      rail(13.3, 35.8, 53.7, 0.8) + rail(13.3, 129.5, 53.7, 0.8) + rail(5.95, 42.4, 0.8, 79.2) + rail(73.55, 42.4, 0.8, 79.2) +
      plus(5.6, 34.2) + plus(74.7, 34.2) + plus(5.6, 130.2) + plus(74.7, 130.2) +
      screw(12.9, 1.8) + screw(67.4, 1.8) + screw(1.75, 126.1) + screw(78.55, 126.1) + screw(12.65, 134.3) + screw(67.6, 134.3) +
      `</g><g fill="${P.notch}"><path d="M31.1 1.3h18.1l-1 1h-16.1z"/><path d="M1.3 7.6l0.9 1v8.8l-0.9 1z"/><path d="M79 7.6l-0.9 1v8.8l0.9 1z"/></g>` +
      `<g fill="${P.tx}" fill-opacity="${P.txo}" font-family="Helvetica Neue, Arial, sans-serif" font-size="1.25" letter-spacing="0.12">` +
      txt(5.35, 62.5, -90, batch) + txt(5.35, 122, -90, spec) + txt(74.95, 42.4, 90, spec) + txt(74.95, 122, 90, batch, true) +
      `</g></svg>`;
  }
  // 标签正面的装饰线（标签里的座标：宽 68.2、高 21.6 毫米）
  function labelSvg() {
    const bar = (x1, x2, y, c = INK2) => `<rect x="${x1}" y="${y - 0.22}" width="${x2 - x1}" height="0.44" fill="${c}"/>`;
    const slash = (x, y) => [0, 0.8, 1.6].map((d) => `<path d="M${x + d} ${y + 0.4}l0.55 -0.8"/>`).join("");
    const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="0.33"/>`;
    const T = 1.21, B = 20.32, L = 0.91, R = 67.04;
    return `<svg class="sl-deco" ${NS} width="682" height="216" viewBox="0 0 68.2 21.6" aria-hidden="true">` +
      `<g fill="none" stroke="${INK2}" stroke-width="0.16">` +
      `<path d="M${L} ${T}V${B}M10.34 ${T}H28.04M31.84 ${T}H36.34M34.09 0.6V1.8M39.74 ${T}H55.34M${L} ${B}H28.04M39.74 ${B}H56.84M64.44 ${B}H${R}V18M65.14 2.12H${R}V3.62M40.94 15.02h1.8M41.84 14.12v1.8"/>` +
      dot(29.74, T) + dot(38.44, T) + dot(29.74, B) + dot(38.44, B) + slash(7.3, T) + slash(56.95, B) +
      `</g>` + bar(L, 6.84, T) + bar(56.04, 64.44, T, "#d0d5dc") + bar(31.84, 36.34, B) + bar(59.44, 64.44, B) +
      `<rect x="${R - 0.2}" y="4.4" width="0.4" height="13.6" fill="${INK2}"/></svg>`;
  }

  function fitCgcLabel(box) {
    const run = () => {
      if (!box.isConnected) return;
      const wrap = box.querySelector(".sl-cgc-lines");
      if (!wrap || !wrap.clientWidth) return;
      const lines = [...wrap.querySelectorAll(".sl-cgc-l")];
      lines.forEach((d) => (d.style.fontSize = ""));
      const base = parseFloat(getComputedStyle(lines[0]).fontSize);
      if (!base) return;
      let f = base;
      const over = () => lines.some((d) => d.scrollWidth > d.clientWidth + 0.5);
      while (over() && f > base * 0.52) {
        f -= 0.25;
        lines.forEach((d) => (d.style.fontSize = f + "px"));
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(run));
    document.fonts?.ready.then(run);
  }
  function cgcLinesOf(card, sl) {
    const year = new Date(card.created || Date.now()).getFullYear();
    return [
      sl.cgc1 || card.name || sl.label || "",
      sl.cgc2 || `WAIFU TCG (${year})`,
      sl.cgc3 || [sl.series, serial(card.id || card.name)].filter(Boolean).join(" - "),
      sl.cgc4 || [card.realRar || card.rarity || "", card.border === "fractured" ? "Fractured Foil" : ""].filter(Boolean).join(" - "),
    ];
  }

  function slab(card, { mini = false, back = false } = {}) {
    const sl = card.slab || {};
    const psa = sl.look === "psa";
    const cgc = sl.look === "cgc";
    const g = cgc ? 10 : +sl.grade || 10;
    const s = el("div", "slab" + (sl.look === "white" ? " white" : psa ? " psa" : cgc ? " cgc" : "") + (g === 10 ? " g10" : "") + (mini ? " mini" : "") + (back ? " rear" : ""));
    const label = el("div", "sl-label");
    if (cgc) {
      if (back) {
        label.innerHTML = `<div class="sl-cgc-holo" aria-hidden="true"></div><i class="sl-qr">${qr(qrText(card, sl), "CGC | " + (sl.cert || ""), { clear: true })}</i>`;
      } else {
        const lines = cgcLinesOf(card, sl);
        label.innerHTML = `<div class="sl-cgc-lines"><div class="sl-cgc-l"></div><div class="sl-cgc-l"></div><div class="sl-cgc-l"></div><div class="sl-cgc-l"></div></div><div class="sl-cgc-foot">${barSvg(sl.cert)}<span>${sl.cert || ""}</span></div>`;
        label.querySelectorAll(".sl-cgc-l").forEach((d, i) => (d.textContent = lines[i] || ""));
      }
    } else if (back) {
      label.innerHTML = psa
        ? `<div class="sl-top"><i class="sl-qr">${qr(qrText(card, sl), "PSA | " + (sl.cert || ""))}</i></div><div class="sl-strip">${barSvg(sl.cert)}<span>${sl.cert || ""}</span></div>`
        : `<div class="sl-top"><b class="sl-wm">PSAC</b><i class="sl-shield"><b>PSAC</b></i><i class="sl-qr">${qr(qrText(card, sl), "PSAC | " + (sl.cert || ""))}</i></div><div class="sl-strip">${barSvg(sl.cert)}<span>${sl.cert || ""}</span></div>`;
    } else {
      const year = new Date(card.created || Date.now()).getFullYear();
      const line1 = (sl.top || `${year} WAIFU TCG${sl.series ? " " + sl.series : ""}`).toUpperCase();
      label.innerHTML = `<div class="sl-left"><div class="sl-line sl-series"></div><div class="sl-line sl-name"></div><div class="sl-line sl-var"></div></div><span class="sl-r sl-no"></span><span class="sl-r sl-b">${gradeWord(g)}</span><span class="sl-r sl-b">${g}</span><div class="sl-foot">${barSvg(sl.cert)}${psa ? "" : '<i class="sl-mark"><i></i><b>PSAC</b></i>'}<span>${sl.cert || ""}</span></div>${psa ? "" : labelSvg()}`;
      label.querySelector(".sl-series").textContent = line1;
      const nEl = label.querySelector(".sl-name");
      nEl.textContent = nEl.dataset.raw = (sl.label || "").toUpperCase();
      label.querySelector(".sl-no").textContent = `#${serial(card.id || card.name)}`;
      const v = label.querySelector(".sl-var");
      const rar = String(card.realRar || card.rarity || "").toUpperCase(); // 标了实卡罕贵度的先写它
      v.textContent = sl.craft ? sl.craft.toUpperCase() : rar;
      if (!sl.craft) {
        const signed = card._sign ? Promise.resolve(true) : card.id ? Promise.resolve(CF.art?.url?.(SIGN(card.id))).then(Boolean, () => false) : Promise.resolve(false);
        Promise.all([artKind(card), signed]).then(([k, sg]) => ((v.textContent = [rar, k === "pop" ? "OUT OF FRAME" : k === "full" ? "FULL ART" : "", sg ? "AUTO" : ""].filter(Boolean).join(" ")), fitLabel(label)));
      }
    }
    const well = el("div", "sl-well");
    well.append(back ? reverse({ mini, card }) : front(card, { mini }));
    if (cgc) s.append(Object.assign(el("img", "sl-psa-img"), { src: back ? "assets/cgc-back.webp" : "assets/cgc-front.webp", alt: "", decoding: "async" }));
    else if (psa) s.append(Object.assign(el("img", "sl-psa-img"), { src: back ? "assets/psa-back.webp" : "assets/psa-front.webp", alt: "", decoding: "async" }));
    else s.insertAdjacentHTML("beforeend", caseSvg(card));
    s.append(label, well);
    if (cgc && !back) fitCgcLabel(label);
    else if (!cgc) fitLabel(label);
    return s;
  }

  // ── 拿在手上看：卡（或评级盒）是一个真的 3D 东西，手指拖着转 ──
  //   左右拖：卡跟着手指转，没有上限；拖一张卡宽转半圈，放手时停在比较近的那一面（正面或卡背）。
  //   上下拖：前后歪，最多 MAX_X 度，放手回正。点一下：转半圈翻面。
  //   方向：手指往右拖，卡的正面跟着往右转（左边朝自己转过来）；往下拖，正面跟着往下转（上边朝自己转过来）。
  //   两面同时摆在 3D 里（正面在前、卡背转 180° 在后），看得到哪一面由角度算出来，另一面藏起来——
  //   不靠 backface-visibility（iPhone 的 Safari 在一层层 3D 里常常不认，作者翻不过去）。
  //   depth：厚度（px），评级盒照实测 6.3 mm，四条边做成真的侧面，转过去看得到厚度。
  //   以前是「歪一点」的 tilt（最多几十度、还有陀螺仪），方向作者怎么试都觉得反、翻不过去，整个换掉。
  // 空间场景的陀螺仪权限状态（iPhone Safari 13+ 需要用户点一次按钮授权，同一会话授过一次后自动接上）
  let gyroGranted = false;
  const gyroNeedPerm = () => typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function" && !gyroGranted;
  const MAX_X = 35;
  function holder(frontEl, rearEl, { depth = 0, radius = 0, start = 0, spatial = false, spatialMode = "drag" } = {}) {
    const useGyro = spatial && spatialMode !== "drag";
    const hold = el("div", "tilt");
    const obj = el("div", "obj");
    const f = el("div", "obj-f"), r = el("div", "obj-r");
    f.append(frontEl);
    r.append(rearEl);
    obj.append(f, r);
    // depth、radius 是占宽度的几成（评级盒厚 6.3 mm、圆角 3.5 mm，盒宽 80.3 mm），照实际宽度换成 px
    let ro = null, lift = null, dS = 0, dK = 0;
    const isSlab = !!frontEl.matches?.(".slab");
    const planes = []; // 侧面：{ el, n: 法线, core: 是不是卡芯的卡纸边, v: 现在显示没 }
    if (depth && !isSlab) obj.classList.add("bare");
    if (depth) {
      // 侧面的朝向（法线 x、y）记下来：paint() 每帧按角度只显示看得到的那几片（见 cull）
      const NRM = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };
      for (const k of ["l", "r", "t", "b"]) planes.push({ el: obj.appendChild(el("i", "obj-e " + k)), n: NRM[k], core: false });
      // 四个圆角也有侧面（作者：卡砖的四个角是空的）：每个角用几片小侧面沿着圆弧排一圈。
      //   裸卡的卡纸只有 0.6 mm 厚，一个角两片就够（和三片差不到半个像素）；评级盒外壳厚，照旧三片
      const N = isSlab ? 3 : 2, corners = [];
      for (let q = 0; q < 4; q++) for (let k = 0; k < N; k++) {
        const c = obj.appendChild(el("i", "obj-e obj-c")), m = (q + 2) * 90 + (90 / N) * (k + 0.5); // 和 size() 里的 a0 + … 同一个角度
        corners.push(c);
        planes.push({ el: c, n: [Math.cos((m * Math.PI) / 180), Math.sin((m * Math.PI) / 180)], core: false });
      }
      const size = () => {
        const w = obj.offsetWidth, h = obj.offsetHeight;
        if (!w) return;
        const d = Math.max(isSlab ? 0 : 2, w * depth), r = w * radius;
        dS = d;
        obj.style.setProperty("--d", d.toFixed(1) + "px");
        obj.style.setProperty("--er", r.toFixed(1) + "px");
        const cs = [[r, r, 180], [w - r, r, 270], [w - r, h - r, 0], [r, h - r, 90]];
        const chord = 2 * r * Math.sin(Math.PI / 4 / N) + 1;
        corners.forEach((c, i) => {
          const [cx, cy, a0] = cs[Math.floor(i / N)];
          const m = a0 + (90 / N) * ((i % N) + 0.5), rad = (m * Math.PI) / 180;
          Object.assign(c.style, { width: chord.toFixed(1) + "px", height: d.toFixed(1) + "px", left: (cx + r * Math.cos(rad) - chord / 2).toFixed(1) + "px", top: (cy + r * Math.sin(rad) - d / 2).toFixed(1) + "px", transform: `rotateZ(${m + 90}deg) rotateX(90deg)` });
        });
        obj._cull?.();
      };
      if (isSlab) {
        // 卡芯（作者：评级盒转到侧面，里面是空的，看不到卡的厚度；卡面卡背贴在外壳上和中间的卡芯对不上）：
        //   卡不再画在盒子的外壳上——正面、背面盒子卡槽里的卡被拿出来，夹在盒子正中间 z=0：卡面在 +厚度/2、卡背转 180° 在 -厚度/2，
        //   四周一圈白色卡纸边，合成一张有厚度的卡；外壳只剩亚克力、标签，卡槽里留一个同尺寸的空位（.sl-ph）量位置。
        //   厚度照实卡夸张一点到 0.6 mm，至少 2px。卡边都是静态小平面，转动时只是合成，iPhone 的 Safari 负担很小
        const core = el("div", "obj-k"), kf = el("div", "obj-kf"), kb = el("div", "obj-kb"), KN = 2, kc = [];
        core.append(kf, kb);
        const KNRM = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };
        for (const k of ["l", "r", "t", "b"]) planes.push({ el: core.appendChild(el("i", "obj-ke " + k)), n: KNRM[k], core: true });
        for (let q = 0; q < 4; q++) for (let k = 0; k < KN; k++) {
          const c = core.appendChild(el("i", "obj-ke obj-kc")), m = (q + 2) * 90 + (90 / KN) * (k + 0.5);
          kc.push(c);
          planes.push({ el: c, n: [Math.cos((m * Math.PI) / 180), Math.sin((m * Math.PI) / 180)], core: true });
        }
        obj.append(core);
        lift = (shell, face) => {
          const cv = shell.querySelector?.(".sl-well > .cv");
          if (!cv) return;
          cv.replaceWith(el("i", "sl-ph"));
          face.replaceChildren(cv);
        };
        lift(frontEl, kf);
        lift(rearEl, kb);
        const sizeCore = (w) => {
          const cv = frontEl.querySelector?.(".sl-well > .sl-ph");
          let x = 0, y = 0, n = cv;
          for (; n && n !== obj; n = n.offsetParent) (x += n.offsetLeft), (y += n.offsetTop);
          const cw = cv?.offsetWidth, ch = cv?.offsetHeight;
          if (!cw || n !== obj) return (core.style.display = "none");
          const t = Math.max(2, (w * 0.6) / 80.3), r = cw * 0.051;
          dK = t;
          Object.assign(core.style, { display: "", left: x.toFixed(1) + "px", top: y.toFixed(1) + "px", width: cw.toFixed(1) + "px", height: ch.toFixed(1) + "px" });
          core.style.setProperty("--t", t.toFixed(1) + "px");
          core.style.setProperty("--kr", r.toFixed(1) + "px");
          const cs = [[r, r, 180], [cw - r, r, 270], [cw - r, ch - r, 0], [r, ch - r, 90]];
          const chord = 2 * r * Math.sin(Math.PI / 4 / KN) + 1;
          kc.forEach((c, i) => {
            const [cx, cy, a0] = cs[Math.floor(i / KN)];
            const m = a0 + (90 / KN) * ((i % KN) + 0.5), rad = (m * Math.PI) / 180;
            Object.assign(c.style, { width: chord.toFixed(1) + "px", height: t.toFixed(1) + "px", left: (cx + r * Math.cos(rad) - chord / 2).toFixed(1) + "px", top: (cy + r * Math.sin(rad) - t / 2).toFixed(1) + "px", transform: `rotateZ(${m + 90}deg) rotateX(90deg)` });
          });
        };
        // 评级标签的内侧是白纸（作者）：两层外壳一直显示，隔着透明壳从里面看过去，标签背面要是白纸、不是反过来的字。
        //   白纸 .sl-paper 直接放在外壳自己里面、压在标签上（和外壳同一层，不另开 3D 平面——
        //   以前单独一片离外壳只有 1px，Safari 排前后会和标签抢，把玩时标签频闪）；
        //   哪层外壳背对着你，就把那层的白纸打开（只在翻过正反面那一下切一次）。
        //   PSA、CGC 的标签画在壳图里，照壳图不透明的标签块（百分比）；PSAC、白壳照 .sl-label 量
        const IMG_LABEL = { psa: [[8.17, 3.9, 92.01, 18.94], [7.08, 3.9, 92.92, 19.37]], cgc: [[10.78, 5.74, 89.05, 24.53], [11.13, 6.05, 88.87, 24.32]] };
        const paperOf = (shell) => {
          const sl = shell.matches?.(".slab") ? shell : shell.querySelector?.(".slab");
          if (!sl) return el("i", "sl-paper");
          return sl.querySelector(":scope > .sl-paper") || sl.appendChild(el("i", "sl-paper"));
        };
        const lb = [paperOf(frontEl), paperOf(rearEl)];
        const sizeLabels = () => {
          [frontEl, rearEl].forEach((shell, i) => {
            const pane = (lb[i] = paperOf(shell));
            const sl = pane.parentElement;
            if (!sl?.offsetWidth) return;
            const look = sl.classList.contains("psa") ? "psa" : sl.classList.contains("cgc") ? "cgc" : "";
            if (look) {
              const [x0, y0, x1, y1] = IMG_LABEL[look][i];
              Object.assign(pane.style, { left: x0 + "%", top: y0 + "%", width: x1 - x0 + "%", height: y1 - y0 + "%" });
              return;
            }
            const lab = sl.querySelector(":scope > .sl-label");
            if (!lab?.offsetWidth) return void (pane.style.display = "none");
            Object.assign(pane.style, { display: "", left: lab.offsetLeft + "px", top: lab.offsetTop + "px", width: lab.offsetWidth + "px", height: lab.offsetHeight + "px" });
          });
          if (kFront != null) (lb[0].style.visibility = kFront ? "hidden" : "visible"), (lb[1].style.visibility = kFront ? "visible" : "hidden");
        };
        obj._sizeLabels = sizeLabels;
        obj._lb = lb;
        ro = new ResizeObserver(() => (size(), sizeCore(obj.offsetWidth), sizeLabels(), obj._cull?.()));
        ro.observe(obj);
        obj._kf = kf;
        obj._kb = kb;
      } else {
        // 裸卡（作者：裸卡也需要厚度）：卡面、卡背各推出半个厚度（0.6 mm，至少 2px），四边和圆角是白色卡纸边（.obj.bare），不加别的平面
        ro = new ResizeObserver(size);
        ro.observe(obj);
      }
    }
    hold.append(obj);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let ay = start, ax = 0, ty = start, tx = 0, vy = 0, vx = 0, raf = 0, touch = null, lit = 0;
    // ── 空间场景（Spatial Scene）的陀螺仪 / 触摸 / 鼠标视差状态（只在开启 spatial 的卡页运行）──
    let spx = 0, spy = 0, svx = 0, svy = 0, gx = 0, gy = 0, hx = 0, hy = 0;
    let jx = 0, jy = 0, jvx = 0, jvy = 0, prevSpx = 0, prevSpy = 0, lastStepT = 0, jTx = 0, jTy = 0;
    let gyroActive = false, baseB = null, baseG = null, seen = false;
    const cvEl = frontEl.matches?.(".cv") ? frontEl : frontEl.querySelector?.(".cv") || obj._kf?.querySelector(".cv");
    let rearHolo = rearEl.querySelector?.(".sl-cgc-holo");
    let pMx = "", pMy = "", pLit = "", pSpx = "", pSpy = "", pJx = "", pJy = "", pTf = "", pFace = null, pRx = "", pRy = "", pRl = "";
    let kFront = null;
    const rad = (d) => (d * Math.PI) / 180;
    // 侧面只在看得到时才显示：一片侧面转到这个角度，在螢幕上的宽度约是「厚度 × 法线朝向你的分量」
    //   （法线 (nx, ny, 0) 经 rotateX(rx) rotateY(ry) 后的 z = ny·sin rx − nx·sin ry·cos rx）。
    //   不到 0.3px 的就藏起来：正对着看时一片都不画；侧过来时卡纸只画朝你的那一侧（背面那侧本来就被卡面挡住）。
    //   评级盒外壳是透明亚克力，隔着正面看得到对面那条侧边的内侧，所以外壳两侧都留着，只在几乎正对时藏
    let cullAt = [0, 0];
    const cull = (rx, ry) => {
      cullAt = [rx, ry];
      const A = Math.sin(rad(rx)), B = Math.sin(rad(ry)) * Math.cos(rad(rx));
      for (const p of planes) {
        const z = p.n[1] * A - p.n[0] * B;
        const v = (isSlab && !p.core ? Math.abs(z) : z) * (p.core ? dK : dS) > 0.3;
        if (v !== p.v) p.el.style.visibility = (p.v = v) ? "" : "hidden";
      }
    };
    obj._cull = () => planes.length && cull(...cullAt); // 量好厚度（ResizeObserver）后按现在的角度重算一次
    const paint = () => {
      if (hold.isConnected) seen = true;
      // 陀螺仪模式且未拖动时，给卡身一点柔和的微倾（±4.5°），和内部图层视差合成自然纵深感；手指把玩模式不自动微倾
      const facing0 = Math.cos(rad(ay)) * Math.cos(rad(ax));
      const micro = useGyro && !still && !touch && facing0 > 0.3;
      const rx = ax + (micro ? -spy * 4.5 : 0);
      const ry = ay + (micro ? spx * 4.5 : 0);
      const tf = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      if (tf !== pTf) obj.style.transform = pTf = tf;
      const facing = Math.cos(rad(ry)) * Math.cos(rad(rx));
      if (planes.length) cull(rx, ry);
      // 评级盒：卡已经夹在中间（卡芯），前后两层外壳只剩亚克力和标签，两层一直都显示——
      //   转过去时隔着透明壳也看得到另一面的标签（作者：转动时标签在内侧不显示）；只有中间的卡面 / 卡背按角度二选一
      if (!obj._kf && (facing >= 0) !== pFace) {
        pFace = facing >= 0;
        f.style.visibility = pFace ? "visible" : "hidden";
        r.style.visibility = pFace ? "hidden" : "visible";
      }
      if (obj._kf && (facing >= 0) !== kFront) {
        kFront = facing >= 0;
        obj._kf.style.visibility = kFront ? "visible" : "hidden";
        obj._kb.style.visibility = kFront ? "hidden" : "visible";
        obj._lb[0].style.visibility = kFront ? "hidden" : "visible";
        obj._lb[1].style.visibility = kFront ? "visible" : "hidden";
      }
      // 反光、彩箔跟着角度走（翻到背面时跳过正面样式更新；仅在数值变化时写 CSS 变量）
      if (cvEl && facing >= 0) {
        const spMag = spatial ? Math.min(1, Math.hypot(spx, spy)) : 0;
        const mx = (micro ? 0.5 + spx * 0.36 : 0.5 + Math.max(-0.5, Math.min(0.5, Math.sin(rad(ry)) * 0.9))).toFixed(3);
        const my = (micro ? 0.5 + spy * 0.36 : 0.5 - Math.max(-0.5, Math.min(0.5, Math.sin(rad(rx)) * 0.9))).toFixed(3);
        const effLit = Math.max(lit, micro ? spMag * 0.42 : 0).toFixed(3);
        if (mx !== pMx) (cvEl.style.setProperty("--mx", mx), (pMx = mx));
        if (my !== pMy) (cvEl.style.setProperty("--my", my), (pMy = my));
        if (effLit !== pLit) (cvEl.style.setProperty("--lit", effLit), (pLit = effLit));
        if (spatial) {
          const sx = spx.toFixed(4), sy = spy.toFixed(4);
          if (sx !== pSpx) (cvEl.style.setProperty("--spx", sx), (pSpx = sx));
          if (sy !== pSpy) (cvEl.style.setProperty("--spy", sy), (pSpy = sy));
          if (cvEl.classList.contains("has-css-spring")) {
            const sjx = jx.toFixed(4), sjy = jy.toFixed(4);
            if (sjx !== pJx) (cvEl.style.setProperty("--jx", sjx), (pJx = sjx));
            if (sjy !== pJy) (cvEl.style.setProperty("--jy", sjy), (pJy = sjy));
          }
          // 软体形变只吃弹簧「晃」的那部分（偏离静止目标的量）：手机斜拿着不动时肉回到原位，不会一直被推歪
          if (cvEl._warp) cvEl._warp.draw(jx - jTx, jy - jTy);
        }
      } else if (rearHolo && facing < 0) {
        const mx = (0.5 - Math.max(-0.5, Math.min(0.5, Math.sin(rad(ry)) * 0.9))).toFixed(3);
        const my = (0.5 - Math.max(-0.5, Math.min(0.5, Math.sin(rad(rx)) * 0.9))).toFixed(3);
        const rl = lit.toFixed(3);
        if (mx !== pRx) rearHolo.style.setProperty("--mx", (pRx = mx));
        if (my !== pRy) rearHolo.style.setProperty("--my", (pRy = my));
        if (rl !== pRl) rearHolo.style.setProperty("--lit", (pRl = rl));
      }
    };
    const cleanupGyro = () => {
      if (gyroActive) {
        gyroActive = false;
        window.removeEventListener("deviceorientation", onOri);
      }
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (ro) { ro.disconnect(); ro = null; }
      cvEl?._warp?.cleanup?.();
    };
    const step = (ts) => {
      if (hold.isConnected) seen = true;
      else if (seen) { cleanupGyro(); raf = 0; return; }
      const nowT = ts || performance.now();
      const dt = lastStepT ? Math.min(1.8, Math.max(0.4, (nowT - lastStepT) / 16.667)) : 1;
      lastStepT = nowT;
      // 手指按着时很硬（卡黏着手指），放开后弹簧慢慢停到那一面
      const k = touch ? 0.5 : 0.09, d = touch ? 0.5 : 0.78;
      vy = (vy + (ty - ay) * k) * d; vx = (vx + (tx - ax) * k) * d;
      ay += vy; ax += vx;
      lit += ((touch ? 1 : 0) - lit) * 0.12;
      // 空间场景的平滑插值、惯性与位移限制（死区过滤微抖，弹簧阻尼无过冲）
      let spSettled = true;
      if (spatial && !still) {
        const facing = Math.cos(rad(ay)) * Math.cos(rad(ax));
        let stx = 0, sty = 0;
        if (facing >= 0) {
          if (spatialMode === "drag") {
            // 手指把玩模式：高灵敏 S 曲线同步卡面 3D 倾角，轻轻晃动即可产生明显自然的纵深视差，松手回弹全程同步
            const dy = (((ay % 360) + 540) % 360) - 180;
            stx = Math.tanh(dy / 16) * 1.65;
            sty = Math.tanh(-ax / 12) * 1.65;
          } else if (touch) {
            stx = Math.max(-1, Math.min(1, Math.sin(rad(ay)) * 1.45));
            sty = Math.max(-1, Math.min(1, -Math.sin(rad(ax)) * 1.45));
          } else if (gyroActive) {
            stx = gx; sty = gy;
          } else {
            stx = hx; sty = hy;
          }
        }
        const sk = (touch || spatialMode === "drag") ? 0.34 : 0.13, sd = (touch || spatialMode === "drag") ? 0.58 : 0.74;
        const lim = spatialMode === "drag" ? 1.65 : 1;
        svx = (svx + (stx - spx) * sk) * sd;
        svy = (svy + (sty - spy) * sk) * sd;
        spx = Math.max(-lim, Math.min(lim, spx + svx));
        spy = Math.max(-lim, Math.min(lim, spy + svy));
        spSettled = !touch && Math.abs(stx - spx) + Math.abs(sty - spy) + Math.abs(svx) + Math.abs(svy) < 0.004;
        if (spSettled) (spx = stx), (spy = sty), (svx = 0), (svy = 0);
        // 图层二阶欠阻尼弹性弹簧（仅当卡片存在 is-spring 图层时运行；60/120Hz 帧率无关）
        if (cvEl?.classList.contains("has-spring")) {
          const dspx = spx - prevSpx, dspy = spy - prevSpy;
          const jtx = spx * 0.22, jty = spy * 0.24;
          jTx = jtx; jTy = jty;
          jvx -= dspx * 0.78;
          jvy -= dspy * 0.78;
          const jk = 0.088 * dt, jd = Math.pow(0.905, dt);
          jvx = (jvx + (jtx - jx) * jk) * jd;
          jvy = (jvy + (jty - jy) * jk) * jd;
          jx = Math.tanh((jx + jvx * dt) * 0.85) / 0.85;
          jy = Math.tanh((jy + jvy * dt) * 0.85) / 0.85;
          const jSettled = !touch && Math.abs(jtx - jx) + Math.abs(jty - jy) + Math.abs(jvx) + Math.abs(jvy) < 0.003;
          if (jSettled) (jx = jtx), (jy = jty), (jvx = 0), (jvy = 0);
          spSettled = spSettled && jSettled;
        } else {
          jx = jy = jvx = jvy = jTx = jTy = 0;
        }
        prevSpx = spx; prevSpy = spy;
      }
      paint();
      const done = !touch && spSettled && Math.abs(ty - ay) + Math.abs(tx - ax) + Math.abs(vy) + Math.abs(vx) < 0.02 && lit < 0.01;
      if (done) (ay = ty), (ax = tx), (lit = 0), (lastStepT = 0), paint();
      raf = done ? 0 : requestAnimationFrame(step);
    };
    const kick = () => raf || (raf = requestAnimationFrame(step));
    const onOri = (e) => {
      if (hold.isConnected) seen = true;
      else if (seen) return cleanupGyro();
      else return;
      if (e.beta == null || e.gamma == null) return;
      // 照屏幕旋转方向换算左右 / 上下倾角
      const ang = screen.orientation?.angle ?? window.orientation ?? 0;
      let b = e.beta, g = e.gamma;
      if (ang === 90) [b, g] = [-e.gamma, e.beta];
      else if (ang === -90 || ang === 270) [b, g] = [e.gamma, -e.beta];
      else if (ang === 180) [b, g] = [-e.beta, -e.gamma];
      if (baseB == null) { baseB = b; baseG = g; }
      let db = b - baseB, dg = g - baseG;
      if (dg > 180) dg -= 360; else if (dg < -180) dg += 360;
      if (db > 180) db -= 360; else if (db < -180) db += 360;
      // 缓慢跟随握持姿势的基准角，避免躺着/坐着看时一直顶在边上
      baseB += db * 0.006;
      baseG += dg * 0.006;
      // S 曲线软限幅：±18° 为自然响应区，极端角度平缓收束不撞墙
      const nx = Math.tanh(dg / 18), ny = Math.tanh(db / 18);
      if (Math.abs(nx - gx) > 0.003 || Math.abs(ny - gy) > 0.003) {
        gx = nx; gy = ny;
        kick();
      }
    };
    const attachGyro = () => {
      if (!useGyro || still || gyroActive || typeof DeviceOrientationEvent === "undefined") return false;
      gyroActive = true;
      baseB = baseG = null;
      window.addEventListener("deviceorientation", onOri, { passive: true });
      return true;
    };
    const enableGyro = async () => {
      if (!useGyro || typeof DeviceOrientationEvent === "undefined") return "unsupported";
      if (typeof DeviceOrientationEvent.requestPermission === "function") {
        try {
          const res = await DeviceOrientationEvent.requestPermission();
          if (res !== "granted") return "denied";
          gyroGranted = true;
        } catch {
          return "denied";
        }
      } else {
        gyroGranted = true;
      }
      attachGyro();
      return "ok";
    };
    const recenter = () => { baseB = baseG = null; };
    // 不需要主动弹窗授权的设备（Android / 已授权的 iOS 会话）在陀螺仪模式下自动接上陀螺仪
    if (useGyro && !still && typeof DeviceOrientationEvent !== "undefined" && (gyroGranted || typeof DeviceOrientationEvent.requestPermission !== "function")) {
      attachGyro();
    }
    const spin = (deg) => {
      ty = Math.round((ty + deg) / 180) * 180;
      if (still) (ay = ty), paint();
      else kick();
    };
    hold.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      touch = { x: e.clientX, y: e.clientY, ay: ty, ax: tx, t: performance.now(), moved: false, w: hold.offsetWidth || 300 };
      if (e.pointerType === "mouse") try { hold.setPointerCapture(e.pointerId); } catch {}
      kick();
    });
    hold.addEventListener("pointermove", (e) => {
      if (!touch) {
        // 桌面端鼠标悬停备选方案：轻扫卡面即可体验空间纵深
        if (useGyro && !still && e.pointerType === "mouse") {
          const rect = hold.getBoundingClientRect();
          if (rect.width && rect.height) {
            hx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 1.8));
            hy = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 1.8));
            kick();
          }
        }
        return;
      }
      const w = touch.w;
      const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
      if (Math.hypot(dx, dy) > 8) touch.moved = true;
      ty = touch.ay + (dx / w) * 180;
      tx = Math.max(-MAX_X, Math.min(MAX_X, touch.ax - (dy / w) * 120));
      if (still) (ay = ty), (ax = tx), paint();
      kick();
    });
    hold.addEventListener("pointerleave", (e) => {
      if (spatial && !touch && e.pointerType === "mouse") { hx = 0; hy = 0; kick(); }
    });
    const up = (e) => {
      if (!touch) return;
      const tap = !touch.moved && performance.now() - touch.t < 450 && e.type === "pointerup";
      touch = null;
      tx = 0;
      ty = Math.round(ty / 180) * 180; // 停在比较近的那一面
      if (tap) (CF.sfx?.flip(), spin(180));
      else if (still) (ay = ty), (ax = 0), paint();
      kick();
    };
    hold.addEventListener("pointerup", up);
    hold.addEventListener("pointercancel", up);
    hold.addEventListener("lostpointercapture", up);
    paint();
    // 换卡背：评级盒的话新背面卡槽里的卡也拿到卡芯后面
    const setRear = (nr) => {
      rearEl.replaceWith(nr);
      rearEl = nr;
      if (lift) lift(nr, obj._kb);
      obj._sizeLabels?.();
      rearHolo = nr.querySelector?.(".sl-cgc-holo");
      pRx = pRy = pRl = "";
      pFace = null;
    };
    const api = { el: hold, spin, setRear, enableGyro, recenter, gyroOn: () => gyroActive, destroy: cleanupGyro, seen: () => seen, showing: () => (Math.cos((ty * Math.PI) / 180) >= 0 ? "front" : "rear") };
    holders.add(api);
    return api;
  }

  // 档案（卡页「⋯」→「档案」打开的一页；不是卡的背面）
  //   最上面一张身份卡（立绘、名字、出处 · 称号 · 职阶、同人设定、标签）→ 黏在顶栏下面的一排小签 →
  //   体格（身高、体重）→ 技能、特征一张一张 → 档案照分类，一组一张小卡（组名在上、句子在下）→
  //   「性格」那段里接着语气（自称、叫你、口癖、台词）→ 来历 → 人设说明（照【】拆成几张）→ 原作名词 → 资料来源。
  //   推出来的（只有原作卡）照旧虚线框，粉丝推测多一个「非官方」
  function back(card) {
    const b = el("div", "cb");
    const canon = card.source?.kind === "canon";
    const secs = []; // [标题, section]，给上面那排小签用
    const sec = (title, ...nodes) => {
      const s = el("section", "pf-sec");
      s.append(el("h3", null, title), ...nodes.filter(Boolean));
      secs.push([title, s]);
      return s;
    };
    // ── 身分卡 ──
    const head = el("div", `pf-head ${rclass(card.rarity)}`);
    const av = el("div", "pf-av");
    av.append(el("b", null, (card.name || "?").slice(0, 1)));
    if (card.id && CF.art?.url) CF.art.url(card.id).then((u) => u && av.append(Object.assign(el("img"), { alt: "", src: u, decoding: "async" })));
    const info = el("div", "pf-info");
    if (card.rarity) info.append(rk(card.rarity));
    info.append(el("b", "pf-name", fullName(card) || "（没有名字）"));
    const from = [workOf(card), subline(card)].filter(Boolean).join(" · ");
    if (from) info.append(el("span", "pf-from", from));
    const tagList = [card.source?.theme, ...tagsOf(card)].filter(Boolean); // 同人设定排在标签第一个
    if (tagList.length) {
      const tg = el("div", "pf-tags");
      for (const t of tagList) tg.append(el("span", null, t));
      info.append(tg);
    }
    head.append(av, info);
    b.append(head);
    const nav = el("nav", "pf-nav");
    b.append(nav);

    // ── 体格：身高、体重 ──
    const f = card.figure || {};
    const mark = (k) => (canon && (f.fan || []).includes(k) ? " guess fan" : canon && (f.guess || []).includes(k) ? " guess" : "");
    const cell = (label, value, unit, cls = "") => {
      const d = el("div", "pf-cell" + cls);
      const v = el("b", null, value);
      if (unit) v.append(el("small", null, unit));
      d.append(v, el("span", null, label));
      return d;
    };
    const have = (k) => f[k] != null && f[k] !== "";
    if (["h", "kg"].some(have)) {
      const spec = el("div", "pf-spec two");
      for (const [k, label, unit] of [["h", "身高", "cm"], ["kg", "体重", "kg"]])
        spec.append(cell(label, have(k) ? String(f[k]) : "—", have(k) ? unit : "", have(k) ? mark(k) : ""));
      b.append(sec("体格", spec));
    }

    // 动态把通用占位词「玩家」渲染为当前客户端设置里的「我的名字」（【对玩家】标题保留原样）
    const me = CF.util.str(CF.gemini?.settings?.().user, 20);
    const say = (t) => (me && me !== "玩家" && typeof t === "string" ? t.split("玩家").join(me) : String(t ?? ""));

    // ── 技能、特征：一张一张，稀有度 + 名字（+ 主动被动），说明在下面 ──
    const rated = (list, kind) => {
      const box = el("div", "pf-list");
      for (const x of list) {
        const t = el("div", "pf-item" + (gcls(card, x) ? " " + gcls(card, x) : ""));
        const top = el("div", "pf-k");
        top.append(rk(x.r), el("b", null, x.n));
        if (kind && x.t) top.append(el("i", null, x.t));
        t.append(top);
        if (x.d) t.append(el("p", null, say(x.d)));
        box.append(t);
      }
      return box;
    };
    if ((card.skills || []).length) b.append(sec("技能", rated(card.skills, true)));
    if ((card.feats || []).length) b.append(sec("特征", rated(card.feats, false)));

    // ── 档案：照分类，一组一张小卡；出众的组带稀有度；推出来的那一句虚线框 ──
    const SECTIONS = CF.util.SECTIONS;
    const byCat = {};
    for (const gp of card.profile || []) (byCat[gp.c] ||= []).push(gp);
    const cats = [...SECTIONS.filter((c) => byCat[c]), ...Object.keys(byCat).filter((c) => !SECTIONS.includes(c))];
    // 语气（自称、叫你、口癖一张卡，台词是引言卡）：接在「性格」那一段里，不另开一段（参考 角色页：语气放在性格页）
    const sp = card.speech || {};
    const voice = [];
    const meta = el("div", "pf-list");
    const chips = (label, list, sub = false) => {
      if (!list?.length) return;
      const r = el("div", "pf-item pf-row");
      r.append(el("span", "pf-lab", label));
      const cs = el("div", "pf-chips");
      for (const x of list) cs.append(el("span", null, sub ? say(x) : x));
      r.append(cs);
      meta.append(r);
    };
    chips("自称", sp.self);
    chips("叫你", sp.callYou, true);
    if (sp.habits) {
      const r = el("div", "pf-item pf-row");
      r.append(el("span", "pf-lab", "口癖"), el("p", null, say(sp.habits)));
      meta.append(r);
    }
    if (meta.children.length) voice.push(meta);
    for (const l of sp.lines || []) voice.push(el("blockquote", "pf-quote", say(l)));
    let voiced = false;
    for (const c of cats) {
      const hot = CF.util.HOT.includes(c);
      const box = el("div", "pf-list");
      for (const gp of byCat[c]) {
        const t = el("div", "pf-item" + (hot ? " h" : ""));
        const top = el("div", "pf-k");
        if (gp.r) top.append(rk(gp.r)); // 出众的组才有稀有度，普通的不标
        top.append(el("b", null, gp.n));
        const body = el("p");
        for (const x of gp.s || []) body.append(el("span", gcls(card, x, "gs"), say(x.t)));
        t.append(top, body);
        box.append(t);
      }
      const extra = c === "性格" && voice.length ? ((voiced = true), [el("h4", "pf-sub", "语气"), ...voice]) : [];
      b.append(sec(c, box, ...extra));
    }
    if (!voiced && voice.length) b.append(sec("语气", ...voice));

    const plain = (t) => {
      const d = el("div", "pf-item pf-plain");
      d.append(el("p", null, say(t)));
      return d;
    };
    if (card.bio) b.append(sec("来历", plain(card.bio)));
    // 人设说明：照【性情】【对玩家】【关系】【写法】拆成几张
    if (card.persona) {
      const parts = String(card.persona).split(/【([^】]{1,12})】/);
      const box = el("div", "pf-list");
      if (parts[0].trim()) box.append(plain(parts[0].trim()));
      for (let i = 1; i < parts.length; i += 2) {
        const t = el("div", "pf-item");
        const top = el("div", "pf-k");
        top.append(el("b", null, parts[i]));
        t.append(top, el("p", null, say((parts[i + 1] || "").trim())));
        box.append(t);
      }
      b.append(sec("人设说明", box));
    }
    // 原作名词（资料核对页留下来的）
    const tm = (card.source?.terms || []).filter((t) => t?.n);
    if (tm.length) {
      const tl = el("div", "pf-terms");
      for (const t of tm) {
        const r = el("div", t.sure === false ? "guess" : "");
        r.append(el("b", null, t.n), el("span", null, t.d || ""));
        tl.append(r);
      }
      b.append(sec("原作名词", tl));
    }
    // 资料来源默认不显示：设置里打开「档案显示资料来源」才出现（cf.showRefs，作者要的）
    const refs = CF.util.store.get("cf.showRefs") ? (card.source?.refs || []).filter((r) => /^https?:/.test(r?.uri || "")) : [];
    if (refs.length) {
      const rl = el("div", "cb-refs");
      for (const r of refs) {
        const a = Object.assign(el("a", null, r.title || r.uri), { href: r.uri, target: "_blank", rel: "noopener noreferrer" });
        a.onclick = (e) => e.stopPropagation();
        rl.append(a);
      }
      b.append(sec("资料来源", rl));
    }

    // ── 上面那排小签：点了跳到那一段；捲到哪段亮哪颗（这排黏在顶栏下面） ──
    const pills = new Map();
    for (const [title, s] of secs) {
      if (title === "资料来源" || title === "原作名词") continue;
      const pb = el("button", "pf-pill", title);
      pb.type = "button";
      pb.onclick = () => s.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      pills.set(s, pb);
      nav.append(pb);
    }
    if (pills.size < 3) nav.remove();
    else if ("IntersectionObserver" in window) {
      const seen = new Set();
      let lastTop = null;
      const light = () => {
        const top = [...pills.keys()].find((s) => seen.has(s));
        if (top === lastTop) return; // 亮的那颗没换就不去捲，免得和手指横滑那一排打架
        lastTop = top;
        for (const [s, pb] of pills) pb.classList.toggle("on", s === top);
        const pb = pills.get(top);
        if (pb) nav.scrollTo({ left: pb.offsetLeft - (nav.clientWidth - pb.offsetWidth) / 2, behavior: "smooth" }); // 只捲这一排，不动页面
      };
      const io = new IntersectionObserver((es) => {
        for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
        light();
      }, { rootMargin: "-130px 0px -55% 0px" });
      for (const s of pills.keys()) io.observe(s);
    }
    return b;
  }

  // 卡页的小眼睛（cf.bare，稀有度和作品名，默认不显示）、小闪电（cf.skills，技能，默认不显示）：整个网页的卡都照它
  const bareOn = () => CF.util.store.get("cf.bare") ?? true;
  const skillsOn = () => !!CF.util.store.get("cf.skills");
  const faceFlags = () => { document.body.classList.toggle("bare", bareOn()); document.body.classList.toggle("noskill", !skillsOn()); };
  if (typeof document !== "undefined" && document.body) faceFlags();
  else if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", faceFlags);

  return { FOILS, BORDERS, POP_MODES, SP_FX, foilName, craftSummary, cgcLinesOf, secLines, caseSvg, labelSvg, planLabel, SP, setSpatial: applySpatial, gyroNeedPerm, SIGN, SIGN0, setSignFit, fitOf, artRect, bareOn, skillsOn, faceFlags, BG, setBgFit, warm, front, back, reverse, slab, artKind, GRADES, gradeWord, BACK_KEY, BACKS, holder, sweep, setFit, rclass, tierOf, rk, bars, subline, tagsOf, workOf, fullName, abbr, faceList, serial: (c) => serial(c.id || c.name) };
})();
