// 画面：收藏 → 抽卡（原作 / 原创）→ 原作资料核对 → 生成 → 卡（点卡翻面看卡背，「⋯」里打开档案那一页）→ 编辑 / 改写 / 立绘 / 导出；设置。
//   用一个很小的页面堆栈（push / back），手机的返回手势用 history 接上。
(() => {
  const { el, store, str, clone } = CF.util;
  const icon = CF.icon;
  const $app = document.getElementById("app");
  const stack = [];
  let TABS = []; // 收藏、设置（函数宣告完才填）

  // 稀有度小牌（SEC、SR……）的字上下置中：字体自带的上下空白不一样多，大写字母会偏上或偏下。
  //   量一次这个字体的上下空白（fontBoundingBox）和大写字母实际的高度，算出要在下面（或上面）垫多少，写进 --cap-b / --cap-t；
  //   字体载好、换了以后再量（作者说了好多次没对齐，靠 text-box 在 iPhone 上还是偏）
  function capFix() {
    const fam = getComputedStyle(document.documentElement).getPropertyValue("--sans").trim() || "sans-serif";
    const g = document.createElement("canvas").getContext("2d");
    g.font = `800 100px ${fam}`;
    const m = g.measureText("SECNURLP");
    if (!m.fontBoundingBoxAscent) return;
    const fix = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent)) / 100;
    const b = Math.max(0, fix).toFixed(3), t = Math.max(0, -fix).toFixed(3);
    if (b + t === capFix.v) return; // 没变就不写，免得整页样式重算
    capFix.v = b + t;
    document.documentElement.style.setProperty("--cap-b", b);
    document.documentElement.style.setProperty("--cap-t", t);
  }
  capFix();
  document.fonts?.ready.then(capFix);
  document.fonts?.addEventListener?.("loadingdone", capFix);

  // ── 小工具 ──
  // 收藏存不进去：晚一拍再说（盖过紧接着那条「存好了」）
  addEventListener("cf-store-full", () => setTimeout(() => toast("没存进去：手机给网页的空间满了，删几张卡或先导出备份"), 0));
  // 同一时间只留一条：新的一来，旧的先淡掉，不叠在同一个位置。
  //   带「撤销」的那条例外：倒数还没完就不让普通提示把它挤掉（普通的那条浮在它上面一格）
  //   出错的提示（「没…：」「…失败：」开头）带红边、多停一会儿，一眼分得出来
  let lastToast = null, actToast = null, copying = false;
  const fadeToast = (x) => x && (clearTimeout(x._t), x.classList.remove("on"), setTimeout(() => x.remove(), 300));
  function toast(msg, { hold = false, act = null, ms = 2400 } = {}) {
    const bad = typeof msg === "string" && /^(没|[^：]{0,8}失败)[^：]{0,10}：/.test(msg);
    const t = el("div", "toast" + (act ? " has-act" : "") + (bad ? " bad" : ""), msg);
    // act：后面带一颗按钮（「撤销」），按了就收起
    if (act) t.append(btn(act.label, null, "toast-act", () => (fadeToast(t), act.on())));
    if (lastToast?.isConnected) fadeToast(lastToast);
    if (act && actToast?.isConnected) fadeToast(actToast);
    if (act) (actToast = t), (lastToast = null);
    else {
      lastToast = t;
      if (actToast?.isConnected && actToast.classList.contains("on")) t.classList.add("lift");
    }
    document.body.append(t);
    requestAnimationFrame(() => t.classList.add("on"));
    if (!hold) t._t = setTimeout(() => fadeToast(t), bad ? Math.max(ms, 3600) : ms); // hold：一直留着，等下一条来换掉
    return t;
  }
  // 「正在…」那种一直留着的提示：做完了收掉（已经被别的提示换掉就不管）
  const settleToast = (t) => t && t === lastToast && fadeToast(t);
  // 选好的图先缩成合适的大小（大图要一两秒）：这段时间提示「正在处理图片…」；
  //   出错（读不了的格式、手机空间满了）要说出来，不能按了没反应
  let picking = null;
  const slimPick = async (f, max) => ((picking = toast("正在处理图片…", { hold: true })), CF.art.slim ? CF.art.slim(f, { max }) : f);
  const artPick = (fn) => async (...a) => {
    try { await fn(...a); } catch (e) { toast("没放进去：" + (e?.message || e)); } finally { settleToast(picking); picking = null; }
  };
  const btn = (label, ic, cls, on) => {
    const b = el("button", "btn" + (cls ? " " + cls : ""));
    b.type = "button";
    if (ic) b.append(icon(ic));
    if (label) b.append(el("span", null, label));
    if (on) b.addEventListener("click", on);
    return b;
  };
  // 手指一按到收藏里的卡就先把它的立绘读出来、解好（放开到大卡飞出来还有一两百毫秒），点开时立绘已经在了，不会先空一下。
  //   节能模式不做：滑动起手按到哪张都会解整张原图，节能模式就是为了收藏页不解立绘
  document.addEventListener("pointerdown", (e) => {
    if (eco()) return;
    const id = !arranging && e.target.closest?.(".grid [data-id], .binder-grid [data-id]")?.dataset.id;
    const c = id && CF.forge.get(id);
    if (c) CF.view.warm?.([c]);
  }, { passive: true });
  // 按下回弹：iPhone 上 :active 不可靠，按下时加 .is-pressed，放开后留 120 毫秒
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("button, .tap");
    if (!b) return;
    // 手指按的地方亮一下（.btn::after 读 --px --py）；Android 轻震一下（iPhone 的 Safari 不给网页震）
    const r = b.getBoundingClientRect();
    b.style.setProperty("--px", `${e.clientX - r.left}px`);
    b.style.setProperty("--py", `${e.clientY - r.top}px`);
    b.classList.add("is-pressed");
    navigator.vibrate?.(6);
    const t0 = performance.now();
    const up = () => {
      setTimeout(() => b.classList.remove("is-pressed"), Math.max(0, 120 - (performance.now() - t0)));
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  });
  const field = (label, input) => {
    const f = el("label", "fld");
    f.append(el("span", null, label), input);
    return f;
  };
  const input = (value = "", ph = "") => Object.assign(el("input"), { value, placeholder: ph });
  // 一页里几十格文字框：刚建好时的高度一起量（先全部设 auto、再一起读、再一起写），不一格一格各排一次版
  const areaQ = new Set();
  let areaRaf = 0;
  const fitAreas = () => {
    areaRaf = 0;
    const ts = [...areaQ].filter((t) => t.isConnected);
    for (const t of ts) areaQ.delete(t);
    for (const t of areaQ) if ((t._tries = (t._tries || 0) + 1) > 3) areaQ.delete(t); // 还没放进页面的，下一帧再量
    for (const t of ts) t.style.height = "auto";
    const hs = ts.map((t) => t.scrollHeight);
    ts.forEach((t, i) => (t.style.height = hs[i] + 2 + "px"));
    if (areaQ.size) areaRaf = requestAnimationFrame(fitAreas);
  };
  const area = (value = "", ph = "", rows = 3) => {
    const t = Object.assign(el("textarea"), { value, placeholder: ph, rows });
    const fit = () => ((t.style.height = "auto"), (t.style.height = t.scrollHeight + 2 + "px"));
    t.addEventListener("input", fit);
    areaQ.add(t);
    areaRaf ||= requestAnimationFrame(fitAreas);
    return t;
  };

  // 生成中的遮罩：步骤、已收到的字数、模型正在写的最后几行（看得出它在干什么）、可以取消
  //   一次请求失败重来时字数会归零，标「第 2 次」；往上捲就停在那里看，捲回底下才继续跟着最新的字
  function busy(title, { onKeep = null } = {}) {
    // 看得到它在干什么：步骤、秒数、字数；搜了哪些词、找到几个网页；
    //   还没开始写正文时显示它的思考摘要，开始写了就显示正文的最后一段；补齐、改稿时可以打开已经写好的卡先看，满意就直接「就用这版」中止后续耗 token 步骤
    const ctl = new AbortController();
    const o = el("div", "busy");
    const box = el("div", "busy-box");
    const step = el("b", null, title);
    const n = el("small", null, "");
    const what = el("small", "busy-what", "");
    const tail = el("pre", "busy-tail");
    let len = 0, tries = 1, pending = "", raf = 0, stick = true, thinking = "", latest = null, peek = null, kept = false;
    tail.addEventListener("scroll", () => (stick = tail.scrollTop + tail.clientHeight >= tail.scrollHeight - 8), { passive: true });
    const t0 = Date.now();
    const tick = setInterval(() => (n.textContent = `${Math.round((Date.now() - t0) / 1000)} 秒${len ? ` · ${len} 字` : thinking ? " · 在想" : ""}${tries > 1 ? ` · 第 ${tries} 次` : ""}`), 500);
    const paint = () => {
      raf = 0;
      const show = pending || thinking;
      tail.textContent = show;
      tail.classList.toggle("on", !!show);
      tail.classList.toggle("think", !pending && !!thinking);
      if (stick) tail.scrollTop = tail.scrollHeight;
    };
    const keepNow = () => {
      if (!latest || !onKeep || kept) return;
      kept = true;
      ctl.abort();
      onKeep(latest);
    };
    // 已经写好的卡：一层盖在上面，照档案的样子排，可以捲；满意就直接「就用这版」敲定保存
    const look = btn("看看写好的", "book", "ghost", () => {
      if (!latest) return;
      peek = el("div", "busy-peek");
      const bar = el("div", "busy-peek-bar");
      bar.append(
        el("b", null, latest.name || "写好的部分"),
        ...(onKeep ? [btn("就用这版", "check", "primary sm", keepNow)] : []),
        btn("收起", null, "ghost sm", () => (peek.remove(), (peek = null)))
      );
      peek.append(bar, CF.view.back(latest));
      o.append(peek);
    });
    look.hidden = true;
    const keepBtn = onKeep ? btn("就用这版", "check", "primary", keepNow) : null;
    if (keepBtn) keepBtn.hidden = true;
    const acts = el("div", "busy-acts");
    // 取消要按两下：第一下变成「再按一次停止」，2.5 秒没按就变回来（写到一半误碰就全没了）
    let armed = 0;
    const cancelBtn = btn("取消", null, "ghost", () => {
      if (armed) return ctl.abort();
      cancelBtn.querySelector("span").textContent = "再按一次停止";
      cancelBtn.classList.add("danger");
      armed = setTimeout(() => ((armed = 0), (cancelBtn.querySelector("span").textContent = "取消"), cancelBtn.classList.remove("danger")), 2500);
    });
    acts.append(look, ...(keepBtn ? [keepBtn] : []), cancelBtn);
    box.append(el("span", "spin"), step, n, what, tail, acts);
    o.append(box);
    document.body.append(o);
    requestAnimationFrame(() => o.classList.add("on"));
    return {
      signal: ctl.signal,
      kept: () => kept,
      step: (s) => {
        step.textContent = s;
        (len = 0), (tries = 1), (pending = ""), (thinking = ""), (stick = true);
        raf ||= requestAnimationFrame(paint);
      },
      text: (t) => {
        if (t.length < len) tries++;
        len = t.length;
        pending = t.slice(-6000);
        raf ||= requestAnimationFrame(paint);
      },
      think: (t) => {
        thinking = t.slice(-6000);
        raf ||= requestAnimationFrame(paint);
      },
      search: ({ queries = [], sources = [] }) => {
        what.textContent = [queries.length ? `搜索：${queries.slice(-3).join("、")}` : "在搜索", sources.length ? `找到 ${sources.length} 个网页` : ""].filter(Boolean).join(" · ");
      },
      retry: (msg) => (what.textContent = `出错了，重来：${String(msg).slice(0, 60)}`),
      card: (c) => {
        latest = c;
        look.hidden = false;
        if (keepBtn) keepBtn.hidden = false;
        if (peek) {
          peek.querySelector(".cb")?.replaceWith(CF.view.back(c));
          peek.querySelector(".busy-peek-bar b").textContent = c.name || "写好的部分";
        }
      },
      done() {
        clearInterval(tick);
        cancelAnimationFrame(raf);
        o.classList.remove("on");
        setTimeout(() => o.remove(), 250);
      },
    };
  }
  // 生成时要传下去的回馈（busy 的各个口）
  const hooks = (b) => ({ signal: b.signal, onText: b.text, onStep: b.step, onThought: b.think, onSearch: b.search, onRetry: b.retry, onCard: b.card });

  // ── 页面堆栈 ──
  // 每一层离开时捲到哪里，回来时照原样
  const scrolls = [];
  function show(view, { replace = false, from = null, still = false } = {}) {
    scrolls[stack.length - 1] = cur ? cur.scrollTop : 0;
    if (replace) stack.pop();
    stack.push(view);
    if (!replace) history.pushState({ d: stack.length }, "");
    render(replace ? 0 : 1, { from, still });
  }
  function back() {
    if (stack.length > 1) history.back();
  }
  let skipPop = false; // 自己退回浏览器记录（history.go）引起的那一下，不当成按了返回
  addEventListener("popstate", () => {
    if (skipPop) return void (skipPop = false);
    if (sheets.length) return dropSheet(); // 开着面板时，返回先收面板
    // iPhone 从边缘滑回去：Safari 自己已经播过滑回的动画，这里不再播第二次，只换回上一页、照原样捲好
    if (stack.length > 1) (stack.pop(), render(-1, { still: swiped() }));
  });
  // 边缘滑动：手指从左右边缘 28px 内按下、横着滑开，1.5 秒内的返回算是手势
  let edge = null, swipeAt = 0;
  addEventListener("touchstart", (e) => {
    const x = e.touches[0].clientX;
    edge = x < 28 || x > innerWidth - 28 ? { x, t: performance.now() } : null;
  }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (edge && Math.abs(e.touches[0].clientX - edge.x) > 12) (swipeAt = performance.now()), (edge = null);
  }, { passive: true });
  const swiped = () => performance.now() - swipeAt < 1500 && ((swipeAt = 0), true);

  // ── 底部面板：从下面滑上来，点外面、按返回收起；可以叠一层（选项 → 身份） ──
  const sheets = [];
  function openSheet(build, { onClose } = {}) {
    const o = el("div", "sheet-wrap");
    const panel = el("div", "sheet");
    // 顶上一条：中间的小横条、右边「完成」，不跟着里面捲（作者：面板很长时很难回上一层）
    const head = el("div", "sheet-head");
    const grab = el("button", "grab");
    grab.type = "button";
    grab.setAttribute("aria-label", "收起");
    grab.onclick = () => history.back();
    // 「完成」：面板自己有「存」的（评级盒），按「完成」就是存好再收；其他面板改了就算数，直接收
    head.append(grab, btn("完成", null, "sm done", () => (s.onDone ? s.onDone() : history.back())));
    const body = el("div", "sheet-body");
    panel.append(head, body);
    // 往下拖就收起：拖顶上那一条，或里面已经捲到最上面时往下拖；拖超过 90px（或甩得快）就收，不然弹回去
    let y0 = 0, t0 = 0, dy = 0, fromHead = false, dragging = false, noDrag = false;
    panel.addEventListener("touchstart", (e) => {
      noDrag = !!e.target.closest?.(".no-drag"); // 在滑动条上按下的不算拖面板
      y0 = e.touches[0].clientY;
      t0 = performance.now();
      dy = 0;
      fromHead = head.contains(e.target);
      dragging = false;
    }, { passive: true });
    panel.addEventListener("touchmove", (e) => {
      if (noDrag) return;
      dy = e.touches[0].clientY - y0;
      if (!dragging && dy > 6 && (fromHead || body.scrollTop <= 0)) dragging = true;
      if (!dragging) return;
      e.preventDefault();
      panel.style.transition = "none";
      // 往下：跟着手指；往上拉过头：越拉越紧（橡皮筋），不会一下就卡死
      const ty = dy >= 0 ? dy : -Math.sqrt(-dy) * 2.5;
      panel.style.transform = `translate3d(0, ${ty}px, 0)`;
      // 暗幕跟着往下拖的距离变淡
      o.classList.add("dragging");
      o.style.setProperty("--dim", (1 - Math.min(1, Math.max(0, dy) / (panel.offsetHeight || 1)) * 0.85).toFixed(3));
    }, { passive: false });
    panel.addEventListener("touchend", () => {
      if (!dragging) return;
      dragging = false;
      panel.style.transition = "";
      o.classList.remove("dragging");
      o.style.removeProperty("--dim");
      const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
      if (dy > 90 || (fast && dy > 30)) {
        panel.style.transform = "translate3d(0, 104%, 0)";
        history.back();
      } else panel.style.transform = "";
    });
    o.append(panel);
    o.addEventListener("click", (e) => e.target === o && history.back());
    const s = { o, body, onClose, close: () => history.back() };
    build(body, s);
    document.body.append(o);
    document.body.classList.add("sheet-open");
    requestAnimationFrame(() => requestAnimationFrame(() => o.classList.add("on")));
    sheets.push(s);
    history.pushState({ sheet: sheets.length }, "");
    return s;
  }
  function dropSheet() {
    const s = sheets.pop();
    if (!s) return;
    s.o.style.pointerEvents = "none"; // 正在收的面板不再接手指，免得滑下去时又点到里面的东西
    s.o.classList.remove("on");
    s.o.classList.add("off");
    setTimeout(() => s.o.remove(), 460); // 收起 0.42 秒，滑完才拿掉
    if (!sheets.length) document.body.classList.remove("sheet-open");
    s.onClose?.();
  }
  // ── 换页 ──
  //   推进来（dir 1）：新的一页从右边滑进来（0.62 秒），旧的往左退三成、变暗；返回（dir -1）：上面那页滑出去（0.52 秒），底下那页从左边回来。
  //   从收藏点一张卡（from 是那张小卡）：卡从格子里放大飞到大卡的位置，返回时飞回去。
  //   旧的那页先钉在原地（fixed、照它捲到的位置），新的照常排；动作只动 transform / opacity。减少动态效果时直接换。
  let cur = null, zoomId = null, zoomFrom = null, navDir = 0; // navDir：这一次是推进来、返回还是原地重画（收藏页只有不是返回时才让卡一张张浮上来）
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
  // 动画先停在第一格，等新的一页排好、画出来（两格以后）才开始播：不然搭页面那一下会吃掉动画的前几格，一开始就跳
  let pending = [], navN = 0;
  // 推进新的一页时，旧的那页不丢：返回时直接拿回来用，不重新搭（重新搭的话小卡要重新放立绘，会闪一下、也比较卡）。
  //   收藏改过（CF.rev 变了）就不用，重新搭
  const kept = [];
  const anim = (node, kf, ms, extra = {}) => {
    const a = node.animate(kf, { duration: ms, easing: EASE, fill: "both", ...extra });
    a.pause();
    pending.push(a);
    return a.finished.catch(() => {});
  };
  const go = () => {
    const list = pending;
    pending = [];
    requestAnimationFrame(() => requestAnimationFrame(() => list.forEach((a) => a.play())));
    // 换页动画播的时候，卡上一直在转的光、扫光先停（不然两页叠着动、每张小卡的特效也在算，手机上一顿一顿）
    if (list.length) {
      $app.classList.add("nav");
      const n = ++navN;
      Promise.all(list.map((a) => a.finished.catch(() => {}))).then(() => n === navN && $app.classList.remove("nav"));
    }
  };
  function render(dir = 0, { from = null, still = false, swap = false, reuse = null } = {}) {
    const v = stack.at(-1);
    navDir = dir;
    // 底栏：只在分页（收藏、设置）出现；亮着的是现在这一个，底色滑过去
    const ti = stack.length === 1 ? TABS.indexOf(v) : -1;
    if (choosing && choosing.view !== v) endPick(); // 换了页（返回、边缘滑回、点开别处）就不再多选
    dock.classList.toggle("away", ti < 0 || !!choosing);
    if (ti >= 0) {
      dock.style.setProperty("--t", ti);
      dock.querySelectorAll(".tab").forEach((b, i) => b.classList.toggle("on", i === ti));
    }
    // 放大时藏起来的那一格：不管这次是播动画缩回去、还是 iPhone 边缘滑回来（不播）、还是从卡册回来，都先让它露回来
    //   （以前只有播缩回动画那条路会还原，边缘滑回来、卡册回来那一格就一直空着）
    if (dir < 0 && zoomFrom) (zoomFrom.style.opacity = ""), (zoomFrom = null);
    const k = dir < 0 && kept[stack.length - 1];
    kept.length = stack.length - 1;
    let page;
    if (k && k.rev === CF.rev && k.view === v) page = k.page;
    else if (reuse && reuse.rev === CF.rev && reuse.view === v && !reuse.page.isConnected) page = reuse.page; // 底栏切回收藏：上次那页照用
    else {
      page = el("div", "page" + (v === home ? " solo" : ""));
      page.append(v());
      if (page.querySelector(".flip, .grid, .binder, .pull-pg")) page.classList.add("solo"); // 卡页、系列页、卡册、爽一爽也透出背景的光
    }
    page.classList.remove("leaving", "coming", "under");
    page.style.zIndex = "";
    const old = cur;
    cur = page;
    // 重型全图卡页不留在 kept 里，防止进出调整/空间页时两张全分辨率卡同时占满 Safari 显存
    if (old && dir > 0 && !still && !old.querySelector(".flip, .art-stage, .sp-page")) kept[stack.length - 2] = { page: old, view: stack.at(-2), rev: CF.rev };
    // 每一页自己是一个能捲的框（整个视窗不捲），两页叠着动，各自记得捲到哪里
    const to = dir < 0 ? scrolls[stack.length - 1] || 0 : page === reuse?.page ? reuse.y : 0;
    if (!old || (!dir && !swap) || still || reduce()) {
      $app.replaceChildren(page);
      page.scrollTop = to;
      CF.view.sweep?.(); // 换走的卡页：WebGL、陀螺仪、动画循环当场收掉
      return stuck();
    }
    old.classList.add("leaving");
    $app.append(page);
    page.scrollTop = to;
    stuck();
    // 动完：拿掉旧的；新的这页如果已经又被换走（连按返回），就不去动它
    const done = () => {
      old.getAnimations().forEach((a) => a.cancel()); // 留着的旧页下次还要用，不能带着动画停在退出去的位置
      old.style.zIndex = "";
      old.remove();
      CF.view.sweep?.();
      if (page !== cur) return;
      page.getAnimations().forEach((a) => a.cancel());
      page.classList.remove("coming", "under");
    };
    // 切分页：原地淡入淡出（0.22 秒），不滑
    if (swap) {
      anim(old, [{ opacity: 1 }, { opacity: 0 }], 160, { easing: "linear" });
      anim(page, [{ opacity: 0 }, { opacity: 1 }], 220, { easing: "ease-out" }).then(done);
      go();
      return;
    }
    const heroOf = (p) => p.querySelector(".tilt");
    const cardIn = (p, id) => {
      if (!id) return null;
      const q = CSS.escape(id), x = p.querySelector(`.grid [data-id="${q}"], .binder-grid [data-id="${q}"]`);
      return x?.closest(".binder-slot") || x; // 卡册：飞回整格
    };
    // 卡页和收藏页一样是透明的（透出背景的光）；放大、缩回的时候只有卡在飞，其他的东西淡进淡出
    const rest = (p) => [...p.querySelectorAll(".page > div > *")].filter((x) => !x.classList.contains("flip"));
    const fade = (nodes, a, b, ms, delay = 0) => nodes.forEach((x) => anim(x, [{ opacity: a }, { opacity: b }], ms, { easing: "linear", delay }));
    if (dir > 0 && from && heroOf(page)) {
      // 放大：卡从格子飞到大卡（FLIP）；收藏页缩小一点、淡掉；卡页其他的东西随后淡进来
      zoomId = from.dataset.id || from.querySelector("[data-id]")?.dataset.id;
      zoomFrom = from;
      page.classList.add("coming");
      const hero = heroOf(page), a = from.getBoundingClientRect(), b = hero.getBoundingClientRect();
      const s = a.width / b.width;
      from.style.opacity = 0;
      fade(rest(page), 0, 1, 360, 200);
      Promise.all([
        anim(hero, [{ transform: `translate3d(${a.left - b.left}px, ${a.top - b.top}px, 0) scale(${s})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], 560),
        anim(old, [{ transform: "none", opacity: 1 }, { transform: "scale(0.94)", opacity: 0 }], 560),
      ]).then(() => (hero.getAnimations().forEach((x) => x.cancel()), done()));
      go();
      return;
    }
    if (dir < 0 && heroOf(old) && cardIn(page, zoomId)) {
      // 缩回去：大卡飞回它在收藏里的那一格；卡页其他的东西先淡掉，收藏页从后面浮回来
      const hero = heroOf(old), slot = cardIn(page, zoomId), a = slot.getBoundingClientRect(), b = hero.getBoundingClientRect();
      const s = a.width / b.width;
      old.style.zIndex = 4;
      slot.style.opacity = 0;
      zoomId = null;
      fade(rest(old), 1, 0, 220);
      Promise.all([
        anim(hero, [{ transform: "none", transformOrigin: "0 0" }, { transform: `translate3d(${a.left - b.left}px, ${a.top - b.top}px, 0) scale(${s})`, transformOrigin: "0 0" }], 480),
        anim(page, [{ transform: "scale(0.94)", opacity: 0 }, { transform: "none", opacity: 1 }], 480),
      ]).then(() => ((slot.style.opacity = ""), done()));
      go();
      return;
    }
    if (dir > 0) {
      page.classList.add("coming");
      Promise.all([
        anim(page, [{ transform: "translate3d(100%, 0, 0)" }, { transform: "none" }], 500), // 只动 transform：带别的属性（阴影）整段动画就不能交给显示卡
        // 旧的那页淡到全透明：系列页、卡页是透明底，旧页只淡到一半的话会从新页后面透出来、一闪一闪（作者截图）
        //   新页还在右边的时候（前三成时间）就淡完，两页不会叠在一起
        anim(old, [{ transform: "none", opacity: 1 }, { transform: "translate3d(-9%, 0, 0)", opacity: 0, offset: 0.3 }, { transform: "translate3d(-30%, 0, 0)", opacity: 0 }], 500),
      ]).then(done);
    } else {
      page.classList.add("under");
      old.style.zIndex = 4;
      Promise.all([
        // 返回：上面那页滑出去、一路淡掉；底下那页从全透明淡回来。两页都是透明底时才不会叠在一起透出来
        //   上面那页前三成时间就淡完，底下那页等它淡完才出来：两页不会叠在一起
        //   曲线和推进来一样用 iOS 那条（EASE），返回也是前段快、后段慢慢停
        anim(old, [{ transform: "none", opacity: 1 }, { transform: "translate3d(30%, 0, 0)", opacity: 0, offset: 0.3 }, { transform: "translate3d(100%, 0, 0)", opacity: 0 }], 460),
        anim(page, [{ transform: "translate3d(-30%, 0, 0)", opacity: 0 }, { transform: "translate3d(-21%, 0, 0)", opacity: 0, offset: 0.3 }, { transform: "none", opacity: 1 }], 460),
      ]).then(done);
    }
    go();
  }
  // 底栏：收藏｜抽｜设置。放在页面外面（页面换页时会缩放、移动，底栏写在页面里会跟着跑掉），只在收藏页出现，其他页滑下去藏起来
  //   收藏、设置是分页：点了原地切过去（不进返回记录），再点一次同一个就捲回最上面
  const dock = el("nav", "dock glass away");
  // 多选删卡（收藏、系列页）：{ view 在哪一页, ids 勾了哪些, grid 现在的格子, allBtn 顶上的全选 }；换页就收掉
  let choosing = null;
  const pickDel = btn("删除", "trash", "pick-del", () => deletePicked());
  const pickBar = el("div", "pick-bar away");
  pickBar.append(pickDel);
  // 底栏换分页：离开收藏时把这页留着（连捲到哪里），收藏没改过的话切回来直接接着用，不重新搭几十张卡
  let homeKeep = null;
  const tab = (view) => {
    if (stack.length === 1 && stack[0] === view) return cur?.scrollTo({ top: 0, behavior: "smooth" });
    if (stack.length === 1 && stack[0] === home && cur) homeKeep = { page: cur, view: home, rev: CF.rev, y: cur.scrollTop };
    stack.length = 0;
    kept.length = 0;
    stack.push(view);
    history.replaceState({ d: 1 }, "");
    render(0, { swap: true, reuse: view === home ? homeKeep : null });
  };
  // 全局文件导入器（挂在 body 上，iPhone Safari 同步 click() 唤起文件选择器且关掉面板后仍触发 onchange）
  const importInput = Object.assign(el("input"), { type: "file", accept: ".zip,.wtcg,.json,application/zip,application/json", hidden: true });
  // 导入一份 .wtcg.zip / JSON：做的时候一直显示「正在导入」，做完前再选一次也不会重复导入
  let importing = false;
  async function importFile(fl, { onHome = true } = {}) {
    if (!fl) return;
    if (importing) return toast("上一份还在导入");
    importing = true;
    toast(`正在导入 ${fl.name}…`, { hold: true });
    try {
      const u8 = new Uint8Array(await fl.arrayBuffer());
      const isZip = u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;
      if (isZip) {
        const list = await CF.forge.importZip(u8);
        sealCards(list.map((c) => c.id));
        CF.rev = (CF.rev || 0) + 1;
        toast(`导入了 ${list.length} 张，点开拆包`);
        if (list.length === 1) setTimeout(() => show(() => cardPage(list[0].id, { sealed: true })), 300);
        else if (onHome && stack.length === 1 && stack[0] === home) show(home, { replace: true });
      } else {
        const n = CF.forge.importJSON(JSON.parse(new TextDecoder().decode(u8)));
        CF.rev = (CF.rev || 0) + 1;
        toast(`导入了 ${n} 张`);
        if (onHome && stack.length === 1 && stack[0] === home) show(home, { replace: true });
      }
    } catch (e) {
      toast("导入失败：" + (e?.message || e));
    } finally {
      importing = false;
    }
  }
  importInput.onchange = () => {
    const fl = importInput.files[0];
    importInput.value = "";
    importFile(fl);
  };
  document.body.append(importInput);
  const slabTag = (sl) => (sl ? (sl.look === "cgc" ? "CGC 10" : `${sl.look === "psa" ? "PSA" : "PSAC"} ${sl.grade}`) : "");
  function manualCardSheet() {
    openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", "手动建卡"));
      const f = el("div", "form");
      let clean = false;
      const modeSeg = el("div", "seg");
      const paintMode = () => {
        modeSeg.querySelectorAll("button").forEach((b, i) => {
          const on = (b.dataset.m === "clean") === clean;
          b.classList.toggle("on", on);
          if (on) modeSeg.style.setProperty("--i", i);
        });
        fPr.hidden = clean;
        fTt.hidden = clean;
        fRs.hidden = clean;
        fBio.hidden = clean;
        cleanHint.hidden = !clean;
      };
      for (const [m, label] of [["std", "标准卡面"], ["clean", "纯净自绘"]]) {
        const b = btn(label, null, "", () => ((clean = m === "clean"), paintMode()));
        b.dataset.m = m;
        modeSeg.append(b);
      }
      const cleanHint = el("p", "hint", "不画卡名、边框和技能，整张用你自己的图。");
      const nm = input("", "必填");
      const pr = input("");
      const tt = input("");
      const wk = input("");
      const rs = el("select");
      for (const r of CF.util.RARITY) rs.append(Object.assign(el("option", null, r), { value: r, selected: r === "SR" }));
      const bio = area("", "", 3);
      const fNm = field("名字", nm);
      const fPr = field("头衔", pr);
      const fTt = field("副标题 / 称号", tt);
      const fWk = field("作品 / 系列", wk);
      const fRs = field("稀有度", rs);
      const fBio = field("简介 / 来历", bio);
      const go = btn("创建卡牌", "check", "primary wide", () => {
        const name = nm.value.trim();
        if (!name) return toast(clean ? "先填卡名" : "先填角色名");
        const work = wk.value.trim();
        const card = CF.forge.normalize(
          clean
            ? { name, rarity: "SSR", cleanFace: true, popMode: "inner", stats: [], ...(work ? { from: work } : {}) }
            : {
                name,
                pre: pr.value.trim() || undefined,
                title: tt.value.trim(),
                rarity: rs.value || "SR",
                bio: bio.value.trim(),
                stats: CF.util.STATS.map((k) => ({ k, v: 70 })),
                ...(work ? { from: work } : {}),
              },
          { source: { kind: work ? "canon" : "original", work } }
        );
        CF.forge.put(card);
        sh.close();
        toast("已创建新卡");
        setTimeout(() => show(() => cardPage(card.id, { fresh: clean })), 220); // 纯净自绘卡建好后翻面亮相（配 SEC 音效）
      });
      f.append(modeSeg, cleanHint, fNm, fPr, fTt, fWk, fRs, fBio, go);
      paintMode();
      body.append(f);
    });
  }
  function addCardSheet() {
    openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", "添加新卡"));
      const box = el("div", "hd-opts");
      const opt = (title, sub, ic, on) => {
        const b = el("button", "hd-opt");
        b.type = "button";
        const tx = el("div", "hd-tx");
        tx.append(el("b", null, title));
        if (sub) tx.append(el("span", null, sub));
        b.append(icon(ic), tx, icon("right", "chev"));
        b.onclick = on;
        return b;
      };
      box.append(
        opt("抽一张新卡", "让模型写一张", "sparkle", () => (sh.close(), setTimeout(() => show(draw), 220))),
        opt("手动建卡", "自己填，不用模型", "pencil", () => (sh.close(), setTimeout(manualCardSheet, 260))),
        opt("导入卡牌", ".wtcg.zip 或 JSON", "upload", () => { importInput.click(); sh.close(); }),
        opt("爽一爽", "", "bolt", () => (sh.close(), setTimeout(tenPull, 220)))
      );
      body.append(box);
    });
  }
  // 拟真卡包（撕卡包开包仪式、爽一爽、收藏小图共用）：一张烤好的正面图 assets/pack-bd2.webp（BD2，1:2.04，鼓包明暗、封口压纹、
  //   锯齿边、挂孔挖空都在图里），上面只叠一道跟着倾斜走的白色反光（普通透明度渐层，不用混合模式）。
  //   顶条（上封口，带挂孔）和包身是两层同样大小、同一张图，各自用一条撕口折线裁开：顶条往下多盖 0.6cqw，没撕时接缝看不出来；
  //   撕开后包身露出一圈白色薄边，包口里面是银色内壁（在卡后面）。顶条背面另一张小图（深蓝封口），十包撕开时封条翻过来看得到。
  //   形状单位都是 cqw（包宽 = 100，包高 204）；撕口在上封口下沿（约 33.8cqw）
  const PK_IMG = "assets/pack-bd2.webp", PK_BACK = "assets/pack-bd2-back.webp";
  const PK = { H: 204, T: 33.8, LH: 36.4, OV: 0.6, HX: 50.1, HY: 17.09, HR: 6.24, MOUTH: 9.5 };
  // 卡包图先载好、解码好（正面 + 封条背面）。以前到打开撕包页才开始抓图，图还没到 / 还没解码好 Safari 就先画了，
  //   第一眼只有黑底和反光（作者截图）。现在 App 一开、空下来就先抓；撕包页、爽一爽等它解码好才让卡包出现（最多等 2.5 秒）。
  //   两个 Image 一直留着，同一个网址整个 App 只解码一次
  const pkKeep = [];
  let pkReadyP = null, pkIsReady = false;
  const pkReady = () =>
    pkReadyP ||
    (pkReadyP = Promise.all([PK_IMG, PK_BACK].map((src) => {
      const im = Object.assign(new Image(), { decoding: "async", src });
      pkKeep.push(im);
      return im.decode ? im.decode() : new Promise((ok, no) => ((im.onload = ok), (im.onerror = no)));
    })).then(() => (pkIsReady = true), () => ((pkReadyP = null), (pkKeep.length = 0), false)));
  const pkWarm = () => void pkReady();
  // 收藏、卡册里的未拆封卡包小图用另一张缩好的小图（320 宽，assets/pack-bd2-tile.webp）。以前直接拿 900×1836 的大图当 CSS 背景，
  //   导入一批卡后一下子冒出很多格，Safari 要等大图解码完才画，小图会空一小段（作者反馈）。小图 App 一开就抓好、解码好，
  //   格子里用 <img decoding=sync>，画的时候直接用解码好的那份
  const PK_TILE = "assets/pack-bd2-tile.webp";
  const pkTileIm = Object.assign(new Image(), { decoding: "async", src: PK_TILE });
  pkTileIm.decode?.().catch(() => {});
  // 卡包出现前等图：解码好了就直接出现；还没好就先藏着（.pk-wait），好了（或等太久）再淡入
  const pkGate = (stage) => {
    if (pkIsReady) return;
    stage.classList.add("pk-wait");
    Promise.race([pkReady(), new Promise((ok) => setTimeout(ok, 2500))]).then(() => requestAnimationFrame(() => stage.classList.remove("pk-wait")));
  };
  (window.requestIdleCallback || ((f) => setTimeout(f, 1200)))(pkWarm);
  const pkGeo = (() => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
    const N = 50;
    const xs = [], tear = [], back = [];
    for (let k = 0; k <= N; k++) {
      const u = k / N;
      xs.push(u * 100);
      // 撕口：两道慢慢起伏 + 一点碎齿（撕开的铝箔不会是直线）
      tear.push(PK.T + 0.5 * Math.sin(u * 8.2 + ph[0]) + 0.3 * Math.sin(u * 19.5 + ph[1]) + (rnd() - 0.5) * 0.5);
      // 包口后面那片（内壁）的撕边：中间最高，往两边收到撕口
      back.push(PK.T - PK.MOUTH * Math.pow(Math.sin(Math.PI * u), 0.55) + 0.35 * Math.sin(u * 23 + ph[2]) + (rnd() - 0.5) * 0.45);
    }
    const f = (v) => +v.toFixed(2);
    const pts = (ys, dy, hgt, rev) => {
      const a = xs.map((x, k) => `${f(x)}% ${f(((ys[k] + dy) / hgt) * 100)}%`);
      return rev ? a.reverse() : a;
    };
    const ring = (hy, hgt) => {
      const a = [];
      for (let k = 0; k <= 24; k++) {
        const t = (k / 24) * Math.PI * 2;
        a.push(`${f(PK.HX + PK.HR * Math.sin(t))}% ${f(((hy - PK.HR * Math.cos(t)) / hgt) * 100)}%`);
      }
      return a;
    };
    const lidPoly = (flip) => {
      const L = PK.LH;
      const ys = tear.map((y) => (flip ? L - y - PK.OV : y + PK.OV));
      const hy = flip ? L - PK.HY : PK.HY;
      const top = flip ? `${f(PK.HX)}% 100%` : `${f(PK.HX)}% 0%`;
      const edge = flip ? ["100% 100%"] : ["100% 0%"];
      const end = flip ? ["0% 100%"] : ["0% 0%"];
      // evenodd：外框 → 回到起点 → 沿一条线进挂孔绕一圈 → 回起点，挂孔就是挖空的
      return `polygon(evenodd, ${[top, ...edge, ...pts(ys, 0, L, true), ...end, top, ...ring(hy, L)].join(", ")})`;
    };
    const inTop = PK.T - PK.MOUTH - 1, inH = PK.MOUTH + 2.4; // 内壁那块：撕口往上 MOUTH、往下 1.4（藏在包身后面）
    return {
      body: `polygon(${[...pts(tear, 0, PK.H), "100% 100%", "0% 100%"].join(", ")})`,
      rim: `polygon(${[...pts(tear, -0.2, PK.H), ...pts(tear, 0.5, PK.H, true)].join(", ")})`,
      lid: lidPoly(false),
      lidBack: lidPoly(true),
      lidRim: `polygon(${[...pts(tear, PK.OV - 0.5, PK.LH), ...pts(tear, PK.OV + 0.2, PK.LH, true)].join(", ")})`,
      inner: `polygon(${[...pts(back, -inTop, inH), "100% 100%", "0% 100%"].join(", ")})`,
      innerSilver: `polygon(${[...pts(back, 0.35 - inTop, inH), "100% 100%", "0% 100%"].join(", ")})`,
    };
  })();
  // 撕口在包上的高度（包宽的几分之几）：抽卡时算包口在屏幕上哪里
  const PK_MOUTH = PK.T / 100;
  const shine = () => '<i class="pk-shine"><i><b></b></i></i>';
  const pkIm = (src = PK_IMG) => `<img class="pk-im" src="${src}" alt="" decoding="sync" draggable="false">`;
  // 一包：顶条（正面、背面）+ 内壁 + 包身。返回 { lid, inner, body }，卡和光由调用的人插在中间
  function packParts() {
    pkWarm();
    const lid = el("div", "pack-top");
    // 图用 <img>（decoding="sync"）不用 CSS 背景：Safari 画大背景图时会先空着、背景里解码完再补上；<img> 画的时候一定是解好的。
    //   包身那张图自己一层（CSS will-change），划封口时撕口光、白边变化不会连带重画整张包图
    lid.innerHTML = `<div class="pk-lf">${pkIm()}${shine()}<i class="pk-rim"></i></div><div class="pk-lb">${pkIm(PK_BACK)}</div>`;
    lid.firstChild.style.clipPath = lid.firstChild.style.webkitClipPath = pkGeo.lid;
    lid.lastChild.style.clipPath = lid.lastChild.style.webkitClipPath = pkGeo.lidBack;
    lid.querySelector(".pk-rim").style.clipPath = pkGeo.lidRim;
    const inner = el("i", "pk-inner");
    inner.style.clipPath = inner.style.webkitClipPath = pkGeo.inner;
    inner.style.setProperty("--clip", pkGeo.innerSilver);
    const body = el("div", "pack-body");
    body.innerHTML = `${pkIm()}${shine()}<i class="pk-rim"></i><i class="pk-seam"></i>`;
    body.style.clipPath = body.style.webkitClipPath = pkGeo.body;
    body.querySelector(".pk-rim").style.clipPath = pkGeo.rim;
    return { lid, inner, body };
  }
  // 撕开时包口的光（照ポケポケ的出货演出）：包口后面几道柔边的宽光束往上微微散开，底下一片淡淡的柔雾，几颗四角星闪、往上飘的小光点。
  //   整团光放在卡包后面、以包口为中心，每一层的渐层在自己盒子边上都淡到 0（没有硬边），光束的底在包口以下、被包身挡住，所以不会盖到包。
  //   SR 以下三道淡光；SSR–LR 八道，带一点稀有度色；SP 起十一道，淡彩虹色、星闪最多。只用渐层 + transform / opacity，不用 filter
  // lite：十包时每包自己那一份，只有光束和包口一团白光（柔雾、星闪、光点由整摞后面那一份放），delay 对上那包封条飞走的时间
  // 光束小图：照 CSS .pkb-ray::before 的锥形渐层（尖在盒子底下 0.8 个盒高处，±a 之内：中间 m → 一半处 c → 边上透明，预乘透明度插值）
  //   再乘上原来遮罩那条往外淡（底 1 → 30% 0.5 → 62% 0.18 → 92% 0），逐像素算一张 64×320 的图。
  //   图的宽度对应锥形张到头（盒顶）那么宽，所以横向只跟「角度 / 张角」有关，跟每道的粗细高低无关，一种颜色一张就够
  const raySprites = new Map();
  const RC_HEX = { n: "#8b8b99", r: "#6fb3ff", sr: "#c79cf0", ssr: "#ffb84d", ur: "#ff6fa3", lr: "#7ff0d8", sp: "#ffd36b", ssp: "#ffe9a8", sec: "#f5c542" };
  const RAY_HUE = [[255, 190, 225, 0.45], [255, 238, 175, 0.45], [180, 250, 225, 0.45], [175, 212, 255, 0.45], [215, 195, 255, 0.45]];
  const rayColors = (kind, rc, i) => {
    const W = (a) => [255, 255, 255, a];
    if (kind === "low") return [W(0.12), W(0.4)];
    if (kind === "prism") return [RAY_HUE[i % 5], W(0.75)];
    // color-mix(in srgb, --rc 40%, rgba(255,255,255,0.3))：预乘透明度混合
    const name = String(rc).replace(/^r-/, "");
    let hex = "";
    try { hex = getComputedStyle(document.documentElement).getPropertyValue("--r-" + name).trim(); } catch (e) {}
    if (!/^#[0-9a-f]{6}$/i.test(hex)) hex = RC_HEX[name] || RC_HEX.sr;
    const v = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
    const a = 0.4 + 0.6 * 0.3;
    return [[...v.map((x) => (0.4 * x + 0.6 * 0.3 * 255) / a), a], W(0.75)];
  };
  const raySprite = (c, m) => {
    const key = c.join() + "|" + m.join();
    if (raySprites.has(key)) return raySprites.get(key);
    let url = null;
    try {
      const W = 64, H = 320, cv = document.createElement("canvas");
      cv.width = W, cv.height = H;
      const g = cv.getContext && cv.getContext("2d");
      if (g) {
        const img = g.createImageData(W, H), d = img.data;
        const P = (q) => [q[0] * q[3], q[1] * q[3], q[2] * q[3], q[3]];
        const pc = P(c), pm = P(m);
        const fadeAt = (b) => (b < 0.3 ? 1 - (b / 0.3) * 0.5 : b < 0.62 ? 0.5 - ((b - 0.3) / 0.32) * 0.32 : b < 0.92 ? 0.18 - ((b - 0.62) / 0.3) * 0.18 : 0);
        for (let y = 0; y < H; y++) {
          const v = (y + 0.5) / H, f = fadeAt(1 - v), D = 1.8 - v;
          for (let x = 0; x < W; x++) {
            const s = Math.abs((((x + 0.5) / W - 0.5) * 3.6) / D);
            let q;
            if (s >= 1 || !f) continue;
            if (s <= 0.5) { const k = s / 0.5; q = pm.map((p, j) => p + (pc[j] - p) * k); }
            else { const k = (s - 0.5) / 0.5; q = pc.map((p) => p * (1 - k)); }
            const A = q[3] * f;
            if (A <= 0) continue;
            const o = (y * W + x) * 4;
            d[o] = q[0] / q[3]; d[o + 1] = q[1] / q[3]; d[o + 2] = q[2] / q[3]; d[o + 3] = Math.round(A * 255);
          }
        }
        g.putImageData(img, 0, 0);
        url = cv.toDataURL("image/png");
        // 转成短短的 blob: 网址，几十道光的行内样式里不用各塞一串十几 KB 的 data:
        try {
          const bin = atob(url.slice(url.indexOf(",") + 1)), u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          url = URL.createObjectURL(new Blob([u8], { type: "image/png" }));
        } catch (e) {}
      }
    } catch (e) { url = null; }
    raySprites.set(key, url);
    return url;
  };
  const sprOK = (() => { try { return CSS.supports("width", "calc(1px * tan(1deg))"); } catch (e) { return false; } })();
  function packBurst(tier, rc, { lite = false, delay = 0 } = {}) {
    const kind = tier >= 6 ? "prism" : tier >= 3 ? "hot" : "low";
    const b = el("div", `pk-burst ${rc} ${kind}` + (lite ? " lite" : ""));
    if (delay) b.style.setProperty("--dl", delay + "ms");
    if (!lite) b.append(el("i", "pkb-haze"));
    // 光束根部并排铺在包口那条线上，从中间排到两边：越靠两边越往外斜（最外面约 40°）、稍短一点。
    //   每道根部约宽 0.13–0.17 包宽、往外适度变宽到两倍多（CSS 锥形渐层，别太粗）；根部中心离包中线最多约 0.39 包宽（50%±16% 的盒宽，盒宽 2.4 包宽），
    //   所以根部两侧不会超出包口两端，斜过来沉下去的那一角也落在包身后面
    //   十包时每包那份精简光少几道（十份加起来太多道），整摞后面那一份照旧
    const beams = lite ? { prism: 3, hot: 3, low: 2 }[kind] : { prism: 11, hot: 8, low: 3 }[kind];
    for (let i = 0; i < beams; i++) {
      const f = beams > 1 ? i / (beams - 1) - 0.5 : 0; // -0.5 … 0.5
      const x = 50 + f * (kind === "low" ? 22 : 30) + (Math.random() - 0.5) * 2;
      const r = f * 2 * (kind === "low" ? 24 : 40) + (Math.random() - 0.5) * 4;
      const w = 0.85 + Math.random() * 0.35;
      const ray = el("i", "pkb-ray" + (kind === "prism" ? " h" + (i % 5) : ""));
      ray.style.cssText = `left:${x.toFixed(1)}%;--r:${r.toFixed(1)}deg;--w:${w.toFixed(2)};--h:${(1 - Math.abs(f) * 0.3 + Math.random() * 0.1).toFixed(2)};--d:${(Math.random() * 1.4).toFixed(2)}s;--t:${(1.8 + Math.random() * 1.2).toFixed(2)}s`;
      const spr = sprOK && raySprite(...rayColors(kind, rc, i));
      if (spr) ray.style.setProperty("--img", `url("${spr}")`), b.classList.add("spr");
      b.append(ray);
    }
    b.append(el("i", "pkb-core"));
    if (lite) return b;
    const stars = { prism: 8, hot: 2 + Math.min(3, tier - 3), low: 0 }[kind];
    for (let i = 0; i < stars; i++) {
      const s = el("i", "pkb-star");
      s.append(el("b"));
      s.style.cssText = `left:${(24 + Math.random() * 52).toFixed(1)}%;top:${(14 + Math.random() * 30).toFixed(1)}%;--s:${(0.5 + Math.random() * 0.7).toFixed(2)};--d:${(0.2 + Math.random() * 1.1).toFixed(2)}s;--t:${(1.1 + Math.random() * 0.9).toFixed(2)}s`;
      b.append(s);
    }
    const dots = { prism: 12, hot: 8, low: 4 }[kind];
    for (let i = 0; i < dots; i++) {
      const d = el("i", "pkb-dot");
      d.style.cssText = `left:${(36 + Math.random() * 28).toFixed(1)}%;--x:${(-30 + Math.random() * 60).toFixed(0)};--l:${(14 + Math.random() * 26).toFixed(0)};--s:${(0.5 + Math.random()).toFixed(2)};--d:${(0.1 + Math.random() * 1.4).toFixed(2)}s;--t:${(1.6 + Math.random() * 1.2).toFixed(2)}s`;
      b.append(d);
    }
    return b;
  }
  // ── 爽一爽（作者要的）：从自己的收藏里随便抽十张翻开过过瘾，不会多出卡、不改收藏 ──
  //   不够十张就重复抽；装评级盒的照样带着盒子；还没拆的卡不抽（不剧透）。
  //   卡面一律用静态小图（CF.share.thumb，和节能模式同一套），活的卡面在画面上 Safari 会卡死。
  //   翻牌只用 scaleX 收起再展开，不用 3D 正反两面（Safari 会抢排序闪）。总览里点卡进卡页，回来还是这一轮
  const pullPool = (ser) => CF.forge.all().filter((c) => !isSealed(c) && (!ser || CF.forge.seriesOf(c) === ser));
  function dealTen(ser) {
    const pool = pullPool(ser);
    if (!pool.length) return null;
    const bag = [], out = [];
    while (out.length < 10) {
      if (!bag.length) bag.push(...pool);
      out.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0].id);
    }
    return out;
  }
  function tenPull() {
    const hand = dealTen();
    if (!hand) return toast("收藏里还没有拆开的卡");
    show(() => pullPage({ hand, ser: "", phase: "pack", at: 0, fresh: true }));
  }
  // 小图：有存好的就用（节能模式开着时顺便存起来）；没有就现画一张放在记忆体，一次画一张
  const pullUrls = new Map();
  let pulling = Promise.resolve();
  const pullThumb = (c) => {
    if (thumbs()[c.id]) return CF.art.url(THUMB(c.id));
    if (eco()) return ensureThumb(c).then(() => (thumbs()[c.id] ? CF.art.url(THUMB(c.id)) : null));
    if (pullUrls.has(c.id)) return pullUrls.get(c.id);
    const p = (pulling = pulling.then(async () => {
      const r = await CF.share?.thumb?.(c).catch(() => null);
      return r ? URL.createObjectURL(r.blob) : null;
    }));
    pullUrls.set(c.id, p);
    if (pullUrls.size > 40) {
      const [k, old] = pullUrls.entries().next().value;
      pullUrls.delete(k);
      old.then((u) => u && URL.revokeObjectURL(u));
    }
    return p;
  };
  // 三段：卡包（撕开，撕口的光按这十张里最好的那张）→ 一摞（点一下或左右滑走，下一张翻到正面，稀有的照旧放光）→ 十张总览（再来十连）
  //   连点时飞走那一下不排队（不然声音和动画会叠成一团）；跳过就直接去总览，不放剩下的音效
  function pullPage(st) {
    const w = el("div", "pull-pg");
    w.append(header("爽一爽"));
    const main = el("div", "pull-main");
    w.append(main);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 光效和音效用的稀有度：纯净卡不显示稀有度，光和声音都按 SEC 算（作者：纯净卡默认 SEC）；自己写的稀有度照 SR
    const fxR = (c) => CF.forge.fxRare(c); // 实卡罕贵度 → 纯净卡 SEC → 本体稀有度
    const hitOf = (c) => CF.view.tierOf(fxR(c));
    const cardAt = (i) => CF.forge.get(st.hand[i]);
    // 小图先解码好（img.decode）：一摞划走那一刻大卡换成小图，换的时候不用再解码，不会顿一下
    const dec = new Map();
    const faceOf = (c) => {
      const t = ecoTile(c);
      const ready = dec.get(c.id);
      dec.delete(c.id);
      const im = ready || Object.assign(el("img"), { alt: "", decoding: "async" });
      im.className = "eco-img" + (c.slab ? " slab" : "");
      if (ready?.complete && ready.naturalWidth) t.classList.add("has-img");
      else im.onload = () => t.classList.add("has-img");
      t.append(im);
      if (!ready) pullThumb(c).then((u) => u && (im.src = u), () => {});
      return t;
    };
    const warm = (i) => {
      const c = cardAt(i);
      if (!c || dec.has(c.id)) return;
      pullThumb(c).then((u) => {
        if (!u || dec.has(c.id)) return;
        const im = Object.assign(new Image(), { alt: "", decoding: "async", src: u });
        dec.set(c.id, im);
        im.decode?.().catch(() => {});
      }, () => {});
    };
    // 大卡要用的原图（立绘、背景、空间图层）先读出来解码好：翻面时背景还没读到，转过来就只剩立绘
    const warmBig = (i) => {
      const c = cardAt(i);
      if (!c || !CF.art?.url) return;
      [c.id, c.id + "#bg", ...(c.spatial?.layers || []).map((l) => c.id + "#sp:" + l.id)].forEach((k) =>
        CF.art.url(k).then((u) => { if (u) { const im = new Image(); im.src = u; im.decode?.().catch(() => {}); } }, () => {}));
    };
    const again = () => {
      if (st.ser && !pullPool(st.ser).length) st.ser = ""; // 这个系列的卡都删了：回到全部收藏
      const hand = dealTen(st.ser);
      if (!hand) return toast("收藏里还没有拆开的卡");
      Object.assign(st, { hand, phase: "pack", at: 0, fresh: true });
      paint();
    };
    // 只抽某个系列：卡包上面一颗小按钮，点开列出有拆开的卡的系列（默认全部收藏）
    const serSheet = () =>
      openSheet((body, sh) => {
        body.append(el("h2", "sheet-h", "从哪里抽"));
        const list = el("div", "menu-list");
        const by = new Map();
        for (const c of pullPool("")) {
          const k = CF.forge.seriesOf(c);
          if (k) by.set(k, (by.get(k) || 0) + 1);
        }
        const row = (k, name, n) => {
          const b = btn(name, null, "mrow" + (k === st.ser ? " on" : ""), () => {
            sh.close();
            if (k === st.ser) return;
            st.ser = k;
            again();
          });
          b.append(el("span", "mval", n + " 张"));
          if (k === st.ser) b.append(icon("check", "chev"));
          list.append(b);
        };
        row("", "全部收藏", pullPool("").length);
        [...by].sort((a, b) => a[0].localeCompare(b[0], "zh")).forEach(([k, n]) => row(k, k, n));
        body.append(list);
      });

    // ── 卡包 ──
    const packPhase = () => {
      // 十包叠成一摞（照 PTCG 手游十连）：最前面那包整个露出来，后面的一包比一包高一点、只露出包顶；
      //   横着一划（或点一下）十包的封口条一起撕掉、翻着飞走，卡再从各包的撕口抽出来。
      //   每包撕口的光按它自己那张卡的稀有度；有 SSR 起的那几包先抖一下蓄力。十包同时在画面上，卡包上一直在动的光都停掉省电
      const cards = st.hand.map((id) => CF.forge.get(id));
      const tierOfCard = (c) => (c ? Math.max(2, hitOf(c)) : 2);
      const best = Math.max(2, ...cards.map(tierOfCard));
      const stage = el("div", "pack-stage pack-multi");
      const grid = el("div", "pk-pile");
      const packs = cards.map((c, i) => {
        const tier = tierOfCard(c);
        const anchor = el("div", "pack-anchor " + CF.view.rclass(c ? fxR(c) : "SR"));
        anchor.style.setProperty("--tier", tier);
        anchor.style.setProperty("--i", i); // 0 = 最前面；越往后越高
        anchor.style.zIndex = 10 - i;
        if (!i) anchor.classList.add("front"); // 只有最前面那包的反光会动
        const float = el("div", "pack-float"), tilt = el("div", "pack-tilt"), foil = el("div", "pack-foil");
        const { lid, inner: wall, body } = packParts();
        const sparks = el("div", "pk-sparks");
        // 包里那张卡（卡背朝外）：藏在包身后面，顶端对齐撕口，撕开后往上抽出来
        const inside = el("div", "pk-card" + (c?.slab ? " is-slab" : "")); // 评级盒卡出包时就是评级盒（背面朝前），和翻过来的一致
        if (c) inside.append(c.slab ? CF.view.slab(c, { mini: true, back: true }) : CF.view.reverse({ mini: true, card: c }));
        foil.append(wall, inside, el("i", "pk-beam"), body, lid, sparks);
        tilt.append(foil);
        float.append(tilt);
        anchor.append(float);
        grid.append(anchor);
        return { anchor, sparks, tier, inside, body, wall };
      });
      const pick = btn(st.ser || "全部收藏", "down", "sm ghost pull-ser", serSheet);
      pick.append(pick.firstChild); // 字在前、箭头在后
      pick.setAttribute("aria-label", "从哪里抽：" + (st.ser || "全部收藏"));
      grid.setAttribute("role", "button");
      grid.setAttribute("aria-label", "十包一起撕开");
      grid.tabIndex = 0;
      stage.append(pick, grid);
      pkGate(stage); // 卡包图解码好了十包才一包接一包落下来
      warm(0), warm(1), warmBig(0), warmBig(1);
      // 撕包、十张翻面、总览落下的声音趁看卡包的时候先合成好，撕开那一下只放现成的音频
      CF.sfx?.warm?.([["tear", best, packs.length], ...cards.filter(Boolean).map((c) => ["reveal", fxR(c)]), ["flip"], ...cards.map((c, i) => ["land", i, c ? fxR(c) : null])]);
      // 十张的小图趁看卡包的时候先画好、解码好（画小图很吃主线程），到一摞时划起来不卡
      setTimeout(() => w.isConnected && st.phase === "pack" && st.hand.forEach((_, i) => warm(i)), 900);
      let ripped = false, drag = null, tearRaf = 0, tearP = 0;
      // 手指撕封口时 --tear 一帧只写一次（pointermove 在高刷屏上一帧会来好几次，每次都会让十包重算样式）
      const setTear = (p) => {
        tearP = p;
        if (tearRaf) return;
        tearRaf = requestAnimationFrame(() => ((tearRaf = 0), !ripped && stage.style.setProperty("--tear", tearP.toFixed(3))));
      };
      const rip = () => {
        if (ripped || stage.classList.contains("pk-wait")) return;
        ripped = true;
        cancelAnimationFrame(tearRaf);
        stage.classList.remove("dragging");
        stage.style.setProperty("--tear", "1");
        stage.classList.add("ripping");
        if (!calm) {
          const top = cards.reduce((a, c) => (c && tierOfCard(c) > (a ? tierOfCard(a) : -1) ? c : a), null);
          grid.prepend(packBurst(best, CF.view.rclass(top ? fxR(top) : "SR")));
          // 每包自己也冒光（按自己那张卡），放在自己包身后面、后面那几包的前面，所以前排的光看得见；跟着封条一包接一包亮起来
          packs.forEach((p, i) => p.anchor.prepend(packBurst(p.tier, CF.view.rclass(cards[i] ? fxR(cards[i]) : "SR"), { lite: true, delay: i * 45 })));
        }
        CF.sfx?.tear(best, packs.length);
        const go = () => {
          if (!w.isConnected) return;
          st.phase = "stack";
          st.fresh = true;
          CF.sfx?.pull(best);
          if (calm) return paint();
          packs.forEach((p) => p.anchor.classList.remove("charging")); // 蓄力的抖动停掉，不然卡飞的时候还跟着包抖
          stage.classList.add("pulling");
          // ① 十张卡从各自的撕口往上抽出来（一包接一包）
          const lag = (p) => parseFloat(p.anchor.style.getPropertyValue("--i")) * 40;
          const outs = packs.map((p) => p.inside.animate([{ transform: "translate3d(0, 0, 0)" }, { transform: "translate3d(0, -104%, 0)" }], { duration: 480, delay: lag(p), easing: "cubic-bezier(0.3, 0, 0.2, 1)", fill: "forwards" }).finished);
          // ② 抽出来以后包往下掉、淡掉，十张卡一起飞到正中间叠成一摞
          Promise.all(outs).then(() => {
            if (!w.isConnected) return;
            stage.classList.add("done");
            // 先量好下一步那一摞会在哪、多大（同样的 .pstk 版面，隐形放在同一个位置量一下就拿掉），
            //   十张卡直接飞到那一摞的位置、大小和前三张的错位上，落定那一刻换成真的一摞，不会「啪」地跳一下
            const ghost = el("div", "pstk");
            ghost.append(el("div", "pstk-deck"));
            ghost.style.cssText = "position:absolute;left:0;right:0;top:0;visibility:hidden;pointer-events:none";
            stage.append(ghost);
            const D = ghost.firstChild.getBoundingClientRect();
            ghost.remove();
            const g = grid.getBoundingClientRect();
            const ok = D.width > 0 && D.height > 0;
            const cx = ok ? D.left + D.width / 2 : g.left + g.width / 2, cy0 = ok ? D.top + D.height / 2 : g.top + g.height / 2;
            const fall = [{ transform: "none", opacity: 1 }, { transform: "translate3d(0, 30%, 0)", opacity: 0 }];
            packs.forEach((p) => {
              p.body.animate(fall, { duration: 360, easing: "ease-in", fill: "forwards" });
              p.wall.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" }); // 包口内壁跟着包身一起收掉
            });
            const flies = packs.map((p, i) => {
              const r = p.inside.getBoundingClientRect();
              const sc = 1 - i * 0.008; // 叠摞时这包缩的比例：屏幕上的位移要换回包里的坐标
              const k = Math.min(i, 2); // 前三张落在一摞的第 0、1、2 层（和一摞里底下露的两张一样错开），后面的落在第 2 层后面淡掉
              const kh = ok ? D.height * (1 - k * 0.05) : r.height * 1.6;
              const dx = (cx - (r.left + r.width / 2)) / sc, dy = (cy0 + (ok ? k * 11 : 0) - (r.top + r.height / 2)) / sc;
              const up = -1.04 * (p.inside.offsetHeight || r.height);
              const z = (kh / r.height).toFixed(4), tw = ((i % 3) - 1) * 4;
              return p.inside.animate([
                { transform: `translate3d(0, ${up}px, 0)` },
                { transform: `translate3d(${(dx * 0.55).toFixed(1)}px, ${(up + dy * 0.55).toFixed(1)}px, 0) scale(${((1 + +z) / 2).toFixed(4)}) rotate(${tw}deg)`, offset: 0.55 },
                { transform: `translate3d(${dx.toFixed(1)}px, ${(up + dy).toFixed(1)}px, 0) scale(${z})`, opacity: i < 3 ? 1 - k * 0.3 : 0 },
              ], { duration: 460, delay: (9 - i) * 18, easing: "cubic-bezier(0.45, 0, 0.2, 1)", fill: "forwards" }).finished;
            });
            st.handoff = ok;
            Promise.all(flies).then(paint, paint);
          }, paint);
        };
        if (calm) return setTimeout(go, 300);
        packs.forEach(({ sparks, tier, anchor }, k) => {
          const lag = parseFloat(anchor.style.getPropertyValue("--i")) * 0.045;
          // 火花：最前面两包照单包的量，后面的包只露封口条，少放一点（十包加起来从最多 130 颗降到 60 颗左右）
          for (let i = 0, n = k < 2 ? 5 + tier : 3 + (tier >> 1); i < n; i++) {
            const s = el("i", "pk-spark" + (i % 3 === 0 ? " gold" : i % 3 === 1 ? " hue" : ""));
            s.style.cssText = `left:${(6 + Math.random() * 88).toFixed(1)}%;--a:${(-72 + Math.random() * 144).toFixed(1)}deg;--l:${(16 + Math.random() * 30 + tier * 2).toFixed(1)}cqw;--d:${(lag + Math.random() * 0.1).toFixed(3)}s;--t:${(0.5 + Math.random() * 0.35).toFixed(2)}s`;
            sparks.append(s);
          }
        });
        // 有 SSR 起的那几包：先抖一下、光越来越强（蓄力）
        const charge = best >= 3 ? 320 + Math.min(5, best - 3) * 60 : 0;
        if (charge) setTimeout(() => {
          packs.forEach((p) => p.tier >= 3 && p.anchor.classList.add("charging"));
          CF.sfx?.charge(best, (charge + 40) / 1000);
        }, 560);
        setTimeout(go, 700 + charge);
      };
      grid.addEventListener("pointerdown", (e) => {
        if (ripped || stage.classList.contains("pk-wait")) return;
        drag = { x: e.clientX, w: grid.offsetWidth || 320, moved: false };
        CF.sfx?.crinkle();
        CF.sfx?.scrubReset?.();
        stage.classList.add("dragging");
        grid.setPointerCapture?.(e.pointerId);
      });
      grid.addEventListener("pointermove", (e) => {
        if (!drag || ripped) return;
        const dx = Math.abs(e.clientX - drag.x);
        if (dx > 8) drag.moved = true;
        const p = Math.min(1, dx / (drag.w * 0.5));
        setTear(p);
        if (drag.moved) CF.sfx?.scrub?.(p / 0.82); // 手指划封口一路有撕裂声，越撕越高
        if (p >= 0.82) rip();
      });
      const up = (tap) => {
        if (!drag || ripped) return;
        const wasTap = tap && !drag.moved;
        drag = null;
        stage.classList.remove("dragging");
        if (wasTap) rip();
        else setTear(0);
      };
      grid.addEventListener("pointerup", () => up(true));
      grid.addEventListener("pointercancel", () => up(false));
      grid.addEventListener("click", () => { if (!drag && !ripped) rip(); }); // 读屏 / 键盘点一下也能撕
      grid.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") e.preventDefault(), rip(); });
      return stage;
    };

    // ── 一摞 ──
    //   最上面那张是完整的大卡（和卡页同一套，翻面、光效、陀螺仪都有），底下露两张卡背；
    //   划走（或点一下）的那一刻大卡马上换成静态小图再飞走，飞走后回收，同一时间只有一张大卡在画面上
    //   右下「按住快进」：按着就一张接一张自动翻
    const stackPhase = () => {
      const box = el("div", "pstk");
      const deck = el("div", "pstk-deck");
      box.append(deck);
      let top = null, busy = false, live = null, pend = 0, pendC = null;
      // 稀有的放光（光晕、冲击环、光芒、粒子，SP 起白闪），和卡页出卡同一套
      const unveil = (wrap, c) => {
        const t = hitOf(c);
        CF.sfx?.reveal(fxR(c));
        if (calm || t < 3) return;
        wrap.classList.add("hit", t >= 6 ? "big" : "warm");
        const fx = el("div", `uv ${CF.view.rclass(fxR(c))}`);
        fx.style.setProperty("--tier", t);
        fx.append(el("i", "uv-glow"));
        fx.append(el("i", "uv-rays"));
        for (let i = 0, rings = t >= 5 ? 3 : 2; i < rings; i++) {
          const r = el("i", "uv-ring" + (t >= 7 ? " prism" : ""));
          r.style.animationDelay = (0.06 + i * 0.13).toFixed(2) + "s";
          fx.append(r);
        }
        const fw = wrap.offsetWidth || 260;
        for (let i = 0, n = [0, 0, 0, 14, 18, 22, 26, 30, 34][Math.min(8, t)]; i < n; i++) {
          const p = el("i", "uv-p" + (i % 4 === 0 ? " gold" : ""));
          p.style.cssText = `--a:${(Math.random() * 360).toFixed(1)}deg;--l:${(fw * (0.42 + Math.random() * 0.45)).toFixed(0)}px;--s:${(0.6 + Math.random() * 0.9).toFixed(2)};--d:${(0.05 + Math.random() * 0.25).toFixed(2)}s`;
          fx.append(p);
        }
        wrap.prepend(fx);
        if (t >= 6) {
          const flash = el("div", "uv-flash" + (t >= 7 ? " prism" : ""));
          w.append(flash);
          setTimeout(() => flash.remove(), 900);
        }
        setTimeout(() => fx.remove(), 3400);
      };
      const step = (k) => (k ? `translate3d(0, ${k * 11}px, 0) scale(${1 - k * 0.05})` : "none");
      const lay = () => {
        const left = st.hand.length - st.at;
        deck.replaceChildren();
        CF.view.sweep(); // 前一张的大卡（3D、立绘形变画布）这时已经不在画面上，收掉
        // 底下露出的背面：最多两张，一张比一张往下偏一点。评级盒卡露评级盒背面；
        // 前面那张或这张是评级盒时宽度收成评级盒的宽（slim），不会比前面那张大
        const topSlab = !!cardAt(st.at)?.slab;
        for (let k = Math.min(2, left - 1); k >= 1; k--) {
          const c = cardAt(st.at + k);
          const u = el("div", "pstk-card under" + (c?.slab || topSlab ? " slim" : ""));
          u.style.setProperty("--k", k);
          if (c) u.append(c.slab ? CF.view.slab(c, { mini: true, back: true }) : CF.view.reverse({ mini: true, card: c }));
          deck.append(u);
        }
        const c = cardAt(st.at);
        top = el("div", "pstk-card top" + (c ? " " + CF.view.rclass(fxR(c)) + (c.slab ? " is-slab" : "") : ""));
        // 大卡要隔两帧才做出来：先放一张卡背小图垫着（和底下露的同一种），这两帧最上面不会空一下
        if (c) {
          const ph = el("div", "pstk-ph");
          ph.append(c.slab ? CF.view.slab(c, { mini: true, back: true }) : CF.view.reverse({ mini: true, card: c }));
          top.append(ph);
        }
        deck.append(top);
        // 上一张飞走的同时，底下那几张已经往上递了一格（next 里），这里只让最底下新露出来的那张从后面淡进来
        if (st.at > 0 && !st.fresh && !calm) {
          [...deck.children].forEach((u) => {
            const k = u === top ? 0 : +u.style.getPropertyValue("--k");
            if (k === 2) u.animate([{ transform: step(k + 1), opacity: 0 }, { transform: step(k), opacity: 1 - k * 0.3 }], { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" });
          });
        }
        warm(st.at + 1), warm(st.at + 2), warmBig(st.at + 1);
        live = null;
        cancelAnimationFrame(pend);
        pend = 0;
        if (!c) return; // 抽到以后被删掉的卡：空一格，照样能滑走
        // 大卡（3D、立绘）很重：底下那几张往上递的动画先跑起来，隔两帧再做大卡，递卡那一下不会被它卡住
        const fresh = st.fresh;
        st.fresh = false;
        const mine = top;
        if (fresh || calm) return build(c, fresh, mine);
        pendC = c;
        pend = requestAnimationFrame(() => (pend = requestAnimationFrame(() => ((pend = 0), build(c, fresh, mine)))));
      };
      const build = (c, fresh, mine) => {
        pendC = null;
        if (top !== mine) return; // 这期间已经换下一张了
        const frontEl = c.slab ? CF.view.slab(c) : CF.view.front(c);
        const rearEl = c.slab ? CF.view.slab(c, { back: true }) : CF.view.reverse({ card: c });
        const spMode = store.get("cf.spMode") === "gyro" ? "gyro" : "drag";
        const held = CF.view.holder(frontEl, rearEl, { depth: c.slab ? 6.3 / 80.3 : 0.6 / 63.5, radius: c.slab ? 3.5 / 80.3 : 0.051, start: calm ? 0 : 180, spatial: !!c.spatial?.on, spatialMode: spMode });
        const holdBox = el("div", "pstk-live");
        holdBox.append(held.el);
        top.querySelector(".pstk-ph")?.remove();
        top.append(holdBox);
        live = { c, held, holdBox };
        if (calm) return unveil(top, c);
        const wrap = top;
        // 等卡面的图都解码好再翻（最多等 0.7 秒），不然翻过来背景是空的
        const ready = new Promise((r) => setTimeout(r, 30)).then(() => Promise.race([
          Promise.all([...frontEl.querySelectorAll("img")].map((im) => im.decode?.().catch(() => {}))),
          new Promise((r) => setTimeout(r, 700)),
        ]));
        const t0 = performance.now(), wait = fresh ? 380 : 30;
        ready.then(() => setTimeout(() => {
          if (!wrap.isConnected) return;
          // 评级盒是透明的：翻的时候把后面那几张藏起来，翻完再淡回来，不叠在一起透出来
          if (c.slab) deck.classList.add("turning");
          CF.sfx?.flip();
          held.spin(-180);
          setTimeout(() => wrap.isConnected && unveil(wrap, c), 140);
          setTimeout(() => deck.classList.remove("turning"), 760);
        }, Math.max(0, wait - (performance.now() - t0))));
      };
      // up：往上甩，这张往上飞走、直接看总览
      const next = (dir, v = 0.5, up = false, flung = false) => {
        if (busy) return;
        busy = true;
        const gone = top;
        // 划走那一刻：大卡换成静态小图
        if (live) {
          const face = el("div", "pstk-face");
          face.append(faceOf(live.c));
          live.holdBox.replaceWith(face);
          live = null;
        } else if (pend) {
          // 大卡还没做出来就划走了：直接放小图飞走
          cancelAnimationFrame(pend);
          pend = 0;
          const face = el("div", "pstk-face");
          face.append(faceOf(pendC));
          gone.append(face);
          pendC = null;
        }
        gone.querySelector(".uv")?.remove();
        const end = () => {
          busy = false;
          st.at++;
          if (up || st.at >= st.hand.length) return (st.phase = "done"), (st.fresh = true), paint();
          lay();
        };
        CF.sfx?.swipe?.(dir, v);
        if (calm) return end();
        cancelAnimationFrame(dragRaf);
        dragRaf = 0;
        gone.style.transition = "none";
        const from = gone.style.transform || "none";
        const dur = Math.round(270 - v * 100);
        // 手指甩出去的：接着手指的速度飞走（先快后慢）；点一下的：从静止起步（先慢后快）
        const ease = flung ? "cubic-bezier(0.25, 0.55, 0.5, 1)" : "cubic-bezier(0.4, 0, 1, 1)";
        gone.animate([{ transform: from, opacity: 1 }, { transform: up ? "translate3d(0, -140%, 0)" : `translate3d(${dir * 130}%, -6%, 0) rotate(${dir * 16}deg)`, opacity: 0 }], { duration: dur, easing: ease, fill: "forwards" }).finished.then(end, end);
        // 同时底下那几张往上递一格（不等上一张飞完），像真的一摞被抽走一张
        if (!up) [...deck.children].forEach((u) => {
          if (u === gone) return;
          const k = +u.style.getPropertyValue("--k");
          if (k) u.animate([{ transform: step(k), opacity: 1 - k * 0.3 }, { transform: step(k - 1), opacity: 1 - (k - 1) * 0.3 }], { duration: Math.max(200, dur), easing: "cubic-bezier(0.2, 0.8, 0.3, 1)", fill: "forwards" });
        });
      };
      // 手势（页面上不写字）：点一下或左右划走看下一张；按住卡不动就一张接一张自动过，松手停；往上甩直接看总览。
      //   拖着走，放开时拖得够远（或甩得够快）就飞走，不够就弹回。在捕获阶段先接住，不让大卡自己的拖转、点一下翻面收到
      let drag = null, hold = 0, auto = 0, dragRaf = 0;
      const own = (e) => e.stopPropagation();
      const stopAuto = () => (clearTimeout(hold), clearInterval(auto), (hold = auto = 0));
      deck.addEventListener("pointerdown", (e) => {
        own(e);
        if (busy || !top) return;
        drag = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0, moved: false, long: false };
        deck.setPointerCapture?.(e.pointerId);
        hold = setTimeout(() => {
          if (!drag || drag.moved) return;
          drag.long = true;
          next(-1, 0.6);
          auto = setInterval(() => (box.isConnected && st.phase === "stack" ? next(-1, 0.6) : stopAuto()), 420);
        }, 380);
      }, true);
      deck.addEventListener("pointermove", (e) => {
        own(e);
        if (!drag || drag.long || busy) return;
        drag.dx = e.clientX - drag.x;
        drag.dy = e.clientY - drag.y;
        if (Math.abs(drag.dx) > 8 || Math.abs(drag.dy) > 8) drag.moved = true, clearTimeout(hold);
        if (!drag.moved) return;
        // 一帧只写一次位置（高刷屏上 pointermove 一帧会来好几次）
        if (dragRaf) return;
        dragRaf = requestAnimationFrame(() => {
          dragRaf = 0;
          if (!drag || drag.long || busy) return;
          const upward = drag.dy < 0 && -drag.dy > Math.abs(drag.dx);
          top.style.transition = "none";
          top.style.transform = upward ? `translate3d(0, ${drag.dy.toFixed(1)}px, 0)` : `translate3d(${drag.dx.toFixed(1)}px, 0, 0) rotate(${(drag.dx * 0.05).toFixed(2)}deg)`;
        });
      }, true);
      const release = (cancel) => {
        if (!drag) return;
        const { dx, dy, moved, t, long } = drag;
        drag = null;
        stopAuto();
        if (long) return;
        const dt = Math.max(1, performance.now() - t);
        const sp = Math.abs(dx) / dt, upSp = -dy / dt;
        if (!cancel && moved && -dy > Math.abs(dx) && (-dy > 90 || (upSp > 0.5 && -dy > 30))) return next(1, Math.min(1, upSp / 2), true, true);
        if (!cancel && (!moved || Math.abs(dx) > 70 || (sp > 0.5 && Math.abs(dx) > 24))) return next(dx < 0 ? -1 : 1, moved ? Math.min(1, sp / 2) : 0.4, false, moved);
        cancelAnimationFrame(dragRaf);
        dragRaf = 0;
        top.style.transition = "transform 0.3s cubic-bezier(0.2, 1.3, 0.4, 1)";
        top.style.transform = "";
      };
      deck.addEventListener("pointerup", (e) => (own(e), release(false)), true);
      deck.addEventListener("pointercancel", (e) => (own(e), release(true)), true);
      deck.addEventListener("lostpointercapture", (e) => (own(e), drag?.long && release(true)), true);
      deck.addEventListener("contextmenu", (e) => e.preventDefault());
      deck.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") e.preventDefault(), next(1); });
      deck.tabIndex = 0;
      deck.setAttribute("role", "button");
      deck.setAttribute("aria-label", "下一张，往上划看全部");
      if (st.fresh && !calm && !st.handoff) deck.classList.add("from-pack"); // 卡是飞到这一摞的位置上来的，就不再从小放大出现
      st.handoff = false;
      lay();
      return box;
    };

    // ── 总览 ──
    //   十张排成 3、4、3 三排，格子一律评级盒的比例（裸卡在格子里贴底），尽量大、间距紧
    const donePhase = () => {
      const box = el("div", "pull-done");
      const grid = el("div", "pull");
      let n = 0;
      for (const size of [3, 4, 3]) {
        const line = el("div", "pull-row");
        for (let j = 0; j < size && n < st.hand.length; j++, n++) {
          const i = n, c = CF.forge.get(st.hand[i]);
          const t = c ? hitOf(c) : 0;
          const slot = el("div", "pull-slot" + (c ? " " + CF.view.rclass(fxR(c)) : "") + (st.fresh ? " rise" : "") + (t >= 3 ? (t >= 6 ? " hit big" : " hit warm") : ""));
          slot.style.setProperty("--d", i);
          if (c) {
            slot.append(faceOf(c));
            slot.addEventListener("click", () => show(() => cardPage(c.id, { sealed: false }), { from: slot }));
          }
          line.append(slot);
        }
        grid.append(line);
      }
      // 十张一张张落下时各「嗒」一声，音一张比一张高；和 .pull-slot.rise 的错开时间对齐（120ms 起、每张 70ms，落定约在动画 200ms 处）
      if (st.fresh && !calm) st.hand.forEach((id, i) => {
        const c = CF.forge.get(id);
        setTimeout(() => box.isConnected && CF.sfx?.land?.(i, c ? fxR(c) : null), 320 + i * 70);
      });
      st.fresh = false;
      const acts = el("div", "pull-acts");
      acts.append(btn("返回", null, "", back), btn("再来十连", null, "primary", again));
      box.append(grid, acts);
      return box;
    };

    const paint = () => {
      if (!w.isConnected && main.childElementCount) return;
      main.replaceChildren(st.phase === "pack" ? packPhase() : st.phase === "stack" ? stackPhase() : donePhase());
    };
    paint();
    return w;
  }
  // 底栏只放图示：只有两个去处，九宫格和齿轮一看就懂；读屏照样念「收藏」「设置」
  const dockBtns = [btn(null, "grid", "tab", () => tab(home)), btn(null, "plus", "draw", addCardSheet), btn(null, "settings", "tab", () => tab(settings))];
  ["收藏", "添加新卡", "设置"].forEach((t, i) => dockBtns[i].setAttribute("aria-label", t));
  dock.append(el("span", "ind"), ...dockBtns);
  document.body.append(dock, pickBar);
  // 顶栏：往下捲了才变成玻璃
  const stuck = () => cur?.querySelector(".hd")?.classList.toggle("stuck", cur.scrollTop > 6);
  document.addEventListener("scroll", (e) => e.target === cur && stuck(), { capture: true, passive: true });
  requestAnimationFrame(() => paintChrome());
  function header(title, { backBtn = true, right = [] } = {}) {
    const h = el("header", "hd");
    if (backBtn) h.append(btn(null, "back", "icon", back));
    h.append(el("h1", null, title), el("span", "gap"), ...right);
    return h;
  }

  // ── 收藏 ──
  // 小卡是大卡原样画好、整张缩小（排在 MINI_W 宽，再用 transform 缩到格子那么宽）：字、小牌照大卡的样子排好才缩，
  //   不会因为字太小、像素对不齐而跑位（作者：大卡的 SEC 居中了，小卡的还是没居中）
  const MINI_W = 360;
  // 节能模式（cf.eco，默认开；作者：卡多了 Safari 一直崩溃）：小图只放文字，不放立绘、不画特效，点开才是完整的卡；
  //   收藏页也不在闲着时先解立绘（CF.view.warm）
  const eco = () => store.peek("cf.eco") ?? true;
  // 卡面上看得到的稀有度：纯净自绘卡（cleanFace）卡面不写稀有度，介面上也不显示、不算（内部存的 SSR、或从标准卡面换成纯净前留下的稀有度都不算）
  const shownRarity = (c) => (c.cleanFace ? "" : c.rarity || "");
  const ecoTile = (c) => {
    const t = el("div", "eco r-" + shownRarity(c).toLowerCase());
    t.dataset.thumb = c.id; // 小图画好时找得到这一格，当场补上
    t.append(el("span", "eco-top", [shownRarity(c), CF.view.workOf(c)].filter(Boolean).join(" · "))); // 小眼睛关着就藏（body.bare）
    t.append(el("b", "eco-name", CF.view.fullName(c)));
    const sub = CF.view.subline(c);
    if (sub) t.append(el("span", "eco-sub", sub));
    if (c.slab) t.append(el("span", "eco-slab", slabTag(c.slab)));
    return t;
  };
  // 静态小图（作者：打开完整的卡以后截一张当缩图）：iPhone 的 Safari 不能把网页截成图，就用分享图那套 canvas
  //   把卡原样画一张小的（CF.share.thumb），存在 CF.art 的「卡的 id#thumb」；cf.thumbs 记每张的 sig（卡的内容、两颗开关、卡面、
  //   名字字体、立绘和背景的大小）和出框多留的那截 top。卡改过、开关换过，下次打开这张卡时重画；还没打开过的照旧只放文字
  const THUMB = (id) => id + "#thumb";
  const thumbs = () => store.peek("cf.thumbs") || {}; // 只读（要改就 {...thumbs(), …} 拼一份新的再存）
  const hash = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
  let thumbing = Promise.resolve();
  const ensureThumb = (c) => (thumbing = thumbing.then(async () => {
    if (!CF.share?.thumb || !eco()) return;
    const spStamps = await Promise.all((c.spatial?.layers || []).map((l) => CF.art.stamp(CF.view.SP(c.id, l.id))));
    const [a, b, g, th] = await Promise.all([CF.art.stamp(c.id), CF.art.stamp(CF.view.BG(c.id)), CF.art.stamp(CF.view.SIGN(c.id)), CF.art.stamp(THUMB(c.id))]);
    const sig = hash(JSON.stringify(["auto2", c, CF.view.bareOn(), CF.view.skillsOn(), store.get("cf.face"), CF.fonts.cur()[0], a, b, g, spStamps]));
    if (th && thumbs()[c.id]?.sig === sig) return;
    const r = await CF.share.thumb(c).catch(() => null);
    if (!r || !CF.forge.get(c.id)) return;
    await CF.art.put(THUMB(c.id), r.blob);
    store.set("cf.thumbs", { ...thumbs(), [c.id]: { sig, top: +r.top.toFixed(4) } });
    CF.rev = (CF.rev || 0) + 1;
    return true;
  }).catch(() => false));
  // 撕开 / 打开一张卡以后，小图画好了就当场先解码好、补进画面上已经有的那几格（收藏、卡册）。
  //   以前画好只存起来：回到收藏那页先是只有文字的一块，要等页面重搭、再去资料库拿图、再解码才换成小图，中间空一小段（作者反馈）
  const thumbOk = new Set(); // 解码过的小图网址：格子里直接用，不再等 onload
  const fillThumb = (t, u) => {
    let im = t.querySelector(":scope > .eco-img");
    if (!im) t.append((im = Object.assign(el("img", "eco-img"), { alt: "" })));
    const ok = thumbOk.has(u);
    im.decoding = ok ? "sync" : "async";
    if (!ok) im.loading = "lazy";
    im.onload = () => t.classList.add("has-img");
    im.src = u;
    if (im.complete && im.naturalWidth) t.classList.add("has-img");
  };
  const showThumb = (id) =>
    CF.art.url(THUMB(id)).then(async (u) => {
      if (!u) return;
      const pre = Object.assign(new Image(), { src: u });
      await (pre.decode ? pre.decode() : new Promise((ok) => (pre.onload = pre.onerror = ok))).catch(() => {});
      thumbOk.add(u);
      document.querySelectorAll(`.mini .eco[data-thumb="${CSS.escape(id)}"]`).forEach((t) => fillThumb(t, u));
    });
  const thumbNow = (c) => ensureThumb(c).then((ok) => ok && showThumb(c.id));
  // 收藏里有打开过、还没有小图的卡（撕开没等光效放完就回来了）：页面换好以后就先画，不等原本的 3.7 秒
  const thumbWant = new Set(), thumbFail = new Set(); // 画不出来的这次开着就不再试
  const thumbSoon = (c) => {
    if (thumbWant.has(c.id) || thumbFail.has(c.id) || !CF.share?.thumb) return;
    thumbWant.add(c.id);
    setTimeout(() => thumbNow(c).then((ok) => ok || thumbs()[c.id] || thumbFail.add(c.id)).finally(() => thumbWant.delete(c.id)), 600);
  };
  // 换了卡面、字体、两颗开关以后，已经画好的静态小图还是旧样子：回到收藏时闲着一张一张重画（一次一张、中间歇一下），
  //   画好就把画面上那一格换掉。样式没变过就什么都不做
  const thumbStyle = () => JSON.stringify([CF.view.bareOn(), CF.view.skillsOn(), store.get("cf.face"), CF.fonts.cur()[0]]);
  let restyling = false;
  function restyleThumbs() {
    if (restyling || !eco() || !CF.share?.thumb) return;
    const k = thumbStyle();
    if (store.peek("cf.thumbStyle") === k) return;
    restyling = true;
    const ids = Object.keys(thumbs());
    const idle = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 2500 }) : setTimeout(f, 500));
    const next = () => {
      if (!eco() || document.hidden) return void (restyling = false);
      const id = ids.shift();
      if (!id) return void (store.set("cf.thumbStyle", k), (restyling = false));
      const c = CF.forge.get(id);
      if (!c) return idle(next);
      ensureThumb(c).then((ok) => {
        if (ok) showThumb(id);
        setTimeout(() => idle(next), 300);
      });
    };
    idle(next);
  }
  // 未拆封卡包状态：刚导入的卡，或节能模式下尚未生成小图的卡，在收藏/卡册中呈现为银箔未拆封卡包，首次打开触发撕包仪式
  const sealedIds = () => new Set(store.get("cf.sealed") || []);
  const sealCards = (ids) => {
    const s = sealedIds();
    ids.forEach((id) => s.add(id));
    store.set("cf.sealed", [...s]);
  };
  // 撕开过的卡记一笔（cf.opened）：节能模式下小图还没画好（或画失败）的卡也不会再被当成没拆封，
  //   免得在空间场景、编辑页改完回到卡页时又播一次开包
  const unsealCard = (id) => {
    const o = store.peek("cf.opened") || [];
    if (!o.includes(id)) store.set("cf.opened", [...o, id]);
    const s = sealedIds();
    if (!s.delete(id)) return;
    store.set("cf.sealed", [...s]);
    CF.rev = (CF.rev || 0) + 1;
  };
  // 收藏页每张卡都要问一次：封包名单只读快取、转成 Set 也只转一次（名单变了才重转）
  let sealArr = null, sealSet = new Set();
  const sealedNow = () => {
    const a = store.peek("cf.sealed") || [];
    if (a !== sealArr) (sealArr = a), (sealSet = new Set(a));
    return sealSet;
  };
  let openArr = null, openSet = new Set();
  const openedNow = () => {
    const a = store.peek("cf.opened") || [];
    if (a !== openArr) (openArr = a), (openSet = new Set(a));
    return openSet;
  };
  const isSealed = (c) => sealedNow().has(c.id) || (eco() && !thumbs()[c.id] && !openedNow().has(c.id));
  const packTile = (c) => {
    const p = el("div", "pack-tile"); // 整包按格子高放、居中，不裁（object-fit contain）
    p.innerHTML = `<img class="pk-tile-im" src="${PK_TILE}" alt="" decoding="sync" draggable="false">`;
    return p;
  };
  const miniOf = (c) => {
    if (isSealed(c)) return packTile(c);
    if (eco()) {
      const t = ecoTile(c), th = thumbs()[c.id];
      if (th) {
        const u = CF.art.peek(THUMB(c.id));
        u !== undefined ? u && fillThumb(t, u) : CF.art.url(THUMB(c.id)).then((v) => v && fillThumb(t, v));
      } else thumbSoon(c);
      return t;
    }
    const v = c.slab ? CF.view.slab(c, { mini: true }) : CF.view.front(c, { mini: true }); // 装进评级盒的显示盒子
    const inner = el("div", "mini-in");
    inner.style.width = MINI_W + "px";
    inner.append(v);
    return inner;
  };
  // 收藏的排法（作者要的）：cf.sort = new 最新 | old 最早 | rare 稀有度 | name 名字 | own 自己排；
  //   自己排照 cf.order（卡的 id；收成一叠的系列是 "s:" + 系列名），没排过的新卡排在最前面
  const SORTS = [["new", "最新"], ["old", "最早"], ["rare", "稀有度"], ["real", "实卡罕贵度"], ["name", "名字"], ["own", "自己排"]];
  const sortKey = (x) => (x.stack ? "s:" + x.stack.name : x.card.id);
  let arranging = false; // 正在挪位置（收藏、系列页）
  function sortItems(items) {
    const m = store.get("cf.sort") || "new";
    const cs = (x) => (x.stack ? x.stack.cards : [x.card]);
    const o = store.get("cf.order") || [], pos = new Map();
    o.forEach((k, i) => pos.has(k) || pos.set(k, i));
    // 每一项的时间、稀有度、名字、自己排的位置各算一次，比较的时候直接取
    const memo = new Map();
    const K = (x) => {
      let k = memo.get(x);
      if (!k) memo.set(x, (k = {}));
      return k;
    };
    const t = (x) => K(x).t ??= Math.max(...cs(x).map((c) => c.created || 0));
    const r = (x) => K(x).r ??= Math.max(...cs(x).map((c) => CF.view.tierOf(c.rarity)));
    const n = (x) => K(x).n ??= (x.stack ? x.stack.name : CF.view.fullName(x.card));
    const at = (x) => K(x).a ??= pos.get(sortKey(x)) ?? -1;
    // 实卡罕贵度：在自己系列表里排第几（越前越高）；没标的排最后
    const tables = new Map();
    const rrAt = (c) => {
      if (!c.realRar) return 999;
      const k = CF.forge.seriesOf(c);
      if (!tables.has(k)) tables.set(k, CF.util.realRar.get(k).map((x) => x.c));
      const i = tables.get(k).indexOf(c.realRar);
      return i < 0 ? 998 : i;
    };
    const rr = (x) => K(x).rr ??= Math.min(...cs(x).map(rrAt));
    const by = {
      new: (a, b) => t(b) - t(a),
      old: (a, b) => t(a) - t(b),
      rare: (a, b) => r(b) - r(a) || t(b) - t(a),
      real: (a, b) => rr(a) - rr(b) || t(b) - t(a),
      name: (a, b) => n(a).localeCompare(n(b), "zh-Hans-CN"),
      own: (a, b) => (at(a) < 0 || at(b) < 0 ? at(a) - at(b) || t(b) - t(a) : at(a) - at(b)),
    }[m] || ((a, b) => t(b) - t(a));
    return items.map((x, i) => [x, i]).sort((a, b) => by(a[0], b[0]) || a[1] - b[1]).map(([x]) => x);
  }
  // 挪位置：按住一张拖到别的位置，其他的让开（FLIP），放开就记下顺序、改成「自己排」；拖到画面上下缘会自己捲
  //   onOrder：不是收藏的排法（展示柜自己的顺序），挪好的顺序交给它存
  function arrangeGrid(grid, onOrder) {
    grid.classList.add("arrange");
    let d = null, raf = 0;
    const cells = () => [...grid.querySelectorAll(":scope > .mini")];
    // 格子的静态排版位置只在开拖和换位之后量一次，拖动中每帧只读一次 grid 的位置
    const measure = () => (d.boxes = cells().map((c) => [c, c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight]));
    const place = (g) => {
      d.cell.style.transform = `translate(${d.x - d.dx - g.left - d.cell.offsetLeft}px, ${d.y - d.dy - g.top - d.cell.offsetTop}px) scale(1.05)`;
    };
    // 每帧最多算一次：命中判定、换位、跟手、拖到上下缘时一直捲
    const frame = () => {
      raf = 0;
      if (!d) return;
      const p = d.page, v = d.y < 110 ? -10 : d.y > innerHeight - 110 ? 10 : 0;
      if (p && v) p.scrollTop += v;
      const g = grid.getBoundingClientRect();
      // 命中判定用格子静态排版位置（offsetLeft/Top + 12% 内缩死区），不读正在播 FLIP 动画的 getBoundingClientRect，两卡重合时不会来回互换抽搐
      const hit = d.boxes.find(([c, l, t, w, h]) => c !== d.cell && d.x > g.left + l + w * 0.12 && d.x < g.left + l + w * 0.88 && d.y > g.top + t + h * 0.12 && d.y < g.top + t + h * 0.88)?.[0];
      if (hit) {
        const list = d.boxes.map((x) => x[0]), before = new Map(list.map((c) => [c, c.getBoundingClientRect()]));
        grid.insertBefore(d.cell, list.indexOf(hit) > list.indexOf(d.cell) ? hit.nextSibling : hit);
        for (const c of list) {
          if (c === d.cell) continue;
          c.getAnimations().forEach((an) => an.cancel());
          const a = before.get(c), b = c.getBoundingClientRect();
          const dx = a.left - b.left, dy = a.top - b.top;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
        }
        measure();
      }
      place(g);
      if (v) raf = requestAnimationFrame(frame); // 停在上下缘就一直捲
    };
    const kick = () => raf || (raf = requestAnimationFrame(frame));
    grid.addEventListener("pointerdown", (e) => {
      const cell = e.target.closest(".mini");
      if (d || !cell || e.button > 0) return; // 第二根手指不接
      e.preventDefault();
      const r = cell.getBoundingClientRect();
      d = { cell, id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, page: grid.closest(".page"), x: e.clientX, y: e.clientY, from: cells().map((c) => c.dataset.key).join("\n") };
      measure();
      cell.setPointerCapture(e.pointerId);
      cell.classList.add("dragging");
      place(grid.getBoundingClientRect());
      kick();
    });
    grid.addEventListener("pointermove", (e) => {
      if (!d || e.pointerId !== d.id) return;
      d.x = e.clientX;
      d.y = e.clientY;
      kick();
    });
    const end = (e) => {
      if (!d || e.pointerId !== d.id) return;
      cancelAnimationFrame(raf);
      raf = 0;
      d.cell.style.transform = "";
      d.cell.classList.remove("dragging");
      const from = d.from;
      d = null;
      const keys = cells().map((c) => c.dataset.key);
      if (keys.join("\n") === from) return; // 没挪动就不改排法
      if (onOrder) return void onOrder(keys);
      const old = store.get("cf.order") || [];
      store.set("cf.order", [...keys, ...old.filter((k) => !keys.includes(k))]);
      store.set("cf.sort", "own");
      CF.rev = (CF.rev || 0) + 1; // 留着的旧页要重新排
    };
    grid.addEventListener("pointerup", end);
    grid.addEventListener("pointercancel", end);
  }
  // 排法的面板：五种排法，下面一颗「挪位置」
  function sortSheet() {
    openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", "排列"));
      const list = el("div", "menu-list");
      const now = store.get("cf.sort") || "new";
      for (const [k, n] of SORTS) {
        const b = btn(n, null, "mrow" + (k === now ? " on" : ""), () => {
          store.set("cf.sort", k);
          CF.rev = (CF.rev || 0) + 1;
          sh.close();
          setTimeout(() => render(0), 300);
        });
        if (k === now) b.append(icon("check", "chev"));
        list.append(b);
      }
      const two = el("div", "sort-acts");
      two.append(
        btn("选择", "check", "wide pick-go", () => (sh.close(), setTimeout(startPick, 300))),
        btn("挪位置", "grid", "wide sort-move", () => {
          arranging = true;
          sh.close();
          setTimeout(() => render(0), 300);
        })
      );
      body.append(list, two);
    });
  }
  // 收藏、系列页顶上：排法的按钮；挪位置的时候换成「完成」，多选的时候换成「全选」「完成」
  const sortBtn = () => {
    if (choosing) {
      const box = el("span", "pick-acts");
      choosing.allBtn = btn("全选", null, "ghost sm pick-all", () => {
        const cells = [...(choosing.grid?.querySelectorAll(".mini[data-id]") || [])];
        const on = !cells.every((c) => c.classList.contains("picked"));
        for (const c of cells) markPick(c, on);
        paintPick();
      });
      box.append(choosing.allBtn, btn("完成", "check", "primary sm pick-done", () => (endPick(), redraw())));
      return box;
    }
    if (arranging) return btn("完成", "check", "primary sm sort-done", () => ((arranging = false), render(0)));
    const b = btn(null, "sliders", "icon", sortSheet);
    b.setAttribute("aria-label", "排列与选择");
    return b;
  };
  function miniGrid(items, { onOrder } = {}) {
    const grid = el("div", "grid");
    if (reuseK) grid.style.setProperty("--k", reuseK); // 第一帧就照旧的大小，不等量格子
    const pick = choosing && !onOrder; // 展示柜（自己的顺序）不多选
    items.forEach((x, i) => {
      const c = x.card;
      const cell = el("div", "mini tap" + (x.stack ? " stack" : "") + (navDir === 0 && !calm ? " rise" : "")); // 推进来的页本身在滑，不再一张张浮；打字筛选时也不浮
      cell.style.aspectRatio = c.slab ? "80.3 / 135.8" : "5 / 7";
      cell.style.setProperty("--d", Math.min(i, 12)); // 一张接一张浮上来
      const kept = reuseMinis?.get(c.id);
      if (kept) reuseMinis.delete(c.id);
      cell.append(kept || miniOf(c));
      cell.dataset.cid = c.id; // 收成一叠的那格也记着封面是哪张，重画时拿得回来
      cell.dataset.key = sortKey(x);
      if (x.stack) {
        // 同一个系列收在一起：一叠，下面写系列名和几张，点开是这个系列
        const cap = el("div", "stack-cap");
        cap.append(el("b", null, x.stack.name), el("span", null, String(x.stack.cards.length)));
        cell.append(cap);
        cell.addEventListener("click", () => !arranging && show(() => seriesPage(x.stack.name)));
      } else {
        cell.dataset.id = c.id;
        cell.addEventListener("click", () => !arranging && !pick && show(() => cardPage(c.id, { sealed: isSealed(c) }), { from: cell }));
        if (pick) {
          const dot = el("span", "pick-dot");
          dot.append(icon("check"));
          cell.append(dot);
          markPick(cell, choosing.ids.has(c.id));
        }
      }
      grid.append(cell);
    });
    // 格子多宽就缩成多宽
    new ResizeObserver(() => {
      const w = grid.querySelector(".mini")?.clientWidth;
      if (w) grid.style.setProperty("--k", (w / MINI_W).toFixed(4));
    }).observe(grid);
    if (pick) {
      grid.classList.add("picking");
      grid.addEventListener("click", (e) => {
        const cell = e.target.closest(".mini[data-id]");
        if (cell) (markPick(cell, !cell.classList.contains("picked")), paintPick());
      });
      choosing.grid = grid;
      queueMicrotask(paintPick); // 格子放进页面以后才数
    } else if (arranging) arrangeGrid(grid, onOrder);
    else holdToArrange(grid);
    return grid;
  }
  // 长按收藏里的一张卡（不动 0.5 秒）就进「挪位置」：不用先开排列面板再按「挪位置」
  function holdToArrange(grid) {
    let t = 0, p = null;
    const stop = () => (clearTimeout(t), (p = null));
    grid.addEventListener("pointerdown", (e) => {
      const cell = e.target.closest(".mini");
      if (!cell || e.button > 0 || store.get("cf.viewMode") === "binder") return;
      p = { x: e.clientX, y: e.clientY };
      clearTimeout(t);
      t = setTimeout(() => {
        if (!p || !grid.isConnected) return;
        p = null;
        navigator.vibrate?.(12);
        grid.addEventListener("click", (ev) => (ev.stopPropagation(), ev.preventDefault()), { capture: true, once: true }); // 放开那一下不要当成点开卡
        arranging = true;
        const pageEl = grid.closest(".page"), y = pageEl?.scrollTop || 0;
        calm = true;
        try { render(0); } finally { calm = false; }
        if (cur) cur.scrollTop = y;
        toast("拖着卡换位置，好了按「完成」");
      }, 500);
    });
    grid.addEventListener("pointermove", (e) => p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8 && stop());
    grid.addEventListener("pointerup", stop);
    grid.addEventListener("pointercancel", stop);
    grid.addEventListener("contextmenu", (e) => e.target.closest(".mini") && e.preventDefault()); // 长按不跳出系统的图片选单
  }
  // ── 多选删卡 ──
  // 重画这一页，捲到的位置不变、卡不重新浮
  // 进出多选、删卡、撤销：同一页重画，小图节点原样搬到新的格子里（不重建、不重新解图，一帧都不闪）
  let reuseMinis = null, reuseK = "";
  // keptMinis(root, fn)：root 里的小图按卡 id 收起来，fn 里新建的格子（网格、卡册都算）照用
  function keptMinis(root, fn) {
    reuseMinis = new Map();
    for (const cell of root?.querySelectorAll(".grid .mini, .binder-grid .mini") || []) {
      const id = cell.dataset.cid || cell.dataset.id, n = cell.firstElementChild;
      if (id && n && !reuseMinis.has(id)) reuseMinis.set(id, n);
    }
    reuseK = root?.querySelector(".grid")?.style.getPropertyValue("--k") || "";
    calm = true;
    try { fn(); } finally { calm = false; reuseMinis = null; reuseK = ""; }
  }
  const redraw = () => {
    const y = cur?.scrollTop || 0;
    keptMinis(cur, () => render(0));
    if (cur) cur.scrollTop = y;
  };
  function startPick() {
    if (!stack.length) return;
    arranging = false;
    choosing = { view: stack.at(-1), ids: new Set(), grid: null, allBtn: null };
    CF.rev = (CF.rev || 0) + 1; // 留着的旧页不带勾
    redraw();
  }
  function endPick() {
    if (!choosing) return;
    choosing = null;
    CF.rev = (CF.rev || 0) + 1;
    paintPick();
  }
  function markPick(cell, on) {
    cell.classList.toggle("picked", on);
    cell.setAttribute("aria-pressed", String(on));
    if (on) choosing.ids.add(cell.dataset.id);
    else choosing.ids.delete(cell.dataset.id);
  }
  // 画面上勾着的（筛选藏起来的不算，删不到看不见的卡）
  const livePicked = () => (choosing?.grid?.isConnected ? [...choosing.grid.querySelectorAll(".mini.picked[data-id]")].map((c) => c.dataset.id) : []);
  function paintPick() {
    $app.classList.toggle("picking", !!choosing);
    pickBar.classList.toggle("away", !choosing);
    if (!choosing) return;
    const n = livePicked().length, all = choosing.grid?.isConnected ? choosing.grid.querySelectorAll(".mini[data-id]").length : 0;
    pickDel.disabled = !n;
    pickDel.lastChild.textContent = n ? `删除 ${n} 张` : "删除";
    if (choosing.allBtn) {
      choosing.allBtn.hidden = !all;
      choosing.allBtn.firstChild.textContent = all && n === all ? "全不选" : "全选";
    }
  }
  function deletePicked() {
    const ids = livePicked();
    if (!ids.length) return;
    const ser = stack.length > 1 ? CF.forge.seriesOf(CF.forge.get(ids[0])) : ""; // 在系列页：删光了就回收藏
    const del = CF.forge.removeSoftMany(ids);
    endPick();
    if (ser && !CF.forge.all().some((c) => CF.forge.seriesOf(c) === ser)) back();
    else redraw();
    toast(`删掉了 ${ids.length} 张`, {
      ms: 6000,
      act: del && {
        label: "撤销",
        on: () => {
          if (!del.undo()) return;
          CF.rev = (CF.rev || 0) + 1;
          toast("放回去了");
          if (cur && !cur.querySelector(".flip")) redraw();
        },
      },
    });
  }
  // ── 轻量搜索、筛选与九宫格活页卡册（Binder View） ──
  const flt = { open: false, q: "", tag: "" };
  let calm = false; // 打字筛选时重画格子，卡不再一张张重新浮上来
  const binderPages = {};
  const isBinder = () => !arranging && !choosing && store.get("cf.viewMode") === "binder";
  const applyFilter = (cards) => {
    const q = flt.q.trim().toLowerCase();
    return cards.filter((c) => {
      if (flt.tag === "high" && CF.view.tierOf(c.rarity) < 6) return false;
      if (flt.tag === "slab" && !c.slab) return false;
      if (flt.tag === "spatial" && !c.spatial?.on) return false;
      if (flt.tag === "sealed" && !isSealed(c)) return false;
      if (!q) return true;
      const hay = [CF.view.fullName(c), c.title, c.job, CF.forge.seriesOf(c), c.source?.work, c.slab?.label, c.slab?.series, c.rarity, c.realRar].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  };
  function makeFilterBar(allCards, onChange) {
    const bar = el("div", "flt-bar");
    if (calm) bar.style.animation = "none"; // 原地重画（进出多选）时不再淡进来
    const sbox = el("div", "flt-search");
    const inp = Object.assign(el("input"), { type: "search", value: flt.q, placeholder: "搜卡名、系列、原作或稀有度…" });
    let tm = 0;
    const clr = btn(null, "x", "flt-clr", () => { clearTimeout(tm); flt.q = ""; inp.value = ""; clr.hidden = true; onChange(); });
    clr.hidden = !flt.q;
    // 输入法还在拼字时不筛；停手 120ms 再筛一次，不每个键都重画整片格子
    const run = () => {
      tm = 0;
      if (flt.q === inp.value) return;
      flt.q = inp.value;
      calm = true;
      try { onChange(); } finally { calm = false; }
    };
    const later = () => (clearTimeout(tm), (tm = setTimeout(run, 120)));
    inp.oninput = (e) => { clr.hidden = !inp.value; if (!e.isComposing) later(); };
    inp.addEventListener("compositionend", later);
    sbox.append(icon("search"), inp, clr);
    const pills = el("div", "flt-pills");
    const sealedN = allCards.filter(isSealed).length;
    const defs = [
      ["", "全部"],
      ["high", "SEC · SP"],
      ["slab", "已评级"],
      ["spatial", "空间场景"],
      ...(sealedN ? [["sealed", `未拆封 ${sealedN}`]] : []),
    ];
    for (const [k, label] of defs) {
      const p = el("button", "flt-pill" + (flt.tag === k ? " on" : "") + (k === "sealed" ? " has-new" : ""), label);
      p.type = "button";
      p.onclick = () => { flt.tag = flt.tag === k && k ? "" : k; onChange(); };
      pills.append(p);
    }
    bar.append(sbox, pills);
    return bar;
  }
  function binderView(cards, { key = "home" } = {}) {
    const PER = 9;
    const total = Math.max(1, Math.ceil(cards.length / PER));
    let pg = Math.max(0, Math.min(total - 1, binderPages[key] || 0));
    binderPages[key] = pg;
    const wrap = el("div", "binder");
    const sheet = el("div", "binder-page");
    const grid = el("div", "binder-grid");
    const nav = el("div", "binder-nav");
    const paint = () => {
      binderPages[key] = pg;
      grid.replaceChildren();
      const slice = cards.slice(pg * PER, (pg + 1) * PER);
      for (let i = 0; i < PER; i++) {
        const c = slice[i];
        if (!c) { grid.append(el("div", "binder-slot vacant")); continue; }
        const slot = el("div", "binder-slot filled tap");
        const cell = el("div", "mini");
        cell.dataset.id = c.id;
        const kept = reuseMinis?.get(c.id);
        if (kept) reuseMinis.delete(c.id);
        cell.append(kept || miniOf(c));
        slot.append(cell);
        slot.onclick = () => { if (!swiped) show(() => cardPage(c.id, { sealed: isSealed(c) }), { from: slot }); };
        grid.append(slot);
      }
      const syncK = () => {
        const sw = grid.querySelector(".mini")?.clientWidth;
        if (sw) grid.style.setProperty("--k", (sw / MINI_W).toFixed(4));
      };
      requestAnimationFrame(syncK);
      nav.replaceChildren();
      const prev = btn("上一页", "left", "ghost sm", () => turn(-1, 0));
      prev.disabled = pg <= 0;
      const next = btn("下一页", "right", "ghost sm", () => turn(1, 0));
      next.disabled = pg >= total - 1;
      const dots = el("div", "binder-dots");
      if (total <= 7) {
        for (let i = 0; i < total; i++) dots.append(el("i", "binder-dot" + (i === pg ? " on" : "")));
      }
      dots.append(el("span", null, `${pg + 1} / ${total}`));
      nav.append(prev, dots, next);
    };
    // 翻页：整页跟着手指横着走（到头了只走三成、像拉橡皮筋），放开时划得够远或甩得够快就翻过去，不然弹回原位
    let sx = 0, sy = 0, swiped = false, drag = null, raf = 0, busyTurn = false;
    const slide = (x) => {
      const w = sheet.clientWidth || 1;
      grid.style.transform = x ? `translate3d(${x.toFixed(1)}px, 0, 0)` : "";
      grid.style.opacity = x ? String(1 - Math.min(0.35, (Math.abs(x) / w) * 0.5)) : "";
    };
    const turn = (dir, x) => {
      if (busyTurn || pg + dir < 0 || pg + dir > total - 1) return;
      CF.sfx?.page(dir);
      if (reduce()) return void ((pg += dir), paint(), slide(0));
      busyTurn = true;
      const w = sheet.clientWidth || 300, from = `translate3d(${x}px, 0, 0)`;
      const o0 = grid.style.opacity || "1";
      slide(0);
      grid.animate([{ transform: from, opacity: o0 }, { transform: `translate3d(${-dir * w * 0.55}px, 0, 0)`, opacity: 0 }], { duration: 150, easing: "cubic-bezier(.4,0,1,1)" }).finished.catch(() => {}).then(() => {
        pg += dir;
        paint();
        grid.animate([{ transform: `translate3d(${dir * w * 0.4}px, 0, 0)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 300, easing: EASE }).finished.catch(() => {}).then(() => (busyTurn = false));
      });
    };
    sheet.addEventListener("pointerdown", (e) => {
      if (busyTurn) return;
      sx = e.clientX; sy = e.clientY; swiped = false;
      drag = { id: e.pointerId, on: false, x: 0, t: performance.now(), vx: 0 };
    });
    sheet.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!drag.on) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        drag.on = swiped = true;
        try { sheet.setPointerCapture(e.pointerId); } catch {}
      }
      const now = performance.now(), edge = (dx > 0 && pg === 0) || (dx < 0 && pg === total - 1);
      const x = edge ? dx * 0.3 : dx;
      drag.vx = (x - drag.x) / Math.max(1, now - drag.t);
      drag.x = x;
      drag.t = now;
      if (!raf) raf = requestAnimationFrame(() => ((raf = 0), drag?.on && slide(drag.x)));
    });
    const release = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      cancelAnimationFrame(raf);
      raf = 0;
      if (!d.on) return;
      const dir = d.x < 0 ? 1 : -1, ok = pg + dir >= 0 && pg + dir <= total - 1;
      if (e.type === "pointerup" && ok && (Math.abs(d.x) > 48 || Math.abs(d.vx) > 0.5)) return turn(dir, d.x);
      const o0 = grid.style.opacity || "1";
      slide(0);
      if (!reduce() && d.x) grid.animate([{ transform: `translate3d(${d.x}px, 0, 0)`, opacity: o0 }, { transform: "none", opacity: 1 }], { duration: 320, easing: EASE });
    };
    sheet.addEventListener("pointerup", release);
    sheet.addEventListener("pointercancel", release);
    sheet.append(grid);
    wrap.append(sheet, nav);
    new ResizeObserver(() => {
      const sw = grid.querySelector(".mini")?.clientWidth;
      if (sw) grid.style.setProperty("--k", (sw / MINI_W).toFixed(4));
    }).observe(grid);
    paint();
    return wrap;
  }
  const after = (s, fn) => (s.close(), setTimeout(fn, 320)); // 先收面板再开下一个（同时开会叠在一起）
  // ── 展示柜（CF.shelves）：自己挑卡组成的卡单，混搭不同系列，各自截成长图 ──
  //   收藏页顶上的星星进来：一排一个柜子；柜子页照自己的顺序排（长按挪位置只改这个柜子），右上角截长图、挑卡、改名、删除
  function shelvesPage() {
    const w = el("div");
    const add = btn(null, "plus", "icon", () => nameSheet("新建展示柜", "", (n) => {
      const id = CF.shelves.make(n);
      show(() => shelfPage(id));
      setTimeout(() => pickCards(id), 420);
    }));
    add.setAttribute("aria-label", "新建展示柜");
    w.append(header("展示柜", { right: [add] }));
    const list = CF.shelves.all();
    if (!list.length) {
      const e = el("div", "sh-empty");
      e.append(slots(3), el("p", null, "还没有展示柜"));
      w.append(e, btn("新建展示柜", "plus", "primary wide", () => add.click()));
      return w;
    }
    // 一个柜子一块平卡片：左边平排前三张的小封面（不够三张用虚线空位补），右边名字和张数，底边一条最高稀有度的色条
    const box = el("div", "shelf-list");
    for (const x of list) {
      const cs = CF.shelves.cards(x.id);
      const b = el("button", "shelf-card tap");
      b.type = "button";
      const cov = el("span", "sh-covers");
      cs.slice(0, 3).forEach((c) => cov.append(shThumb(c)));
      if (cs.length < 3) cov.append(slots(3 - cs.length));
      const tx = el("span", "sh-tx");
      tx.append(el("b", null, x.n), el("small", null, cs.length ? `${cs.length} 张` : "空的"));
      b.append(cov, tx, icon("right", "chev"));
      const top = topRarity(cs);
      if (top) b.append(el("i", "sh-bar r-" + top.toLowerCase()));
      b.onclick = () => show(() => shelfPage(x.id));
      box.append(b);
    }
    w.append(box);
    return w;
  }
  // ── 展示柜用的扁平小零件 ──
  // 小封面：打开过的卡用存好的静态小图；还没有小图的是一块稀有度色边的平块写稀有度；没拆的是一块主题色。
  //   不画整张卡（挑卡清单一排几百张，画真卡会卡）
  function shThumb(c) {
    const r = shownRarity(c).toLowerCase();
    const t = el("i", "sh-th" + (r ? " r-" + r : "") + (c.slab ? " slab" : "")); // 装评级盒的小图是盒子的比例（比卡高），格子跟着变高才不会把盒顶裁掉
    if (isSealed(c)) return (t.classList.add("sealed"), t);
    t.append(el("span", null, shownRarity(c)));
    if (thumbs()[c.id]) {
      const im = Object.assign(el("img"), { alt: "", decoding: "async", loading: "lazy" });
      const set = (u) => { if (!u) return; im.onload = () => t.classList.add("has-img"); im.src = u; };
      const u = CF.art.peek(THUMB(c.id));
      u !== undefined ? set(u) : CF.art.url(THUMB(c.id)).then(set);
      t.append(im);
    }
    return t;
  }
  // 虚线空卡位
  function slots(n) {
    const f = document.createDocumentFragment();
    for (let i = 0; i < n; i++) f.append(el("i", "sh-th slot"));
    return f;
  }
  // 拆开的卡里最高的稀有度（没有就 null）
  function topRarity(cs) {
    const R = CF.util.RARITY;
    let best = -1;
    for (const c of cs) if (!isSealed(c)) best = Math.max(best, R.indexOf(shownRarity(c)));
    return best >= 0 ? R[best] : null;
  }
  function shelfPage(id) {
    const w = el("div");
    const sh = CF.shelves.get(id);
    if (!sh) return (w.append(header("展示柜不见了")), w);
    const cards = CF.shelves.cards(id);
    const wallBtn = btn(null, "image", "icon", () => wallSheet(sh.n, CF.shelves.cards(id)));
    wallBtn.setAttribute("aria-label", "截成长图");
    const more = btn(null, "more", "icon", () => shelfMenu(id));
    more.setAttribute("aria-label", "挑卡、改名、删除");
    // 九宫格卡册：跟收藏、系列页同一个开关（cf.viewMode），照柜子自己的顺序
    const vBtn = btn(null, isBinder() ? "grid" : "book", "icon", () => {
      const next = isBinder() ? "grid" : "binder";
      store.set("cf.viewMode", next);
      CF.rev = (CF.rev || 0) + 1; // 后面留着的收藏、系列页也换过来
      vBtn.replaceChildren(icon(next === "binder" ? "grid" : "book"));
      keptMinis(body, paintList);
    });
    vBtn.setAttribute("aria-label", "切换网格与九宫格卡册");
    const right = arranging ? [sortBtn()] : [...(cards.length ? [wallBtn, vBtn] : []), more];
    w.append(header("展示柜", { right }));
    // 柜子的名牌：大名字、张数，下面一排小胶囊写各稀有度几张（高的在前）
    const top = el("div", "sh-top");
    top.append(el("h2", null, sh.n), el("small", null, cards.length ? `${cards.length} 张` : "空的"));
    const cnt = new Map();
    let sealed = 0;
    for (const c of cards) isSealed(c) ? sealed++ : shownRarity(c) && cnt.set(shownRarity(c), (cnt.get(shownRarity(c)) || 0) + 1);
    const pills = el("div", "sh-pills");
    for (const r of [...CF.util.RARITY].reverse()) {
      if (!cnt.has(r)) continue;
      const p = el("span", "sh-pill r-" + r.toLowerCase());
      p.append(el("i"), document.createTextNode(`${r} ${cnt.get(r)}`));
      pills.append(p);
    }
    if (sealed) pills.append(el("span", "sh-pill sealed", `没拆 ${sealed}`));
    if (pills.firstChild) top.append(pills);
    w.append(top);
    if (!cards.length) {
      const e = el("div", "sh-empty");
      e.append(slots(3));
      w.append(e, btn("挑卡", "plus", "primary wide", () => pickCards(id)));
      return w;
    }
    const body = el("div");
    const paintList = () => body.replaceChildren(isBinder() ? binderView(cards, { key: "sh:" + id }) : miniGrid(cards.map((card) => ({ card })), { onOrder: (keys) => CF.shelves.order(id, keys) }));
    paintList();
    w.append(body);
    return w;
  }
  function shelfMenu(id) {
    const sh = CF.shelves.get(id);
    if (!sh) return;
    openSheet((body, s) => {
      body.append(el("h2", "sheet-h", sh.n));
      const list = el("div", "menu-list");
      list.append(
        btn("挑卡", "plus", "mrow", () => after(s, () => pickCards(id))),
        btn("改名", "pencil", "mrow", () => after(s, () => nameSheet("改名", sh.n, (n) => (CF.shelves.rename(id, n), render(0))))),
        btn("删除展示柜", "trash", "mrow danger", () => {
          const del = CF.shelves.remove(id);
          s.close();
          setTimeout(back, 320);
          toast(`删掉了「${sh.n}」（卡还在收藏里）`, { ms: 6000, act: del && { label: "撤销", on: () => del.undo() && (toast("放回去了"), render(0)) } });
        })
      );
      body.append(list);
    });
  }
  // 打名字的小面板（新建、改名）
  function nameSheet(title, val, done) {
    openSheet((body, s) => {
      const inp = Object.assign(input(val, "名字"), { maxLength: 40 });
      const ok = () => {
        const n = inp.value.trim();
        if (!n) return inp.focus();
        s.close();
        setTimeout(() => done(n), 320);
      };
      // 用 addEventListener：写成 onkeydown = … 的话，回传 false 会把这一下按键取消，退格删不了字
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) (e.preventDefault(), ok()); }); // 输入法选字按的回车不算
      s.onDone = () => (inp.value.trim() ? ok() : s.close()); // 右上角「完成」：有名字就是确定，空着就收起
      const f = el("div", "form");
      f.append(inp);
      body.append(el("h2", "sheet-h", title), f);
      setTimeout(() => inp.focus(), 380);
    });
  }
  // 挑卡：全收藏一排一张，打勾就放进柜子（马上存）；可以搜。收起时柜子页重画
  function pickCards(id) {
    if (!CF.shelves.get(id)) return;
    openSheet((body) => {
      const all = sortItems(CF.forge.all().map((card) => ({ card }))).map((x) => x.card);
      const q = Object.assign(el("input"), { type: "search", placeholder: "搜卡名、系列、原作或稀有度…" });
      const n = el("small", "pick-n");
      const list = el("div", "pick-list");
      const count = () => (n.textContent = `已放 ${CF.shelves.cards(id).length} 张`);
      const paint = () => {
        const k = q.value.trim().toLowerCase();
        list.replaceChildren();
        for (const c of all) {
          const sealed = isSealed(c);
          const name = sealed ? "还没拆的卡" : CF.view.fullName(c);
          const sub = [!sealed ? shownRarity(c) : "", CF.forge.seriesOf(c), c.slab && !sealed ? slabTag(c.slab) : ""].filter(Boolean).join(" · ");
          if (k && !`${name} ${sub} ${c.title || ""}`.toLowerCase().includes(k)) continue;
          const row = el("label", "pick-row tap");
          const box = Object.assign(el("input"), { type: "checkbox", checked: CF.shelves.has(id, c.id) });
          box.onchange = () => (CF.shelves.toggle(id, c.id, box.checked), count());
          const tx = el("span", "pick-tx");
          tx.append(el("b", null, name), el("small", null, sub));
          row.append(shThumb(c), tx, box); // 小封面在左，圆形打勾在右
          list.append(row);
        }
        if (!list.firstChild) list.append(el("p", "empty", "没有这样的卡"));
      };
      let t = 0;
      q.oninput = () => (clearTimeout(t), (t = setTimeout(paint, 160)));
      const top = el("div", "pick-top");
      top.append(q, n);
      body.append(el("h2", "sheet-h", "挑卡"), top, list);
      count();
      paint();
    }, { onClose: () => setTimeout(() => render(0), 60) });
  }
  // 卡页选单「展示柜」：这张放在哪几个柜子，点一下放进 / 拿出；也可以当场建一个新的
  function shelfPick(cid) {
    openSheet((body, s) => {
      body.append(el("h2", "sheet-h", "放进展示柜"));
      const list = el("div", "menu-list");
      const paint = () => {
        list.replaceChildren();
        for (const x of CF.shelves.all()) {
          const on = CF.shelves.has(x.id, cid);
          const b = btn(x.n, null, "mrow" + (on ? " on" : ""), () => {
            const now = CF.shelves.toggle(x.id, cid);
            toast(now ? `放进「${x.n}」了` : `从「${x.n}」拿出来了`);
            paint();
          });
          const first = CF.shelves.cards(x.id)[0];
          b.prepend(first ? shThumb(first) : el("i", "sh-th slot")); // 柜子的小封面（第一张）
          if (on) b.append(icon("check", "chev"));
          list.append(b);
        }
      };
      paint();
      body.append(list, btn("新建展示柜", "plus", "wide ghost", () => after(s, () => nameSheet("新建展示柜", "", (n) => {
        CF.shelves.make(n, [cid]);
        toast(`放进「${n}」了`);
      }))));
    });
  }
  // 系列长图（CF.share.wall）：预览在最上面（框里自己捲），下面一排是「海报｜纯卡」、列数和评级盒开关，「分享」固定在面板底部。
  //   还没拆的卡不放进去（不先剧透）；iPhone 的分享要在按的那一下叫，画完才能按。
  //   作者要的：先看到成品再按；档案大小不显示，只有切成好几张、或有没拆的卡时才多说一句
  const wallPref = () => ({ slab: true, cols: 3, style: "poster", ...(store.peek("cf.wall") || {}) });
  function wallSheet(name, all) {
    const cards = all.filter((c) => !isSealed(c));
    const hid = all.length - cards.length;
    if (!cards.length) return toast(hid ? "这些卡都还没拆" : "这个系列没有卡");
    const anySlab = cards.some((c) => !!c.slab);
    openSheet((body, sh) => {
      const pref = wallPref();
      let seq = 0, shots = [], urls = [];
      const drop = () => (urls.forEach((u) => URL.revokeObjectURL(u)), (urls = []), (shots = []));
      sh.onClose = () => (seq++, drop());
      const opts = el("div", "wall-opts");
      const pv = el("div", "wall-pv no-drag");
      const wait = el("div", "wall-wait");
      const bar = el("div", "wall-bar");
      const fill = el("i");
      bar.append(fill);
      const status = el("div", "hd-stat");
      wait.append(bar, status);
      const note = el("div", "wall-note");
      const go = btn("分享", "share", "primary wide", async () => {
        if (!shots.length) return;
        try { await deliver(); } catch (e) { if (e?.name !== "AbortError") toast("没存下来：" + (e?.message || e)); }
      });
      const foot = el("div", "wall-foot");
      foot.append(go);
      const fname = (i, n) => `${(name || "series").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40)}${n > 1 ? `-${i + 1}` : ""}.jpg`;
      const deliver = async () => {
        const files = shots.map((x, i) => new File([x.blob], fname(i, shots.length), { type: "image/jpeg" }));
        if (navigator.canShare?.({ files })) return void (await navigator.share({ files, title: `${name}（${cards.length} 张）` }));
        files.forEach((f, i) => setTimeout(() => Object.assign(el("a"), { href: urls[i], download: f.name }).click(), i * 400));
        toast(files.length > 1 ? `存了 ${files.length} 张` : "存好了");
      };
      const say = (n) => {
        const bits = [n > 1 && `太长了，切成 ${n} 张`, hid && `还没拆的 ${hid} 张没放进去`].filter(Boolean);
        note.textContent = bits.join(" · ");
        note.hidden = !bits.length;
      };
      const run = async () => {
        const n0 = ++seq;
        drop();
        pv.replaceChildren(wait);
        pv.classList.add("busy");
        pv.scrollTop = 0;
        opts.classList.add("dim");
        go.disabled = true;
        go.lastChild.textContent = "分享";
        fill.style.width = "0%";
        status.textContent = "正在画…";
        say(0);
        try {
          const out = await CF.share.wall(cards, {
            slab: pref.slab, cols: pref.cols, style: pref.style, title: name, alive: () => n0 === seq,
            onStep: (d, n) => n0 === seq && ((fill.style.width = `${Math.round((d / n) * 100)}%`), (status.textContent = `正在画 ${d} / ${n}`)),
          });
          if (n0 !== seq || !out) return;
          shots = out;
          urls = out.map((x) => URL.createObjectURL(x.blob));
          pv.replaceChildren(...urls.map((u) => Object.assign(el("img"), { src: u, alt: "" })));
          pv.classList.remove("busy");
          say(out.length);
          go.lastChild.textContent = out.length > 1 ? `分享（${out.length} 张）` : "分享";
          go.disabled = false;
        } catch (e) {
          if (n0 !== seq) return;
          pv.replaceChildren();
          pv.classList.remove("busy");
          toast("没画出来：" + (e?.message || e));
        } finally {
          if (n0 === seq) opts.classList.remove("dim");
        }
      };
      const save = () => store.set("cf.wall", { slab: pref.slab, cols: pref.cols, style: pref.style });
      const seg = (k, items) => {
        const sg = el("div", "seg");
        const paint = () => sg.querySelectorAll("button").forEach((b, i) => {
          const on = b.dataset.v === String(pref[k]);
          b.classList.toggle("on", on);
          if (on) sg.style.setProperty("--i", i);
        });
        for (const [v, label] of items) {
          const b = btn(label, null, "", () => { if (pref[k] === v) return; pref[k] = v; paint(); save(); run(); });
          b.dataset.v = String(v);
          sg.append(b);
        }
        paint();
        return sg;
      };
      // 海报：系列名、张数、署名和柔光底色；纯卡：以前那种没有字的版本
      opts.append(seg("style", [["poster", "海报"], ["plain", "纯卡"]]), seg("cols", [[2, "2 列"], [3, "3 列"]]));
      // 系列里有装评级盒的卡才给这个开关；关掉就只画卡面
      if (anySlab) {
        const tog = el("label", "wall-tog");
        const sw = Object.assign(el("input", "set-sw" + (SW_NATIVE ? "" : " fb")), { type: "checkbox", checked: !!pref.slab });
        sw.setAttribute("switch", "");
        sw.onchange = () => ((pref.slab = sw.checked), save(), run());
        tog.append(el("span", null, "评级盒"), sw);
        opts.append(tog);
      }
      body.append(el("h2", "sheet-h", `${name || "系列"} 长图`), pv, opts, note, foot);
      run();
    });
  }
  async function exportSeriesPack(name, cards, bEl) {
    if (!cards.length) return toast("这个系列没有卡");
    if (bEl) (bEl.disabled = true), bEl.classList.add("is-busy");
    try {
      const blob = await CF.forge.exportZip(cards.map((c) => c.id));
      const safe = (name || "series").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
      const fname = `${safe}.wtcg-set.zip`;
      const fObj = new File([blob], fname, { type: "application/zip" });
      if (navigator.canShare?.({ files: [fObj] })) {
        await navigator.share({ files: [fObj], title: `${name} 系列卡包（${cards.length} 张）` });
        toast(`已打包导出 ${cards.length} 张（${kb(blob.size)}）`); // 走分享和走下载一样都说一声
      } else {
        const u = URL.createObjectURL(blob);
        const a = Object.assign(el("a"), { href: u, download: fname });
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 2000);
        toast(`已打包导出 ${cards.length} 张（${kb(blob.size)}）`);
      }
    } catch (e) {
      if (e?.name !== "AbortError") toast("打包失败：" + (e?.message || e));
    } finally {
      if (bEl) (bEl.disabled = false), bEl.classList.remove("is-busy");
    }
  }
  function home() {
    const w = el("div");
    const cards = CF.forge.all();
    const hd = el("div", "big-hd");
    const tt = el("div");
    tt.append(el("span", "brand", "WAIFU TCG"), el("h1", null, "收藏"));
    const body = el("div");
    const fltWrap = el("div");
    const fltActive = () => !!(flt.q.trim() || flt.tag);
    const fBtn = btn(null, "search", "icon" + (flt.open || fltActive() ? " on" : ""), () => {
      flt.open = !flt.open;
      if (!flt.open && !fltActive()) fltWrap.replaceChildren();
      else paintList();
      fBtn.classList.toggle("on", flt.open || fltActive());
    });
    fBtn.setAttribute("aria-label", "搜索与筛选");
    const vBtn = btn(null, isBinder() ? "grid" : "book", "icon", () => {
      const next = isBinder() ? "grid" : "binder";
      store.set("cf.viewMode", next);
      vBtn.replaceChildren(icon(next === "binder" ? "grid" : "book"));
      paintList();
    });
    vBtn.setAttribute("aria-label", "切换网格与九宫格卡册");
    const shelfBtn = btn(null, "star", "icon", () => show(shelvesPage));
    shelfBtn.setAttribute("aria-label", "展示柜");
    const acts = el("div", "hd-acts");
    acts.append(shelfBtn, fBtn, vBtn, sortBtn());
    hd.append(tt, el("small", null, cards.length ? String(cards.length) : ""), acts);
    w.append(hd, fltWrap, body);
    const paintList = () => {
      fBtn.classList.toggle("on", flt.open || fltActive());
      if (flt.open || fltActive()) {
        if (!fltWrap.firstChild) fltWrap.append(makeFilterBar(cards, paintList));
        else {
          fltWrap.querySelectorAll(".flt-pill").forEach((p, idx) => {
            const keys = ["", "high", "slab", "spatial", ...(cards.some(isSealed) ? ["sealed"] : [])];
            p.classList.toggle("on", flt.tag === keys[idx]);
          });
        }
      } else fltWrap.replaceChildren();
      body.replaceChildren();
      const filtered = applyFilter(cards);
      if (!cards.length) { body.append(el("p", "empty", "还没有卡")); return; }
      if (!filtered.length) { body.append(el("p", "empty", "没有这样的卡")); return; }
      if (isBinder()) {
        const ordered = sortItems(filtered.map((card) => ({ card }))).map((x) => x.card);
        body.append(binderView(ordered, { key: "home" }));
        return;
      }
      if (fltActive() || choosing) { // 多选时一张张摊开，不收成一叠
        body.append(miniGrid(sortItems(filtered.map((card) => ({ card })))));
        return;
      }
      // 同一个系列（评级盒上的系列，或作品名）有两张以上就收成一叠，排在这个系列最前面那张的位置
      const by = new Map();
      for (const c of filtered) {
        const k = CF.forge.seriesOf(c);
        if (k) by.set(k, [...(by.get(k) || []), c]);
      }
      const items = [], seen = new Set();
      for (const c of filtered) {
        const k = CF.forge.seriesOf(c), g = k && by.get(k);
        if (g && g.length > 1) {
          if (seen.has(k)) continue;
          seen.add(k);
          items.push({ card: g[0], stack: { name: k, cards: g } });
        } else items.push({ card: c });
      }
      body.append(miniGrid(sortItems(items)));
    };
    paintList();
    // 闲着的时候先把收藏里（叠起来看不到的那些）的立绘解好，点开系列就不用在滑动中途解图
    if (!eco()) (window.requestIdleCallback || setTimeout)(() => CF.view.warm(cards), { timeout: 1500 });
    else setTimeout(restyleThumbs, 1200);
    return w;
  }
  // 一个系列的卡
  function seriesPage(name) {
    const w = el("div");
    const cards = CF.forge.all().filter((c) => CF.forge.seriesOf(c) === name);
    const body = el("div");
    const fltWrap = el("div");
    const fltActive = () => !!(flt.q.trim() || flt.tag);
    let shown = cards; // 现在画面上的卡（照筛选、排序）：长图照这个排
    // 长图、打包导出收进一颗分享（作者：顶栏太挤，系列名被挤成「BRO…」）
    const shareBtn = btn(null, "share", "icon", () => openSheet((sb, sh) => {
      sb.append(el("h2", "sheet-h", "分享这个系列"));
      const list = el("div", "menu-list");
      list.append(
        btn("截成长图", "image", "mrow", () => (sh.close(), setTimeout(() => wallSheet(name, shown), 300))),
        btn("打包导出（.wtcg-set.zip）", "download", "mrow", () => (sh.close(), exportSeriesPack(name, cards, shareBtn)))
      );
      sb.append(list);
    }));
    shareBtn.setAttribute("aria-label", "分享这个系列：长图或打包导出");
    const fBtn = btn(null, "search", "icon" + (flt.open || fltActive() ? " on" : ""), () => {
      flt.open = !flt.open;
      if (!flt.open && !fltActive()) fltWrap.replaceChildren();
      else paintList();
      fBtn.classList.toggle("on", flt.open || fltActive());
    });
    fBtn.setAttribute("aria-label", "搜索与筛选");
    const vBtn = btn(null, isBinder() ? "grid" : "book", "icon", () => {
      const next = isBinder() ? "grid" : "binder";
      store.set("cf.viewMode", next);
      vBtn.replaceChildren(icon(next === "binder" ? "grid" : "book"));
      paintList();
    });
    vBtn.setAttribute("aria-label", "切换网格与九宫格卡册");
    // 顶栏只放按钮；系列名放到下面一整行大标题，多长都完整显示，往下捲过了才在顶栏出现小标题（像 iPhone 的大标题）
    const hd = header(name, { right: [fBtn, shareBtn, vBtn, sortBtn()] });
    hd.classList.add("hd-fold");
    const big = el("div", "ser-hd");
    const meta = el("div", "ser-meta");
    meta.append(el("small", null, `${cards.length} 张`), btn("罕贵度表", null, "ghost ser-rr", () => show(() => realRarPage(name))));
    big.append(el("h1", null, name), meta);
    w.append(hd, big, fltWrap, body);
    const fold = () => hd.classList.toggle("show-t", big.getBoundingClientRect().bottom < hd.getBoundingClientRect().bottom);
    requestAnimationFrame(() => big.closest(".page")?.addEventListener("scroll", fold, { passive: true }));
    const paintList = () => {
      fBtn.classList.toggle("on", flt.open || fltActive());
      if (flt.open || fltActive()) {
        if (!fltWrap.firstChild) fltWrap.append(makeFilterBar(cards, paintList));
        else {
          fltWrap.querySelectorAll(".flt-pill").forEach((p, idx) => {
            const keys = ["", "high", "slab", "spatial", ...(cards.some(isSealed) ? ["sealed"] : [])];
            p.classList.toggle("on", flt.tag === keys[idx]);
          });
        }
      } else fltWrap.replaceChildren();
      body.replaceChildren();
      const filtered = applyFilter(cards);
      if (!filtered.length) { shown = []; body.append(el("p", "empty", "没有这样的卡")); return; }
      const ordered = sortItems(filtered.map((card) => ({ card })));
      shown = ordered.map((x) => x.card);
      if (isBinder()) body.append(binderView(ordered.map((x) => x.card), { key: "s:" + name }));
      else body.append(miniGrid(ordered));
    };
    paintList();
    return w;
  }

  // ── 实卡罕贵度表：一个系列一张，从高到低；右边是这个代号的特效音效档。改一格就存，删掉有 6 秒撤销，按住右边拖着排 ──
  function realRarPage(name) {
    const R = CF.util.realRar;
    const w = el("div");
    w.append(header(`${name} · 罕贵度表`));
    const sub = el("div", "set-sub");
    const sec = el("div", "set-sec");
    const box = el("div", "set-group rr-list");
    sec.append(el("h3", "set-h", "代号 · 特效音效"), box);
    let rows = R.get(name); // 刚加、还没打字的那一行 c 是空的，存的时候不算
    const save = () => (R.set(name, rows), bump());
    const dupOf = (x) => !!x.c && rows.some((y) => y !== x && y.c === x.c);
    const markDup = () => box.querySelectorAll(".rr-row").forEach((r) => r.classList.toggle("bad", dupOf(r._x)));
    const rowOf = (x) => {
      const r = el("div", "rr-row");
      r._x = x;
      const del = btn(null, "x", "icon rr-x", () => {
        const at = rows.indexOf(x);
        rows.splice(at, 1);
        save();
        paint();
        if (!x.c) return;
        toast(`删掉了 ${x.c}`, { ms: 6000, act: { label: "撤销", on: () => {
          const now = R.get(name);
          if (!now.some((y) => y.c === x.c)) now.splice(Math.min(at, now.length), 0, { c: x.c, fx: x.fx });
          R.set(name, now);
          bump();
          if (w.isConnected) (rows = R.get(name)), paint();
          toast("放回去了");
        } } });
      });
      del.setAttribute("aria-label", "删掉");
      const code = Object.assign(input(x.c, "代号"), { className: "rr-c", maxLength: 12, autocapitalize: "characters", autocomplete: "off", spellcheck: false });
      code.oninput = () => ((x.c = R.code(code.value)), markDup(), save());
      code.addEventListener("change", () => (code.value = x.c));
      const fx = el("select", "rr-fx");
      for (const k of [...CF.util.RARITY].reverse()) fx.append(Object.assign(el("option", null, k), { value: k, selected: k === x.fx }));
      fx.onchange = () => ((x.fx = fx.value), save());
      fx.setAttribute("aria-label", "特效音效");
      const grip = el("span", "rr-grip");
      grip.append(icon("grip"));
      grip.setAttribute("aria-label", "按住拖动排顺序");
      grip.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        grip.setPointerCapture?.(e.pointerId);
        r.classList.add("lift");
        const move = (ev) => {
          const at = [...box.children].indexOf(r), prev = box.children[at - 1], next = box.children[at + 1];
          if (prev && ev.clientY < prev.getBoundingClientRect().top + prev.offsetHeight / 2) box.insertBefore(r, prev);
          else if (next && ev.clientY > next.getBoundingClientRect().top + next.offsetHeight / 2) box.insertBefore(next, r);
        };
        const up = () => {
          grip.removeEventListener("pointermove", move);
          grip.removeEventListener("pointerup", up);
          grip.removeEventListener("pointercancel", up);
          r.classList.remove("lift");
          const next = [...box.children].map((n) => n._x);
          if (next.some((y, i) => y !== rows[i])) (rows = next), save();
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", up);
        grip.addEventListener("pointercancel", up);
      });
      r.append(del, code, fx, grip);
      return r;
    };
    const resetBtn = btn("改回内置", "undo", "ghost wide", () => {
      const was = R.reset(name);
      bump();
      rows = R.get(name);
      paint();
      toast("改回内置了", { ms: 6000, act: { label: "撤销", on: () => {
        if (was) R.set(name, was);
        bump();
        if (w.isConnected) (rows = R.get(name)), paint();
        toast("改回去了");
      } } });
    });
    const paint = () => {
      box.replaceChildren(...rows.map(rowOf));
      box.hidden = !rows.length;
      markDup();
      resetBtn.hidden = !(R.builtin(name) && R.own(name));
    };
    const add = btn("加一种", "plus", "ghost wide", () => {
      rows.push({ c: "", fx: "SR" });
      paint();
      box.lastChild?.querySelector("input")?.focus();
    });
    paint();
    sec.append(add, resetBtn);
    sub.append(sec);
    w.append(sub);
    return w;
  }

  // ── 抽卡：原作 / 原创 ──
  const draft = store.get("cf.draft") || { mode: "canon", work: "", name: "", theme: "", wish: "", rarity: "" };
  if (draft.pre == null) draft.pre = ""; // 名字前面的头衔（作者要的：「圣诞小鹿·Karina」）
  // 原作的「时期或状态」（focus，以前叫「侧重」）和「同人设定」（theme）是两格（作者：时期或状态去哪了？）
  if (draft.theme == null) draft.theme = "";
  if (draft.focus == null) draft.focus = "";
  draft.opts = CF.util.opts(draft.opts); // 上次选的照留
  const saveDraft = () => store.set("cf.draft", draft);
  const preIn = () => {
    const i = input(draft.pre, "头衔");
    i.oninput = () => ((draft.pre = i.value), saveDraft());
    return i;
  };
  function draw() {
    const w = el("div");
    w.append(header("抽一张"));
    const seg = el("div", "seg");
    const body = el("div", "form");
    const paint = () => {
      seg.querySelectorAll("button").forEach((b, i) => (b.classList.toggle("on", b.dataset.m === draft.mode), b.dataset.m === draft.mode && seg.style.setProperty("--i", i)));
      body.replaceChildren();
      if (draft.mode === "canon") {
        const wk = input(draft.work);
        const nm = input(draft.name, "角色");
        const fc = area(draft.theme, "不写就照原作", 2);
        wk.oninput = () => ((draft.work = wk.value), saveDraft());
        nm.oninput = () => ((draft.name = nm.value), saveDraft());
        fc.oninput = () => ((draft.theme = fc.value), saveDraft());
        const fo = input(draft.focus, "不写就照最主要的版本");
        fo.oninput = () => ((draft.focus = fo.value), saveDraft());
        // 角色前面一格头衔
        const nb = el("div", "name-in");
        nb.append(preIn(), el("span", null, "·"), nm);
        body.append(field("作品", wk), field("角色", nb), field("原作的时期或状态", fo), field("同人设定", fc));
      } else {
        // 原创也能自己定名字（头衔 · 名字，和原作一样）；不写就由模型起
        const on = input(draft.oname || "", "不写就由它起");
        on.oninput = () => ((draft.oname = on.value), saveDraft());
        const nb = el("div", "name-in");
        nb.append(preIn(), el("span", null, "·"), on);
        const ws = area(draft.wish, "想要什么样的", 6);
        ws.oninput = () => ((draft.wish = ws.value), saveDraft());
        // 导入文本（作者要的）：txt、md、json 都收，读进心愿；GBK 存的中文 txt 也认
        const tf = Object.assign(el("input"), { type: "file", accept: "text/*,.txt,.md,.json", hidden: true });
        tf.onchange = async () => {
          const f = tf.files[0];
          tf.value = "";
          if (!f) return;
          const buf = await f.arrayBuffer();
          let t;
          try {
            t = new TextDecoder("utf-8", { fatal: true }).decode(buf);
          } catch (e) {
            t = new TextDecoder("gb18030").decode(buf);
          }
          t = t.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim().slice(0, 30000);
          if (!t) return toast("这个文件是空的");
          draft.wish = draft.wish.trim() ? `${draft.wish.trim()}\n\n${t}` : t;
          saveDraft();
          ws.value = draft.wish;
          ws.dispatchEvent(new Event("input"));
          toast(`读进来 ${t.length} 字`);
        };
        // 联网搜索（作者要的）：开了就先照心愿搜世界观、用词，再写卡；用找资料那一格的模型
        const sx = el("div", "seg seg3 seg2");
        const paintSx = () => sx.querySelectorAll("button").forEach((b, i) => (b.classList.toggle("on", !!i === !!draft.osearch), !!i === !!draft.osearch && sx.style.setProperty("--i", i)));
        ["不搜索", "联网搜索"].forEach((label, i) => sx.append(btn(label, i ? "search" : null, "", () => ((draft.osearch = !!i), saveDraft(), paintSx()))));
        paintSx();
        const sf = el("div", "fld"); // 不用 label：点到字会按到第一颗
        sf.append(el("span", null, "世界观和用词"), sx);
        body.append(field("名字", nb), field("心愿", ws), btn("导入文本", "upload", "ghost wide", () => tf.click()), tf, sf);
      }
      if (store.get("cf.anyKind")) {
        const cs = el("div", "seg seg3");
        const curCast = () => (draft.cast === "male" || draft.cast === "monster" ? draft.cast : "");
        const paintCast = () => cs.querySelectorAll("button").forEach((b, i) => { const on = b.dataset.v === curCast(); b.classList.toggle("on", on); if (on) cs.style.setProperty("--i", i); });
        for (const [v, label] of [["", "女性"], ["male", "男性"], ["monster", "人外 / 怪兽"]]) {
          const b = btn(label, null, "", () => ((draft.cast = v), saveDraft(), paintCast()));
          b.dataset.v = v;
          cs.append(b);
        }
        paintCast();
        const cfld = el("div", "fld");
        cfld.append(el("span", null, "角色类型"), cs);
        body.append(cfld);
      }
      body.append(field("参考卡", refRow()));
      const rs = el("select");
      for (const r of ["", ...CF.util.RARITY]) rs.append(Object.assign(el("option", null, r || "由它定"), { value: r, selected: r === draft.rarity }));
      rs.onchange = () => ((draft.rarity = rs.value), saveDraft());
      body.append(field("稀有度", rs));
      body.append(tuneRow());
      body.append(
        draft.mode === "canon"
          ? btn("整理原作资料", "book", "primary wide", () => goNotes())
          : btn("生成", "sparkle", "primary wide", () => goMake({ mode: "original", wish: draft.wish, pre: draft.pre, search: !!draft.osearch, ...(String(draft.oname || "").trim() ? { lock: { name: draft.oname.trim() } } : {}) }))
      );
    };
    for (const [m, label] of [["canon", "原作"], ["original", "原创"]]) {
      const b = btn(label, null, "", () => ((draft.mode = m), saveDraft(), paint()));
      b.dataset.m = m;
      seg.append(b);
    }
    w.append(seg, body);
    paint();
    return w;
  }

  // ── 抽卡的选项：收起时是一行小签（选了什么），点开是底部面板 ──
  const tag = (ic, text, cls) => {
    const t = el("span", "t" + (cls ? " " + cls : ""));
    if (ic) t.append(icon(ic, ic === "heart" ? "fill" : ""));
    if (text != null) t.append(document.createTextNode(text));
    return t;
  };
  // 参考卡：从收藏里挑一张，新卡照它模仿，生成后归到它的系列
  function refRow() {
    const row = el("button", "tune");
    row.type = "button";
    const paint = () => {
      const c = draft.ref && CF.forge.get(draft.ref);
      if (draft.ref && !c) (draft.ref = ""), saveDraft();
      row.replaceChildren(icon("grid", "lead"));
      row.append(c ? el("span", "ref-name", CF.view.fullName(c)) : el("span", "ph", "不参考"));
      const ser = c && CF.forge.seriesOf(c);
      if (ser) row.append(el("span", "ref-ser", ser));
      row.append(icon("right", "more"));
    };
    row.onclick = () => openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", "参考卡"));
      const none = btn("不参考", "x", "wide" + (draft.ref ? "" : " primary"), () => ((draft.ref = ""), saveDraft(), paint(), sh.close()));
      const grid = el("div", "grid");
      CF.forge.all().forEach((c) => {
        const cell = el("div", "mini tap" + (c.id === draft.ref ? " picked" : ""));
        cell.style.aspectRatio = c.slab ? "80.3 / 135.8" : "5 / 7";
        cell.append(miniOf(c));
        cell.onclick = () => ((draft.ref = c.id), saveDraft(), paint(), sh.close());
        grid.append(cell);
      });
      new ResizeObserver(() => {
        const w = grid.querySelector(".mini")?.clientWidth;
        if (w) grid.style.setProperty("--k", (w / MINI_W).toFixed(4));
      }).observe(grid);
      body.append(none, grid);
    });
    paint();
    return row;
  }

  function tuneRow() {
    const row = el("button", "tune");
    row.type = "button";
    const paint = () => {
      const o = draft.opts;
      row.replaceChildren(icon("sliders", "lead"));
      const names = (a) => (a.length > 2 ? `${a.slice(0, 2).join("、")} 等${a.length}样` : a.join("、"));
      let any = false;
      if (o.prof !== "canon") (row.append(tag("sparkle", o.prof === "up" ? "稀有度拔高" : "稀有度不标", o.prof === "up" ? "gold" : "")), (any = true));
      if (o.fig) (row.append(tag("ruler", `${o.fig.h}cm · ${o.fig.kg}kg`)), (any = true));
      if (o.role) (row.append(tag("user", `你的${o.role}`)), (any = true));
      if (o.feel) (row.append(tag("heart", o.feel)), (any = true));
      const e = CF.util.effOpts(o);
      if (e.parts.length) (row.append(tag("body", names(e.parts))), (any = true));
      if (!any) row.append(el("span", "ph", "默认设定"));
      row.append(icon("right", "more"));
    };
    row.onclick = () => openOptions(() => (paint(), saveDraft()));
    paint();
    return row;
  }

  // 滑动条（体格用）
  function slider(label, min, max, value, onInput) {
    const box = el("div", "heat plain slide no-drag");
    const th = el("i", "thumb");
    box.append(th);
    box.tabIndex = 0;
    box.setAttribute("role", "slider");
    box.setAttribute("aria-label", label);
    box.setAttribute("aria-valuemin", min);
    box.setAttribute("aria-valuemax", max);
    let v = value;
    const paint = () => (box.style.setProperty("--f", (v - min) / (max - min)), box.setAttribute("aria-valuenow", v));
    box.set = (nv) => ((v = Math.min(max, Math.max(min, Math.round(nv)))), paint()); // 外面改了值（捏合缩放）只挪滑块，不回调
    const put = (nv) => {
      nv = Math.min(max, Math.max(min, Math.round(nv)));
      if (nv === v) return;
      v = nv;
      paint();
      onInput(v);
    };
    const at = (x) => {
      const r = box.getBoundingClientRect();
      put(min + Math.min(1, Math.max(0, (x - r.left - 14) / (r.width - 28))) * (max - min));
    };
    let id = null, x0 = 0, y0 = 0, held = false;
    const grab = (e) => ((held = true), box.setPointerCapture?.(e.pointerId), box.classList.add("on"));
    box.addEventListener("pointerdown", (e) => {
      id = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      held = false;
      if (e.pointerType !== "touch") (grab(e), at(e.clientX));
    });
    box.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      if (!held) {
        const dx = Math.abs(e.clientX - x0), dy = Math.abs(e.clientY - y0);
        if (dx < 4 || dx < dy) return;
        grab(e);
      }
      at(e.clientX);
    });
    const end = (e, tap) => {
      if (e.pointerId !== id) return;
      if (tap && !held && Math.abs(e.clientX - x0) < 8 && Math.abs(e.clientY - y0) < 8) at(e.clientX);
      id = null;
      held = false;
      box.classList.remove("on");
    };
    box.addEventListener("pointerup", (e) => end(e, true));
    box.addEventListener("pointercancel", (e) => end(e, false));
    box.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (d) (e.preventDefault(), put(v + d));
    });
    box.set = (nv) => ((v = nv), paint());
    paint();
    return box;
  }

  function openOptions(onClose) {
    const o = draft.opts;
    const U = CF.util;
    const changed = () => saveDraft();
    const build = (body) => {
      const sec = (label, ...kids) => {
        const s = el("section", "opt");
        s.append(el("h3", null, label), ...kids);
        body.append(s);
        return s;
      };
      // 档案稀有度
      const seg = el("div", "seg seg3");
      const paintSeg = () => seg.querySelectorAll("button").forEach((b, i) => (b.classList.toggle("on", b.dataset.v === o.prof), b.dataset.v === o.prof && seg.style.setProperty("--i", i)));
      for (const [v, label] of [["off", "不标"], ["canon", draft.mode === "canon" ? "照原作" : "照心愿"], ["up", "拔高"]]) {
        const b = btn(label, null, v === "up" ? "gold" : "", () => ((o.prof = v), paintSeg(), changed()));
        b.dataset.v = v;
        seg.append(b);
      }
      paintSeg();
      sec("档案稀有度", seg);
      // 体格：身高、体重
      let mem = o.fig ? { h: o.fig.h || 162, kg: o.fig.kg || 50 } : { h: 162, kg: 50 };
      const figSeg = el("div", "seg seg3 seg2");
      const figBox = el("div", "fig-box");
      const figHead = el("div", "fig-head");
      const shapeEl = el("b"), numsEl = el("span");
      figHead.append(shapeEl, numsEl);
      figBox.append(figHead);
      const paintHead = () => {
        const f = o.fig;
        shapeEl.textContent = U.shape(f);
        numsEl.textContent = f ? `${f.h} cm · ${f.kg} kg` : "";
      };
      const rows = [];
      const figRow = (k, label, min, max, get, set, show) => {
        const row = el("div", "fig-row");
        const v = el("span", "fig-v");
        const paint = () => {
          const x = get();
          track.set(x);
          v.textContent = show(x);
        };
        const track = slider(label, min, max, get(), (x) => (set(x), (mem = o.fig), paint(), paintHead(), changed()));
        row.append(el("span", "fig-k", label), track, v);
        rows.push(paint);
        figBox.append(row);
      };
      const R = U.FIG_RANGE;
      const F = () => o.fig || mem;
      figRow("h", "身高", R.h[0], R.h[1], () => F().h, (x) => (o.fig.h = x), (x) => `${x} cm`);
      figRow("kg", "体重", R.kg[0], R.kg[1], () => F().kg, (x) => (o.fig.kg = x), (x) => `${x} kg`);
      const paintFig = () => {
        const on = !!o.fig;
        figSeg.querySelectorAll("button").forEach((b, i) => (b.classList.toggle("on", (i === 1) === on), (i === 1) === on && figSeg.style.setProperty("--i", i)));
        figBox.hidden = !on;
        if (on) (rows.forEach((p) => p()), paintHead());
      };
      [[draft.mode === "canon" ? "照原作" : "照心愿", false], ["自己定", true]].forEach(([label, on]) => figSeg.append(btn(label, null, "", () => ((o.fig = on ? { ...mem } : null), paintFig(), changed()))));
      paintFig();
      sec("体格", figSeg, figBox);
      // 和你：只开放自定义输入（留空照原作/照心愿）
      const keep = draft.mode === "canon" ? "照原作" : "照心愿";
      const cells = el("div", "cells");
      const textCell = (label, key) => {
        const c = el("label", "cell");
        const i = Object.assign(el("input", "v"), { value: o[key] || "", placeholder: keep, maxLength: 20, enterKeyHint: "done", autocomplete: "off" });
        i.oninput = () => ((o[key] = i.value.trim()), changed());
        c.append(el("span", "k", label), i);
        return c;
      };
      // 代称跟着抽卡页选的角色类型走：女性她、男性他、人外它
      const ta = !store.get("cf.anyKind") ? "她" : draft.cast === "male" ? "他" : draft.cast === "monster" ? "它" : "她";
      cells.append(textCell(`${ta}是你的`, "role"), textCell(`${ta}对你`, "feel"));
      sec("和你", cells);
      const addChip = (box, onAdd) => {
        const a = btn("自己写", "plus", "chip add", () => {
          const f = el("form", "chip-in");
          const i = Object.assign(el("input"), { maxLength: 12, enterKeyHint: "done", autocomplete: "off" });
          const ok = btn(null, "check", "icon sm");
          ok.type = "submit";
          f.append(i, ok);
          const close = () => (f.replaceWith(a), a.classList.remove("gone"));
          f.onsubmit = (e) => {
            e.preventDefault();
            const v = i.value.replace(/[\s,，、。]+/g, "").slice(0, 12);
            close();
            if (v) onAdd(v);
          };
          i.onblur = () => setTimeout(() => f.isConnected && !f.contains(document.activeElement) && f.requestSubmit(), 0);
          a.replaceWith(f);
          i.focus();
        });
        box.append(a);
        return a;
      };
      // 一定要写的外貌特征：只开放自定义输入
      const parts = el("div", "chips");
      const partChip = (p) => {
        const c = btn(p, null, "chip on mine", () => {
          const i = o.parts.indexOf(p);
          if (i >= 0) o.parts.splice(i, 1);
          c.classList.add("gone");
          setTimeout(() => c.remove(), 280);
          changed();
        });
        return c;
      };
      for (const p of o.parts) parts.append(partChip(p));
      const addPart = addChip(parts, (v) => {
        if (!o.parts.includes(v)) {
          o.parts.push(v);
          const c = partChip(v);
          c.classList.add("new");
          addPart.before(c);
          changed();
        }
      });
      sec("一定要写的外貌", parts);
      body.append(btn("恢复默认", "undo", "ghost sm reset", () => {
        Object.assign(o, CF.util.opts({}));
        changed();
        body.replaceChildren();
        build(body);
        toast("恢复默认了");
      }));
    };
    openSheet(build, { onClose });
  }

  // 整理过的原作资料存起来（作者要的）：同一部作品、同一个角色、同样的侧重，下次直接用，不用再等它搜一遍。
  //   整理完就存一份，在核对页改过、按「照这份资料生成」时再存改过的；最多留 60 份，设置里可以删
  const lib = {
    key: (w, n, f) => [w, n, f].map((x) => String(x || "").trim()).join("|"),
    all: () => store.get("cf.notes") || [],
    get(w, n, f) {
      return this.all().find((x) => x.key === this.key(w, n, f));
    },
    put(notes, w, n, f) {
      const key = this.key(w, n, f);
      const list = this.all().filter((x) => x.key !== key);
      list.unshift({ key, work: String(w).trim(), name: String(n).trim(), focus: String(f || "").trim(), t: Date.now(), notes });
      store.set("cf.notes", list.slice(0, 60));
    },
    del(key) {
      store.set("cf.notes", this.all().filter((x) => x.key !== key));
    },
  };
  // 一张卡用过的原作资料：生成时存在卡上（source.notes）；以前的卡没存，到存的资料里照作品、角色找
  const notesOf = (card) => {
    const s = card.source || {};
    if (s.kind !== "canon") return null;
    if (s.notes?.data) return s.notes;
    const x = lib.all().find((x) => (x.focus || "") === (s.focus || "") && s.ask && s.ask.startsWith(`${x.work} · `) && s.ask.includes(x.name));
    return x ? { work: x.work, name: x.name, focus: x.focus || "", t: x.t, data: x.notes } : null;
  };
  const day = (t) => { const d = new Date(t); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`; };

  async function goNotes(fresh = false) {
    if (!draft.work.trim() || !draft.name.trim()) return toast("写上作品和角色");
    // 存过这个角色的资料：问要用存的，还是重新整理
    const saved = !fresh && lib.get(draft.work, draft.name, draft.focus); // 同一个角色、同一个时期或状态存一份原作资料；同人设定写卡时才用
    if (saved) {
      return openSheet((body, s) => {
        body.append(el("h3", "sheet-h", `${saved.name} 的资料`));
        const row = el("div", "art-menu");
        row.append(
          btn(`用存的资料（${day(saved.t)}）`, "book", "primary", () => (s.close(), setTimeout(() => show(() => notesPage(clone(saved.notes))), 320))),
          btn("重新整理", "refresh", "", () => (s.close(), setTimeout(() => goNotes(true), 320)))
        );
        body.append(row);
      });
    }
    const b = busy("整理原作资料");
    try {
      const n = await CF.forge.notes({ work: draft.work, name: draft.name, focus: draft.focus }, hooks(b)); // 找资料照时期或状态找，不管同人设定
      lib.put(n, draft.work, draft.name, draft.focus);
      b.done();
      show(() => notesPage(n));
    } catch (e) {
      b.done();
      if (e.name !== "AbortError") toast("没整理好：" + e.message);
    }
  }

  // ── 原作资料核对：每条可以改、删、加，标「没把握」的可以切换 ──
  function notesPage(n) {
    const w = el("div");
    w.append(header(`${n.name || draft.name}`));
    const meta = el("p", "meta", [n.work, n.version, n.age && `年龄：${n.age}`].filter(Boolean).join(" · "));
    w.append(meta);
    if (!n.known) w.append(el("p", "warn", "它不认识这个角色，资料得你自己补。"));
    // 二游里玩家扮演的主角（老师、指挥官、博士……）：填了，她对主角的感情就是对你的
    const me = input(n.player || "", "不是");
    me.oninput = () => (n.player = me.value.trim());
    w.append(field("你在原作里是", me));
    const box = el("div", "notes");
    const item = (list, it, i, rerender) => {
      const r = el("div", "note" + (it.fan ? " fan" : it.sure ? "" : " unsure"));
      const t = area(it.text, "", 1);
      t.oninput = () => (it.text = t.value);
      // 有把握 → 没把握 → 粉丝推测（不是官方数据）→ 有把握
      const sure = btn(null, it.fan ? "users" : it.sure ? "check" : "help", "icon sm", () => {
        if (it.fan) (delete it.fan, (it.sure = true));
        else if (it.sure) it.sure = false;
        else it.fan = true;
        rerender();
      });
      sure.title = it.fan ? "粉丝推测" : it.sure ? "有把握" : "没把握";
      const del = btn(null, "x", "icon sm", () => (list.splice(i, 1), rerender()));
      r.append(t, sure, del);
      return r;
    };
    const paint = () => {
      box.replaceChildren();
      for (const s of n.sections || []) {
        const sec = el("section");
        sec.append(el("h3", null, s.title));
        s.items.forEach((it, i) => sec.append(item(s.items, it, i, paint)));
        sec.append(btn("加一条", "plus", "ghost sm", () => (s.items.push({ text: "", sure: true }), paint())));
        box.append(sec);
      }
      const ts = el("section");
      ts.append(el("h3", null, "原作名词"));
      (n.terms ||= []).forEach((it, i) => {
        const r = el("div", "note term" + (it.sure ? "" : " unsure"));
        const col = el("div", "term-col");
        const nn = input(it.n, "名词");
        nn.oninput = () => (it.n = nn.value);
        const dd = area(it.d, "是什么", 1);
        dd.oninput = () => (it.d = dd.value);
        col.append(nn, dd);
        const sure = btn(null, it.sure ? "check" : "help", "icon sm", () => ((it.sure = !it.sure), paint()));
        sure.title = it.sure ? "有把握" : "没把握";
        r.append(col, sure, btn(null, "x", "icon sm", () => (n.terms.splice(i, 1), paint())));
        ts.append(r);
      });
      ts.append(btn("加一个", "plus", "ghost sm", () => (n.terms.push({ n: "", d: "", sure: true }), paint())));
      box.append(ts);
      const ls = el("section");
      ls.append(el("h3", null, "台词"));
      (n.lines ||= []).forEach((it, i) => ls.append(item(n.lines, it, i, paint)));
      ls.append(btn("加一句", "plus", "ghost sm", () => (n.lines.push({ text: "", sure: true }), paint())));
      box.append(ls);
    };
    paint();
    w.append(box);
    // 查资料时搜到的网页
    if (n.sources?.length) {
      const src = el("details", "srcs");
      src.append(el("summary", null, `搜到的来源（${n.sources.length}）`));
      for (const s of n.sources) {
        const a = Object.assign(el("a", null, s.title), { href: s.uri, target: "_blank", rel: "noopener noreferrer" });
        src.append(a);
      }
      w.append(src);
    } else if (!n.searched && CF.gemini.live("notes")) w.append(el("p", "meta", CF.gemini.canSearch(CF.gemini.use("notes").p, CF.gemini.use("notes").m) ? "这次没有搜索，内容是凭记忆写的。" : "这个模型不能联网搜索，内容是凭记忆写的。"));
    const cleaned = () => {
      const clean = clone(n);
      for (const s of clean.sections || []) s.items = s.items.filter((x) => x.text.trim());
      clean.lines = (clean.lines || []).filter((x) => x.text.trim());
      clean.terms = (clean.terms || []).filter((x) => x.n.trim());
      clean.player = String(clean.player || "").trim();
      return clean;
    };
    // 在这页改的东西随手存进「存的原作资料」：按返回离开也不会白改（以前只有按「照这份资料生成」才存）
    let saveT = 0;
    const saveSoon = () => (clearTimeout(saveT), (saveT = setTimeout(() => lib.put(cleaned(), draft.work, draft.name, draft.focus), 500)));
    w.addEventListener("input", saveSoon);
    w.addEventListener("click", (e) => e.target.closest?.("button") && saveSoon());
    w.append(btn("照这份资料生成", "sparkle", "primary wide sticky", () => {
      clearTimeout(saveT);
      const clean = cleaned();
      lib.put(clean, draft.work, draft.name, draft.focus); // 改过的也存
      goMake({ mode: "canon", work: draft.work, name: draft.name, focus: draft.focus, theme: draft.theme, pre: draft.pre, notes: clean });
    }));
    return w;
  }

  async function goMake(input) {
    if (input.mode === "original" && !String(input.wish || "").trim() && !input.lock?.name) return toast("先写名字或心愿");
    if (draft.rarity) input.lock = { ...(input.lock || {}), rarity: draft.rarity };
    input.opts = CF.util.opts(draft.opts);
    if (store.get("cf.anyKind") && (draft.cast === "male" || draft.cast === "monster")) input.cast = draft.cast;
    const ref = draft.ref && CF.forge.get(draft.ref);
    if (ref) input.ref = ref;
    const finish = (card, kept = false) => {
      const saved = CF.forge.anonymizePlayer ? CF.forge.anonymizePlayer(card) : card;
      CF.forge.put(saved);
      b.done();
      if (kept) toast("就用这版了");
      // 抽卡、核对页不留在堆栈里：堆栈变成「收藏 → 这张卡」，按返回直接回收藏。
      //   浏览器的上一页记录也跟着退回去（以前多留了几格，回到收藏后再滑一次返回没反应）
      const extra = stack.length - 2;
      stack.length = 1;
      stack.push(() => cardPage(saved.id, { fresh: true }));
      if (extra > 0) (skipPop = true), history.go(-extra);
      else if (extra < 0) history.pushState({ d: 2 }, "");
      render();
    };
    const b = busy(input.search ? "联网搜索" : "写卡", { onKeep: (c) => finish(c, true) });
    try {
      // 原创卡开了联网搜索：先照心愿搜世界观、用词（名字也带上，玩家写的名字可能就是要搜的）
      if (input.mode === "original" && input.search) input.world = await CF.forge.world({ wish: [input.lock?.name, input.wish].filter(Boolean).join("\n") }, hooks(b));
      const card = await CF.forge.make(input, hooks(b));
      if (!b.kept()) finish(card);
    } catch (e) {
      if (!b.kept()) {
        b.done();
        if (e.name !== "AbortError") toast("没生成好：" + e.message);
      }
    }
  }

  // ── 一张卡：拖着转、点一下翻面看卡背；右上「⋯」里是档案、编辑、改写、立绘、评级、导出、删除 ──
  // ── PSAC 评级盒：装进去 / 换评分 / 拿出来。系列当场建，评分下拉，英文名让模型起（可以自己改、可以重起），编号随机 ──
  function slabSheet(id) {
    const card = CF.forge.get(id);
    if (!card) return;
    const had = !!card.slab;
    const prev = card.slab || card.slabPrev || {};
    const sl = { grade: 10, cert: CF.forge.newCert(), label: "", series: card.from || "", ...prev };
    openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", had ? "评级盒" : "装进评级盒"));
      const pv = el("div", "slab-pv");
      const paint = () => pv.replaceChildren(CF.view.slab({ ...card, slab: sl }));
      body.append(pv);
      const cells = el("div", "cells");
      // 系列：下拉选已有的、不放系列、新建一个（当场打名字）
      const serCell = el("label", "cell");
      const serSel = el("select");
      const fillSer = () => {
        serSel.replaceChildren();
        for (const [v, t] of [["", "不放系列"], ...CF.util.series.all().map((n) => [n, n]), ["__new", "新建系列……"]]) serSel.append(Object.assign(el("option", null, t), { value: v, selected: v === sl.series }));
      };
      fillSer();
      const serV = el("span", "v");
      const paintSer = () => ((serV.textContent = sl.series || "不放系列"), serV.classList.toggle("ph", !sl.series));
      paintSer();
      const newRow = el("form", "cell");
      newRow.hidden = true;
      const newIn = Object.assign(input("", "系列名（英文）"), { className: "v", maxLength: 40, autocapitalize: "characters" });
      const newOk = btn(null, "check", "icon sm re");
      newOk.type = "submit";
      newRow.append(el("span", "k", "新系列"), newIn, newOk);
      newRow.onsubmit = (e) => {
        e.preventDefault();
        const n = CF.util.series.add(newIn.value);
        if (!n) return;
        sl.series = n;
        newRow.hidden = true;
        fillSer();
        paintSer();
        psaRows[0].ph();
        paint();
      };
      serSel.onchange = () => {
        if (serSel.value === "__new") return ((newRow.hidden = false), newIn.focus(), fillSer());
        sl.series = serSel.value;
        paintSer();
        psaRows[0].ph();
        paint();
      };
      serCell.append(el("span", "k", "系列"), serV, icon("down"), serSel);
      // 评分（CGC 锁定 PRISTINE 10）
      const grCell = el("label", "cell");
      const grSel = el("select");
      for (const [n, w] of CF.view.GRADES) grSel.append(Object.assign(el("option", null, `${w} ${n}`), { value: n, selected: n === +sl.grade }));
      const grV = el("span", "v", `${CF.view.gradeWord(sl.grade)} ${sl.grade}`);
      const grChev = icon("down");
      grSel.onchange = () => ((sl.grade = +grSel.value), (grV.textContent = `${CF.view.gradeWord(sl.grade)} ${sl.grade}`), paint());
      grCell.append(el("span", "k", "评分"), grV, grChev, grSel);
      // 标签上的英文名：可以自己改；转圈钮让模型重起（PSA / PSAC 样式）
      const lbCell = el("div", "cell");
      const lbIn = Object.assign(input(sl.label, "英文名"), { className: "v", maxLength: 48, autocapitalize: "characters" });
      lbIn.oninput = () => ((sl.label = lbIn.value.toUpperCase()), paint());
      const reLb = btn(null, "refresh", "icon sm re", async () => {
        reLb.disabled = true;
        reLb.classList.add("spin-ic");
        try {
          sl.label = await CF.forge.slabLabel(card);
          lbIn.value = sl.label;
          paint();
        } catch (err) {
          toast("没起好：" + err.message);
        }
        reLb.disabled = false;
        reLb.classList.remove("spin-ic");
      });
      lbCell.append(el("span", "k", "名字"), lbIn, reLb);
      // PSA / 原创标签的第一行（系列）和第三行（工艺）：自己写就照写，空着就照系列、稀有度自动排（作者：这两行以前改不了）
      const autoTop = () => `${new Date(card.created || Date.now()).getFullYear()} WAIFU TCG${sl.series ? " " + sl.series : ""}`.toUpperCase();
      const psaRows = [
        ["top", "系列行", autoTop],
        ["craft", "工艺行", () => String(card.realRar || card.rarity || "").toUpperCase() || "如 SSR FULL ART"],
      ].map(([k, label, ph]) => {
        const row = el("div", "cell");
        const inp = Object.assign(input(sl[k] || "", ph()), { className: "v", maxLength: 48, autocapitalize: "characters" });
        inp.oninput = () => {
          const t = inp.value.trim();
          if (t) sl[k] = inp.value;
          else delete sl[k];
          paint();
        };
        row.append(el("span", "k", label), inp);
        row.ph = () => (inp.placeholder = ph());
        return row;
      });
      // CGC 专属 4 行自定义标签（保留大小写，留空时自动用卡名/年份/系列/稀有度补全）
      const cgcRows = [
        ["cgc1", "第一行", card.name || "如 Spinerock Tyrant"],
        ["cgc2", "第二行", "如 Magic: The Gathering (2026)"],
        ["cgc3", "第三行", "如 Secrets of Strixhaven - 0287"],
        ["cgc4", "第四行", "如 Mythic Rare - Fracture Foil"],
      ].map(([k, label, ph]) => {
        const row = el("div", "cell");
        const inp = Object.assign(input(sl[k] || "", ph), { className: "v", maxLength: 48 });
        inp.oninput = () => ((sl[k] = inp.value), paint());
        row.append(el("span", "k", label), inp);
        return row;
      });
      // 编号：支持手动输入 8-10 位数字，也可点右侧随机重抽
      const ceCell = el("div", "cell");
      const ceIn = Object.assign(input(sl.cert, "8-10 位数字"), { className: "v", maxLength: 10, inputMode: "numeric" });
      ceIn.oninput = () => {
        const d = ceIn.value.replace(/\D/g, "").slice(0, 10);
        if (ceIn.value !== d) ceIn.value = d;
        if (d) sl.cert = d;
        paint();
      };
      ceCell.append(el("span", "k", "编号"), ceIn, btn(null, "refresh", "icon sm re", () => ((sl.cert = CF.forge.newCert()), (ceIn.value = sl.cert), paint())));
      // 壳：透明 / 白色 / 经典 PSA / CGC 10
      const lkCell = el("label", "cell");
      const lkSel = el("select");
      const lkLabel = (v) => (v === "white" ? "白色" : v === "psa" ? "经典 PSA" : v === "cgc" ? "CGC 10" : "透明");
      for (const [v, t] of [["", "透明"], ["white", "白色"], ["psa", "经典 PSA"], ["cgc", "CGC 10"]]) lkSel.append(Object.assign(el("option", null, t), { value: v, selected: v === (sl.look || "") }));
      const lkV = el("span", "v", lkLabel(sl.look));
      const syncLook = () => {
        const isCgc = sl.look === "cgc";
        grSel.disabled = isCgc;
        grSel.hidden = isCgc;
        grChev.hidden = isCgc;
        if (isCgc) {
          sl.grade = 10;
          grV.textContent = "PRISTINE 10";
        } else {
          grV.textContent = `${CF.view.gradeWord(sl.grade)} ${sl.grade}`;
        }
        lbCell.hidden = isCgc;
        for (const r of psaRows) r.hidden = isCgc;
        for (const r of cgcRows) r.hidden = !isCgc;
      };
      lkSel.onchange = () => {
        if (lkSel.value) sl.look = lkSel.value;
        else delete sl.look;
        lkV.textContent = lkLabel(sl.look);
        syncLook();
        paint();
      };
      lkCell.append(el("span", "k", "壳"), lkV, icon("down"), lkSel);
      cells.append(serCell, newRow, lkCell, grCell, psaRows[0], lbCell, psaRows[1], ...cgcRows, ceCell);
      body.append(cells);
      const save = () => {
        const now = CF.forge.get(id);
        const keepFrom = sl.series || now.from || "";
        const nextMeta = { ...now, ...(keepFrom ? { from: keepFrom } : {}) };
        CF.forge.put(CF.forge.normalize({ ...nextMeta, slab: { ...sl }, slabPrev: { ...sl } }, nextMeta));
        sh.close();
        toast(had ? "存好了" : "装进去了");
        setTimeout(() => render(0), 300);
      };
      body.append(btn(had ? "存好" : "装进去", "award", "primary wide", save));
      // 已经装着的：顶上「完成」等于存好（以前按「完成」改的东西全丢）；还没装的「完成」照旧是不装、收起
      if (had) sh.onDone = save;
      if (had) body.append(btn("拿出来", "x", "ghost slab-out", () => {
        const now = CF.forge.get(id);
        const keepFrom = now.slab?.series || now.from || "";
        const nextMeta = { ...now, ...(keepFrom ? { from: keepFrom } : {}) };
        CF.forge.put(CF.forge.normalize({ ...nextMeta, slab: null, slabPrev: { ...(now.slab || sl) } }, nextMeta));
        sh.close();
        toast("拿出来了");
        setTimeout(() => render(0), 300);
      }));
      syncLook();
      paint();
      if (!sl.label && sl.look !== "cgc" && !card.cleanFace) reLb.click(); // 第一次装：先让模型起英文名
    });
  }

  function cardPage(id, { fresh = false, sealed = false } = {}) {
    const card = CF.forge.get(id);
    const w = el("div");
    if (!card) return (w.append(header("找不到这张卡")), w);
    const bare = () => CF.view.bareOn();
    const eye = btn(null, bare() ? "eyeOff" : "eye", "icon", () => {
      store.set("cf.bare", !bare());
      CF.view.faceFlags();
      eye.replaceChildren(icon(bare() ? "eyeOff" : "eye"));
    });
    eye.setAttribute("aria-label", "显示或隐藏稀有度和作品名");
    const skillsOn = () => CF.view.skillsOn();
    const bolt = btn(null, skillsOn() ? "bolt" : "boltOff", "icon", () => {
      store.set("cf.skills", !skillsOn());
      CF.view.faceFlags();
      bolt.replaceChildren(icon(skillsOn() ? "bolt" : "boltOff"));
    });
    bolt.setAttribute("aria-label", "显示或隐藏技能");
    w.append(header(CF.view.fullName(card), { right: [bolt, eye, btn(null, "more", "icon", () => menu())] }));
    w.classList.add("cardview");
    const flip = el("div", "flip" + (fresh && !sealed ? " fresh" : "") + (sealed ? " is-sealed" : ""));
    const inner = el("div", "flip-in");
    const frontEl = card.slab ? CF.view.slab(card) : CF.view.front(card);
    let rearEl = card.slab ? CF.view.slab(card, { back: true }) : CF.view.reverse({ card });
    const spOn = !!card.spatial?.on;
    const spMode = store.get("cf.spMode") === "gyro" ? "gyro" : "drag";
    const held = CF.view.holder(frontEl, rearEl, { depth: card.slab ? 6.3 / 80.3 : 0.6 / 63.5, radius: card.slab ? 3.5 / 80.3 : 0.051, start: fresh || sealed ? 180 : 0, spatial: spOn, spatialMode: spMode });
    inner.append(held.el);
    flip.append(inner);
    if (fresh && !sealed) setTimeout(() => { if (w.isConnected) (CF.sfx?.reveal(CF.forge.fxRare(card)), held.spin(-180)); }, 520);
    if (sealed) {
      // ── 撕卡包开包仪式 ──
      //   卡包：深紫黑压纹铝箔 + 上下锯齿热封 + 斜向镭射带 + 鎏金徽记，平时轻轻浮着、跟着手指微微倾斜、扫光掠过。
      //   撕：横着划（或点一下）。划的时候顶条跟着掀起、撕口透出稀有度颜色的光，越高档光越强；撕开瞬间火花沿撕口迸出。
      //   出卡：SSR 起卡包先抖一下蓄力；卡从撕口里被抽出来（卡往上、包往下，撕口以下的部分一直藏在包里），
      //   边抽边放大落到卡页的位置，包随即落下淡出；卡翻到正面时按稀有度放光（光晕、冲击环、光芒、粒子，SP 起白闪）。
      //   全程只动 transform / opacity（抽卡那段每帧同时算位置和撕口裁切，保证卡永远不会穿到包前面）。
      const fxRare = CF.forge.fxRare(card); // 光和声音：实卡罕贵度 → 纯净卡 SEC → 本体稀有度
      const tier = CF.view.tierOf(fxRare);
      const rc = CF.view.rclass(fxRare);
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const stage = el("div", `pack-stage ${rc}`);
      stage.style.setProperty("--tier", tier);
      CF.sfx?.warm?.([["tear", tier], ["reveal", fxRare]]);
      const backdrop = el("div", "pack-backdrop");
      const anchor = el("div", "pack-anchor");
      const float = el("div", "pack-float");
      const tilt = el("div", "pack-tilt");
      const foil = el("div", "pack-foil");
      const { lid: top, inner: wall, body } = packParts();
      const beam = el("i", "pk-beam");
      const sparks = el("div", "pk-sparks");
      // 包里那张卡（卡背朝外，和爽一爽同一套）：约包宽 87%，藏在包身后面、顶端贴着撕口。抽卡时先抽这张小的（只动 transform，
      //   包身本来就盖在它前面，不用裁切），整张出了包再换成真的大卡飞到卡页的位置
      const inside = el("div", "pk-card" + (card.slab ? " is-slab" : ""));
      inside.append(card.slab ? CF.view.slab(card, { mini: true, back: true }) : CF.view.reverse({ mini: true, card }));
      foil.append(wall, inside, beam, body, top, sparks);
      tilt.append(foil);
      float.append(tilt);
      anchor.append(float);
      const hint = el("div", "pack-hint", "横着划开封口 · 或点一下");
      stage.append(backdrop, anchor, hint);
      pkGate(stage);

      let ripped = false, drag = null, tiltRaf = 0, tx = 0, ty = 0, tearRaf = 0, tearP = 0;
      // 撕的进度 --tear 一帧只写一次（和倾斜一样合并到 rAF）
      const setTear = (p) => {
        tearP = p;
        if (tearRaf) return;
        tearRaf = requestAnimationFrame(() => ((tearRaf = 0), !ripped && stage.style.setProperty("--tear", tearP.toFixed(3))));
      };
      // 手指 / 鼠标让卡包微微倾斜（rAF 合并，一帧只写一次）
      const setTilt = (x, y) => {
        tx = x; ty = y;
        if (tiltRaf) return;
        tiltRaf = requestAnimationFrame(() => {
          tiltRaf = 0;
          tilt.style.setProperty("--px", tx.toFixed(3));
          tilt.style.setProperty("--py", ty.toFixed(3));
        });
      };
      const tiltFrom = (e) => {
        const r = drag?.r || anchor.getBoundingClientRect(); // 撕的时候用按下时量好的位置，不每次读版面
        if (!r.width) return;
        setTilt(Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2)), Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2)));
      };
      const sparkBurst = () => {
        const n = 14 + tier * 3;
        for (let i = 0; i < n; i++) {
          const s = el("i", "pk-spark" + (i % 3 === 0 ? " gold" : i % 3 === 1 ? " hue" : ""));
          const a = -72 + Math.random() * 144; // 大致朝上、向两边散开
          s.style.cssText = `left:${(6 + Math.random() * 88).toFixed(1)}%;--a:${a.toFixed(1)}deg;--l:${(14 + Math.random() * 26 + tier * 1.6).toFixed(1)}cqw;--d:${(Math.random() * 0.12).toFixed(3)}s;--t:${(0.5 + Math.random() * 0.35).toFixed(2)}s`;
          sparks.append(s);
        }
      };
      const unveil = () => {
        if (calm || !w.isConnected) return;
        const fx = el("div", `uv ${rc}`);
        fx.style.setProperty("--tier", tier);
        fx.append(el("i", "uv-glow"));
        if (tier >= 3) fx.append(el("i", "uv-rays"));
        const rings = tier >= 5 ? 3 : tier >= 2 ? 2 : 1;
        for (let i = 0; i < rings; i++) {
          const r = el("i", "uv-ring" + (tier >= 7 ? " prism" : ""));
          r.style.animationDelay = (0.06 + i * 0.13).toFixed(2) + "s";
          fx.append(r);
        }
        const n = [8, 10, 14, 20, 26, 30, 36, 40, 46][Math.max(0, Math.min(8, tier))];
        const fw = flip.offsetWidth || 320;
        for (let i = 0; i < n; i++) {
          const p = el("i", "uv-p" + (i % 4 === 0 ? " gold" : ""));
          const a = Math.random() * 360;
          p.style.cssText = `--a:${a.toFixed(1)}deg;--l:${(fw * (0.42 + Math.random() * 0.45)).toFixed(0)}px;--s:${(0.6 + Math.random() * 0.9).toFixed(2)};--d:${(0.05 + Math.random() * 0.25).toFixed(2)}s`;
          fx.append(p);
        }
        flip.classList.add("uv-on");
        flip.append(fx);
        if (tier >= 6) {
          const flash = el("div", "uv-flash" + (tier >= 7 ? " prism" : ""));
          w.append(flash);
          setTimeout(() => flash.remove(), 900);
        }
        setTimeout(() => (fx.remove(), flip.classList.remove("uv-on")), 3400);
      };
      const finish = () => {
        flip.classList.remove("is-sealed");
        flip.style.transform = flip.style.transformOrigin = flip.style.clipPath = flip.style.webkitClipPath = "";
        if (!w.isConnected) return;
        CF.sfx?.reveal(fxRare); // 实卡罕贵度 → 纯净卡 SEC → 本体稀有度
        held.spin(-180);
        setTimeout(unveil, 140);
        // 小图等整段演出放完再画（canvas 画图很吃主线程，放在翻面时画会掉帧）
        setTimeout(() => thumbNow(card), 3700); // 出卡光效 3.4 秒才收完
      };
      // 抽卡分两段（全用 WAAPI 只动 transform / opacity，交给合成器跑，不每帧改样式、不裁切）：
      //   ① 包里那张小卡（约包宽 87%，和实物一样比包窄）从撕口竖着整张抽出来，包同时往下沉；
      //   ② 整张出包那一刻换成真的大卡（同样位置、同样大小），从那里放大飞到卡页的位置，包继续往下掉、淡掉。
      //   以前是一边抽一边放大，卡还没出包就比包宽（作者截图），而且出包前每帧裁切整张 3D 大卡，很吃力
      const pull = () => {
        if (!w.isConnected) return;
        stage.classList.remove("charging");
        stage.classList.add("pulling");
        CF.sfx?.pull(tier);
        const F = flip.getBoundingClientRect();
        const R = inner.getBoundingClientRect(); // 卡本身（出框的卡 .flip 上面多留了空，量里面那层）
        const C = inside.getBoundingClientRect();
        const A = anchor.getBoundingClientRect();
        const ch = inside.offsetHeight;
        if (!F.width || !R.width || !C.width || !ch) return (stage.classList.add("done"), finish(), setTimeout(() => stage.remove(), 700));
        const k = C.height / ch; // 包里的坐标 → 屏幕
        const up = ch * 1.04; // 抽到卡底离开撕口一点
        // 抽完时卡顶落在卡页的卡顶（之后只剩放大），够不着就让包往下沉来补；包不往上走
        const drop = Math.max(0, Math.max(R.top, 8) - (C.top - up * k));
        const TA = 560, TB = 520;
        const pullA = inside.animate([{ transform: "translate3d(0, 0, 0)" }, { transform: `translate3d(0, ${(-up).toFixed(1)}px, 0)` }],
          { duration: TA, easing: "cubic-bezier(0.42, 0, 0.25, 1)", fill: "forwards" });
        const oA = TA / (TA + TB);
        const sink = anchor.animate([
          // 包和卡用同一条缓动：卡在屏幕上只会一路往上走到卡页的卡顶，不会半路冲出画面；卡出包时包刚好停住，再往下掉、淡掉
          { transform: "translate3d(0, 0, 0)", opacity: 1, easing: "cubic-bezier(0.42, 0, 0.25, 1)" },
          { transform: `translate3d(0, ${drop.toFixed(1)}px, 0)`, opacity: 1, offset: oA, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)" },
          { transform: `translate3d(0, ${(drop + A.height * 0.45).toFixed(1)}px, 0)`, opacity: 0 },
        ], { duration: TA + TB, fill: "forwards" });
        let handed = false;
        const handoff = () => {
          if (handed || !w.isConnected) return;
          handed = true;
          const M = inside.getBoundingClientRect();
          const s = M.width / R.width;
          flip.style.transformOrigin = `${(R.left - F.left).toFixed(2)}px ${(R.top - F.top).toFixed(2)}px`;
          flip.classList.add("pulling");
          inside.style.visibility = "hidden";
          stage.classList.add("done");
          const fly = flip.animate([
            { transform: `translate3d(${(M.left - R.left).toFixed(2)}px, ${(M.top - R.top).toFixed(2)}px, 0) scale(${s.toFixed(4)})` },
            { transform: "translate3d(0, 0, 0) scale(1)" },
          ], { duration: TB, easing: "cubic-bezier(0.25, 0.9, 0.3, 1)" });
          const end = () => {
            sink.cancel();
            anchor.style.opacity = "0";
            flip.style.transformOrigin = "";
            finish();
            setTimeout(() => (stage.remove(), flip.classList.remove("pulling")), 520);
          };
          fly.finished.then(end, end);
        };
        pullA.finished.then(handoff, handoff);
      };
      const rip = () => {
        if (ripped || stage.classList.contains("pk-wait")) return;
        ripped = true;
        // 浮动停在半路会带着一点点歪（±0.6°）：慢慢放回原位，抽出来的小卡才和大卡对得齐
        const fm = getComputedStyle(float).transform;
        float.style.animation = "none";
        float.style.transform = fm === "none" ? "" : fm;
        float.offsetWidth;
        float.style.transition = "transform 0.3s var(--out)";
        float.style.transform = "none";
        stage.classList.remove("dragging");
        stage.style.setProperty("--tear", "1");
        stage.classList.add("ripping");
        setTilt(0, 0);
        CF.sfx?.tear(tier);
        if (!calm) anchor.prepend(packBurst(tier, rc));
        unsealCard(card.id);
        if (calm) {
          stage.classList.add("done");
          flip.classList.remove("is-sealed");
          setTimeout(() => (finish(), stage.remove()), 450);
          return;
        }
        sparkBurst();
        // SSR 起：卡包先抖一下、光越来越强（蓄力），再出卡
        const charge = tier >= 3 ? 320 + Math.min(5, tier - 3) * 60 : 0;
        if (charge) setTimeout(() => (stage.classList.add("charging"), CF.sfx?.charge(tier, (charge + 40) / 1000)), 260);
        setTimeout(pull, 300 + charge);
      };
      foil.addEventListener("pointerdown", (e) => {
        if (ripped || stage.classList.contains("pk-wait")) return;
        drag = { x: e.clientX, w: foil.offsetWidth || 260, moved: false, r: anchor.getBoundingClientRect() };
        CF.sfx?.crinkle();
        CF.sfx?.scrubReset?.();
        stage.classList.add("dragging");
        foil.setPointerCapture(e.pointerId);
      });
      foil.addEventListener("pointermove", (e) => {
        if (!drag || ripped) return;
        const dx = Math.abs(e.clientX - drag.x);
        if (dx > 8) drag.moved = true;
        const p = Math.min(1, dx / (drag.w * 0.58));
        setTear(p);
        tiltFrom(e);
        if (drag.moved) CF.sfx?.scrub?.(p / 0.82);
        if (p >= 0.82) rip();
      });
      foil.addEventListener("pointerup", () => {
        if (!drag || ripped) return;
        const wasTap = !drag.moved;
        drag = null;
        stage.classList.remove("dragging");
        setTilt(0, 0);
        if (wasTap) rip();
        else setTear(0);
      });
      foil.addEventListener("pointercancel", () => {
        drag = null;
        stage.classList.remove("dragging");
        setTilt(0, 0);
        if (!ripped) setTear(0);
      });
      // 鼠标悬停也会倾斜（手机上手指按着时才有 pointermove）
      stage.addEventListener("pointermove", (e) => { if (!drag && !ripped && e.pointerType === "mouse") tiltFrom(e); });
      stage.addEventListener("pointerleave", () => { if (!drag && !ripped) setTilt(0, 0); });
      w.append(stage);
    }
    // iPhone Safari 陀螺仪模式需要用户点一次按钮才能授权访问陀螺仪；手指把玩模式不弹此按钮
    let gyroBtn = null;
    if (spOn && spMode !== "drag" && CF.view.gyroNeedPerm?.()) {
      gyroBtn = btn("开启陀螺仪", "compass", "gyro-pill", async () => {
        const res = await held.enableGyro();
        if (res === "ok") gyroBtn.remove();
        else toast("没拿到陀螺仪权限，用手指拖吧");
      });
    }
    const acts = el("div", "acts");
    const file = Object.assign(el("input"), { type: "file", accept: "image/*", hidden: true });
    // 换了图：超大图先自动瘦身再存，位置大小回到预设，直接进「调整立绘」（无叠页动画省内存）
    file.onchange = artPick(async () => {
      const f = file.files[0];
      file.value = "";
      if (!f) return;
      const b = await slimPick(f, 2048);
      await CF.art.put(card.id, b);
      const c = CF.forge.get(card.id);
      delete c.artFit;
      CF.forge.put(c);
      show(() => artPage(card.id), { still: true });
    });
    // 立绘：还没有就直接选图；有了就问要换一张、调位置还是拿掉
    // 出框卡的背景（作者要的：人物自己抠好，背景另外上传）：铺满卡里面，人物照样出框
    const bgFile = Object.assign(el("input"), { type: "file", accept: "image/*", hidden: true });
    bgFile.onchange = artPick(async () => {
      const f = bgFile.files[0];
      bgFile.value = "";
      if (!f) return;
      const b = await slimPick(f, 2048);
      await CF.art.put(CF.view.BG(card.id), b);
      const c = CF.forge.get(card.id);
      delete c.bgFit; // 换了背景：位置、大小回到预设
      CF.forge.put(c); // 收藏记一笔改过（留着的旧页重新搭）
      show(() => artPage(card.id, { mode: "bg" }), { still: true }); // 直接进调整，切在「背景」
    });
    // 烫金签名（作者要的：自己做好的签名图盖在卡面上）：另外上传，规则和背景一样，换了直接进调整、切在「签名」
    const signFile = Object.assign(el("input"), { type: "file", accept: "image/*", hidden: true });
    signFile.onchange = artPick(async () => {
      const f = signFile.files[0];
      signFile.value = "";
      if (!f) return;
      const b = await slimPick(f, 1200);
      await CF.art.put(CF.view.SIGN(card.id), b);
      const c = CF.forge.get(card.id);
      delete c.signFit; // 换了签名：位置、大小回到预设
      CF.forge.put(c);
      show(() => artPage(card.id, { mode: "sign" }), { still: true });
    });
    // 拿掉立绘、背景、签名：跟删卡一样直接拿掉、底下给 6 秒「撤销」（原图先留在手上，撤销就原样放回去，位置也回来）
    const takeOff = async (s, keys, fitKeys) => {
      const blobs = await Promise.all(keys.map((k) => (CF.art.get ? CF.art.get(k) : null)));
      const before = CF.forge.get(card.id) || {};
      const oldFits = Object.fromEntries(fitKeys.filter((k) => k in before).map((k) => [k, before[k]]));
      for (const k of keys) await CF.art.del(k);
      const c = CF.forge.get(card.id);
      if (c) (fitKeys.forEach((k) => delete c[k]), CF.forge.put(c));
      s.close();
      const onCard = () => cur?.querySelector(".flip") && stack.length && render();
      toast("拿掉了", {
        ms: 6000,
        act: blobs.some(Boolean) && {
          label: "撤销",
          on: async () => {
            for (let i = 0; i < keys.length; i++) if (blobs[i]) await CF.art.put(keys[i], blobs[i]);
            const now = CF.forge.get(card.id);
            if (now) (Object.assign(now, oldFits), CF.forge.put(now));
            toast("放回去了");
            onCard();
          },
        },
      });
      setTimeout(onCard, 300);
    };
    const artBtn = () => Promise.all([CF.art.url(card.id), CF.view.artKind(card), CF.art.url(CF.view.BG(card.id)), CF.art.url(CF.view.SIGN(card.id))]).then(([u, kind, bg, sign]) => {
      if (!u) return file.click();
      openSheet((body, s) => {
        const row = el("div", "art-menu");
        row.append(
          btn("换一张", "image", "", () => (file.click(), s.close())),
          btn("调位置和大小", "move", "", () => (s.close(), setTimeout(() => show(() => artPage(card.id), { still: true }), 260))),
          btn(card.spatial?.on ? "空间场景（已开启）" : "空间场景", "layers", "", () => (s.close(), setTimeout(() => show(() => spatialPage(card.id), { still: true }), 260))),
          ...(kind === "pop" || bg || card.cleanFace ? [btn(bg ? "换背景" : "加背景", "image", "", () => (bgFile.click(), s.close()))] : []),
          ...(bg ? [btn("拿掉背景", "trash", "ghost", () => takeOff(s, [CF.view.BG(card.id)], ["bgFit"]))] : []),
          btn(sign ? "换签名" : "加签名", "pencil", "", () => (signFile.click(), s.close())),
          ...(sign ? [btn("拿掉签名", "trash", "ghost", () => takeOff(s, [CF.view.SIGN(card.id)], ["signFit"]))] : []),
          btn("拿掉立绘", "trash", "ghost", () => takeOff(s, [card.id, CF.view.BG(card.id)], ["artFit", "bgFit"])) // 背景是跟着出框人物用的，一起拿掉
        );
        body.append(row);
      });
    });
    // 「⋯」打开的面板：一格一个，删除另起一行；点了先收面板再做（面板收起 0.42 秒）
    const later = (s, fn) => (s.close(), setTimeout(fn, 320));
    // 「⋯」打开的面板（作者：太臃肿了）：上面两排小格子（一排四个），下面一组清单（分享、用资料抽新卡、删除）
    // 卡背挑一张：换好就把卡转到背面给你看
    const backFile = Object.assign(el("input"), { type: "file", accept: "image/*", hidden: true });
    const useBack = (k) => {
      const c = CF.forge.get(card.id);
      if (!c) return;
      if (k) c.back = k;
      else delete c.back; // 跟随默认
      CF.forge.put(c);
      if (k) card.back = k;
      else delete card.back;
      const nr = card.slab ? CF.view.slab(card, { back: true }) : CF.view.reverse({ card });
      held.setRear(nr);
      rearEl = nr;
      if (held.showing() === "front") held.spin(180);
    };
    // 卡页里上传的收进卡背库（同一张图只存一份），这张卡就用它
    backFile.onchange = artPick(async () => {
      const f = backFile.files[0];
      backFile.value = "";
      if (!f) return;
      const b = await slimPick(f, 2048);
      const { id, dup } = await CF.backs.add(b, { n: CF.backs.fileName(f) });
      if (dup) toast("卡背库里已经有这张，直接用了");
      useBack(CF.backs.ref(id));
    });
    const backSheet = async () => {
      const own = card.back === "own" && (await CF.art.url(card.id + "#back"));
      openSheet((body, sh) => {
        body.append(el("h2", "sheet-h", "卡背"));
        const now = card.back || "";
        const grid = el("div", "back-pick");
        const opt = (k, name, view, on) => {
          const b = el("button", "back-opt" + (k === now ? " on" : ""));
          b.type = "button";
          b.append(view, el("span", null, name));
          b.onclick = on;
          grid.append(b);
        };
        const pick = (k) => () => (sh.close(), setTimeout(() => useBack(k), 200));
        opt("", "跟随默认", CF.view.reverse({ mini: true }), pick(""));
        for (const b of CF.view.BACKS) opt(b.k, CF.backs.name(b.k), CF.view.reverse({ mini: true, k: b.k }), pick(b.k));
        for (const x of CF.backs.list()) opt(CF.backs.ref(x.id), CF.backs.name(CF.backs.ref(x.id)), CF.view.reverse({ mini: true, k: CF.backs.ref(x.id) }), pick(CF.backs.ref(x.id)));
        if (own) opt("own", "自己的", CF.view.reverse({ mini: true, card: { id: card.id, back: "own" } }), pick("own"));
        const up = el("div", "back-up");
        up.append(icon("plus"));
        opt(null, "上传", up, () => (sh.close(), backFile.click()));
        body.append(grid, btn("卡背库", "layers", "wide ghost", () => later(sh, () => show(backLibPage))));
      });
    };
    const menu = () => openSheet((body, s) => {
      const tile = (label, ic, on, { cls = "", sub = "" } = {}) => {
        const b = btn(label, ic, "tile" + (cls ? " " + cls : ""), on);
        if (sub) b.append(el("span", "tile-sub", sub));
        return b;
      };
      const nt = notesOf(card);
      const grid = el("div", "menu-grid");
      grid.append(
        tile("档案", "book", () => later(s, () => show(() => profilePage(card.id)))),
        tile("编辑", "pencil", () => later(s, () => show(() => editPage(card.id)))),
        tile("立绘", "image", () => later(s, artBtn)),
        tile("卡面工艺", "sparkle", () => later(s, () => foilSheet(card.id)), { sub: CF.view.craftSummary(card) }),
        tile("空间场景", "layers", () => later(s, () => show(() => spatialPage(card.id))), { sub: card.spatial?.on ? "已开启" : "" }),
        tile("评级盒", "award", () => later(s, () => slabSheet(card.id)), { sub: slabTag(card.slab) }),
        tile("换卡背", "flip", () => later(s, backSheet)),
        tile("制作海报", "share", () => later(s, () => show(() => sharePage(card.id)))),
        tile("展示柜", "star", () => later(s, () => shelfPick(card.id)), { sub: CF.shelves.of(card.id).map((x) => x.n).join("、") }),
        tile("高清保存", "image", () => later(s, () => hdSheet(card.id)), { cls: "accent" }),
        tile("导出卡牌", "download", () => later(s, () => exportSheet(card.id))),
        tile("复制一张", "copy", async () => {
          if (copying) return; // 立绘大的话复制要一下子，连按两下不会多出一张
          copying = true;
          toast("正在复制…", { hold: true });
          const c = await CF.forge.copy(card.id).catch((e) => (toast("没复制好：" + e.message), null)).finally(() => (copying = false));
          if (!c) return;
          s.close();
          toast("复制好了");
          setTimeout(() => show(() => cardPage(c.id)), 320);
        }),
        ...(nt ? [tile("同资料抽卡", "wand", () => later(s, () => {
          lib.put(clone(nt.data), nt.work, nt.name, nt.focus || "");
          // 抽卡页上原本写到一半的会被换掉：给 6 秒撤销，换回原来的
          const was = clone(draft);
          const lost = (was.pre || was.theme || "").trim() || (was.mode === "canon" && was.work && (was.work !== nt.work || was.name !== nt.name));
          Object.assign(draft, { mode: "canon", work: nt.work, name: nt.name, focus: nt.focus || "", pre: "", theme: "" });
          saveDraft();
          show(draw);
          if (lost) toast("抽卡页换成这张的资料了", { ms: 6000, act: { label: "换回来", on: () => (Object.assign(draft, was), saveDraft(), stack.at(-1) === draw && render(0), toast("换回原来的了")) } });
        }))] : []),
        // 删除不再先问：直接删，底下出现「撤销」，6 秒内按了就原样放回去（立绘也还在）
        tile("删除", "trash", () => {
          const del = CF.forge.removeSoft ? CF.forge.removeSoft(card.id) : (CF.forge.remove(card.id), null);
          s.close();
          setTimeout(back, 320);
          toast(`删掉了「${card.name || "这张卡"}」`, {
            ms: 6000,
            act: del && {
              label: "撤销",
              on: () => {
                if (!del.undo()) return;
                toast("放回去了");
                // 收藏、系列页当场重画，捲到的位置不变
                if (cur && !cur.querySelector(".flip")) {
                  const y = cur.scrollTop;
                  calm = true;
                  try { render(0); } finally { calm = false; }
                  cur.scrollTop = y;
                }
              },
            },
          });
        }, { cls: "danger" })
      );
      body.append(grid);
    });
    w.append(flip, ...(gyroBtn ? [gyroBtn] : []), file, bgFile, signFile, backFile);
    // 打开了完整的卡，闲下来就画一张静态小图存起来（节能模式的收藏用；Safari 无 requestIdleCallback，等转场与立绘解码完再画）
    //   撕包的卡在撕开以后才画（finish 里）；刚抽到的卡等翻面亮相、光环放完才画，不然正好压在翻面上掉帧
    if (sealed) {}
    else if (fresh) setTimeout(() => thumbNow(card), 3800);
    else if (window.requestIdleCallback) window.requestIdleCallback(() => thumbNow(card), { timeout: 2000 });
    else setTimeout(() => thumbNow(card), 700);
    // 翻面亮相、撕包只播一次：卡页不留在 kept 里，从空间场景、编辑页回来会重新搭这页，
    //   所以把堆栈里这一格换成普通卡页（还没撕开的照样是卡包）
    if ((fresh || sealed) && stack.length) stack[stack.length - 1] = () => cardPage(id, { sealed: isSealed({ id }) });
    return w;
  }

  // 卡面工艺：卡面模式（标准 / 纯净自绘）、边框工艺（默认 / 碎镜镭射）、破框方式（顶部 / 全向 / 破内框 / 关闭）+ 全卡镭射镀膜
  function foilSheet(id) {
    const card = CF.forge.get(id);
    if (!card) return;
    let dirty = false;
    const patch = (fn) => {
      const now = CF.forge.get(id);
      if (!now) return null;
      const next = { ...now };
      fn(next);
      const saved = CF.forge.normalize(next, next);
      CF.forge.put(saved);
      dirty = true;
      paintPv(saved);
      return saved;
    };
    // 面板最上面一张小卡：每点一个选项就照新的样子重画，不用关掉面板才看得到效果
    const pv = el("div", "mini craft-pv");
    pv.style.setProperty("--k", (112 / MINI_W).toFixed(4));
    const paintPv = (c) => {
      const inner = el("div", "mini-in");
      inner.style.width = MINI_W + "px";
      inner.append(CF.view.front(c, { mini: true }));
      pv.replaceChildren(inner);
    };
    paintPv(card);
    const mkSeg = (items, curVal, onPick, cls = "") => {
      const seg = el("div", "seg" + (cls ? " " + cls : ""));
      let val = curVal;
      const paint = () => seg.querySelectorAll("button").forEach((b, i) => {
        const on = b.dataset.v === val;
        b.classList.toggle("on", on);
        if (on) seg.style.setProperty("--i", i);
      });
      for (const [v, label] of items) {
        const b = btn(label, null, "", () => ((val = v), paint(), onPick(v)));
        b.dataset.v = v;
        seg.append(b);
      }
      paint();
      return seg;
    };
    openSheet((body) => {
      body.append(el("h2", "sheet-h", "卡面工艺"), pv);
      const craft = el("div", "craft-sec");
      craft.append(
        el("h3", null, "卡面模式"),
        mkSeg([["std", "标准卡面"], ["clean", "纯净自绘"]], card.cleanFace ? "clean" : "std", (v) => {
          patch((n) => (v === "clean" ? (n.cleanFace = true) : delete n.cleanFace));
        }),
        el("h3", null, "边框工艺"),
        mkSeg(CF.view.BORDERS.map((b) => [b.k, b.n]), card.border || "", (v) => {
          patch((n) => (v ? (n.border = v) : delete n.border));
        }),
        el("h3", null, "立绘破框方式"),
        mkSeg(CF.view.POP_MODES.map((p) => [p.k, p.n]), card.popMode || "top", (v) => {
          patch((n) => (v && v !== "top" ? (n.popMode = v) : delete n.popMode));
        }, "seg4"),
        el("h3", null, "全卡镭射镀膜")
      );
      let curFoil = card.foil || "";
      const grid = el("div", "foil-grid");
      const btns = [];
      const paintFoil = () => {
        for (const { b, k } of btns) {
          const on = curFoil === k;
          b.classList.toggle("on", on);
          const ck = b.querySelector("svg.ic");
          if (on && !ck) b.append(icon("check"));
          else if (!on && ck) ck.remove();
        }
      };
      for (const f of CF.view.FOILS) {
        const b = el("button", "foil-opt" + (curFoil === f.k ? " on" : ""));
        b.type = "button";
        b.append(el("i", "foil-sw f-" + (f.k || "auto")), el("span", null, f.n));
        if (curFoil === f.k) b.append(icon("check"));
        b.onclick = () => {
          curFoil = f.k;
          patch((n) => (f.k ? (n.foil = f.k) : delete n.foil));
          paintFoil();
        };
        btns.push({ b, k: f.k });
        grid.append(b);
      }
      body.append(craft, grid);
    }, { onClose: () => dirty && setTimeout(() => show(() => cardPage(id), { replace: true }), 60) });
  }

  // 高清保存：按需画一次高分辨率 PNG（画完立即释放画布，不卡死），支持相册高清图（适合苹果相册开空间场景）和透明底 PNG
  function hdSheet(id) {
    const card = CF.forge.get(id);
    if (!card) return;
    openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", "高清保存"));
      const box = el("div", "hd-opts");
      const status = el("div", "hd-stat");
      const ready = el("div", "hd-ready");
      const deliver = async (b, filename) => {
        const file = new File([b], filename, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: CF.view.fullName(card) });
          return "shared";
        }
        const u = URL.createObjectURL(b);
        const a = Object.assign(el("a"), { href: u, download: filename });
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 2000);
        return "saved";
      };
      const run = async (mode) => {
        box.classList.add("dim");
        ready.replaceChildren();
        status.textContent = mode === "card" ? "正在绘制卡牌本体高清图…" : mode === "png" ? "正在绘制透明底高清图…" : "正在绘制相册高清图…";
        try {
          const { blob: b, w, h } = await CF.share.hd(card, { mode });
          const slabSuf = card.slab && mode !== "card" ? (card.slab.look === "cgc" ? "-CGC" : card.slab.look === "psa" ? "-PSA" : "-PSAC") : "";
          const fname = `${CF.view.fullName(card) || "card"}${slabSuf}${mode === "photo" ? "-HD" : "-透明"}.png`;
          status.textContent = `${w} × ${h} · ${kb(b.size)}`;
          try {
            const how = await deliver(b, fname);
            if (how === "saved") toast("已保存高清图");
            sh.close();
          } catch (e) {
            if (e?.name === "AbortError") return; // 用户自己点了取消
            // iPhone Safari 若绘制耗时导致手势过期，给一颗 0ms 响应的按钮直接弹出系统分享/存入相册
            const go = btn("存入相册 / 保存", "download", "primary wide", async () => {
              try {
                const how = await deliver(b, fname);
                if (how === "saved") toast("已保存高清图");
                sh.close();
              } catch (err) {
                if (err?.name !== "AbortError") toast("没存下来：" + (err?.message || err));
              }
            });
            ready.replaceChildren(go);
          }
        } catch (e) {
          status.textContent = "";
          toast("没画出来：" + (e?.message || e));
        } finally {
          box.classList.remove("dim");
        }
      };
      const opt = (title, sub, ic, mode) => {
        const b = el("button", "hd-opt");
        b.type = "button";
        const tx = el("div", "hd-tx");
        tx.append(el("b", null, title), el("span", null, sub));
        b.append(icon(ic), tx, icon("right", "chev"));
        b.onclick = () => run(mode);
        return b;
      };
      box.append(
        opt("相册高清图", "带背景，存进相册", "image", "photo"),
        opt("透明底 PNG", card.slab ? "透明底，连评级盒" : "透明底", "layers", "png"),
        ...(card.slab ? [opt("只保存卡牌本体", "透明底，不带评级盒", "download", "card")] : [])
      );
      body.append(box, status, ready);
    });
  }

  // 导出卡牌：无损 .wtcg.zip 卡牌包（完整原图 + 分层 + 卡砖），以及纯 JSON
  function exportSheet(id) {
    const card = CF.forge.get(id);
    if (!card) return;
    openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", "导出卡牌"));
      const box = el("div", "hd-opts");
      const status = el("div", "hd-stat");
      const ready = el("div", "hd-ready");
      const deliver = async (b, filename) => {
        const file = new File([b], filename, { type: "application/zip" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: CF.view.fullName(card) });
          return "shared";
        }
        const u = URL.createObjectURL(b);
        const a = Object.assign(el("a"), { href: u, download: filename });
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 2000);
        return "saved";
      };
      const runZip = async () => {
        box.classList.add("dim");
        ready.replaceChildren();
        status.textContent = "正在打包…";
        try {
          const b = await CF.forge.exportZip([card.id]);
          const fname = `${CF.view.fullName(card) || "card"}.wtcg.zip`;
          status.textContent = `${fname} · ${kb(b.size)}`;
          try {
            const how = await deliver(b, fname);
            if (how === "saved") toast("导出好了");
            sh.close();
          } catch (e) {
            if (e?.name === "AbortError") return;
            const go = btn("发送 / 保存文件", "download", "primary wide", async () => {
              try {
                const how = await deliver(b, fname);
                if (how === "saved") toast("导出好了");
                sh.close();
              } catch (err) {
                if (err?.name !== "AbortError") toast("没导出来：" + (err?.message || err));
              }
            });
            ready.replaceChildren(go);
          }
        } catch (e) {
          status.textContent = "";
          toast("打包失败：" + (e?.message || e));
        } finally {
          box.classList.remove("dim");
        }
      };
      const opt = (title, sub, ic, on) => {
        const b = el("button", "hd-opt");
        b.type = "button";
        const tx = el("div", "hd-tx");
        tx.append(el("b", null, title), el("span", null, sub));
        b.append(icon(ic), tx, icon("right", "chev"));
        b.onclick = on;
        return b;
      };
      box.append(
        opt("无损卡牌包（.wtcg.zip）", "图和数据全带上", "layers", runZip),
        opt("仅导出 JSON 数据", "不含立绘与图层图片，体积最小", "download", () => { download(`${card.name}.json`, CF.forge.exportJSON([card.id])); sh.close(); })
      );
      body.append(box, status, ready);
    });
  }

  // 分享我的卡牌：一张直式的分享图（CF.share 画），可以填市场价；「分享」叫出手机的分享面板（存到相册、传给朋友），
  //   不支援的浏览器就存成图片。图先画好放着，按下去马上分享（iPhone 的分享要在按的那一下叫，不能等画图）
  const kb = (n) => (n < 1024 ? `${n} B` : `${Math.round(n / 1024)} KB`);

  function sharePage(id) {
    const card = CF.forge.get(id);
    const w = el("div");
    if (!card) return (w.append(header("找不到这张卡")), w);
    w.append(header("制作海报"));
    const pv = el("div", "share-pv");
    const pic = Object.assign(el("img"), { alt: "" });
    pv.append(pic, el("span", "spin"));
    w.append(pv);
    let file = null, url = "", seq = 0;
    let painted = false;
    const paint = async () => {
      const n = ++seq;
      pv.classList.add("busy");
      let b = null, err = "";
      try {
        b = await CF.share.blob(await CF.share.render(CF.forge.get(id), { reuse: painted }));
        painted = true;
      } catch (e) {
        err = e.message;
      }
      if (n !== seq) return;
      if (!b) {
        pv.classList.remove("busy");
        return toast(err || "没画出来，再改一下市场价或退出重进");
      }
      if (url) URL.revokeObjectURL(url);
      if (posterUrl) URL.revokeObjectURL(posterUrl); // 上一次进海报页画的那张也还掉
      url = posterUrl = URL.createObjectURL(b);
      file = new File([b], `${card.name}.png`, { type: "image/png" });
      pic.src = url;
      pv.classList.remove("busy");
    };
    // 市场价：数字 + 币别，改了就存进卡、重画
    const p = card.price || {};
    const num = Object.assign(input(p.v ? String(p.v) : "", "不填就不显示"), { inputMode: "decimal" });
    const cur = el("select");
    for (const [k, name] of CF.share.CUR) cur.append(Object.assign(el("option", null, name), { value: k, selected: k === (p.c || "CNY") }));
    let t = 0;
    // 打字时不每个键都把整份收藏写回存储：停手 300ms 才存一次、重画一次
    const save = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const c = CF.forge.get(id);
        const v = +num.value.replace(/[^\d.]/g, "");
        if (v > 0) c.price = { v: Math.round(v * 100) / 100, c: cur.value };
        else delete c.price;
        CF.forge.put(c);
        paint();
      }, 300);
    };
    num.oninput = save;
    cur.onchange = save;
    const row = el("div", "price-row");
    row.append(num, cur);
    w.append(field("市场价", row));
    const go = btn("分享", "share", "primary wide", async () => {
      if (!file) return (paint(), toast("还在画"));
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: card.name });
        } catch (e) {}
      } else download2();
    });
    const download2 = () => {
      if (!url) return (paint(), toast("还在画"));
      Object.assign(el("a"), { href: url, download: `${card.name}.png` }).click();
      toast("存好了");
    };
    w.append(go, btn("存成图片", "download", "ghost wide", download2));
    paint();
    return w;
  }

  let posterUrl = "";
  // 档案：一页，可以上下捲（卡页本身不捲）
  function profilePage(id) {
    const card = CF.forge.get(id);
    const w = el("div");
    if (!card) return (w.append(header("找不到这张卡")), w);
    w.append(header(`${CF.view.fullName(card)} · 档案`), CF.view.back(card));
    return w;
  }

  function download(name, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const a = Object.assign(el("a"), { href: URL.createObjectURL(blob), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // 稀有度下拉：九档；blank 时多一个「无」；card 那一格可以「自己写……」
  function raritySelect(obj, k, { blank = false, own = false } = {}) {
    const box = el("div", "rsel");
    const sel = el("select");
    const cur = obj[k] || "";
    const opts = [...(blank ? [""] : []), ...CF.util.RARITY];
    if (cur && !opts.includes(cur)) opts.push(cur); // 之前自己写的
    for (const r of opts) sel.append(Object.assign(el("option", null, r || "—"), { value: r, selected: r === cur }));
    if (own) sel.append(Object.assign(el("option", null, "自己写……"), { value: "\u0000" }));
    sel.onchange = () => {
      if (sel.value !== "\u0000") return (obj[k] = sel.value);
      const i = input("", "稀有度");
      i.maxLength = 8;
      i.oninput = () => (obj[k] = i.value.trim());
      box.replaceChildren(i);
      i.focus();
    };
    box.append(sel);
    return box;
  }

  // 档案：照分类，一组一个组名、几句话（一句一格）；组、句子都能加、删
  function profileEditor(card, { bind, canonBtn }) {
    const box = el("section", "lst prof");
    const SECTIONS = CF.util.SECTIONS;
    const paint = () => {
      const cats = [...SECTIONS, ...new Set(card.profile.map((x) => x.c).filter((c) => !SECTIONS.includes(c)))];
      box.replaceChildren();
      for (const c of cats) {
        box.append(el("h3", null, c));
        card.profile.forEach((gp, gi) => {
          if (gp.c !== c) return;
          const g = el("div", "grp");
          const head = el("div", "grp-head");
          // 组的稀有度：不标（—）＝普通
          head.append(raritySelect(gp, "r", { blank: true, own: true }), bind(gp, "n", input(gp.n, "组名")), btn(null, "x", "icon sm", () => (card.profile.splice(gi, 1), paint())));
          g.append(head);
          gp.s.forEach((x, si) => {
            const r = el("div", "grp-line");
            const a = area(x.t, "一句", 1);
            a.oninput = () => (x.t = a.value);
            r.append(...[a, canonBtn(x), btn(null, "x", "icon sm", () => (gp.s.splice(si, 1), paint()))].filter(Boolean));
            g.append(r);
          });
          g.append(btn("加一句", "plus", "ghost sm", () => (gp.s.push({ t: "" }), paint())));
          box.append(g);
        });
        box.append(btn("加一组", "plus", "ghost sm", () => (card.profile.push({ c, n: "", s: [{ t: "" }] }), paint())));
      }
    };
    paint();
    return box;
  }

  // ── 编辑：每个字段都能改，属性名、项数也能改 ──
  function editPage(id) {
    const card = clone(CF.forge.get(id));
    const w = el("div");
    w.append(header("编辑", { right: [btn(null, "check", "icon primary", () => {
      // 空间场景页另外存的东西（图层、立绘和背景的位置）照它存好的为准，不被这页开着时的旧值盖回去
      const now = CF.forge.get(id);
      if (now) for (const k of ["spatial", "artFit", "bgFit"]) if (k in now) card[k] = now[k]; else delete card[k];
      CF.forge.put(CF.forge.normalize(card, card));
      toast("存好了");
      back();
    })] }));
    const f = el("div", "form");
    const bind = (obj, k, el2, num) => (el2.oninput = () => (obj[k] = num ? Math.round(+el2.value || 0) : el2.value), el2);
    const row = (...nodes) => {
      const r = el("div", "row");
      r.append(...nodes);
      return r;
    };
    f.append(
      // 名字前面一格头衔（作者要的：「圣诞小鹿·Karina」）
      field("名字", (() => {
        const box = el("div", "name-in");
        box.append(bind(card, "pre", input(card.pre || "", "头衔")), el("span", null, "·"), bind(card, "name", input(card.name)));
        return box;
      })()),
      row(field("稀有度", raritySelect(card, "rarity", { own: true })), field("职阶", bind(card, "job", input(card.job)))),
      // 实卡罕贵度：这个系列有罕贵度表（或这张已经标了）才有这一格；只管显示和特效音效
      ...((t) => (t.length || card.realRar ? [field("实卡罕贵度", (() => {
        const box = el("div", "rsel");
        const sel = el("select");
        const opts = [["", "—"], ...t.map((x) => [x.c, x.c])];
        if (card.realRar && !t.some((x) => x.c === card.realRar)) opts.push([card.realRar, card.realRar + " · 表外"]);
        for (const [v, n] of opts) sel.append(Object.assign(el("option", null, n), { value: v, selected: v === (card.realRar || "") }));
        sel.onchange = () => (sel.value ? (card.realRar = sel.value) : delete card.realRar);
        box.append(sel);
        return box;
      })())] : []))(CF.util.realRar.get(CF.forge.seriesOf(card))),
      // 作品（卡面右上角那颗）：原作卡可以自己改（作者：我改不了作品标签）
      ...(card.source?.kind === "canon" ? [field("作品", (() => {
        const i = input(card.source.work || "");
        i.oninput = () => (card.source = { ...card.source, work: i.value.trim() });
        return i;
      })())] : []),
      field("称号", bind(card, "title", input(card.title))),
      field("标签", (() => {
        const i = input(card.tags.join("、"));
        i.oninput = () => (card.tags = i.value.split(/[、,，\s]+/).filter(Boolean));
        return i;
      })()),
      field("空间场景", btn(card.spatial?.on ? `已开启（${(card.spatial.layers?.length || 0) + 2} 个图层）` : "没开", "layers", "ghost wide", () => show(() => spatialPage(card.id))))
    );
    // 列表型的字段：属性、技能、特征，档案另外分组
    // 原作里有（实线勾）/ 推出来的（问号）：只有原作卡才分，原创卡没有原作，不放这颗
    const canonCard = card.source?.kind === "canon";
    if (canonCard) {
      const me = input(card.source.self || "", "不是");
      me.oninput = () => (me.value.trim() ? (card.source.self = me.value.trim()) : delete card.source.self);
      f.append(field("你在原作里是", me));
    }
    const canonBtn = (x) => {
      if (!canonCard) return null;
      const row = (b) => b.closest(".lst-row, .grp-line");
      const ic = () => (x.fan ? "users" : x.canon === false ? "help" : "check");
      const mark = () => {
        row(b)?.classList.toggle("guess", x.canon === false);
        row(b)?.classList.toggle("fan", !!x.fan);
      };
      const b = btn(null, ic(), "icon sm canon", () => {
        if (x.fan) (delete x.fan, delete x.canon);
        else if (x.canon === false) x.fan = true;
        else x.canon = false;
        b.replaceChildren(icon(ic()));
        mark();
      });
      b.title = "原作 / 推测 / 粉丝推测";
      queueMicrotask(mark);
      return b;
    };
    const list = (title, arr, make, blank) => {
      const sec = el("section", "lst");
      const paint = () => {
        sec.replaceChildren(el("h3", null, title));
        arr.forEach((x, i) => {
          const r = el("div", "lst-row");
          r.append(...make(x).filter(Boolean), btn(null, "x", "icon sm", () => (arr.splice(i, 1), paint())));
          sec.append(r);
        });
        sec.append(btn("加一项", "plus", "ghost sm", () => (arr.push(blank()), paint())));
      };
      paint();
      return sec;
    };
    if (!card.stats.length) card.stats = CF.util.STATS.map(([, k]) => ({ k, v: 0 }));
    f.append(list("属性", card.stats, (s) => [bind(s, "k", input(s.k, "名字")), Object.assign(bind(s, "v", input(String(s.v), "数值"), true), { inputMode: "numeric", className: "num" })], () => ({ k: "", v: 0 })));
    f.append(list("技能", card.skills, (s) => [bind(s, "n", input(s.n, "名字")), bind(s, "t", input(s.t, "类型")), raritySelect(s, "r", { blank: true }), bind(s, "d", area(s.d, "效果", 1)), canonBtn(s)], () => ({ n: "", t: "主动", r: "", d: "" })));
    f.append(list("特征", card.feats, (x) => [Object.assign(bind(x, "n", input(x.n, "名字")), { className: "wide2" }), raritySelect(x, "r", { blank: true }), bind(x, "d", area(x.d, "是什么、怎么来的", 1)), canonBtn(x)], () => ({ n: "", r: "", d: "" })));
    const fig = el("div", "row");
    for (const [k, label] of [["h", "身高"], ["kg", "体重"]]) {
      const i = bind(card.figure, k, input(card.figure[k] ?? ""), true);
      const fl = field(label, i);
      const g = [...(card.figure.guess || []), ...(card.figure.fan || [])];
      fl.classList.toggle("guess", canonCard && g.includes(k));
      fl.classList.toggle("fan", canonCard && (card.figure.fan || []).includes(k));
      i.addEventListener("input", () => {
        card.figure.guess = (card.figure.guess || []).filter((x) => x !== k);
        card.figure.fan = (card.figure.fan || []).filter((x) => x !== k);
        fl.classList.remove("guess", "fan");
      });
      fig.append(fl);
    }
    f.append(el("h3", null, "体格"), fig);
    f.append(profileEditor(card, { bind, canonBtn }));
    const sp = card.speech;
    const csv = (obj, k) => {
      const i = input(obj[k].join("、"));
      i.oninput = () => (obj[k] = i.value.split(/[、,，]+/).map((x) => x.trim()).filter(Boolean));
      return i;
    };
    f.append(row(field("自称", csv(sp, "self")), field("叫你", csv(sp, "callYou"))));
    f.append(field("说话习惯", bind(sp, "habits", area(sp.habits, "", 2))));
    const ln = area(sp.lines.join("\n"), "一行一句", 4);
    ln.oninput = () => (sp.lines = ln.value.split("\n").map((x) => x.trim()).filter(Boolean));
    f.append(field("台词", ln));
    f.append(field("来历", bind(card, "bio", area(card.bio, "", 5))));
    f.append(field("人设说明", bind(card, "persona", area(card.persona, "", 8))));
    w.append(f);
    return w;
  }

  // ── 调整立绘：一根手指拖着挪、两根手指捏着放大缩小（电脑用滚轮）；下面一条放大的滑杆、复原 ──
  //   存在卡的 artFit（往右几成卡宽、往下几成卡高、放大几倍）；出框的那一份跟着一起动
  // 调整立绘：一根手指拖、两根手指捏。出框卡有背景时，上面一排「人物｜背景」切换要调哪一个（作者：背景也要能调位置）
  function artPage(id, { mode = "art" } = {}) {
    const card = CF.forge.get(id);
    const w = el("div");
    if (!card) return (w.append(header("找不到这张卡")), w);
    const fits = { art: { x: 0, y: 0, s: 1, ...(card.artFit || {}) }, bg: { x: 0, y: 0, s: 1, ...(card.bgFit || {}) }, sign: { x: 0, y: 0, s: 1, ...(card.signFit || {}) } };
    let fit = fits[mode] || fits.art;
    const save = () => {
      const now = CF.forge.get(id);
      CF.forge.put(CF.forge.normalize({ ...now, artFit: fits.art, bgFit: fits.bg, signFit: fits.sign }, now));
      toast("存好了");
      back();
    };
    w.append(header("调整立绘", { right: [btn(null, "check", "icon primary", save)] }));
    // 上面一排切换要调哪一层：人物，加上有的背景、烫金签名（只有人物一层就不放）
    const seg = el("div", "seg art-seg");
    seg.hidden = true;
    const paintSeg = () => [...seg.querySelectorAll("button")].forEach((b, i) => { const on = fits[b.dataset.k] === fit; b.classList.toggle("on", on); if (on) seg.style.setProperty("--i", i); });
    Promise.all([CF.art.url(CF.view.BG(id)), CF.art.url(CF.view.SIGN(id))]).then(([bg, sign]) => {
      const ks = [["人物", "art"], ...(bg ? [["背景", "bg"]] : []), ...(sign ? [["签名", "sign"]] : [])];
      for (const [label, k] of ks) { const b = btn(label, null, "", () => ((fit = fits[k]), paintSeg(), paint())); b.dataset.k = k; seg.append(b); }
      seg.style.setProperty("--n", ks.length);
      seg.hidden = ks.length < 2;
      paintSeg();
    });
    const stage = el("div", "art-stage");
    const cv = CF.view.front(card);
    stage.append(cv);
    const zoom = Object.assign(el("input"), { type: "range", min: 30, max: 300, step: 1, value: Math.round(fit.s * 100) });
    zoom.setAttribute("aria-label", "放大");
    let raf = 0;
    const paint = () => (raf ||= requestAnimationFrame(() => ((raf = 0), CF.view.setFit(cv, fits.art), CF.view.setBgFit(cv, fits.bg), CF.view.setSignFit(cv, fits.sign), (zoom.value = Math.round(fit.s * 100)))));
    const clampS = (v) => Math.min(3, Math.max(0.3, v));
    // 手指：一根拖、两根捏（捏的时候两指中间那点也跟着挪）
    const pts = new Map();
    let last = null;
    const state = () => {
      const p = [...pts.values()];
      if (p.length === 1) return { x: p[0].x, y: p[0].y, d: 0 };
      return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) };
    };
    let r = null; // 卡的位置按下时量一次，拖动中不再每次读版面
    stage.addEventListener("pointerdown", (e) => {
      try { stage.setPointerCapture(e.pointerId); } catch {} // 手指移出这一块也照样跟
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last = state();
      r = cv.getBoundingClientRect();
    });
    stage.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = state();
      r ||= cv.getBoundingClientRect();
      fit.x += (now.x - last.x) / r.width;
      fit.y += (now.y - last.y) / r.height;
      if (pts.size > 1 && last.d && now.d) fit.s = clampS(fit.s * (now.d / last.d));
      last = now;
      paint();
    });
    const lift = (e) => (pts.delete(e.pointerId), (last = pts.size ? state() : null));
    stage.addEventListener("pointerup", lift);
    stage.addEventListener("pointercancel", lift);
    stage.addEventListener("wheel", (e) => (e.preventDefault(), (fit.s = clampS(fit.s * Math.exp(-e.deltaY / 400))), paint()), { passive: false });
    zoom.oninput = () => ((fit.s = +zoom.value / 100), paint());
    const reset = btn("复原", "undo", "ghost sm", () => (Object.assign(fit, { x: 0, y: 0, s: 1 }), paint()));
    const bar = el("div", "art-bar");
    bar.append(icon("search"), zoom, reset);
    paintSeg();
    w.append(seg, stage, bar);
    return w;
  }

  // ── 空间场景（Spatial Scene）：独立景深图层上传、深度/位置/缩放/模糊/视差强度调节、实时预览 ──
  function spatialPage(id) {
    const card = CF.forge.get(id);
    const w = el("div", "sp-page");
    if (!card) return (w.append(header("找不到这张卡")), w);
    const sp = {
      on: !!card.spatial?.on,
      art: { z: 0.25, p: 1, blur: 0, ...(card.spatial?.art || {}) },
      bg: { z: -0.65, p: 1, blur: 0, ...(card.spatial?.bg || {}) },
      layers: clone(card.spatial?.layers || []),
      ...(card.spatial?.zones?.length ? { zones: clone(card.spatial.zones) } : {}),
    };
    const fits = {
      art: { x: 0, y: 0, s: 1, ...(card.artFit || {}) },
      bg: { x: 0, y: 0, s: 1, ...(card.bgFit || {}) },
    };
    const addedBlobs = new Set(); // 本次新传的图层（未保存离开时清理）
    const origBlobs = new Map(); // 这次换掉的图原本是哪张（没按存就离开时换回去，免得新图配上旧的位置）
    const delBlobs = new Set(); // 本次删除的旧图层（保存时清理）
    let saved = false;
    let active = "art"; // "bg" | "art" | layer.id
    let testMode = false; // false: 拖移当前图层位置; true: 拖动试看空间视差

    const onToggle = btn(sp.on ? "已开启" : "已关闭", null, "sm " + (sp.on ? "primary" : "ghost"), () => {
      sp.on = !sp.on;
      onToggle.textContent = sp.on ? "已开启" : "已关闭";
      onToggle.className = "btn sm " + (sp.on ? "primary" : "ghost");
      syncView();
    });
    const save = async () => {
      saved = true;
      for (const lid of delBlobs) await CF.art.del(CF.view.SP(id, lid)).catch(() => {});
      const now = CF.forge.get(id);
      if (now) {
        CF.forge.put(CF.forge.normalize({ ...now, artFit: fits.art, bgFit: fits.bg, spatial: sp }, now));
      }
      toast("存好了");
      back();
    };
    w.append(header("空间场景", { right: [onToggle, btn(null, "check", "icon primary", save)] }));

    // 预览舞台：用真实的 front(draftCard)，保留破框、镭射、签名、反光
    const stageWrap = el("div", "sp-stage-wrap");
    const stage = el("div", "art-stage sp-stage");
    let cv = null;
    const rebuildCard = () => {
      const draftCard = { ...card, artFit: fits.art, bgFit: fits.bg, spatial: sp };
      cv?._warp?.cleanup?.(); // 旧卡的 WebGL 先收掉，不等它被换下去才回收
      cv = CF.view.front(draftCard);
      rc = null;
      stage.replaceChildren(cv);
      syncView();
    };
    const modeSeg = el("div", "seg sp-mode");
    modeSeg.style.setProperty("--n", 2);
    const paintMode = () => [...modeSeg.querySelectorAll("button")].forEach((b, i) => {
      const on = (i === 1) === testMode;
      b.classList.toggle("on", on);
      if (on) modeSeg.style.setProperty("--i", i);
    });
    modeSeg.append(
      btn("调位置", null, "", () => ((testMode = false), paintMode(), resetTilt())),
      btn("试视差", null, "", () => ((testMode = true), paintMode()))
    );
    paintMode();
    stageWrap.append(stage, modeSeg);

    let jRaf = 0, jx = 0, jy = 0, jvx = 0, jvy = 0, pSx = 0, pSy = 0, curSx = 0, curSy = 0, jT = 0;
    const stopSpring = () => { if (jRaf) { cancelAnimationFrame(jRaf); jRaf = 0; } jx = jy = jvx = jvy = pSx = pSy = curSx = curSy = jT = 0; };
    const tickSpring = (ts) => {
      if (!cv || !cv.isConnected || !testMode) { stopSpring(); return; }
      const dt = jT ? Math.min(1.8, Math.max(0.4, (ts - jT) / 16.667)) : 1;
      jT = ts;
      const dsx = curSx - pSx, dsy = curSy - pSy;
      pSx = curSx; pSy = curSy;
      const jtx = curSx * 0.22, jty = curSy * 0.24;
      jvx -= dsx * 0.78; jvy -= dsy * 0.78;
      const jk = 0.088 * dt, jd = Math.pow(0.905, dt);
      jvx = (jvx + (jtx - jx) * jk) * jd;
      jvy = (jvy + (jty - jy) * jk) * jd;
      jx = Math.tanh((jx + jvx * dt) * 0.85) / 0.85;
      jy = Math.tanh((jy + jvy * dt) * 0.85) / 0.85;
      if (cv.classList.contains("has-css-spring")) {
        cv.style.setProperty("--jx", jx.toFixed(4));
        cv.style.setProperty("--jy", jy.toFixed(4));
      }
      cv._warp?.draw(jx - jtx, jy - jty); // 形变只吃「晃」的部分，和卡页一致
      const done = !pts.size && Math.abs(jtx - jx) + Math.abs(jty - jy) + Math.abs(jvx) + Math.abs(jvy) < 0.003;
      if (done) {
        jx = jy = jvx = jvy = 0; jT = 0; jRaf = 0;
        if (cv.classList.contains("has-css-spring")) { cv.style.setProperty("--jx", "0"); cv.style.setProperty("--jy", "0"); }
        cv._warp?.draw(0, 0, true);
      } else {
        jRaf = requestAnimationFrame(tickSpring);
      }
    };
    const resetTilt = () => {
      if (!cv) return;
      curSx = 0; curSy = 0;
      cv.style.setProperty("--spx", "0");
      cv.style.setProperty("--spy", "0");
      cv.style.setProperty("--lit", "0");
      cv.style.transform = "";
      if (cv.classList.contains("has-spring") && testMode) {
        if (!jRaf) jRaf = requestAnimationFrame(tickSpring);
      } else {
        stopSpring();
        cv.style.setProperty("--jx", "0");
        cv.style.setProperty("--jy", "0");
      }
    };

    const getActiveObj = () => {
      if (active === "art") return { kind: "art", param: sp.art, fit: fits.art };
      if (active === "bg") return { kind: "bg", param: sp.bg, fit: fits.bg };
      const l = sp.layers.find((x) => x.id === active);
      return l ? { kind: "layer", layer: l, param: l, fit: l } : { kind: "art", param: sp.art, fit: fits.art };
    };

    let raf = 0;
    const syncView = () => (raf ||= requestAnimationFrame(() => {
      raf = 0;
      if (!cv) return;
      CF.view.setFit(cv, fits.art);
      CF.view.setBgFit(cv, fits.bg, sp);
      CF.view.setSpatial(cv, sp, fits.bg);
    }));

    // 舞台手势：调位置模式（单指拖、双指捏、滚轮缩放）；试视差模式（拖动实时倾斜视差与弹性回弹）
    const pts = new Map();
    let last = null;
    const clampS = (v) => Math.min(3, Math.max(0.3, v));
    const ptState = () => {
      const p = [...pts.values()];
      if (p.length === 1) return { x: p[0].x, y: p[0].y, d: 0 };
      return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) };
    };
    stage.addEventListener("pointerdown", (e) => {
      try { stage.setPointerCapture(e.pointerId); } catch {}
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last = ptState();
      if (cv) rc = cv.getBoundingClientRect();
    });
    let rc = null; // 卡的位置按下时量一次，拖动中不再每次读版面
    stage.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId) || !cv) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = ptState(), r = (rc ||= cv.getBoundingClientRect());
      if (testMode) {
        if (!sp.on) { sp.on = true; onToggle.textContent = "已开启"; onToggle.className = "btn sm primary"; syncView(); }
        const sx = Math.max(-1, Math.min(1, ((now.x - r.left) / (r.width || 1) - 0.5) * 2.2));
        const sy = Math.max(-1, Math.min(1, ((now.y - r.top) / (r.height || 1) - 0.5) * 2.2));
        curSx = sx; curSy = sy;
        cv.style.setProperty("--spx", sx.toFixed(4));
        cv.style.setProperty("--spy", sy.toFixed(4));
        cv.style.setProperty("--mx", (0.5 + sx * 0.36).toFixed(3));
        cv.style.setProperty("--my", (0.5 + sy * 0.36).toFixed(3));
        cv.style.setProperty("--lit", Math.min(1, Math.hypot(sx, sy) * 0.95).toFixed(3));
        cv.style.transform = `perspective(900px) rotateX(${(-sy * 6).toFixed(2)}deg) rotateY(${(sx * 6).toFixed(2)}deg)`;
        if (cv.classList.contains("has-spring") && !jRaf) jRaf = requestAnimationFrame(tickSpring);
      } else {
        const cur = getActiveObj().fit;
        cur.x = Math.round(((cur.x || 0) + (now.x - last.x) / (r.width || 1)) * 1000) / 1000;
        cur.y = Math.round(((cur.y || 0) + (now.y - last.y) / (r.height || 1)) * 1000) / 1000;
        if (pts.size > 1 && last.d && now.d) {
          cur.s = Math.round(clampS((cur.s || 1) * (now.d / last.d)) * 1000) / 1000;
          zoomSet?.(cur.s); // 捏的时候只挪「缩放」那条，不重建整排控制项
        }
        syncView();
      }
      last = now;
    });
    const lift = (e) => {
      pts.delete(e.pointerId);
      last = pts.size ? ptState() : null;
      if (testMode && !pts.size) resetTilt();
    };
    stage.addEventListener("pointerup", lift);
    stage.addEventListener("pointercancel", lift);
    stage.addEventListener("wheel", (e) => {
      if (testMode) return;
      e.preventDefault();
      const cur = getActiveObj().fit;
      cur.s = Math.round(clampS((cur.s || 1) * Math.exp(-e.deltaY / 400)) * 1000) / 1000;
      zoomSet?.(cur.s);
      syncView();
    }, { passive: false });

    // 图层选择条 + 上传输入
    const chips = el("div", "sp-chips");
    const ctrl = el("div", "sp-ctrl");
    const pickAdd = Object.assign(el("input"), { type: "file", accept: "image/*", hidden: true });
    const pickRep = Object.assign(el("input"), { type: "file", accept: "image/*", hidden: true });
    let repTarget = "";

    pickAdd.onchange = artPick(async () => {
      const f = pickAdd.files[0];
      pickAdd.value = "";
      if (!f) return;
      if (sp.layers.length >= 12) return toast("最多 12 层");
      const lid = "l" + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 4);
      const b = await slimPick(f, 2048);
      await CF.art.put(CF.view.SP(id, lid), b);
      addedBlobs.add(lid);
      sp.on = true;
      onToggle.textContent = "已开启";
      onToggle.className = "btn sm primary";
      const n = sp.layers.length + 1;
      sp.layers.push({ id: lid, name: `图层 ${n}`, z: 0.6, x: 0, y: 0, s: 1, blur: 0, p: 1 });
      active = lid;
      rebuildCard();
      paintChips();
      paintControls();
    });

    pickRep.onchange = artPick(async () => {
      const f = pickRep.files[0];
      pickRep.value = "";
      if (!f) return;
      const b = await slimPick(f, 2048);
      const key = repTarget === "art" ? id : repTarget === "bg" ? CF.view.BG(id) : repTarget && CF.view.SP(id, repTarget);
      if (key && !origBlobs.has(key) && !addedBlobs.has(repTarget) && CF.art.get) origBlobs.set(key, await CF.art.get(key));
      if (repTarget === "art") {
        await CF.art.put(id, b);
        Object.assign(fits.art, { x: 0, y: 0, s: 1 });
      } else if (repTarget === "bg") {
        await CF.art.put(CF.view.BG(id), b);
        Object.assign(fits.bg, { x: 0, y: 0, s: 1 });
      } else if (repTarget) {
        await CF.art.put(CF.view.SP(id, repTarget), b);
      }
      rebuildCard();
      paintChips();
      paintControls();
    });

    const zTag = (z) => (z > 0.05 ? `+${Math.round(z * 100)}` : `${Math.round(z * 100)}`);
    const paintChips = () => {
      chips.replaceChildren();
      const allL = [
        { k: "bg", name: "背景", z: sp.bg.z },
        { k: "art", name: "人物", z: sp.art.z },
        ...sp.layers.map((l) => ({ k: l.id, name: l.name, z: l.z, fx: l.fx })),
      ].sort((a, b) => a.z - b.z);
      for (const it of allL) {
        const b = el("button", "sp-chip" + (active === it.k ? " on" : ""));
        b.type = "button";
        b.append(el("span", null, (it.fx ? "✦ " : "") + it.name), el("em", null, zTag(it.z)));
        b.onclick = () => ((active = it.k), paintChips(), paintControls());
        chips.append(b);
      }
      const add = el("button", "sp-chip add");
      add.type = "button";
      add.append(icon("plus"), el("span", null, "添加图层"));
      add.onclick = () => pickAdd.click();
      chips.append(add);
    };

    let zoomSet = null;
    const paintControls = () => {
      ctrl.replaceChildren();
      const cur = getActiveObj();
      const bar = el("div", "sp-bar");
      if (cur.kind === "layer") {
        const nm = input(cur.layer.name, "图层名");
        nm.className = "sp-name-in";
        nm.oninput = () => ((cur.layer.name = nm.value.slice(0, 16) || "图层"), paintChips());
        bar.append(
          nm,
          btn("换图", "image", "ghost sm", () => ((repTarget = cur.layer.id), pickRep.click())),
          btn("复原", "undo", "ghost sm", () => {
            Object.assign(cur.layer, { z: 0, x: 0, y: 0, s: 1, blur: 0, p: 1 });
            delete cur.layer.jb; delete cur.layer.jy;
            paintChips(); paintControls(); syncView();
          }),
          btn(null, "trash", "icon ghost sm danger", () => {
            const idx = sp.layers.findIndex((x) => x.id === cur.layer.id);
            if (idx >= 0) sp.layers.splice(idx, 1);
            if (addedBlobs.has(cur.layer.id)) {
              addedBlobs.delete(cur.layer.id);
              CF.art.del(CF.view.SP(id, cur.layer.id)).catch(() => {});
            } else {
              delBlobs.add(cur.layer.id);
            }
            active = "art";
            rebuildCard(); paintChips(); paintControls();
          })
        );
      } else {
        const isArt = cur.kind === "art";
        bar.append(
          el("b", "sp-cur-lbl", isArt ? "主立绘（人物）" : "主背景"),
          btn(isArt ? "换人物" : "上传/换背景", "image", "ghost sm", () => ((repTarget = cur.kind), pickRep.click())),
          btn("复原", "undo", "ghost sm", () => {
            Object.assign(cur.fit, { x: 0, y: 0, s: 1 });
            Object.assign(cur.param, { z: isArt ? 0.25 : -0.65, p: 1, blur: 0 });
            paintChips(); paintControls(); syncView();
          })
        );
      }
      ctrl.append(bar);

      if (cur.kind === "layer") {
        const fxRow = el("div", "sp-fx-row");
        const fxSeg = el("div", "seg seg5");
        const paintFx = () => fxSeg.querySelectorAll("button").forEach((b, i) => {
          const on = b.dataset.fx === (cur.layer.fx || "");
          b.classList.toggle("on", on);
          if (on) fxSeg.style.setProperty("--i", i);
        });
        for (const it of CF.view.SP_FX) {
          const b = btn(it.n, null, "", () => {
            if (it.k) cur.layer.fx = it.k;
            else delete cur.layer.fx;
            paintFx();
            paintChips();
            rebuildCard();
          });
          b.dataset.fx = it.k;
          fxSeg.append(b);
        }
        paintFx();
        fxRow.append(el("span", null, "烫箔"), fxSeg);
        ctrl.append(fxRow);
      }

      const mkRow = (label, valText, min, max, curVal, onCh) => {
        const row = el("div", "sp-sli-row");
        const hd = el("div", "sp-sli-hd");
        const vEl = el("span", "sp-sli-v", valText);
        hd.append(el("span", null, label), vEl);
        row.append(hd, slider(label, min, max, curVal, (v) => { vEl.textContent = onCh(v); syncView(); }));
        return row;
      };
      const zRow = mkRow("缩放", Math.round((cur.fit.s || 1) * 100) + "%", 30, 300, Math.round((cur.fit.s || 1) * 100), (v) => {
        cur.fit.s = v / 100;
        return v + "%";
      });
      zoomSet = (s) => {
        zRow.querySelector(".sp-sli-v").textContent = Math.round(s * 100) + "%";
        zRow.lastChild.set?.(s * 100);
      };
      ctrl.append(
        mkRow("深度（远 ↔ 近）", zTag(cur.param.z), -100, 100, Math.round(cur.param.z * 100), (v) => {
          cur.param.z = v / 100;
          paintChips();
          return zTag(cur.param.z);
        }),
        mkRow("视差强度", Math.round((cur.param.p ?? 1) * 100) + "%", 0, 200, Math.round((cur.param.p ?? 1) * 100), (v) => {
          cur.param.p = v / 100;
          return v + "%";
        }),
        zRow,
        mkRow("景深模糊", (cur.param.blur || 0).toFixed(1), 0, 24, Math.round((cur.param.blur || 0) * 2), (v) => {
          cur.param.blur = v / 2;
          return cur.param.blur.toFixed(1);
        })
      );
      if (cur.kind === "art" && sp.zones?.some((z) => z.s > 0)) {
        const curZs = Math.round((sp.zones.find((z) => z.s > 0)?.s ?? 1) * 100);
        ctrl.append(
          mkRow("局部弹性强度", curZs ? curZs + "%" : "关", 0, 150, curZs, (v) => {
            for (const z of sp.zones) if (z.s >= 0) z.s = v / 100;
            return v ? v + "%" : "关";
          })
        );
      }
      if (cur.kind === "layer") {
        const curJb = Math.round((cur.layer.jb || 0) * 100);
        const curJy = Math.round((cur.layer.jy ?? 0.5) * 100);
        const jyWrap = el("div");
        jyWrap.hidden = curJb <= 0;
        jyWrap.append(
          mkRow("晃动锚点（上 ↔ 下）", curJy + "%", 0, 100, curJy, (v) => {
            if (v === 50) delete cur.layer.jy;
            else cur.layer.jy = v / 100;
            return v + "%";
          })
        );
        ctrl.append(
          mkRow("弹性晃动", curJb ? curJb + "%" : "关", 0, 100, curJb, (v) => {
            if (v > 0) cur.layer.jb = v / 100;
            else { delete cur.layer.jb; delete cur.layer.jy; }
            jyWrap.hidden = v <= 0;
            return v ? v + "%" : "关";
          }),
          jyWrap
        );
      }
    };

    // 页面离开且未保存时，清理本次新上传但放弃的图层文件
    const mo = new MutationObserver(() => {
      if (!w.isConnected) {
        mo.disconnect();
        stopSpring();
        cv?._warp?.cleanup?.();
        if (!saved) for (const lid of addedBlobs) CF.art.del(CF.view.SP(id, lid)).catch(() => {});
        if (!saved) for (const [key, blob] of origBlobs) (blob ? CF.art.put(key, blob) : CF.art.del(key)).catch(() => {});
      }
    });
    requestAnimationFrame(() => w.parentNode && mo.observe(w.parentNode, { childList: true }));

    rebuildCard();
    paintChips();
    paintControls();
    w.append(stageWrap, chips, ctrl, pickAdd, pickRep);
    return w;
  }

  // ── 主题 ──
  // 存的是玩家选的那一个（可能是 auto＝跟随系统）；套在 <html> 上的是实际的那一套（auto：深色夜樱、浅色奶霜）
  const themeNow = () => {
    const t = store.get("cf.theme");
    return CF.util.THEMES.some((x) => x[0] === t) ? t : document.documentElement.dataset.theme || "sakura";
  };
  const lightMq = matchMedia("(prefers-color-scheme: light)");
  const themeOf = (k) => (k === "auto" ? (lightMq.matches ? "cream" : "sakura") : k);
  const paintChrome = () => document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--chrome").trim() || "#0e0914");
  // 跟随系统：手机切深色、浅色时跟着换（整页慢慢淡过去）
  lightMq.addEventListener?.("change", () => themeNow() === "auto" && setTheme("auto", null, true));
  function setTheme(k, from, force) {
    const root = document.documentElement;
    if (!force && themeNow() === k) return;
    store.set("cf.theme", k);
    const real = themeOf(k);
    if (root.dataset.theme === real) return;
    const apply = () => ((root.dataset.theme = real), paintChrome());
    if (reduce()) return apply();
    // 从点的那张主题卡画圆扩散：新主题的整页截图照圆形裁切长出来（Safari 18 起）
    if (from && document.startViewTransition) {
      const r = from.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const vt = document.startViewTransition(apply);
      vt.ready
        .then(() => root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 680, easing: EASE, pseudoElement: "::view-transition-new(root)" }))
        .catch(() => {});
      return;
    }
    // 换之前先用旧的底色盖住整页，换好再慢慢淡掉：看起来是整页颜色慢慢变过去（只动 opacity）
    const veil = el("div", "veil");
    veil.style.background = getComputedStyle(root).getPropertyValue("--bg");
    document.body.append(veil);
    apply();
    veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 620, easing: EASE, fill: "both" }).finished.then(() => veil.remove());
  }
  function themePicker() {
    const g = el("div", "themes");
    const pvInner = `<span class="pv-top"><b>WAIFU TCG</b><em class="pv-dot"></em></span><span class="pv-cards"><i></i><i class="mid"></i><i></i></span><span class="pv-dock"><s></s></span>`;
    for (const [k, name, en] of CF.util.THEMES) {
      const b = el("button", "theme-card" + (themeNow() === k ? " on" : ""));
      b.type = "button";
      const pv = el("div", "pv");
      pv.dataset.theme = k === "auto" ? "cream" : k;
      pv.innerHTML = pvInner;
      if (k === "auto") {
        // 跟随系统：浅色底上，斜着盖半张深色
        const dark = el("div", "pv");
        dark.dataset.theme = "sakura";
        dark.innerHTML = pvInner;
        pv.append(dark);
      }
      const meta = el("div", "tc-meta");
      const nm = el("span", null, name);
      nm.append(el("small", null, en));
      const ck = el("i", "tc-ck");
      ck.append(icon("check"));
      meta.append(nm, ck);
      b.append(pv, meta);
      b.onclick = () => {
        if (themeNow() === k) return;
        g.querySelectorAll(".theme-card").forEach((x) => x.classList.toggle("on", x === b));
        setTheme(k, pv);
        CF.rev = (CF.rev || 0) + 1;
        toast(`换成「${name}」了`);
      };
      g.append(b);
    }
    return g;
  }

  // ── 设置二级页（模仿 iPhone 设置：主列表只留分组入口 + 当前摘要，点进去也是一组一组的圆角卡片）──
  //   改了值一律 CF.rev++，返回时设置首页会重新搭、摘要跟着变
  const bump = () => (CF.rev = (CF.rev || 0) + 1);
  const subPage = (title, ...secs) => {
    const w = el("div");
    w.append(header(title));
    const b = el("div", "set-sub");
    b.append(...secs.filter(Boolean));
    w.append(b);
    return w;
  };
  // 一组：小标题（可无）＋圆角卡片＋卡片下面的说明（可无）
  const sGroup = (title, items, foot) => {
    const sec = el("div", "set-sec");
    if (title) sec.append(el("h3", "set-h", title));
    const box = el("div", "set-group");
    box.append(...items.filter(Boolean));
    sec.append(box);
    if (foot) sec.append(el("p", "set-foot", foot));
    return sec;
  };
  // 卡片里放按钮、分段、输入框这类东西的一格
  const sPad = (...kids) => {
    const d = el("div", "set-pad");
    d.append(...kids.filter(Boolean));
    return d;
  };
  // 开关一行：iPhone 上用系统开关（input switch，按下有震动回馈），别的浏览器画一个一样的
  const SW_NATIVE = typeof HTMLInputElement !== "undefined" && "switch" in HTMLInputElement.prototype;
  const sSwitch = (label, get, set) => {
    const r = el("label", "set-row set-tog");
    const sw = Object.assign(el("input", "set-sw" + (SW_NATIVE ? "" : " fb")), { type: "checkbox", checked: !!get() });
    sw.setAttribute("switch", "");
    sw.onchange = () => (set(sw.checked), bump());
    r.append(el("span", "set-k", label), sw);
    r.sw = sw;
    return r;
  };
  // 分段选择：opts = [[值, 名字, 图示?]]
  const sSeg = (opts, get, set, cls = "") => {
    const seg = el("div", "seg" + (cls ? " " + cls : ""));
    seg.style.setProperty("--n", opts.length);
    const paint = () => seg.querySelectorAll("button").forEach((b, i) => { const on = b.dataset.v === String(get()); b.classList.toggle("on", on); if (on) seg.style.setProperty("--i", i); });
    for (const [v, label, ic] of opts) {
      const b = btn(label, ic || null, "", () => (set(v), bump(), paint()));
      b.dataset.v = String(v);
      seg.append(b);
    }
    paint();
    seg.paint = paint;
    return seg;
  };

  function setThemePage() {
    return subPage("主题", themePicker());
  }

  // 卡面：正面显示什么（和卡页右上角的眼睛、闪电是同一组开关）、名字的字体、默认卡背
  function setCardPage() {
    const flags = () => (CF.view.faceFlags(), bump());
    const skills = sSwitch("技能", () => CF.view.skillsOn(), (v) => (store.set("cf.skills", v), flags()));
    const syncSkills = () => skills.classList.toggle("off", (store.get("cf.face") || "full") === "name");
    const faceRows = [
      sSwitch("稀有度和作品名", () => !CF.view.bareOn(), (v) => (store.set("cf.bare", !v), flags())),
      sSwitch("属性和标签", () => (store.get("cf.face") || "full") !== "name", (v) => (store.set("cf.face", v ? "full" : "name"), syncSkills())),
      skills,
    ];
    syncSkills();

    const fonts = el("div", "font-pick");
    const paintFonts = () => fonts.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.k === CF.fonts.cur()[0]));
    for (const [k, name, fam, wt] of CF.fonts.LIST) {
      const b = el("button", "font-opt");
      b.type = "button";
      b.dataset.k = k;
      const pv = el("b", null, "名字");
      pv.style.cssText = `font-family:${fam};font-weight:${wt}`;
      b.append(pv, el("small", null, name));
      b.onclick = () => (CF.fonts.set(k), bump(), paintFonts());
      fonts.append(b);
    }
    paintFonts();
    for (const x of CF.fonts.LIST) {
      if (!x[4] || document.querySelector(`link[data-pv="${x[0]}"]`)) continue;
      const l = Object.assign(el("link"), { rel: "stylesheet", href: `https://fonts.googleapis.com/css2?family=${x[4]}&display=swap&text=${encodeURIComponent("名字")}` });
      l.dataset.pv = x[0];
      document.head.append(l);
    }

    // 卡背：这里只看默认的那张，上传、删除、设默认、套用到卡都在卡背库
    const backRow = el("div", "back-row");
    const backPv = el("div", "back-pv");
    backPv.append(CF.view.reverse({ mini: true }));
    const backInfo = el("div", "back-btns");
    const libN = CF.backs.list().length;
    backInfo.append(el("p", "hint", `${backName(CF.backs.def() || "def")} · 库里有 ${libN} 张自己的`), btn("卡背库", "layers", "", () => show(backLibPage)));
    backRow.append(backPv, backInfo);

    return subPage(
      "卡面",
      sGroup("卡面上显示", faceRows, "关掉属性，技能也收进档案。"),
      sGroup("名字的字体", [sPad(fonts)]),
      sGroup("默认卡背", [sPad(backRow)])
    );
  }

  const backName = (k) => CF.backs.name(k); // 卡背的名字（库里的、预设的都能改名）

  // 卡背库（设置 › 卡面）：预设和自己上传的一格一格排；点一格：设为默认、套用到卡、删除（6 秒撤销）
  function backLibPage() {
    const w = el("div");
    w.append(header("卡背库"));
    const f = el("div", "form");
    const grid = el("div", "back-pick lib");
    const file = Object.assign(el("input"), { type: "file", accept: "image/*", multiple: true, hidden: true });
    const count = () => {
      const m = new Map();
      for (const c of CF.forge.all()) m.set(c.back || "", (m.get(c.back || "") || 0) + 1);
      return m;
    };
    const paint = () => {
      const def = CF.backs.def() || "def", n = count();
      grid.replaceChildren();
      const tile = (k, name, view, lib) => {
        const b = el("button", "back-opt" + (k === def ? " on" : ""));
        b.type = "button";
        const used = (n.get(k) || 0) + (k === def ? n.get("") || 0 : 0);
        b.append(view, el("span", null, name), el("small", "back-use", k === def ? `默认 · ${used} 张` : used ? `${used} 张在用` : "没在用"));
        b.onclick = () => tileSheet(k, name, lib);
        grid.append(b);
      };
      for (const p of CF.view.BACKS) tile(p.k, backName(p.k), CF.view.reverse({ mini: true, k: p.k }), false);
      for (const x of CF.backs.list()) tile(CF.backs.ref(x.id), backName(CF.backs.ref(x.id)), CF.view.reverse({ mini: true, k: CF.backs.ref(x.id) }), true);
      const up = el("div", "back-up");
      up.append(icon("plus"));
      const b = el("button", "back-opt");
      b.type = "button";
      b.append(up, el("span", null, "上传"));
      b.onclick = () => file.click();
      grid.append(b);
    };
    file.onchange = artPick(async () => {
      const fs = [...file.files];
      file.value = "";
      if (!fs.length) return;
      let added = 0, dup = 0;
      for (const fl of fs) {
        const r = await CF.backs.add(await slimPick(fl, 2048), { n: CF.backs.fileName(fl) });
        r.dup ? dup++ : added++;
      }
      paint();
      toast(added ? `收进 ${added} 张${dup ? `，${dup} 张库里已经有了` : ""}` : "这些库里都已经有了");
    });
    // 点一格：大一点的样子 + 能做的事
    const tileSheet = (k, name, lib) => openSheet((body, sh) => {
      const def = CF.backs.def() || "def";
      const isDef = k === def;
      const h = el("h2", "sheet-h", name);
      body.append(h);
      const pv = el("div", "back-big");
      pv.append(CF.view.reverse({ mini: true, k }));
      body.append(pv);
      // 改名：打完（离开输入框或按完成）就存；清空＝回到原名（预设的作者名字、库里的「我的 第几张」）
      const orig = lib ? "" : CF.view.BACKS.find((b) => b.k === k)?.n || "";
      const nameIn = Object.assign(el("input", "back-name-in"), { value: name, placeholder: orig || "名字（16 字以内）", maxLength: 16, enterKeyHint: "done" });
      const keep = () => {
        const v = nameIn.value.trim();
        if (v === name) return;
        name = CF.backs.rename(k, v);
        nameIn.value = name;
        h.textContent = name;
        paint();
      };
      nameIn.addEventListener("change", keep);
      nameIn.addEventListener("keydown", (e) => e.key === "Enter" && nameIn.blur());
      const nameRow = el("label", "back-name");
      nameRow.append(el("span", null, "名字"), nameIn);
      body.append(nameRow);
      const acts = el("div", "back-acts");
      acts.append(btn(isDef ? "已经是默认卡背" : "设为默认卡背", "check", "wide" + (isDef ? " ghost" : " primary"), () => {
        if (isDef) return;
        const was = def;
        CF.backs.setDef(k === "def" ? null : k);
        sh.close();
        paint();
        toast(`没单独换过的卡都用「${name}」了`, { ms: 6000, act: { label: "撤销", on: () => (CF.backs.setDef(was === "def" ? null : was), w.isConnected && paint(), toast("改回去了")) } });
      }));
      acts.append(btn("套用到卡…", "layers", "wide", () => (sh.close(), setTimeout(() => applySheet(k, name), 320))));
      if (lib) acts.append(btn("从卡背库删除", "trash", "wide ghost danger", async () => {
        sh.close();
        const r = await CF.backs.remove(CF.backs.idOf(k));
        if (!r) return;
        paint();
        const what = [r.used ? `${r.used} 张卡改回跟随默认` : "", r.wasDef ? "默认换回预设" : ""].filter(Boolean).join("，");
        toast(`删了「${name}」${what ? "，" + what : ""}`, { ms: 6000, act: { label: "撤销", on: async () => (await r.undo(), w.isConnected && paint(), toast("放回去了")) } });
      }));
      body.append(acts);
    });
    // 套用到卡：打勾的卡用这张，原本用这张、被取消勾的改回跟随默认
    const applySheet = (k, name) => openSheet((body, sh) => {
      body.append(el("h2", "sheet-h", `用「${name}」的卡`));
      const cards = CF.forge.all();
      const on = new Set(cards.filter((c) => c.back === k).map((c) => c.id));
      const list = el("div", "back-cards");
      const go = btn("", null, "wide primary", () => {
        const map = {};
        for (const c of cards) {
          if (on.has(c.id) && c.back !== k) map[c.id] = k;
          else if (!on.has(c.id) && c.back === k) map[c.id] = "";
        }
        const before = Object.fromEntries(cards.filter((c) => c.id in map).map((c) => [c.id, c.back || ""]));
        const n = CF.forge.setBacks(map);
        sh.close();
        paint();
        if (n) toast(`换好 ${n} 张`, { ms: 6000, act: { label: "撤销", on: () => (CF.forge.setBacks(before), w.isConnected && paint(), toast("改回去了")) } });
      });
      const all = btn("", null, "sm ghost", () => {
        const every = on.size === cards.length;
        for (const c of cards) every ? on.delete(c.id) : on.add(c.id);
        sync();
      });
      const rows = cards.map((c) => {
        const r = el("button", "back-card");
        r.type = "button";
        const cur = c.back && c.back !== k ? backName(c.back) : !c.back ? "跟随默认" : "";
        r.append(el("i", "back-tick"), el("span", "back-cn", CF.view.fullName(c)), el("small", "back-cur", cur));
        r.onclick = () => (on.has(c.id) ? on.delete(c.id) : on.add(c.id), sync());
        list.append(r);
        return [c.id, r];
      });
      const sync = () => {
        for (const [id, r] of rows) r.classList.toggle("on", on.has(id));
        all.querySelector("span")?.remove();
        all.append(el("span", null, on.size === cards.length ? "全不选" : "全选"));
        go.querySelector("span")?.remove();
        go.append(el("span", null, `好了（${on.size} 张）`));
      };
      sync();
      const top = el("div", "back-cards-top");
      top.append(el("p", "hint", "打勾的卡用这张；取消勾的改回跟随默认"), all);
      body.append(top, cards.length ? list : el("p", "hint", "收藏里还没有卡"), go);
    });
    paint();
    f.append(grid, file);
    w.append(f);
    CF.backs.adopt().then((n) => n && w.isConnected && paint(), () => {});
    return w;
  }

  // 你：名字（卡上对你的称呼）＋把老卡里的旧称呼换成现在的名字
  function setYouPage() {
    const me = Object.assign(input(CF.gemini.settings().user, "玩家"), { maxLength: 20, autocomplete: "nickname" });
    const oldIn = Object.assign(input("", "老卡里的旧名字"), { maxLength: 20 });
    const fixName = btn("", "wand", "", () => {
      const v = oldIn.value.trim();
      if (!v) return toast("先写上老卡里的旧名字");
      const now = CF.gemini.settings().user || "玩家";
      if (v === now || v === "玩家") return toast(`已经是「${now}」了`);
      const n = CF.forge.replacePlayerName(v);
      if (n) bump();
      oldIn.value = "";
      toast(n ? `改好 ${n} 张卡` : `没有卡里写着「${v}」`);
    });
    const paintFix = () => (fixName.querySelector("span")?.remove(), fixName.append(el("span", null, `换成「${CF.gemini.settings().user || "玩家"}」`)));
    paintFix();
    me.oninput = () => (CF.gemini.save({ user: me.value.trim() }), bump(), paintFix());
    return subPage(
      "你",
      sGroup("名字", [sPad(me)], "卡上的台词和档案会这样叫你。"),
      sGroup("老卡里的旧名字", [sPad(oldIn, fixName)], "改名前做的卡，台词里还是旧名字。")
    );
  }

  function setPlayPage() {
    return subPage(
      "把玩与音效",
      sGroup("转动卡片", [sPad(sSeg([["drag", "手指", "move"], ["gyro", "陀螺仪", "compass"]], () => (store.get("cf.spMode") === "gyro" ? "gyro" : "drag"), (v) => store.set("cf.spMode", v)))]),
      sGroup(null, [sSwitch("音效", () => store.get("cf.sfx") !== false, (v) => (store.set("cf.sfx", v), v && CF.sfx?.flip()))])
    );
  }

  // 模型与 Key：两格（找资料、写卡）各选一家和模型，Key 填在同一页最下面
  function setModelPage() {
    const P = CF.gemini.PROV;
    const keyIn = {};
    const keyRows = [];
    for (const p of Object.keys(P)) {
      const k = Object.assign(input(CF.gemini.settings().keys[p], "贴上 Key"), { type: "password", autocomplete: "off" });
      k.oninput = () => (CF.gemini.save({ keys: { ...CF.gemini.settings().keys, [p]: k.value.trim() } }), bump());
      keyIn[p] = k;
      const pad = sPad(field(P[p].name, k));
      if (P[p].hosts) {
        pad.append(sSeg(Object.entries(P[p].hosts).map(([v, h]) => [v, h.name]), () => CF.gemini.settings().glmHost, (v) => CF.gemini.save({ glmHost: v })));
      }
      keyRows.push(pad);
    }
    const slotBox = (slot) => {
      const model = el("select");
      const custom = Object.assign(input("", "自己写模型名"), { hidden: true });
      const note = el("p", "set-note", "");
      const cur = () => CF.gemini.settings()[slot];
      const put = (patch) => (CF.gemini.save({ [slot]: { ...cur(), ...patch } }), bump());
      const fillModels = () => {
        const x = cur();
        let list = store.get("cf.models." + x.p) || (x.p === "gemini" ? store.get("cf.models") : null) || P[x.p].models.map((id) => ({ id, label: id }));
        const m = x.m || P[x.p].models[0];
        if (m && !list.some((y) => y.id === m)) list = [{ id: m, label: m }, ...list];
        model.replaceChildren();
        for (const y of list) model.append(Object.assign(el("option", null, y.label === y.id ? y.id : `${y.label}（${y.id}）`), { value: y.id, selected: y.id === m }));
        model.append(Object.assign(el("option", null, "自己写……"), { value: "__custom" }));
        custom.hidden = true;
        note.textContent = slot === "research" && !CF.gemini.canSearch(x.p, m) ? "这个模型不能联网，资料凭记忆写。" : "";
        note.hidden = !note.textContent;
      };
      const seg = sSeg(Object.keys(P).map((p) => [p, P[p].name]), () => cur().p, (p) => (put({ p, m: (store.get("cf.models." + p) || [])[0]?.id || P[p].models[0] }), fillModels()), "seg3");
      model.onchange = () => {
        custom.hidden = model.value !== "__custom";
        if (!custom.hidden) return custom.focus();
        put({ m: model.value });
        fillModels();
      };
      custom.oninput = () => custom.value.trim() && put({ m: custom.value.trim() });
      const pull = btn("拉取模型", "download", "sm", async () => {
        const x = cur(), k = CF.gemini.settings().keys[x.p];
        if (!k) {
          toast(`在下面填上 ${P[x.p].name} 的 Key 就能拉`);
          keyIn[x.p].scrollIntoView({ behavior: "smooth", block: "center" });
          return setTimeout(() => keyIn[x.p].focus({ preventScroll: true }), 350);
        }
        pull.disabled = true;
        pull.classList.add("is-busy");
        try {
          const list = await CF.gemini.models(x.p, k);
          if (!list.length) throw new Error("这把 Key 没有能用的模型");
          store.set("cf.models." + x.p, list);
          if (!list.some((y) => y.id === x.m)) put({ m: list[0].id });
          fillModels();
          toast(`拉到 ${list.length} 个模型`);
        } catch (err) {
          toast("没拉到：" + err.message);
        }
        pull.disabled = false;
        pull.classList.remove("is-busy");
      });
      const testBtn = btn("测试", "check", "sm", async () => {
        testBtn.disabled = true;
        testBtn.classList.add("is-busy");
        try {
          await CF.gemini.test(slot);
          toast("接上了");
        } catch (err) {
          toast("没接上：" + err.message);
        }
        testBtn.disabled = false;
        testBtn.classList.remove("is-busy");
      });
      const mrow = el("div", "model-row");
      mrow.append(model, pull, testBtn);
      fillModels();
      return sPad(seg, mrow, custom, note);
    };
    return subPage(
      "模型与 Key",
      sGroup("找资料", [slotBox("research")]),
      sGroup("写卡", [slotBox("write")]),
      sGroup("Key", keyRows, "没填 Key 的那格只出空白卡。Key 只存在这个浏览器里。")
    );
  }

  // 抽卡偏好：角色范围、存的原作资料、档案里要不要列资料来源
  function setDrawPage() {
    const secs = [
      sGroup(null, [sSwitch("也抽男性和人外", () => !!store.get("cf.anyKind"), (v) => {
        store.set("cf.anyKind", v);
        if (!v && draft.cast) (draft.cast = ""), saveDraft();
      })]),
    ];
    if (lib.all().length) {
      const list = el("div", "saved-notes");
      const paintSaved = () => {
        list.replaceChildren();
        for (const x of lib.all()) {
          const r = el("div", "saved-row");
          r.append(el("span", null, `${x.work} · ${x.name}${x.focus ? ` · ${x.focus}` : ""}`), el("small", null, day(x.t)), btn(null, "trash", "icon sm", () => {
            // 直接删、给 6 秒撤销（整理一份资料要联网搜好一阵，误删很可惜）
            const before = lib.all();
            lib.del(x.key);
            bump();
            paintSaved();
            toast("删掉了", { ms: 6000, act: { label: "撤销", on: () => (store.set("cf.notes", before), bump(), list.isConnected && paintSaved(), toast("放回去了")) } });
          }));
          list.append(r);
        }
      };
      paintSaved();
      secs.push(sGroup("存的原作资料", [sPad(list)], "再抽同一个角色时直接用，不用重查。"));
    }
    secs.push(sGroup(null, [sSwitch("档案里列出资料来源", () => !!store.get("cf.showRefs"), (v) => store.set("cf.showRefs", v))]));
    return subPage("抽卡偏好", ...secs);
  }

  function setDataPage() {
    const file = Object.assign(el("input"), { type: "file", accept: ".zip,.wtcg,.json,application/zip,application/json", hidden: true });
    file.onchange = () => {
      const fl = file.files[0];
      file.value = "";
      importFile(fl, { onHome: false });
    };
    const backupZip = btn("备份全部（含图）", "layers", "primary", async () => {
      backupZip.disabled = true;
      backupZip.classList.add("is-busy");
      try {
        const b = await CF.forge.exportZip();
        const fname = "WaifuTCG-完整备份.wtcg.zip";
        const fObj = new File([b], fname, { type: "application/zip" });
        if (navigator.canShare?.({ files: [fObj] })) {
          await navigator.share({ files: [fObj], title: "Waifu TCG 完整备份" });
          toast(`已备份（${kb(b.size)}）`);
        } else {
          const u = URL.createObjectURL(b);
          const a = Object.assign(el("a"), { href: u, download: fname });
          a.click();
          setTimeout(() => URL.revokeObjectURL(u), 2000);
          toast(`已备份（${kb(b.size)}）`);
        }
      } catch (e) {
        if (e?.name !== "AbortError") toast("备份失败：" + (e?.message || e));
      } finally {
        backupZip.disabled = false;
        backupZip.classList.remove("is-busy");
      }
    });
    const clearAll = btn("删除全部卡", "trash", "ghost danger", () => {
      const n = CF.forge.all().length;
      if (!n) return toast("收藏里还没有卡");
      if (!confirm(`删掉全部 ${n} 张卡？图也一起删，找不回来。`)) return;
      if (!confirm(`再确认一次：真的要永久清空这 ${n} 张卡吗？`)) return;
      CF.forge.removeAll();
      if (draft.ref) (draft.ref = ""), saveDraft();
      bump();
      toast(`清空了 ${n} 张卡`);
      show(setDataPage, { replace: true });
    });
    return subPage(
      "收藏与备份",
      sGroup("导入", [sPad(btn("导入卡包或 JSON", "upload", "", () => file.click()), file)]),
      sGroup("备份", [sPad(backupZip, btn("导出文字版（不含图）", "download", "ghost", () => download("WaifuTCG-收藏.json", CF.forge.exportJSON())))], "换手机时导入它就能恢复。"),
      sGroup(null, [sPad(clearAll)])
    );
  }

  // 存储与离线：节能模式、离线字体
  function setStorePage() {
    const offState = el("p", "set-note", "");
    const paintOff = async () => {
      const x = await CF.fonts.stored();
      offState.textContent = x.n ? `已经存了 ${x.n} 个字体档${x.mb ? `（约 ${x.mb} MB）` : ""}` : "还没存";
    };
    paintOff();
    const dl = btn("下载离线字体", "download", "", async () => {
      dl.disabled = true;
      dl.classList.add("is-busy");
      try {
        const n = await CF.fonts.download((d, all) => (offState.textContent = `下载中 ${d} / ${all}`));
        toast(`存好了 ${n} 个字体档`);
      } catch (err) {
        toast("没下载好：" + err.message);
      }
      dl.disabled = false;
      dl.classList.remove("is-busy");
      paintOff();
    });
    const offRow = el("div", "off-row");
    offRow.append(dl, btn("删掉", "trash", "ghost", async () => (await CF.fonts.clear(), paintOff(), toast("删掉了"))));
    return subPage(
      "存储与离线",
      sGroup(null, [sSwitch("节能模式", () => eco(), (v) => store.set("cf.eco", v))], "收藏里的卡用静态小图，滑起来更顺。"),
      sGroup("离线字体", [sPad(offRow, offState)], "没网也能显示名字字体。")
    );
  }

  function settings() {
    const s = CF.gemini.settings();
    const w = el("div", "set-home");
    const hd = el("div", "big-hd");
    const tt = el("div");
    tt.append(el("span", "brand", "WAIFU TCG"), el("h1", null, "设置"));
    hd.append(tt);
    w.append(hd);

    // 顶部个人名片（模仿 iPhone 设置顶部的 Apple ID 卡片）：点进去改名字、换掉老卡里的旧名字
    const prof = el("button", "set-prof");
    prof.type = "button";
    const av = el("div", "set-av");
    av.append(icon("user"));
    const pin = el("div", "set-prof-in");
    pin.append(el("span", "set-name", s.user || "玩家"), el("span", "set-prof-k", "卡上对你的称呼"));
    prof.append(av, pin, icon("right", "chev"));
    prof.onclick = () => show(setYouPage);
    w.append(prof);

    const group = (title, rows) => {
      const sec = el("div", "set-sec");
      if (title) sec.append(el("h3", "set-h", title));
      const box = el("div", "set-group");
      for (const r of rows) box.append(r);
      sec.append(box);
      return sec;
    };
    const row = (ic, tone, label, val, on) => {
      const b = el("button", "set-row");
      b.type = "button";
      const badge = el("i", "set-ic " + tone);
      badge.append(icon(ic));
      b.append(badge, el("span", "set-k", label), el("span", "set-v", val), icon("right", "chev"));
      b.onclick = on;
      return b;
    };

    const curTheme = (CF.util.THEMES.find((x) => x[0] === themeNow()) || CF.util.THEMES[0])[1];
    const curFace = (store.get("cf.face") || "full") === "name" ? "只留名字" : "完整";
    const playText = `${store.get("cf.spMode") === "gyro" ? "陀螺仪" : "手指"} · 音效${store.get("cf.sfx") !== false ? "开" : "关"}`;
    const anyKindText = store.get("cf.anyKind") ? "含男性 · 人外" : "只抽女性";
    const ws = s.write || {};
    const modelText = s.keys?.[ws.p] ? CF.gemini.PROV[ws.p]?.name || "" : "没接模型";
    const cardCount = CF.forge.all().length;

    w.append(
      group("外观", [
        row("palette", "pink", "主题", curTheme, () => show(setThemePage)),
        row("image", "purple", "卡面", `${curFace} · ${CF.fonts.cur()[1]}`, () => show(setCardPage)),
        row("move", "blue", "把玩与音效", playText, () => show(setPlayPage)),
      ]),
      group("生成", [
        row("sparkle", "amber", "模型与 Key", modelText, () => show(setModelPage)),
        row("users", "teal", "抽卡偏好", anyKindText, () => show(setDrawPage)),
      ]),
      group("数据", [
        row("book", "indigo", "收藏与备份", `${cardCount} 张`, () => show(setDataPage)),
        row("download", "slate", "存储与离线", eco() ? "节能开" : "节能关", () => show(setStorePage)),
      ])
    );
    return w;
  }

  history.replaceState({ d: 1 }, "");
  TABS = [home, settings];
  show(home, { replace: true });
})();
