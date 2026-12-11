// 分享我的卡牌：画一张直式的分享图（1080 × 1920，手机限时动态、聊天都好用），可以填市场价。
//   主体就是卡（作者：名字、职阶、属性卡面上都有，图上不要另外再写）：卡照卡面原样画、放大摆在中间，
//   背景是立绘放大糊开、压暗，卡后面一圈稀有度色的光；底下只有市场价（填了才有），最下面一行小字（谁的收藏、日期）。
//   装进评级盒的卡画成盒子（标签、评分、编号）。全部用 canvas 自己画，不截网页（iPhone 的 Safari 不让网页截自己），
//   颜色从 CSS 变量读（卡是实物，不跟主题）。卡面的排法和 card_view 同一套比例（u 是卡宽的 1%），改卡面要两边一起改。
CF.share = (() => {
  const W = 1080, H = 1920;
  const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const hexes = (k) => (css(k).match(/#[0-9a-f]{6}/gi) || []);
  // 稀有度色（和 CSS 同一套）
  const RC = { N: "--r-n", R: "--r-r", SR: "--r-sr", SSR: "--r-ssr", UR: "--r-ur", LR: "--r-lr", SP: "--r-sp", SSP: "--r-ssp", SEC: "--r-sec" };
  const rcOf = (r) => css(RC[r] || "--r-sr") || "#c79cf0";
  const tier = (r) => Math.max(0, CF.util.RARITY.indexOf(r));
  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  // 市场价：玩家自己填；币别四种
  const CUR = [["CNY", "人民币", (v) => `¥${v}`], ["USD", "美元", (v) => `$${v}`], ["JPY", "日元", (v) => `${v}円`], ["EUR", "欧元", (v) => `€${v}`]];
  const money = (p) => {
    if (!p || !(+p.v > 0)) return "";
    const c = CUR.find((x) => x[0] === p.c) || CUR[0];
    return c[2]((+p.v).toLocaleString("en-US", { maximumFractionDigits: 2 }));
  };

  // 等太久就不等了（iPhone 的 Safari 载字体、读图有时候永远不回，分享页就一直停在「还在画」）
  const within = (p, ms, v) => Promise.race([p, new Promise((r) => setTimeout(() => r(v), ms))]);
  const img = (src) => new Promise((res) => {
    if (!src) return res(null);
    const i = new Image();
    const ok = async () => {
      if (typeof i.decode === "function") await i.decode().catch(() => {});
      res(i.naturalWidth > 0 && i.naturalHeight > 0 ? i : null);
    };
    i.onload = ok;
    i.onerror = () => res(null);
    i.src = src;
  });
  // 有没有透明的地方（去背的图）：看四个角
  const clear = (im) => {
    const c = Object.assign(document.createElement("canvas"), { width: 24, height: 24 });
    const g = c.getContext("2d");
    g.drawImage(im, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    return [0, 23, 24 * 23, 24 * 24 - 1].some((i) => d[i * 4 + 3] < 40);
  };
  const cover = (g, im, x, y, w, h, fy = 0.2) => {
    const s = Math.max(w / im.width, h / im.height);
    const iw = im.width * s, ih = im.height * s;
    g.drawImage(im, x + (w - iw) / 2, y + (h - ih) * fy, iw, ih);
  };
  // 字太长就缩小，放得下为止
  const fit = (g, text, font, size, max) => {
    let s = size;
    do g.font = font.replace("{s}", s); while (g.measureText(text).width > max && (s -= 2) > size * 0.4);
    return s;
  };

  // 边框的材质：N 素色；R～UR 稀有度色的金属；LR 彩虹；SP 起鎏金
  function frameFill(g, r, x, y, w, h) {
    const t = tier(r);
    const lin = (stops) => {
      const gr = g.createLinearGradient(x, y, x + w, y + h);
      stops.forEach((c, i) => gr.addColorStop(i / Math.max(1, stops.length - 1), c));
      return gr;
    };
    if (t === 5 || t >= 8) return lin(hexes("--rainbow"));
    if (t >= 6) return lin(hexes("--gilt"));
    const c = rcOf(r);
    return t === 0 ? c : lin([c, "#ffffff", c, rgba(c, 0.85), c]);
  }

  // 字画在某一点的正中间：照字形实际的上下（和左右）范围算，不靠字体的行距（中文字体上下空白不一样多，大写字母会偏，作者说了很多次）
  //   center 为真时左右也照字形置中；否则 x 是左边
  const mid = (g, text, x, cy, center = false) => {
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    const m = g.measureText(text);
    const dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    const dx = center ? -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2 + m.actualBoundingBoxLeft : 0;
    g.fillText(text, x + dx, cy + dy);
  };
  // 圆角框里的字：小牌、胶囊用
  const pill = (g, x, y, w, h, r, fill, stroke, lw = 1) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    if (fill) (g.fillStyle = fill), g.fill();
    if (stroke) (g.lineWidth = lw), (g.strokeStyle = stroke), g.stroke();
  };
  const mixW = (hex, k) => {
    const n = parseInt(hex.slice(1), 16), m = (v) => Math.round(v + (255 - v) * k);
    return `rgb(${m((n >> 16) & 255)},${m((n >> 8) & 255)},${m(n & 255)})`;
  };
  // 稀有度小牌（和卡面上的一样）：回传宽度
  function badge(g, r, x, cy, u) {
    if (!r) return 0;
    const h = 3.6 * u;
    g.font = `800 ${2.4 * u}px "Noto Sans SC", sans-serif`;
    const w = Math.max(7.2 * u, g.measureText(r).width + 2 * u); // 和卡面一样宽（.cv-face .rk 的 min-width），名字才对得齐
    const t = tier(r), c = rcOf(r);
    pill(g, x, cy - h / 2, w, h, 0.8 * u, t >= 5 ? (css("--face2") || "#140a22") : rgba(c, 0.14), t >= 5 ? frameFill(g, r, x, cy - h / 2, w, h) : rgba(c, 0.55), t >= 5 ? 0.35 * u : Math.max(1, 0.2 * u));
    g.fillStyle = c;
    mid(g, r, x + w / 2, cy, true);
    return w;
  }
  // 一排会换行的东西：items 是 [宽度, 画的函数]；回传画完的高度
  function flow(items, x, y, w, rowH, gapX, gapY, draw) {
    let cx = x, cy = y;
    for (const [iw, fn] of items) {
      if (cx > x && cx + iw > x + w) (cx = x), (cy += rowH + gapY);
      if (draw) fn(cx, cy);
      cx += iw + gapX;
    }
    return items.length ? cy - y + rowH : 0;
  }

  // 一张卡：照卡面画（和 card_view 的卡面同一套比例，u 是卡宽的 1%）——边框、立绘、上排两颗、内框、底下的名字、标签、属性、技能、特征、卡号线
  //   glow 可以是数字（光晕糊开几 px，长图里卡小，光要跟着小）；side: false 时「全向」出框也只从顶上冒出来（长图里左右是别的卡）
  function drawCard(g, card, art, x, y, w, { glow = true, inSlab = false, side = true } = {}) {
    const h = (w * 7) / 5, u = w / 100, t = tier(card.rarity);
    const clean = !!card.cleanFace;
    const rad = 5.1 * u, bw = clean ? 0 : [0.6, 0.6, 0.6, 0.86, 0.86, 0.86, 1.15, 1.15, 1.43][t] * u;
    const rc = rcOf(card.rarity), ink = "#ffffff", face2 = css("--face2") || "#140a22";
    const plain = CF.util.store.get("cf.face") === "name";
    g.save();
    g.shadowColor = clean ? "rgba(0,0,0,0.45)" : rgba(rc, 0.55);
    g.shadowBlur = glow ? (typeof glow === "number" ? glow : clean ? 50 : 80) : 0; // 静态小图不画外面那圈光（图的大小就是卡的大小，光只会剩上面一截）
    g.beginPath();
    g.roundRect(x, y, w, h, rad);
    g.fillStyle = clean ? "#0e0b14" : frameFill(g, card.rarity, x, y, w, h);
    g.fill();
    g.restore();
    // 卡面
    const fx = x + bw, fy = y + bw, fw = w - 2 * bw, fh = h - 2 * bw;
    g.save();
    g.beginPath();
    g.roundRect(fx, fy, fw, fh, Math.max(0, rad - bw));
    g.clip();
    if (clean) {
      g.fillStyle = "#0e0b14";
      g.fillRect(fx, fy, fw, fh);
    } else {
      const bg = g.createRadialGradient(fx + fw / 2, fy + fh * 0.22, 0, fx + fw / 2, fy + fh * 0.22, fh * 0.8);
      bg.addColorStop(0, rgba(rc, 0.4));
      bg.addColorStop(0.72, face2);
      g.fillStyle = face2;
      g.fillRect(fx, fy, fw, fh);
      g.fillStyle = bg;
      g.fillRect(fx, fy, fw, fh);
    }
    // 画背景、碎镜边框、人物、空间场景额外图层（开着空间场景时照深度 z 从远到近排，并套上模糊）
    const spOn = !!card.spatial?.on;
    const at = art?.at && { x: fx + art.at.l * fw, y: fy + art.at.t * fh, w: art.at.w * fw, h: art.at.h * fh };
    const drawCover = (im, f, blur) => {
      const s = f?.s || 1;
      g.save();
      if (blur > 0.05) g.filter = `blur(${(blur * u * 0.35).toFixed(2)}px)`;
      g.translate(fx + fw / 2 + (f?.x || 0) * fw, fy + fh / 2 + (f?.y || 0) * fh);
      g.scale(s, s);
      cover(g, im, -fw / 2, -fh / 2, fw, fh, 0.5);
      g.restore();
    };
    const items = [];
    if (art?.bg) items.push({ z: spOn ? (card.spatial.bg?.z ?? -0.65) : -1, fn: () => drawCover(art.bg, card.bgFit, spOn ? (card.spatial.bg?.blur || 0) : 0) });
    if (art?.fborder) items.push({ z: spOn ? 0 : (card.popMode === "none" ? 0.5 : -0.5), fn: () => {
      // 和卡页上同一份调色（.cv-fb-base 的 saturate / contrast），分享图、小图的碎镜边框才不会比卡页上艳
      g.save();
      g.filter = "saturate(0.84) contrast(1.08)";
      g.drawImage(art.fborder, fx, fy, fw, fh);
      g.restore();
    } });
    if (art?.im) items.push({
      z: spOn ? (card.spatial.art?.z ?? 0.25) : 0,
      fn: () => {
        const b = spOn ? (card.spatial.art?.blur || 0) : 0;
        g.save();
        if (b > 0.05) g.filter = `blur(${(b * u * 0.35).toFixed(2)}px)`;
        if (at) g.drawImage(art.im, at.x, at.y, at.w, at.h);
        else cover(g, art.im, fx, fy, fw, fh);
        g.restore();
      },
    });
    const drawSpLayer = (im, l) => {
      const blur = l.blur || 0;
      if (!l.fx) return drawCover(im, l, blur);
      if (l.fx === "emboss") {
        const tw = Math.max(1, Math.round(fw)), th = Math.max(1, Math.round(fh));
        const tmp = document.createElement("canvas");
        tmp.width = tw;
        tmp.height = th;
        const tg = tmp.getContext("2d");
        if (!tg) return;
        const s = l.s || 1;
        tg.save();
        if (blur > 0.05) tg.filter = `blur(${(blur * u * 0.35).toFixed(2)}px)`;
        tg.translate(tw / 2 + (l.x || 0) * tw, th / 2 + (l.y || 0) * th);
        tg.scale(s, s);
        cover(tg, im, -tw / 2, -th / 2, tw, th, 0.5);
        tg.restore();
        tg.globalCompositeOperation = "source-in";
        const grd = tg.createLinearGradient(0, 0, tw * 0.85, th * 0.72);
        grd.addColorStop(0.0, "rgba(215, 240, 255, 0.78)");
        grd.addColorStop(0.32, "rgba(255, 255, 255, 0.92)");
        grd.addColorStop(0.62, "rgba(185, 224, 255, 0.28)");
        grd.addColorStop(1.0, "rgba(185, 224, 255, 0)");
        tg.fillStyle = grd;
        tg.fillRect(0, 0, tw, th);
        g.save();
        g.globalCompositeOperation = "screen";
        g.globalAlpha = 0.42;
        g.drawImage(tmp, fx, fy, fw, fh);
        g.restore();
        tmp.width = 0;
        tmp.height = 0;
        return;
      }
      g.save();
      if (l.fx === "gold") g.filter = "sepia(0.6) saturate(2.1) hue-rotate(-10deg) contrast(1.08)";
      else if (l.fx === "chrome") g.filter = "saturate(0.32) contrast(1.16)";
      else g.filter = "saturate(1.35) contrast(1.06)";
      drawCover(im, l, blur);
      g.restore();
      const tw = Math.max(1, Math.round(fw)), th = Math.max(1, Math.round(fh));
      const tmp = document.createElement("canvas");
      tmp.width = tw;
      tmp.height = th;
      const tg = tmp.getContext("2d");
      if (!tg) return;
      const s = l.s || 1;
      tg.save();
      if (blur > 0.05) tg.filter = `blur(${(blur * u * 0.35).toFixed(2)}px)`;
      tg.translate(tw / 2 + (l.x || 0) * tw, th / 2 + (l.y || 0) * th);
      tg.scale(s, s);
      cover(tg, im, -tw / 2, -th / 2, tw, th, 0.5);
      tg.restore();
      tg.globalCompositeOperation = "source-in";
      const pal = l.fx === "gold"
        ? ["#fff9dc", "#ffd966", "#ffeaa0", "#ffffff"]
        : l.fx === "chrome"
        ? ["#ffffff", "#8cf4ff", "#66b2ff", "#ffe8a6"]
        : ["#ffffff", "#38f5ff", "#ff48c8", "#ffe842", "#46ffa8", "#7c6bff"];
      const dot = Math.max(1, u * 0.55);
      let seed = 1337;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      const count = Math.min(2600, Math.round((tw * th) / Math.max(36, 110 * u * u)));
      for (let i = 0; i < count; i++) {
        tg.fillStyle = pal[i % pal.length];
        tg.globalAlpha = 0.35 + rnd() * 0.65;
        tg.fillRect(rnd() * tw, rnd() * th, dot, dot);
      }
      g.save();
      g.globalCompositeOperation = "screen";
      g.globalAlpha = 0.72;
      g.drawImage(tmp, fx, fy, fw, fh);
      g.restore();
      tmp.width = 0;
      tmp.height = 0;
    };
    if (spOn && art?.sp?.length) {
      for (const { l, im: lim } of art.sp) items.push({ z: l.z || 0, fn: () => drawSpLayer(lim, l) });
    }
    if (items.length) {
      items.sort((a, b) => a.z - b.z);
      for (const it of items) it.fn();
    } else if (!clean) {
      g.fillStyle = rgba(rc, 0.35);
      g.font = `900 ${62 * u}px "Noto Serif SC", serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText((card.name || "?").slice(0, 1), fx + fw / 2, fy + fh * 0.4);
    }
    if (!clean) {
      // 底下的暗色（和卡面一样：下面一半、半透明）
      const sh = g.createLinearGradient(0, fy + fh * (plain ? 0.66 : 0.48), 0, fy + fh);
      sh.addColorStop(0, rgba(face2, 0));
      sh.addColorStop(0.4, rgba(face2, 0.45));
      sh.addColorStop(0.75, rgba(face2, 0.8));
      sh.addColorStop(1, rgba(face2, 0.92));
      g.fillStyle = sh;
      g.fillRect(fx, fy, fw, fh);
    }
    // 烫金签名：压在暗色上面、字下面，位置和卡面一样（CF.view.SIGN0 加 signFit，以签名中间为准放大）
    if (art?.sign) {
      const f = card.signFit || {}, s0 = CF.view.SIGN0, k = f.s || 1;
      const sw = s0.w * fw, shh = (sw * art.sign.height) / art.sign.width;
      const cx = fx + (s0.l + (f.x || 0)) * fw + sw / 2, cy = fy + (s0.t + (f.y || 0)) * fh + shh / 2;
      g.drawImage(art.sign, cx - (sw * k) / 2, cy - (shh * k) / 2, sw * k, shh * k);
    }
    // 一道斜的光
    const gl = g.createLinearGradient(fx, fy, fx + fw, fy + fh);
    gl.addColorStop(0.3, "rgba(255,255,255,0)");
    gl.addColorStop(0.42, "rgba(255,255,255,0.12)");
    gl.addColorStop(0.5, "rgba(255,255,255,0)");
    g.fillStyle = gl;
    g.fillRect(fx, fy, fw, fh);
    if (clean) {
      g.restore();
      const pm = card.popMode || "top";
      if (at && art.clear && pm !== "inner" && pm !== "none") {
        g.save();
        g.beginPath();
        if (pm === "all" && !inSlab && side) g.rect(fx - 0.26 * fw, fy - 0.3 * fh, fw * 1.52, fh * 1.3);
        else g.rect(fx - 0.03 * fw, fy - 0.3 * fh, fw * 1.06, 0.3 * fh + 5 * u);
        g.clip();
        g.drawImage(art.im, at.x, at.y, at.w, at.h);
        g.restore();
      }
      return h;
    }

    // 下面一块，由下往上排
    // 和卡面一样：下面一块在卡面里（边框里面）往里 4.5u、离下缘 3.4u；卡号线的字底下还有字体的下缘空白
    // SEC 有烫金线框：字往里收，让开线（和卡面的 .cv.r-sec 一样）
    const mx = t >= 8 ? 5.5 : 4.5, mb = t >= 8 ? 7 : 3.4, mt = t >= 8 ? 6.8 : 4;
    const L = x + bw + mx * u, R = x + w - bw - mx * u, PW = R - L, gap = 1.8 * u;
    let by = y + h - bw - mb * u - 0.55 * u; // 目前的下缘（卡号线的字的基线）
    const shadowText = () => ((g.shadowColor = "rgba(0,0,0,0.7)"), (g.shadowBlur = 1.2 * u), (g.shadowOffsetY = 0.3 * u));
    const noShadow = () => ((g.shadowBlur = 0), (g.shadowOffsetY = 0));
    // 卡号线
    g.textBaseline = "alphabetic";
    g.font = `700 ${2.5 * u}px "Unbounded", sans-serif`;
    g.fillStyle = "rgba(255,255,255,0.42)";
    g.textAlign = "left";
    if ("letterSpacing" in g) g.letterSpacing = `${0.35 * u}px`;
    g.fillText("WAIFU TCG", L, by);
    g.textAlign = "right";
    g.fillText(`${card.rarity || ""} · No.${CF.view.serial(card)}`, R, by);
    if ("letterSpacing" in g) g.letterSpacing = "0px";
    by -= 2.5 * u + 1.4 * u;
    g.fillStyle = "rgba(255,255,255,0.1)";
    g.fillRect(L, by, PW, Math.max(1, 0.25 * u));
    by -= gap;
    // 和卡面一样的排法（app.css 的 .cv-panel）：全部靠左一条线；技能、特征两栏的格子；名字一行、称号 · 职阶一行、标签一行
    const badgeW = (r) => {
      if (!r) return 0;
      g.font = `800 ${2.4 * u}px "Noto Sans SC", sans-serif`;
      return Math.max(7.2 * u, g.measureText(r).width + 2 * u);
    };
    // 字太长就在格子里换行（照字一个一个量）
    const wrap = (text, maxW) => {
      const out = [];
      let line = "";
      for (const ch of String(text)) {
        if (line && g.measureText(line + ch).width > maxW) (out.push(line), (line = ""));
        line += ch;
      }
      if (line) out.push(line);
      return out.length ? out : [""];
    };
    // 两栏的格子：每格稀有度小牌 + 名字，小牌和名字上下置中；回传高度和画的函数
    const grid = (items, font, color) => {
      const colW = (PW - 3 * u) / 2, lh = 3.8 * u * 1.15, rowGap = 1.4 * u;
      g.font = font;
      const cells = items.map((x) => {
        const bw = badgeW(x.r);
        g.font = font;
        const lines = wrap(x.n, colW - (bw ? bw + 1.4 * u : 0));
        return { ...x, bw, lines, h: Math.max(x.r ? 3.6 * u : 0, lines.length * lh) };
      });
      const rows = [];
      for (let k = 0; k < cells.length; k += 2) rows.push(cells.slice(k, k + 2));
      const rowH = rows.map((r) => Math.max(...r.map((c) => c.h)));
      const h = rowH.reduce((a, b) => a + b, 0) + rowGap * Math.max(0, rows.length - 1);
      const draw = (top) => {
        let ry = top;
        rows.forEach((r, ri) => {
          r.forEach((c, ci) => {
            const cx = L + ci * (colW + 3 * u), mid = ry + rowH[ri] / 2;
            let tx = cx;
            if (c.r) tx += badge(g, c.r, cx, mid, u) + 1.4 * u;
            g.font = font;
            g.fillStyle = color;
            shadowText();
            const top0 = mid - (c.lines.length * lh) / 2;
            c.lines.forEach((ln, li) => midText(ln, tx, c.lines.length === 1 ? mid : top0 + lh * (li + 0.5)));
            noShadow();
          });
          ry += rowH[ri] + rowGap;
        });
      };
      return { h, draw };
    };
    const midText = (t2, x2, cy2) => mid(g, t2, x2, cy2);
    if (!plain) {
      // 卡面只放技能，特征只在档案（和卡面一样）
      // 技能：稀有度小牌 + 名字（卡自己的稀有度色）
      // 卡页的小闪电关着（cf.skills）就不画技能，和卡页上看到的一样（作者：分享图冒出隐藏过的东西）
      const sItems = CF.view.skillsOn() ? CF.view.faceList(card, card.skills).map((k) => ({ r: k.r, n: k.n })) : [];
      if (sItems.length) {
        const bl = grid(sItems, `400 ${3.8 * u}px "Smiley Sans", "Noto Sans SC", sans-serif`, mixW(rc, 0.3));
        bl.draw(by - bl.h);
        by -= bl.h + gap;
      }
      // 属性：一排八格一样宽、间距一样（.cv-stats），英文缩写在上、数字在下，靠格子左边；分隔线在两格中间
      const stats = (card.stats || []).slice(0, 8);
      if (stats.length) {
        const pad = 1.6 * u, lab = 2.2 * u, g2 = 1.1 * u, num = 4.6 * u, cg = 2.4 * u;
        const sh2 = pad + lab + g2 + num + pad, top = by - sh2, n = stats.length, cw = (PW - cg * (n - 1)) / n, line = Math.max(1, 0.25 * u);
        g.fillStyle = "rgba(255,255,255,0.16)";
        g.fillRect(L, top, PW, line);
        g.fillRect(L, by - line, PW, line);
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        stats.forEach((st, k) => {
          const x0 = L + (cw + cg) * k, cx = x0 + cw / 2; // 每格的缩写和数字在格子正中
          if (k) (g.fillStyle = "rgba(255,255,255,0.1)"), g.fillRect(x0 - cg / 2, top + pad, line, sh2 - 2 * pad);
          g.font = `700 ${lab}px "Unbounded", "Noto Sans SC", sans-serif`;
          if ("letterSpacing" in g) g.letterSpacing = `${0.06 * lab}px`;
          g.fillStyle = "rgba(255,255,255,0.62)";
          g.fillText(CF.view.abbr(st.k), cx + 0.03 * lab, top + pad + 0.9 * lab); // 字距加在每个字后面，往右挪半个字距才置中
          if ("letterSpacing" in g) g.letterSpacing = "0px";
          g.font = `800 ${num}px "Noto Sans SC", sans-serif`;
          g.fillStyle = ink;
          shadowText();
          g.fillText(String(st.v), cx, top + pad + lab + g2 + 0.92 * num);
          noShadow();
        });
        by = top - gap;
      }
      // 标签：一行，比称号淡、比称号小
      if (CF.view.tagsOf(card).length) {
        const tg = CF.view.tagsOf(card).slice(0, 4).join(" · ");
        g.letterSpacing = "0.08em"; // 和卡面一样拉开字距（不支援的浏览器就照原样）
        fit(g, tg, `500 {s}px "Noto Sans SC", sans-serif`, 2.6 * u, PW);
        g.fillStyle = "rgba(255,255,255,0.62)";
        g.textBaseline = "alphabetic";
        g.textAlign = "left";
        shadowText();
        g.fillText(tg, L, by - 0.5 * u);
        noShadow();
        g.letterSpacing = "0px";
        by -= 2.6 * u * 1.3 + gap - 1.3 * u;
      }
    }
    // 名字一行，称号 · 职阶在下面一行
    const name = CF.view.fullName(card);
    const sub = CF.view.subline(card);
    const nS = (plain ? 10 : 8) * (CF.fonts.cur()[5] || 1), sS = plain ? 3.6 : 3;
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    if (sub) {
      g.letterSpacing = "0.12em";
      fit(g, sub, `700 {s}px "Noto Sans SC", sans-serif`, sS * u, PW);
      g.fillStyle = "rgba(255,255,255,0.8)";
      shadowText();
      g.fillText(sub, L, by - 0.4 * u);
      noShadow();
      g.letterSpacing = "0px";
      by -= sS * u * 1.25 + 0.9 * u;
    }
    fit(g, name, `${CF.fonts.cur()[3]} {s}px ${CF.fonts.cur()[2]}`, nS * u, PW);
    g.fillStyle = ink;
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 2 * u;
    g.shadowOffsetY = 0.6 * u;
    g.fillText(name, L, by - 0.15 * nS * u);
    noShadow();
    g.restore();

    // SEC：烫金线框（和卡页同一张 SVG，prep 先读好）
    if (t >= 8 && secIm) {
      if (at && art.clear) {
        // 出框卡：人物压在烫金线上面（和卡页一样，线在人物那里挖掉）
        const off = Object.assign(document.createElement("canvas"), { width: Math.ceil(w), height: Math.ceil(h) });
        const og = off.getContext("2d");
        og.drawImage(secIm, 0, 0, w, h);
        og.globalCompositeOperation = "destination-out";
        og.drawImage(art.im, at.x - x, at.y - y, at.w, at.h);
        g.drawImage(off, x, y);
        off.width = off.height = 0;
      } else g.drawImage(secIm, x, y, w, h);
    }
    // 内框：UR 起，和卡的边同心
    else if (t >= 4) {
      const oi = bw + 2.2 * u;
      g.beginPath();
      g.roundRect(x + oi, y + oi, w - 2 * oi, h - 2 * oi, Math.max(2, rad - oi));
      g.lineWidth = Math.max(1, 0.25 * u);
      g.strokeStyle = t >= 6 ? css("--c-gold") || "#e9c46a" : mixW(rc, 0.2);
      g.globalAlpha = 0.85;
      g.stroke();
      g.globalAlpha = 1;
      if (t >= 6) {
        g.fillStyle = css("--c-gold") || "#e9c46a";
        for (const yy of [y + oi, y + h - oi]) {
          g.save();
          g.translate(x + w / 2, yy);
          g.rotate(Math.PI / 4);
          g.fillRect(-1.3 * u, -1.3 * u, 2.6 * u, 2.6 * u);
          g.restore();
        }
      }
    }
    // 出框：按 popMode 决定顶部 / 全向破出卡外（inner / none 不超出卡身）
    const pm = card.popMode || "top";
    if (at && art.clear && pm !== "inner" && pm !== "none") {
      g.save();
      g.beginPath();
      if (pm === "all" && !inSlab && side) g.rect(fx - 0.26 * fw, fy - 0.3 * fh, fw * 1.52, fh * 1.3);
      else g.rect(fx - 0.03 * fw, fy - 0.3 * fh, fw * 1.06, 0.3 * fh + 5 * u);
      g.clip();
      g.drawImage(art.im, at.x, at.y, at.w, at.h);
      g.restore();
    }
    // 上排：左稀有度、右出处；卡页的小眼睛关着（cf.bare）就不画
    if (CF.view.bareOn()) return h;
    const ch = 7.4 * u, cy = y + bw + mt * u;
    g.font = `900 ${4.6 * u}px "Noto Sans SC", sans-serif`;
    g.textBaseline = "middle";
    g.textAlign = "left";
    const rt = card.rarity || "";
    const rw = g.measureText(rt).width + 5.2 * u;
    pill(g, x + bw + mx * u, cy, rw, ch, ch / 2, "rgba(10,6,16,0.55)", rgba(rc, 0.5), Math.max(1, 0.25 * u));
    g.fillStyle = t >= 5 ? frameFill(g, card.rarity, x, cy, w * 0.3, ch) : mixW(rc, 0.25);
    mid(g, rt, x + bw + mx * u + rw / 2, cy + ch / 2, true);
    const src = CF.view.workOf(card);
    const sw2 = Math.min(fit(g, src, `600 {s}px "Noto Sans SC", sans-serif`, 3.1 * u, w * 0.6 - 5.6 * u) && g.measureText(src).width, w * 0.6) + 5.6 * u;
    const sx = x + w - bw - mx * u - sw2;
    pill(g, sx, cy, sw2, ch, ch / 2, "rgba(10,6,16,0.55)", "rgba(255,255,255,0.18)", Math.max(1, 0.25 * u));
    g.fillStyle = "#fff";
    mid(g, src, sx + sw2 / 2, cy + ch / 2, true);
    return h;
  }

  // 评级盒的壳、标签的装饰线：和网页同一份 SVG（CF.view.caseSvg / labelSvg），先读成图片；高清导出时只把根 <svg> 的宽高放大到 2 倍栅格化，不动里面的 <rect>
  const svgIm = (t, k = 1) => {
    const s = k > 1 ? t.replace(/^<svg\b[^>]*>/, (tag) => tag.replace(/\b(width|height)="(\d+(?:\.\d+)?)"/g, (_, a, n) => `${a}="${Math.round(+n * k)}"`)) : t;
    return img("data:image/svg+xml;charset=utf-8," + encodeURIComponent(s));
  };
  async function slabDeco(card, k = 1) {
    if (!card.slab) return null;
    if (card.slab.look === "cgc") {
      const cgc = await within(img("assets/cgc-front.webp"), 6000, null);
      return { cgc };
    }
    if (card.slab.look === "psa") {
      const psa = await within(img("assets/psa-front.webp"), 6000, null);
      return { psa };
    }
    const [cs, lb] = await within(Promise.all([svgIm(CF.view.caseSvg(card), k), svgIm(CF.view.labelSvg(), k)]), 6000, [null, null]);
    return { cs, lb };
  }
  // 评级盒（透明 / 白色 / 经典 PSA / CGC 10）：压克力壳、卡、上面的标签（尺寸照实测：盒 80.3 × 135.8 mm，卡 63.5 × 88.9 mm）
  function drawSlab(g, card, art, x, y, cw, deco) {
    const mm = cw / 63.5, w = 80.3 * mm, h = 135.8 * mm;
    const sx = x - 8.4 * mm, sl = card.slab;
    const r = 3.5 * mm;
    const psa = sl.look === "psa";
    const cgc = sl.look === "cgc";
    if (cgc) {
      g.save();
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = 50;
      g.shadowOffsetY = 20;
      g.beginPath();
      g.roundRect(sx, y, w, h, r);
      g.fillStyle = "rgba(255,255,255,0.01)";
      g.fill();
      g.restore();
      const ccw = 0.785 * w;
      drawCard(g, card, art, sx + 0.1075 * w, y + 0.289 * h, ccw, { inSlab: true });
      if (deco?.cgc) g.drawImage(deco.cgc, sx, y, w, h);
      // CGC 正面左侧拉丝金区：4 行动态文字 + 底部条码与编号（右侧 PRISTINE 10 徽章已在底图上）
      const cq = 0.803 * mm;
      const lx = sx + 0.148 * w, ly = y + 0.111 * h, lw = 0.490 * w, lh = 0.115 * h;
      const lines = CF.view.cgcLinesOf(card, sl).filter((s) => s != null);
      const FONT = (px) => `700 ${px}px "Helvetica Neue", Arial, sans-serif`;
      let fs = 3.35 * cq;
      g.font = FONT(fs);
      const widest = Math.max(...lines.map((t) => g.measureText(t).width), 1);
      if (widest > lw) fs = Math.max(2.0 * cq, (fs * lw) / widest);
      g.font = FONT(fs);
      g.fillStyle = "#161310";
      g.textAlign = "left";
      g.textBaseline = "top";
      const step = fs * 1.24;
      lines.forEach((t, i) => t && g.fillText(t, lx, ly + i * step));
      const bc = CF.view.bars(sl.cert), bw = 25.5 * cq, bh = 2.55 * cq, by0 = ly + lh - bh;
      const unit = bw / (bc.n - 2 * bc.quiet);
      for (const [bx, bwid] of bc.list) g.fillRect(lx + (bx - bc.quiet) * unit, by0, bwid * unit, bh);
      g.textAlign = "right";
      g.textBaseline = "middle";
      g.font = FONT(2.75 * cq);
      g.fillText(sl.cert || "", lx + lw, by0 + bh / 2);
      g.textBaseline = "alphabetic";
      return h;
    }
    if (psa) {
      g.save();
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = 50;
      g.shadowOffsetY = 20;
      g.beginPath();
      g.roundRect(sx, y, w, h, r);
      g.fillStyle = "rgba(255,255,255,0.01)";
      g.fill();
      g.restore();
      drawCard(g, card, art, x, y + 38.5 * mm, cw, { inSlab: true });
      if (deco?.psa) g.drawImage(deco.psa, sx, y, w, h);
    } else {
      g.save();
      g.shadowColor = "rgba(0,0,0,0.55)";
      g.shadowBlur = 60;
      g.shadowOffsetY = 24;
      g.beginPath();
      g.roundRect(sx, y, w, h, r);
      const body = g.createLinearGradient(sx, y, sx + w, y + h);
      const white = sl.look === "white"; // 白色的壳（评级面板里切换）；默认透明
      (white ? [[0, "rgba(250,251,253,0.97)"], [0.45, "rgba(232,236,242,0.95)"], [1, "rgba(243,245,248,0.96)"]]
        : [[0, "rgba(255,255,255,0.26)"], [0.3, "rgba(255,255,255,0.08)"], [0.6, "rgba(255,255,255,0.04)"], [1, "rgba(255,255,255,0.15)"]]).forEach(([o, c]) => body.addColorStop(o, c));
      g.fillStyle = body;
      g.fill();
      g.restore();
      g.lineWidth = 0.35 * mm;
      g.strokeStyle = white ? "rgba(200,206,215,0.9)" : "rgba(255,255,255,0.5)";
      g.beginPath();
      g.roundRect(sx + 0.2 * mm, y + 0.2 * mm, w - 0.4 * mm, h - 0.4 * mm, r);
      g.stroke();
      if (deco?.cs) g.drawImage(deco.cs, sx, y, w, h);
      // 卡槽
      g.fillStyle = white ? "rgba(150,158,172,0.28)" : "rgba(0,0,0,0.2)";
      g.beginPath();
      g.roundRect(sx + 7.2 * mm, y + 37.3 * mm, w - 14.4 * mm, h - 44.5 * mm, 2.6 * mm);
      g.fill();
      drawCard(g, card, art, x, y + 38.5 * mm, cw, { inSlab: true });
    }
    // 标签最后画：出框的头伸出卡槽时，标签照样压在上面（和卡页一样）
    const lx = psa ? sx + 0.104 * w : sx + 6.06 * mm;
    const ly = psa ? y + 0.058 * h : y + 5.08 * mm;
    const lw = psa ? 0.794 * w : 68.2 * mm;
    const lh = psa ? 0.116 * h : 21.6 * mm;
    if (!psa) {
      g.beginPath();
      g.roundRect(lx, ly, lw, lh, 0.5 * mm);
      g.fillStyle = "#f8f7f2";
      g.fill();
      g.lineWidth = 0.12 * mm;
      g.strokeStyle = "#d3d7dd";
      g.stroke();
      if (deco?.lb) g.drawImage(deco.lb, lx, ly, lw, lh);
    }
    const cq = 0.803 * mm;
    const rowsMid = psa
      ? [0.16, 0.40, 0.64, 0.86].map((v) => ly + v * lh)
      : [4.62, 8.62, 12.82, 17.52].map((v) => ly + v * mm);
    const tx = psa ? lx + 0.024 * lw : lx + 2.8 * mm;
    const right = psa ? lx + lw - 0.024 * lw : lx + lw - 3.5 * mm;
    const FONT = (px, wt = 400) => `${wt} ${px}px "Helvetica Neue", Arial, sans-serif`;
    const sz = 4.32 * cq, big = 4.8 * cq;
    g.textBaseline = "middle";
    g.fillStyle = "#141019";
    g.textAlign = "right";
    const rcol = [[`#${CF.view.serial(card)}`, FONT(sz)], [CF.view.gradeWord(sl.grade), FONT(big, 700)], [String(sl.grade), FONT(big, 700)]];
    let rw = 0;
    rcol.forEach(([t, f], i) => {
      g.font = f;
      g.fillText(t, right, rowsMid[i]);
      rw = Math.max(rw, g.measureText(t).width);
    });
    const tw = right - rw - 4 * cq - tx;
    const year = new Date(card.created || Date.now()).getFullYear();
    const lines = [
      sl.top || `${year} WAIFU TCG${sl.series ? " " + sl.series : ""}`,
      sl.label || "",
      sl.craft || [card.rarity || "", art?.im ? (art.clear ? "OUT OF FRAME" : "FULL ART") : "", art?.sign ? "AUTO" : ""].filter(Boolean).join(" "),
    ].map((t) => t.toUpperCase());
    const plan = CF.view.planLabel(lines, tw, sz, 3.55 * cq, 2.2 * cq, (t, b) => ((g.font = FONT(sz, b ? 700 : 400)), g.measureText(t).width));
    g.textAlign = "left";
    if (plan.wrap) {
      const y0 = psa ? ly + 0.05 * lh : ly + 2.17 * mm;
      const y1 = psa ? ly + 0.74 * lh : ly + 14.97 * mm;
      const H = y1 - y0;
      const lh1 = plan.fs * 1.1, lhN = plan.fs * 1.05, gap = (H - lh1 * 2 - lhN * 2) / 2;
      g.font = FONT(plan.fs, 400);
      g.fillText(lines[0], tx, y0 + lh1 / 2);
      g.font = FONT(plan.fs, 700);
      g.fillText(plan.nameLines[0], tx, y0 + lh1 + gap + lhN / 2);
      g.fillText(plan.nameLines[1], tx, y0 + lh1 + gap + lhN * 1.5);
      g.font = FONT(plan.fs, 400);
      g.fillText(lines[2], tx, y1 - lh1 / 2);
    } else {
      lines.forEach((t, i) => ((g.font = FONT(plan.fs, i === 1 ? 700 : 400)), g.fillText(t, tx, rowsMid[i])));
    }
    const bc = CF.view.bars(sl.cert), bw = (psa ? 27 : 29.7) * cq, bh = (psa ? 3.2 : 3.8) * cq, by0 = rowsMid[3] - bh / 2, unit = bw / (bc.n - 2 * bc.quiet);
    for (const [bx, bwid] of bc.list) g.fillRect(tx + (bx - bc.quiet) * unit, by0, bwid * unit, bh);
    if (!psa) {
      const mw = 11 * mm, mh = 4.6 * mm, mx0 = lx + lw / 2 - mw / 2, my0 = rowsMid[3] - mh / 2;
      g.save();
      g.beginPath();
      g.moveTo(mx0, my0); g.lineTo(mx0 + mw, my0); g.lineTo(mx0 + mw, my0 + mh * 0.6); g.lineTo(mx0 + mw / 2, my0 + mh); g.lineTo(mx0, my0 + mh * 0.6); g.closePath();
      g.clip();
      const a = (110 * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), L = Math.abs(mw * dx) + Math.abs(mh * dy), cx = mx0 + mw / 2, cy = my0 + mh / 2;
      const gr = g.createLinearGradient(cx - (dx * L) / 2, cy - (dy * L) / 2, cx + (dx * L) / 2, cy + (dy * L) / 2);
      [[0, "#1fa9e3"], [0.5, "#1fa9e3"], [0.5, "#2689dc"], [0.58, "#2689dc"], [0.58, "#e93462"], [1, "#e93462"]].forEach(([o, c]) => gr.addColorStop(o, c));
      g.fillStyle = gr;
      g.fillRect(mx0, my0, mw, mh);
      g.restore();
      g.fillStyle = "#1d2468";
      if ("letterSpacing" in g) g.letterSpacing = "0px";
      const fs = 3.1 * cq;
      g.font = `900 ${fs}px "Unbounded", sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      const fm = g.measureText("PSAC"), ia = fm.actualBoundingBoxAscent, id = fm.actualBoundingBoxDescent;
      if (ia) g.fillText("PSAC", cx, my0 + mh * 0.3 + (ia - id) / 2);
      else ((g.textBaseline = "middle"), g.fillText("PSAC", cx, my0 + mh * 0.3));
      g.textBaseline = "middle";
      g.fillStyle = "#141019";
    }
    g.textAlign = "right";
    g.font = FONT((psa ? 4.3 : 4.6) * cq);
    g.fillText(sl.cert, right, rowsMid[3]);
    g.textBaseline = "alphabetic";
    if (!psa) {
      g.save();
      g.beginPath();
      g.roundRect(sx, y, w, h, r);
      g.clip();
      const gl = g.createLinearGradient(sx, y, sx + w, y + w * 0.62);
      [[0.3, 0], [0.38, 0.28], [0.47, 0.1], [0.52, 0], [0.7, 0], [0.76, 0.14], [0.82, 0]].forEach(([o, a]) => gl.addColorStop(o, `rgba(255,255,255,${a})`));
      g.fillStyle = gl;
      g.fillRect(sx, y, w, h);
      g.restore();
    }
    return h;
  }

  // SEC 的烫金线框 & 碎镜边框：读一次就留着
  let secIm = null, fracIm = null;
  // 画之前要的东西：字体载好、立绘读好（分享图和收藏的静态小图共用）
  async function prep(card) {
    if (!secIm && tier(card.rarity) >= 8 && !card.cleanFace) secIm = await within(svgIm(CF.view.secLines()), 4000, null);
    if (!fracIm && card.border === "fractured") fracIm = await within(img("assets/fractured-border.webp"), 6000, null);
    // 网页字体是按字分批下载的：先把这张图上会画到的字全部载好，不然有几个字会用替代的字体（粗细不一样）
    const who0 = CF.gemini.settings().user || "我";
    const text = [card.pre, card.name, card.title, card.job, ...(card.tags || []), ...(card.stats || []).map((x) => CF.view.abbr(x.k) + x.v), ...(card.skills || []).map((x) => x.n + x.r),
      ...(card.feats || []).map((x) => x.n + x.r), ...(card.profile || []).filter((x) => x.c === "性格").map((x) => x.n), card.source?.work, card.rarity,
      card.slab?.series, card.slab?.top, card.slab?.label, card.slab?.craft, card.slab?.cgc1, card.slab?.cgc2, card.slab?.cgc3, card.slab?.cgc4, "原作原创市场价的收藏我 · WAIFU TCG No.0123456789 GEMNTMIEXVGOODPRSA¥$円€,.", who0].filter(Boolean).join("");
    await within(Promise.all([
      `900 96px "Noto Serif SC"`, `${CF.fonts.cur()[3]} 96px ${CF.fonts.cur()[2].split(",")[0]}`, `500 40px "Noto Sans SC"`, `600 40px "Noto Sans SC"`, `700 40px "Noto Sans SC"`, `800 40px "Noto Sans SC"`, `900 40px "Noto Sans SC"`,
      `700 40px "Unbounded"`, `900 80px "Unbounded"`, `400 40px "Smiley Sans"`, `700 40px "Barlow Condensed"`, `800 40px "Barlow Condensed"`,
    ].map((f) => document.fonts?.load(f, text).catch(() => {}))), 4000);
    const loadKey = async (k) => {
      const u = await within(CF.art.url(k), 12000, null);
      if (!u) return { u: null, im: null };
      const im = await within(img(u), 12000, null);
      return { u, im };
    };
    const [artR, signR, bgR, spR] = card.id
      ? await Promise.all([
          loadKey(card.id),
          loadKey(CF.view.SIGN(card.id)),
          loadKey(CF.view.BG(card.id)),
          card.spatial?.on && card.spatial.layers?.length
            ? Promise.all(card.spatial.layers.map(async (l) => ({ l, ...(await loadKey(CF.view.SP(card.id, l.id))) })))
            : Promise.resolve([]),
        ])
      : [{ u: null, im: null }, { u: null, im: null }, { u: null, im: null }, []];
    const { u: artUrl, im } = artR;
    const signIm = signR.im;
    const bgIm = bgR.im;
    const spList = spR.filter((x) => x.im).map(({ l, im: lim }) => ({ l, im: lim }));
    const incomplete = (!!artUrl && !im) || (!!bgR.u && !bgIm) || (!!signR.u && !signIm) || spR.some((x) => !!x.u && !x.im);
    // 出框还是铺满、人物外框，和卡页用同一份量法（fitOf），位置照 artRect
    const f = im ? await within(CF.view.fitOf(card.id + "|" + artUrl, artUrl, im), 12000, null) : null;
    const fborder = card.border === "fractured" ? fracIm : null;
    if (im || bgIm || signIm || spList.length || fborder || incomplete) {
      return { im, clear: im ? (f ? !!f.pop : clear(im)) : false, at: im && f ? CF.view.artRect(card, f) : null, bg: bgIm, sign: signIm, sp: spList, fborder, incomplete };
    }
    return null;
  }
  // 收藏的静态小图（节能模式用）：照分享图同一套画法只画卡（或评级盒），宽 cw；
  //   出框的卡上面多留一截给伸出去的头。回传 { blob, top }（top 是上面多留的那截占整张图高的比例）
  async function thumb(card, cw = 320) {
    const art = await prep(card);
    // 立绘/背景/签名/空间图层只要有一张实际存在却解码失败，就不保存残缺小图（避免把丢立绘的小图缓存下来）
    if (art?.incomplete) return null;
    const deco = await slabDeco(card);
    const mm = cw / 63.5;
    const outerPop = !!(art?.clear && card.popMode !== "inner" && card.popMode !== "none");
    const pad = !card.slab && outerPop ? Math.round(0.3 * cw * 1.4) : 0;
    const w = card.slab ? Math.round(80.3 * mm) : cw, h = card.slab ? Math.round(135.8 * mm) : Math.round(cw * 1.4) + pad;
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const g = c.getContext("2d");
    if (!g) return null;
    if (card.slab) drawSlab(g, card, art, 8.4 * mm, 0, cw, deco);
    else drawCard(g, card, art, 0, pad, cw, { glow: false });
    const b = await within(new Promise((res) => c.toBlob(res, "image/webp", 0.86)), 8000, null);
    c.width = c.height = 0;
    return b && { blob: b, top: pad / h };
  }
  // 画整张分享图，回传 canvas
  // 海报页改市场价时只换价钱：上一次读好、解好的立绘和评级盒装饰照用，不重新读图解图
  let kept = null;
  async function render(card, { price = card.price, reuse = false } = {}) {
    const { price: _p, ...rest } = card, sig = JSON.stringify(rest);
    let art, deco;
    if (reuse && kept?.sig === sig) ({ art, deco } = kept);
    else {
      art = await prep(card);
      deco = await slabDeco(card);
      kept = art?.incomplete ? null : { sig, art, deco };
    }
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const g = c.getContext("2d");
    if (!g) throw new Error("画不出来：手机给网页的画布内存用完了，退出这页再进来");
    const im = art?.im;
    const rc = rcOf(card.rarity);
    // 背景：立绘放大糊开（先缩成很小再放大，所有浏览器都一样糊），压暗；没有立绘就是稀有度色的渐层
    g.fillStyle = css("--face2") || "#140a22";
    g.fillRect(0, 0, W, H);
    if (im) {
      const t = Object.assign(document.createElement("canvas"), { width: 27, height: 48 });
      const tg = t.getContext("2d");
      cover(tg, im, 0, 0, 27, 48, 0.3);
      g.imageSmoothingQuality = "high";
      g.drawImage(t, -40, -40, W + 80, H + 80);
      t.width = t.height = 0;
    }
    const glow = g.createRadialGradient(W / 2, 640, 0, W / 2, 640, 900);
    glow.addColorStop(0, rgba(rc, 0.55));
    glow.addColorStop(1, rgba(rc, 0));
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    const dark = g.createLinearGradient(0, 0, 0, H);
    dark.addColorStop(0, "rgba(8,5,14,0.25)");
    dark.addColorStop(0.55, "rgba(8,5,14,0.55)");
    dark.addColorStop(1, "rgba(8,5,14,0.94)");
    g.fillStyle = dark;
    g.fillRect(0, 0, W, H);

    // 卡（或评级盒）是主体：放大摆在中间；下面只有市场价（填了才有），最下面一行小字
    const m = money(price);
    const foot = 150, priceH = m ? 230 : 0;
    let objH, objW;
    if (card.slab) {
      objW = Math.min(860, ((H - foot - priceH - 120) * 80.3) / 135.8);
      objH = (objW * 135.8) / 80.3;
    } else {
      objW = Math.min(880, ((H - foot - priceH - 120) * 5) / 7);
      objH = (objW * 7) / 5;
    }
    const top = Math.max(60, (H - foot - priceH - objH) / 2);
    if (card.slab) drawSlab(g, card, art, (W - (objW * 63.5) / 80.3) / 2, top, (objW * 63.5) / 80.3, deco);
    else drawCard(g, card, art, (W - objW) / 2, top, objW);
    let y = top + objH;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    if (m) {
      y += 86;
      g.fillStyle = "rgba(255,255,255,0.6)";
      g.font = `700 28px "Noto Sans SC", sans-serif`;
      g.fillText("市场价", W / 2, y);
      y += 112;
      fit(g, m, `900 {s}px "Unbounded", sans-serif`, 104, 900);
      const gg = g.createLinearGradient(0, y - 96, 0, y);
      hexes("--gilt").forEach((h, i, a) => gg.addColorStop(i / (a.length - 1), h));
      g.fillStyle = gg;
      g.fillText(m, W / 2, y);
    }
    // 最下面一行小字：谁的收藏、日期（卡上已经有 WAIFU TCG 和卡号，不再写一遍，作者说重复了）
    const who = CF.gemini.settings().user || "我";
    g.fillStyle = "rgba(255,255,255,0.6)";
    g.font = `500 28px "Noto Sans SC", sans-serif`;
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillText(`${who}的收藏`, 80, H - 64);
    g.textAlign = "right";
    g.font = `700 28px "Barlow Condensed", sans-serif`;
    const d = new Date();
    g.fillText(`${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`, W - 80, H - 64);
    return c;
  }

  // 高清保存（不画市场价和底部水印，画完立刻释放画布内存，避免 iPhone Safari 爆内存）：
  //   mode === "photo"：1620 × 2880 相册高清图，带柔和景深背景，适合苹果相册直接开启「空间场景」或设 3D 锁屏壁纸
  //   mode === "png"  ：1800px 宽纯卡 / 连卡砖透明底无损 PNG，原图与矢量 2 倍锐度
  //   mode === "card" ：只画卡牌本体（不带卡砖），1800px 宽透明底无损 PNG
  async function hd(card, { mode = "photo" } = {}) {
    const art = await prep(card);
    // 高清导出把 SEC 烫金线和评级盒 SVG 都按 2 倍分辨率栅格化
    if (tier(card.rarity) >= 8 && !card.cleanFace) secIm = (await within(svgIm(CF.view.secLines(), 2), 4000, null)) || secIm;
    const withSlab = mode !== "card" && !!card.slab;
    const outerPop = !!(art?.clear && card.popMode !== "inner" && card.popMode !== "none");
    const deco = withSlab ? await slabDeco(card, 2) : null;
    let c;
    if (mode === "png" || mode === "card") {
      if (withSlab) {
        const sw = 1800, mm = sw / 80.3, sh = Math.round(135.8 * mm), pad = 54;
        c = Object.assign(document.createElement("canvas"), { width: sw + pad * 2, height: sh + pad * 2 });
        const g = c.getContext("2d");
        if (!g) throw new Error("内存不够，关掉别的页面再试");
        drawSlab(g, card, art, pad + 8.4 * mm, pad, 63.5 * mm, deco);
      } else {
        const cw = 1800, ch = Math.round(cw * 1.4);
        const padX = outerPop && card.popMode === "all" ? Math.round(0.24 * cw) : 64;
        const padTop = outerPop ? Math.round(0.28 * ch) : 64, padBot = 64;
        c = Object.assign(document.createElement("canvas"), { width: cw + padX * 2, height: ch + padTop + padBot });
        const g = c.getContext("2d");
        if (!g) throw new Error("内存不够，关掉别的页面再试");
        drawCard(g, card, art, padX, padTop, cw, { glow: false });
      }
    } else {
      const W2 = 1620, H2 = 2880;
      c = Object.assign(document.createElement("canvas"), { width: W2, height: H2 });
      const g = c.getContext("2d");
      if (!g) throw new Error("内存不够，关掉别的页面再试");
      const im = art?.im || art?.bg, rc = rcOf(card.rarity);
      g.fillStyle = css("--face2") || "#140a22";
      g.fillRect(0, 0, W2, H2);
      if (im) {
        const t = Object.assign(document.createElement("canvas"), { width: 32, height: 57 });
        const tg = t.getContext("2d");
        cover(tg, im, 0, 0, 32, 57, 0.3);
        g.imageSmoothingQuality = "high";
        g.drawImage(t, -60, -60, W2 + 120, H2 + 120);
        t.width = t.height = 0;
      }
      const glow = g.createRadialGradient(W2 / 2, H2 * 0.42, 0, W2 / 2, H2 * 0.42, W2 * 0.85);
      glow.addColorStop(0, rgba(rc, 0.48));
      glow.addColorStop(1, rgba(rc, 0));
      g.fillStyle = glow;
      g.fillRect(0, 0, W2, H2);
      const dark = g.createLinearGradient(0, 0, 0, H2);
      dark.addColorStop(0, "rgba(8,5,14,0.28)");
      dark.addColorStop(0.55, "rgba(8,5,14,0.52)");
      dark.addColorStop(1, "rgba(8,5,14,0.88)");
      g.fillStyle = dark;
      g.fillRect(0, 0, W2, H2);
      if (card.slab) {
        const objW = 1320, objH = (objW * 135.8) / 80.3;
        const top = Math.round((H2 - objH) / 2);
        drawSlab(g, card, art, (W2 - (objW * 63.5) / 80.3) / 2, top, (objW * 63.5) / 80.3, deco);
      } else {
        const objW = 1320, objH = (objW * 7) / 5;
        const extraTop = outerPop ? Math.round(objH * 0.1) : 0;
        const top = Math.round((H2 - objH) / 2 + extraTop * 0.5);
        drawCard(g, card, art, (W2 - objW) / 2, top, objW);
      }
    }
    const w = c.width, h = c.height;
    const b = await blob(c);
    if (!b) throw new Error("画太久了，再试一次");
    return { blob: b, w, h };
  }

  // ── 系列长图：一个系列的卡排成瀑布流，炫耀整套收藏（作者要的：只有卡面，或卡面 + 评级盒） ──
  //   海报版（style "poster"）：第一张最上面写系列名、张数，再一行「谁的收藏 · 日期」；底是柔光渐层，颜色从卡的立绘里取。
  //   作者：卡名、稀有度、WAIFU TCG 都不要。纯卡版（style "plain"）就是以前的样子：没有字，底是平的深色
  //   宽 1080；每张卡照单卡分享图同一套画法（drawCard / drawSlab），画完一张就放掉它的立绘。
  //   哪一列最短就往哪一列放：评级盒比裸卡高，出框的卡上面多留伸出去的头，自然错开。
  //   iPhone 的 Safari 一张画布最多约 1677 万像素（4096 × 4096），这里每张最高 14000px，卡多了就平均切成几张。
  //   slab：true 是「卡面 + 评级盒」（装盒的画成盒子），false 是「只有卡面」（装盒的也只画卡）。存 JPEG（底是不透明的深色）
  const WALL = { W: 1080, MAXH: 14000 };
  const wallGeo = (cols) => {
    const M = cols === 2 ? 64 : 48, G = cols === 2 ? 40 : 28;
    return { M, G, cw: (WALL.W - 2 * M - (cols - 1) * G) / cols };
  };
  // 出框的卡：人物最上面冒出卡多少 px（卡宽 cw）。和 prep 同一份量法（fitOf 量过的有快取），不用解整张立绘
  async function popTop(card, cw) {
    const pm = card.popMode || "top";
    if (!card.id || pm === "inner" || pm === "none") return 0;
    const u = await within(CF.art.url(card.id), 8000, null);
    if (!u) return 0;
    const f = await within(CF.view.fitOf(card.id + "|" + u, u), 8000, null);
    if (!f?.pop || !f.box) return 0;
    const at = CF.view.artRect(card, f), h = cw * 1.4;
    const bw = card.cleanFace ? 0 : [0.6, 0.6, 0.6, 0.86, 0.86, 0.86, 1.15, 1.15, 1.43][tier(card.rarity)] * (cw / 100);
    const top = Math.max(-0.3, at.t + f.box[1] * at.h); // 卡面画法把出框裁在卡上缘往上 0.3 张卡高
    return top < -0.005 ? Math.ceil(-top * (h - 2 * bw) - bw + 2) : 0;
  }
  // 排版：先量每张多高，再算要切几张、每张怎么排。回传 [{ h, items: [{ card, x, y, w, pad, boxed }] }]
  async function wallPlan(cards, { slab = true, cols = 3, head = 0 } = {}) {
    const { M, G, cw } = wallGeo(cols);
    const sized = [];
    for (const card of cards) {
      const boxed = slab && !!card.slab;
      const pad = boxed ? 0 : Math.max(0, await popTop(card, cw).catch(() => 0));
      sized.push({ card, boxed, pad, h: boxed ? (cw * 135.8) / 80.3 : cw * 1.4 + pad });
    }
    const lay = (list, top = 0) => {
      const colY = Array(cols).fill(M + top), items = [];
      for (const it of list) {
        let k = 0;
        for (let i = 1; i < cols; i++) if (colY[i] < colY[k] - 0.5) k = i;
        items.push({ ...it, x: M + k * (cw + G), y: colY[k], w: cw });
        colY[k] += it.h + G;
      }
      return { h: Math.ceil(Math.max(...colY) - G + M), items };
    };
    const total = sized.reduce((a, x) => a + x.h + G, 0) / cols + 2 * M + head;
    for (let n = Math.max(1, Math.ceil(total / (WALL.MAXH * 0.92))); n <= sized.length; n++) {
      const per = Math.ceil(sized.length / n), pages = [];
      for (let i = 0; i < sized.length; i += per) pages.push(lay(sized.slice(i, i + per), i ? 0 : head));
      if (pages.every((p) => p.h <= WALL.MAXH)) return pages;
    }
    return sized.map((x, i) => lay([x], i ? 0 : head));
  }
  // 画长图：回传 [{ blob, w, h }]（每张一张图）；onStep(画好几张, 一共几张)；alive() 变 false（面板收了）就停手、放掉画布，回传 null
  // 标题：系列名一行放得下就一行（字从 76 缩到 56），再长就照词换行，最多 3 行；下面一行小字写张数，再一行更淡的「谁的收藏 · 日期」（名字用设置里填的）
  const WALL_FONT = '800 {s}px "Noto Sans SC", sans-serif';
  async function wallTitle(title, count, cols) {
    const { M } = wallGeo(cols);
    const text = String(title || "").trim();
    if (!text) return null;
    const d = new Date();
    const sign = `${CF.gemini.settings().user || "我"}的收藏 · ${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
    await within(Promise.all([document.fonts?.load(WALL_FONT.replace("{s}", 76), text), document.fonts?.load('500 32px "Noto Sans SC"', "0123456789张" + sign)].map((x) => x?.catch?.(() => {}))), 3000, null);
    const g = document.createElement("canvas").getContext("2d");
    if (!g) return null;
    const max = WALL.W - 2 * M;
    let size = 76;
    for (; size > 56; size -= 2) if ((g.font = WALL_FONT.replace("{s}", size)), g.measureText(text).width <= max) break;
    g.font = WALL_FONT.replace("{s}", size);
    let lines = [text];
    if (g.measureText(text).width > max) {
      // 英文照空格换行，中日文照字换行
      const parts = text.match(/[\u3000-\u9fff\uff00-\uffef]|[^\s\u3000-\u9fff\uff00-\uffef]+|\s+/g) || [text];
      lines = [];
      let line = "";
      for (const pt of parts) {
        const next = line + pt;
        if (line.trim() && g.measureText(next.trimEnd()).width > max) (lines.push(line.trim()), (line = pt.trimStart()));
        else line = next;
      }
      if (line.trim()) lines.push(line.trim());
      if (lines.length > 3) {
        lines = lines.slice(0, 3);
        let last = lines[2];
        while (last && g.measureText(last + "…").width > max) last = last.slice(0, -1);
        lines[2] = last + "…";
      }
    }
    const lh = Math.round(size * 1.18);
    const sub = `${count} 张`;
    const top = 40, gapSub = 18, subSize = 32, gapSign = 14, signSize = 26, below = 64;
    const h = top + lh * lines.length + gapSub + subSize + gapSign + signSize + below;
    const draw = (g2) => {
      g2.save();
      g2.textBaseline = "alphabetic";
      g2.fillStyle = "rgba(255,255,255,0.96)";
      g2.font = WALL_FONT.replace("{s}", size);
      lines.forEach((ln, i) => g2.fillText(ln, M, M + top + lh * i + size * 0.9));
      g2.fillStyle = "rgba(255,255,255,0.55)";
      g2.font = `500 ${subSize}px "Noto Sans SC", sans-serif`;
      g2.fillText(sub, M, M + top + lh * lines.length + gapSub + subSize * 0.85);
      g2.fillStyle = "rgba(255,255,255,0.42)";
      g2.font = `500 ${signSize}px "Noto Sans SC", sans-serif`;
      g2.fillText(sign, M, M + top + lh * lines.length + gapSub + subSize + gapSign + signSize * 0.85);
      g2.restore();
    };
    return { h, draw };
  }
  // 底色：从几张卡的立绘里各取一个颜色（缩成 12 × 12，越鲜艳的点算得越重），前半和后半各平均成一个色，
  //   再调成同样的亮度和不太低的饱和度，免得取到灰扑扑的颜色或亮到压过卡。取不到就回传 null（用平的深色）
  async function wallTone(cards) {
    const pick = cards.length <= 6 ? cards : Array.from({ length: 6 }, (_, i) => cards[Math.round((i * (cards.length - 1)) / 5)]);
    const c = Object.assign(document.createElement("canvas"), { width: 12, height: 12 });
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    const got = [];
    for (const card of pick) {
      const u = card.id ? await within(CF.art.url(card.id), 6000, null) : null;
      const im = u ? await within(img(u), 6000, null) : null;
      if (!im) continue;
      g.clearRect(0, 0, 12, 12);
      g.drawImage(im, 0, 0, 12, 12);
      let px;
      try { px = g.getImageData(0, 0, 12, 12).data; } catch { continue; }
      let r = 0, gr = 0, b = 0, wt = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 128) continue;
        const mx = Math.max(px[i], px[i + 1], px[i + 2]), mn = Math.min(px[i], px[i + 1], px[i + 2]);
        const w = 0.05 + (mx ? (mx - mn) / mx : 0) ** 2;
        r += px[i] * w; gr += px[i + 1] * w; b += px[i + 2] * w; wt += w;
      }
      if (wt) got.push([r / wt, gr / wt, b / wt]);
    }
    c.width = c.height = 0;
    if (!got.length) return null;
    const avg = (list) => list.reduce((a, x) => a.map((v, i) => v + x[i] / list.length), [0, 0, 0]);
    const half = Math.ceil(got.length / 2);
    const tune = ([r, g2, b]) => {
      r /= 255; g2 /= 255; b /= 255;
      const mx = Math.max(r, g2, b), mn = Math.min(r, g2, b), d = mx - mn;
      let h = 0;
      if (d) h = mx === r ? ((g2 - b) / d) % 6 : mx === g2 ? (b - r) / d + 2 : (r - g2) / d + 4;
      h = d < 0.06 ? 265 : (h * 60 + 360) % 360; // 几乎是灰的：用偏紫的灰，不硬拉成红色
      const sat = d < 0.06 ? 0.18 : Math.min(0.6, Math.max(0.4, d / (1 - Math.abs(mx + mn - 1) || 1))), l = 0.42;
      const k = (n) => (n + h / 30) % 12, a = sat * Math.min(l, 1 - l);
      const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
      return [f(0), f(8), f(4)];
    };
    return [tune(avg(got.slice(0, half))), tune(avg(got.slice(half).length ? got.slice(half) : got))];
  }
  async function wall(cards, { slab = true, cols = 3, title = "", style = "poster", onStep, alive = () => true } = {}) {
    if (!cards.length) return [];
    const poster = style !== "plain";
    const head = poster ? await wallTitle(title, cards.length, cols).catch(() => null) : null;
    const tone = poster ? await wallTone(cards).catch(() => null) : null;
    const pages = await wallPlan(cards, { slab, cols, head: head?.h || 0 });
    if (!alive()) return null;
    const n = pages.reduce((a, p) => a + p.items.length, 0);
    let done = 0;
    onStep?.(0, n);
    const out = [];
    for (const p of pages) {
      const c = Object.assign(document.createElement("canvas"), { width: WALL.W, height: p.h });
      const g = c.getContext("2d");
      if (!g) throw new Error("内存不够，关掉别的页面再试，或改成 2 列");
      const face2 = css("--face2") || "#140a22";
      g.fillStyle = face2;
      g.fillRect(0, 0, WALL.W, p.h);
      if (tone) {
        // 柔光渐层：上面偏第一个色、下面偏第二个色，左上和右下各一团光晕
        const [a, b] = tone.map(([r, g2, bl]) => (al) => `rgba(${r},${g2},${bl},${al})`);
        const lin = g.createLinearGradient(0, 0, WALL.W * 0.3, p.h);
        lin.addColorStop(0, a(0.5));
        lin.addColorStop(1, b(0.42));
        g.fillStyle = lin;
        g.fillRect(0, 0, WALL.W, p.h);
        for (const [x, y, col] of [[WALL.W * 0.1, 0, a], [WALL.W * 0.95, p.h, b]]) {
          const rg = g.createRadialGradient(x, y, 0, x, y, WALL.W * 1.05);
          rg.addColorStop(0, col(0.45));
          rg.addColorStop(1, col(0));
          g.fillStyle = rg;
          g.fillRect(0, 0, WALL.W, p.h);
        }
      }
      const dark = g.createLinearGradient(0, 0, 0, p.h);
      dark.addColorStop(0, "rgba(255,255,255,0.03)");
      dark.addColorStop(1, "rgba(8,5,14,0.5)");
      g.fillStyle = dark;
      g.fillRect(0, 0, WALL.W, p.h);
      if (head && p === pages[0]) head.draw(g);
      for (const it of p.items) {
        if (!alive()) {
          c.width = c.height = 0;
          return null;
        }
        const art = await prep(it.card).catch(() => null);
        const deco = it.boxed ? await slabDeco(it.card).catch(() => null) : null;
        g.save();
        if (it.boxed) drawSlab(g, it.card, art, it.x + (it.w * 8.4) / 80.3, it.y, (it.w * 63.5) / 80.3, deco);
        else drawCard(g, it.card, art, it.x, it.y + it.pad, it.w, { glow: Math.round(it.w * 0.12), side: false });
        g.restore();
        onStep?.(++done, n);
        await new Promise((r) => setTimeout(r, 0)); // 让进度条动一下、让浏览器把刚才的立绘收掉
      }
      const b = await within(new Promise((res) => c.toBlob(res, "image/jpeg", 0.9)), 15000, null);
      const w = c.width, h = c.height;
      c.width = c.height = 0;
      if (!b) throw new Error("画太久了，再试一次，或改成 2 列");
      out.push({ blob: b, w, h });
    }
    return out;
  }

  // 转成图片档，转完把画布清成 0 × 0：iPhone 的 Safari 给画布的内存有上限，不放掉，改几次市场价就用完了
  const blob = (c) => within(new Promise((res) => c.toBlob(res, "image/png")), 12000, null).then((b) => {
    if (!b) try {
      const d = atob(c.toDataURL("image/png").split(",")[1]);
      const a = new Uint8Array(d.length);
      for (let i = 0; i < d.length; i++) a[i] = d.charCodeAt(i);
      b = new Blob([a], { type: "image/png" });
    } catch (e) {}
    c.width = c.height = 0;
    return b;
  });
  return { render, thumb, hd, wall, blob, money, CUR, W, H };
})();
