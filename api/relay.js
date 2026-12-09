// 转一手：浏览器直连 DeepSeek、智谱 GLM（含 Z.ai）被跨域挡下来时，改走这里（Vercel 的 Edge 函数，跟网站同一个网址）。
//   只转这两家的固定网址（chat/completions、responses、models、GLM 的 web_search），不是什么都转的代理；Key 在请求头里原样带过去，这里不存、不记。
export const config = { runtime: "edge" };

const BASE = { deepseek: "https://api.deepseek.com", glm: "https://open.bigmodel.cn/api/paas/v4", zai: "https://api.z.ai/api/paas/v4" }; // zai：GLM 的国际版平台

export default async function handler(req) {
  const url = new URL(req.url);
  const base = BASE[url.searchParams.get("to")];
  const path = url.searchParams.get("path") || "";
  if (!base || !/^\/(chat\/completions|responses|models|web_search)$/.test(path)) return new Response("not allowed", { status: 400 });
  const headers = new Headers();
  for (const k of ["authorization", "content-type"]) if (req.headers.get(k)) headers.set(k, req.headers.get(k));
  const res = await fetch(base + path, { method: req.method, headers, body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body, duplex: "half" });
  // 原样串流回去
  const out = new Headers({ "content-type": res.headers.get("content-type") || "application/json", "cache-control": "no-store" });
  return new Response(res.body, { status: res.status, headers: out });
}
