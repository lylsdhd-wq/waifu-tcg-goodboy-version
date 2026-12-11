// 离线：
//   Google 字体的 CSS 和字体档先拿存的（Cache「cf-fonts」），没有才上网抓、抓到存一份。
//   网页本身（html / js / css）照常先上网拿，改版马上看得到；拿到就顺手存一份（「cf-shell-…」，内容没变就不重写），
//   没网或断线时才拿存的，打开 App 不会一片白。fonts/ 里的得意黑（1MB 多，不会改）先拿存的，背景里再更新。
//   图片不经过这里：经过 service worker 的图每张新 <img> 都要回网站问一次（网站回 max-age=0），
//   评级盒外壳图打开大卡时会空一下（作者回报）；交给浏览器自己，同一个网址第二次起直接用记着的那张。
const SHELL = "cf-shell-v2";
// 网站说这份和存的是同一版（ETag / 最后修改时间 / 长度都一样）就不重写
const same = (a, b) => {
  if (!a) return false;
  const h = (r, k) => r.headers.get(k) || "";
  const et = h(b, "etag"), lm = h(b, "last-modified"), cl = h(b, "content-length");
  if (!et && !lm) return false;
  return h(a, "etag") === et && h(a, "last-modified") === lm && h(a, "content-length") === cl;
};
const keep = async (c, req, res) => {
  if (!(res.ok && res.type === "basic")) return;
  if (same(await c.match(req), res)) return;
  await c.put(req, res);
};
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("cf-shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);
const fonts = (e) =>
  caches.open("cf-fonts").then(async (c) => {
    const hit = await c.match(e.request.url);
    // 存的是不透明的回应（<link> 载 CSS 时存的）只能交给同样不透明的请求；网页要读内容（下载离线字体时 fetch CSS）
    //   拿到它会报「Response served by service worker is opaque」（作者截图），这时重新上网抓，抓到的正常回应盖掉旧的
    if (hit && !(hit.type === "opaque" && e.request.mode !== "no-cors")) return hit;
    const res = await fetch(e.request);
    if (res.ok || (res.type === "opaque" && !hit)) c.put(e.request.url, res.clone());
    return res;
  });
// 先上网；拿到就存一份，网路失败才拿存的
const fresh = async (e) => {
  const c = await caches.open(SHELL);
  try {
    const res = await fetch(e.request);
    e.waitUntil(keep(c, e.request, res.clone()).catch(() => {}));
    return res;
  } catch (err) {
    const hit = await c.match(e.request, { ignoreSearch: e.request.mode === "navigate" });
    if (hit) return hit;
    if (e.request.mode === "navigate") {
      const home = await c.match("./") || await c.match("index.html");
      if (home) return home;
    }
    throw err;
  }
};
// 先拿存的，背景里再上网更新
const stored = async (e) => {
  const c = await caches.open(SHELL);
  const hit = await c.match(e.request);
  const net = fetch(e.request).then((res) => (keep(c, e.request, res.clone()).catch(() => {}), res));
  if (hit) return e.waitUntil(net.catch(() => {})), hit;
  return net;
};
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.host === "fonts.googleapis.com" || u.host === "fonts.gstatic.com") return e.respondWith(fonts(e));
  if (u.origin !== self.location.origin || u.pathname.startsWith("/api/") || e.request.headers.has("range")) return;
  if (u.pathname.includes("/fonts/")) return e.respondWith(stored(e));
  if (e.request.destination === "image" || /\.(webp|png|jpe?g|gif|svg|avif)$/i.test(u.pathname)) return;
  e.respondWith(fresh(e));
});
