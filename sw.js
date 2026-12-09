// 离线字体：Google 字体的 CSS 和字体档先拿存的（Cache「cf-fonts」），没有才上网抓、抓到存一份。
//   只管字体：网页本身照常上网拿，改版马上看得到。
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.host !== "fonts.googleapis.com" && u.host !== "fonts.gstatic.com") return;
  e.respondWith(
    caches.open("cf-fonts").then(async (c) => {
      const hit = await c.match(e.request.url);
      // 存的是不透明的回应（<link> 载 CSS 时存的）只能交给同样不透明的请求；网页要读内容（下载离线字体时 fetch CSS）
      //   拿到它会报「Response served by service worker is opaque」（作者截图），这时重新上网抓，抓到的正常回应盖掉旧的
      if (hit && !(hit.type === "opaque" && e.request.mode !== "no-cors")) return hit;
      const res = await fetch(e.request);
      if (res.ok || (res.type === "opaque" && !hit)) c.put(e.request.url, res.clone());
      return res;
    })
  );
});
