// Cloudflare Worker 的入口（网站放在 Cloudflare 时用；Vercel 不读这个）：
//   /api/relay 交给转发（和 Vercel 那份 api/relay.js 同一套），其他都是静态网页
import relay from "./api/relay.js";

export default {
  fetch(req, env) {
    if (new URL(req.url).pathname === "/api/relay") return relay(req);
    return env.ASSETS.fetch(req);
  },
};
