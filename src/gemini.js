// 模型接口：Gemini、DeepSeek、智谱 GLM 三家。找资料（notes）和写卡（其他任务）可以各用一家（作者要的）。
//   设置存在 localStorage cf.settings：{ user, keys: {gemini, deepseek, glm}, research: {p, m}, write: {p, m} }
//   （p 是哪一家、m 是模型名；旧的 {key, model} 读的时候换成新的）。那一格的 Key 没填就走 CF.mock 的本地模拟。
//   Gemini：浏览器直连，用 responseSchema 锁 JSON；找资料开 Google 搜索（不能和 responseSchema 一起用，改成从文字里取 JSON）。
//   DeepSeek、GLM：OpenAI 那种 chat/completions，没有 responseSchema，把 schema 写进系统提示、开 json_object；
//   GLM 找资料开它自己的联网搜索（web_search 工具，一定会搜）；DeepSeek 找资料走 Responses API 的 web_search（只有 v4-pro 会搜）。
//   浏览器直连被挡（跨域）时改走同一个网站的 /api/relay 转一手（Vercel 上的小函数，只转这两家）。
//   全部串流：正文给 onText（画面显示最后一段），思考摘要给 onThought，搜索的关键词、来源给 onSearch——画面上看得到它在干什么。
CF.gemini = CF.llm = (() => {
  const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
  const SAFETY = ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"].map((category) => ({ category, threshold: "BLOCK_NONE" }));
  // 三家：名字、预设模型（拉不到清单时给选）、能不能联网搜索
  const PROV = {
    gemini: { name: "Gemini", models: ["gemini-2.5-pro", "gemini-2.5-flash"], search: true },
    // DeepSeek：chat/completions 不能搜；Responses API（/responses）的 web_search 能搜，但只有 v4-pro 会真的搜（flash 不理）
    deepseek: { name: "DeepSeek", base: "https://api.deepseek.com", models: ["deepseek-v4-pro", "deepseek-v4-flash"], search: true },
    // GLM 有两个平台，Key 不通用：智谱开放平台（国内）和 Z.ai（国际版）。设置里选（glmHost）；联网搜索的引擎名也不一样
    //   （Z.ai 只有 search-prime 一种，就是它的高阶版；作者用的是 Z.ai）
    glm: { name: "智谱 GLM", base: "https://open.bigmodel.cn/api/paas/v4", models: ["glm-5.2", "glm-4.6"], search: true,
      hosts: { bigmodel: { name: "智谱开放平台", base: "https://open.bigmodel.cn/api/paas/v4", engine: "search_std" }, zai: { name: "Z.ai", base: "https://api.z.ai/api/paas/v4", engine: "search-prime" } } },
  };
  const DEFAULT_MODEL = "gemini-2.5-pro";
  // 读设置；旧版只有一把 Gemini Key 和一个模型，换成两格都用 Gemini
  function settings() {
    const s = CF.util.store.get("cf.settings") || {};
    const keys = { gemini: "", deepseek: "", glm: "", ...(s.keys || {}) };
    if (s.key && !keys.gemini) keys.gemini = s.key;
    const slot = (x, m) => ({ p: PROV[x?.p] ? x.p : "gemini", m: String(x?.m || m || "").trim() });
    return { user: s.user || "", keys, glmHost: s.glmHost === "zai" ? "zai" : "bigmodel", research: slot(s.research, s.model || "gemini-2.5-flash"), write: slot(s.write, s.model || DEFAULT_MODEL) };
  }
  const save = (patch) => {
    const s = { ...settings(), ...patch };
    CF.util.store.set("cf.settings", { user: s.user, keys: s.keys, glmHost: s.glmHost, research: s.research, write: s.write });
  };
  // 这家、这个模型能不能联网搜索
  const canSearch = (p, m) => (p === "deepseek" ? /pro/i.test(m || "") : !!PROV[p]?.search);
  const slotOf = (task) => (task === "notes" || task === "world" || task === "wkeys" ? "research" : "write"); // 原创卡的联网搜索也用找资料那一格
  const use = (task) => {
    const s = settings(), x = s[slotOf(task)];
    return { p: x.p, m: x.m || PROV[x.p].models[0], key: s.keys[x.p] || "" };
  };
  const live = (task = "card") => !!use(task).key;
  const modelId = (m) => String(m || DEFAULT_MODEL).trim().replace(/^models\//, "");

  class ApiError extends Error {
    constructor(status, message) {
      super(message);
      this.status = status;
    }
  }
  const errText = async (res) => {
    let msg = await res.text();
    try {
      const j = JSON.parse(msg);
      msg = j.error?.message || j.message || j.msg || msg;
    } catch (e) {}
    return String(msg).slice(0, 300);
  };

  // 串流读 SSE：每一行 data: 交给 eat
  async function stream(res, eat) {
    let buf = "";
    const feed = (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      lines.forEach(eat);
    };
    if (res.body?.getReader) {
      const r = res.body.getReader(), dec = new TextDecoder();
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        feed(dec.decode(value, { stream: true }));
      }
      feed(dec.decode());
    } else feed(await res.text());
    eat(buf);
  }
  // 自己的中止开关：玩家按取消（signal）就停这次请求
  const abortable = (signal) => {
    const ctl = new AbortController();
    if (signal?.aborted) ctl.abort();
    signal?.addEventListener("abort", () => ctl.abort(), { once: true });
    return ctl;
  };

  // ── Gemini ──
  //   search：开 Google 搜索。搜了没有，看回来的 groundingMetadata（来源、关键词）或 usageMetadata 里搜索用掉的字数
  //   （有的新模型搜了也不回来源，只看来源会误判成「凭记忆」）
  async function gemini({ m, key }, { system, user, turns, schema, search = false, signal, onText, onThought, onSearch }, thoughts = true) {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: turns ? turns.map((t) => ({ role: t.role === "model" ? "model" : "user", parts: [{ text: t.text }] })) : [{ role: "user", parts: [{ text: user }] }],
      safetySettings: SAFETY,
      // 温度不设：Gemini 3 官方建议保持默认的 1.0，调到 1.0 以下容易原地打转
      generationConfig: { ...(search ? {} : { responseMimeType: "application/json", responseSchema: schema }), ...(thoughts ? { thinkingConfig: { includeThoughts: true } } : {}) },
    };
    if (search) body.tools = [{ google_search: {} }];
    const ctl = abortable(signal);
    const res = await fetch(`${GEMINI}/models/${encodeURIComponent(modelId(m))}:streamGenerateContent?alt=sse`, {
      signal: ctl.signal,
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const msg = await errText(res);
      // 不会思考的旧模型不收 thinkingConfig：拿掉再来一次
      if (thoughts && res.status === 400 && /think/i.test(msg)) return gemini({ m, key }, arguments[1], false);
      throw new ApiError(res.status, msg);
    }
    const sources = new Map(), queries = new Set();
    let text = "", thought = "", finish = "", block = "", searched = false;
    const eat = (line) => {
      if (!line.startsWith("data:")) return;
      let d;
      try {
        d = JSON.parse(line.slice(5));
      } catch (e) {
        return;
      }
      if (d.promptFeedback?.blockReason) block = d.promptFeedback.blockReason;
      if (d.usageMetadata?.toolUsePromptTokenCount > 0) searched = true;
      const c = d.candidates?.[0];
      if (!c) return;
      if (c.finishReason) finish = c.finishReason;
      const gm = c.groundingMetadata;
      if (gm) {
        let news = false;
        for (const g of gm.groundingChunks || []) if (g.web?.uri && !sources.has(g.web.uri)) (sources.set(g.web.uri, g.web.title || g.web.uri), (news = true));
        for (const q of gm.webSearchQueries || []) if (!queries.has(q)) (queries.add(q), (news = true));
        if (news) (searched = true), onSearch?.({ queries: [...queries], sources: [...sources.values()] });
      }
      for (const p of c.content?.parts || []) {
        if (p.thought) {
          thought += p.text || "";
          onThought?.(thought);
        } else if (p.text) {
          text += p.text;
          onText?.(text);
        }
      }
    };
    await stream(res, eat);
    if (block) throw new ApiError(0, `被内容过滤拦下（${block}）`);
    if (!text.trim()) throw new ApiError(0, `没有回内容（${finish || "EMPTY"}）`);
    const data = parseJSON(text);
    if (!data) throw new ApiError(0, finish === "MAX_TOKENS" ? "回得太长被截断了" : "回的不是完整的 JSON");
    if (search) Object.assign(data, { _sources: [...sources].map(([uri, title]) => ({ uri, title })), _queries: [...queries], _searched: searched || sources.size > 0 });
    return data;
  }

  // ── DeepSeek、GLM（OpenAI 那种 chat/completions）──
  //   没有 responseSchema：schema 原样写进系统提示（只是格式，不是示例），开 json_object。
  //   GLM 找资料开 web_search 工具（它会真的去搜，回来的网页在 web_search 里）。
  //   max_tokens 先给很大的（131072）；模型不收就减半再来。
  //   思考的字数也算在 max_tokens 里（DeepSeek 的推理模型），以前只给 16384，想了七分多钟、额度用完还没开始写，回来是空的（finish: length）
  async function openai({ p, m, key }, { system, user, turns, schema, search = false, signal, onText, onThought, onSearch }, max = 131072) {
    const P = PROV[p];
    const fmt = schema ? `\n\n【输出格式】只输出一个 JSON 对象，不要输出别的文字。JSON 的结构照下面这份 JSON Schema（type、properties、items、required、enum、description）：\n${JSON.stringify(schema)}` : "";
    const body = {
      model: m,
      messages: [{ role: "system", content: system + fmt }, ...(turns ? turns.map((t) => ({ role: t.role === "model" ? "assistant" : "user", content: t.text })) : [{ role: "user", content: user }])],
      stream: true,
      max_tokens: max,
      ...(search ? {} : { response_format: { type: "json_object" } }),
    };
    if (search && p === "glm") body.tools = [{ type: "web_search", web_search: { enable: true, search_engine: glmHost().engine, search_result: true } }];
    const ctl = abortable(signal);
    const init = { signal: ctl.signal, method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body) };
    const res = await post(p, "/chat/completions", init);
    if (!res.ok) {
      const msg = await errText(res);
      if (res.status === 400 && /max_tokens|max tokens|maximum|超出|范围/i.test(msg) && max > 4096) return openai({ p, m, key }, arguments[1], max / 2);
      throw new ApiError(res.status, msg);
    }
    const sources = new Map();
    let text = "", thought = "", finish = "";
    const eat = (line) => {
      if (!line.startsWith("data:")) return;
      const raw = line.slice(5).trim();
      if (!raw || raw === "[DONE]") return;
      let d;
      try {
        d = JSON.parse(raw);
      } catch (e) {
        return;
      }
      if (d.error) throw new ApiError(0, d.error.message || "出错了");
      // GLM 的联网搜索：搜到的网页
      const ws = d.web_search || d.choices?.[0]?.delta?.web_search;
      if (Array.isArray(ws) && ws.length) {
        for (const w of ws) if (w.link && !sources.has(w.link)) sources.set(w.link, w.title || w.link);
        onSearch?.({ queries: [], sources: [...sources.values()] });
      }
      const c = d.choices?.[0];
      if (!c) return;
      if (c.finish_reason) finish = c.finish_reason;
      const dl = c.delta || c.message || {};
      if (dl.reasoning_content) {
        thought += dl.reasoning_content;
        onThought?.(thought);
      }
      if (dl.content) {
        text += dl.content;
        onText?.(text);
      }
    };
    await stream(res, eat);
    if (!text.trim()) throw new ApiError(0, finish === "length" ? "还没开始写，字数额度就被思考用完了" : `没有回内容（${finish || "EMPTY"}）`);
    const data = parseJSON(text);
    if (!data) throw new ApiError(0, finish === "length" ? "回得太长被截断了" : "回的不是完整的 JSON");
    if (search) Object.assign(data, { _sources: [...sources].map(([uri, title]) => ({ uri, title })), _queries: [], _searched: sources.size > 0 });
    return data;
  }
  // ── DeepSeek 找资料：Responses API（/responses）开 web_search，服务端真的去搜，搜完接着写 ──
  //   事件照 OpenAI Responses 的样子：response.output_text.delta 是正文、reasoning 的 delta 是思考、
  //   response.web_search_call.* 是在搜（关键词在 item.action.query），网页在 url_citation 或 action.sources；
  //   最后 response.completed（没有 [DONE]），失败是 response.failed / error
  async function responses({ p, m, key }, { system, user, turns, signal, onText, onThought, onSearch }) {
    const body = { model: m, input: [{ role: "system", content: system }, ...(turns ? turns.map((t) => ({ role: t.role === "model" ? "assistant" : "user", content: t.text })) : [{ role: "user", content: user }])], tools: [{ type: "web_search" }], stream: true };
    const ctl = abortable(signal);
    const res = await post(p, "/responses", { signal: ctl.signal, method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
    if (!res.ok) throw new ApiError(res.status, await errText(res));
    const sources = new Map(), queries = new Set();
    let text = "", thought = "", searched = false, fail = "";
    const report = () => onSearch?.({ queries: [...queries], sources: [...sources.values()] });
    const scan = (item) => {
      if (!item || typeof item !== "object") return;
      if (item.type === "web_search_call") {
        searched = true;
        const a = item.action || {};
        if (a.query && !queries.has(a.query)) queries.add(a.query);
        for (const q of a.queries || []) queries.add(q);
        for (const x of a.sources || []) if (x?.url) sources.set(x.url, x.title || x.url);
      }
      for (const c of item.content || []) for (const an of c.annotations || []) if (an?.url) sources.set(an.url, an.title || an.url);
    };
    const eat = (line) => {
      if (!line.startsWith("data:")) return;
      let d;
      try {
        d = JSON.parse(line.slice(5));
      } catch (e) {
        return;
      }
      const t = d.type || "";
      if (t === "error" || t === "response.failed") fail = d.message || d.error?.message || d.response?.error?.message || "出错了";
      if (t.startsWith("response.web_search_call")) {
        searched = true;
        scan(d.item);
        report();
      }
      if (t === "response.output_item.done" || t === "response.output_item.added") (scan(d.item), report());
      if (t.endsWith("annotation.added") && d.annotation?.url) (sources.set(d.annotation.url, d.annotation.title || d.annotation.url), report());
      if (t === "response.completed" || t === "response.incomplete") {
        for (const it of d.response?.output || []) scan(it);
        report();
      }
      if (t.includes("reasoning") && typeof d.delta === "string") {
        thought += d.delta;
        onThought?.(thought);
      } else if (t === "response.output_text.delta" && typeof d.delta === "string") {
        text += d.delta;
        onText?.(text);
      }
    };
    await stream(res, eat);
    if (fail && !text.trim()) throw new ApiError(0, fail);
    if (!text.trim()) throw new ApiError(0, "没有回内容");
    const data = parseJSON(text);
    if (!data) throw new ApiError(0, "回的不是完整的 JSON");
    return Object.assign(data, { _sources: [...sources].map(([uri, title]) => ({ uri, title })), _queries: [...queries], _searched: searched || sources.size > 0 });
  }

  // 先直连；浏览器挡下来（跨域，fetch 直接丢 TypeError）就改走 /api/relay
  const glmHost = () => PROV.glm.hosts[settings().glmHost];
  async function post(p, path, init) {
    const zai = p === "glm" && settings().glmHost === "zai";
    try {
      return await fetch((p === "glm" ? glmHost().base : PROV[p].base) + path, init);
    } catch (e) {
      if (e.name === "AbortError" || !/^https?:/.test(location.protocol)) throw e;
      return fetch(`/api/relay?to=${zai ? "zai" : p}&path=${encodeURIComponent(path)}`, init);
    }
  }

  // 从文字里取出 JSON：整段就是 JSON，或包在代码块里，或前后夹了几句话
  function parseJSON(text) {
    const t = String(text || "").trim();
    const tries = [t, (t.match(/```(?:json)?\s*([\s\S]*?)```/) || [])[1], t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)];
    for (const x of tries) {
      if (!x) continue;
      try {
        const o = JSON.parse(x);
        if (o && typeof o === "object") return o;
      } catch (e) {}
    }
    return null;
  }

  // ── GLM 找资料的多语言搜索 ──
  //   GLM / Z.ai 的 web_search 工具只拿这一句话搜一次（中文），不会自己换语言。
  //   所以先叫它把作品名、角色名换成原作语言和英文的关键词（langs），程序再打它的搜索接口（/web_search）一个个搜，
  //   搜到的网页附在讯息最后给它照着写（作者：搜索要多语言）
  async function glmSearch(u, q, signal) {
    const init = { signal, method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${u.key}` }, body: JSON.stringify({ search_engine: glmHost().engine, search_query: q, count: 8 }) };
    const res = await post("glm", "/web_search", init);
    if (!res.ok) throw new ApiError(res.status, await errText(res));
    const j = await res.json();
    return Array.isArray(j.search_result) ? j.search_result : [];
  }
  async function gather(u, input, { signal, onSearch } = {}, task = "notes") {
    const w = input.work || "", n = input.name || "";
    let kw = {};
    try {
      const L = CF.prompts[task === "world" ? "wkeys" : "langs"];
      kw = await openai(u, { system: L.system, user: L.user(input), schema: L.schema, signal });
    } catch (e) {
      if (e.name === "AbortError") throw e;
    }
    const list = (v) => (Array.isArray(v) ? v : []).slice(0, 3);
    // 原创卡：关键词全由它从心愿里挑（最多 6 个），挑不出来就拿心愿开头那一段搜
    const base = task === "world" ? (Array.isArray(kw.q) && kw.q.length ? kw.q.slice(0, 6) : [String(input.wish || "").slice(0, 60)]) : [`${w} ${n}`, ...(input.focus ? [`${w} ${n} ${input.focus}`] : []), `${w} ${n} 设定 身高 体重`, `${w} ${n} 台词`, ...list(kw.orig), ...list(kw.en).slice(0, 2)];
    const queries = [...new Set(base.map((q) => String(q || "").replace(/\s+/g, " ").trim().slice(0, 70)).filter(Boolean))];
    onSearch?.({ queries, sources: [] });
    const pages = new Map();
    await Promise.all(queries.map(async (q) => {
      try {
        for (const r of await glmSearch(u, q, signal)) {
          if (!r?.link || pages.has(r.link)) continue;
          pages.set(r.link, { title: String(r.title || r.link), content: String(r.content || "").replace(/\s+/g, " ").trim() });
        }
        onSearch?.({ queries, sources: [...pages.values()].map((p) => p.title) });
      } catch (e) {
        if (e.name === "AbortError") throw e;
      }
    }));
    if (!pages.size) return null;
    // 一页最多 1500 字、全部最多 60000 字
    let text = "", i = 0;
    for (const [link, p] of pages) {
      const one = `[${++i}] ${p.title}\n${link}\n${p.content.slice(0, 1500)}\n\n`;
      if (text.length + one.length > 60000) break;
      text += one;
    }
    return { queries, text: text.trim(), sources: [...pages].map(([uri, p]) => ({ uri, title: p.title })) };
  }

  // 带重试：429、5xx、格式坏掉都再试，最多三次；那一格没填 Key 时走本地模拟
  async function run(task, input, opts = {}) {
    const P = CF.prompts[task];
    const u = use(task);
    if (!u.key) {
      await new Promise((r) => setTimeout(r, 700));
      return CF.mock[task](input);
    }
    // 提示词里的 {SEARCH}：Gemini 的搜索工具是 Google 搜索，GLM、DeepSeek 是它们自己的联网搜索（写成 Google，GLM 会说自己没有 Google 搜索的权限）
    const term = u.p === "gemini" ? "Google 搜索" : "联网搜索";
    // 搜索是模型自己去搜（Gemini、DeepSeek），还是平台先搜好塞给它（GLM / Z.ai）：两种说法不一样
    const given = !!P.rules && u.p === "glm";
    const fill = (t) => String(t ?? "").replaceAll("{SEARCH_RULES}", P.rules ? P.rules[given ? "given" : "tool"] : "").replaceAll("{SEARCH}", term);
    const req = { system: fill(P.system), user: fill(given ? P.given(input) : P.user(input)), turns: given ? undefined : P.turns?.(input).map((t) => ({ ...t, text: fill(t.text) })), schema: P.schema, search: !!P.search && canSearch(u.p, u.m), ...opts };
    // GLM 找资料：程序先用中文、原作语言、英文搜好，网页附在讯息最后；一页都没搜到才照旧开它的 web_search 工具
    let got = null;
    if (given && req.search) {
      got = await gather(u, input, opts, task);
      if (got) Object.assign(req, { user: fill(P.given(input, got.text)), search: false });
    }
    const done = (data) => (got ? Object.assign(data, { _sources: got.sources, _queries: got.queries, _searched: true }) : data);
    let last;
    for (let i = 0; i < 3; i++) {
      try {
        return done(u.p === "gemini" ? await gemini(u, req) : u.p === "deepseek" && req.search ? await responses(u, req) : await openai(u, req));
      } catch (e) {
        if (e.name === "AbortError") throw e;
        last = e;
        const retry = !e.status || e.status === 429 || e.status >= 500;
        if (!retry) break;
        opts.onRetry?.(e.message);
        await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
      }
    }
    throw last;
  }

  // 设置页的「测试」：用一个很小的请求确认这一格的 Key 和模型能用
  async function test(slot = "write") {
    const s = settings(), x = s[slot], key = s.keys[x.p], m = x.m || PROV[x.p].models[0];
    if (!key) throw new Error(`没填 ${PROV[x.p].name} 的 Key`);
    let res;
    if (x.p === "gemini") {
      res = await fetch(`${GEMINI}/models/${encodeURIComponent(modelId(m))}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "只回两个字：你好" }] }] }),
      });
    } else {
      res = await post(x.p, "/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify({ model: m, messages: [{ role: "user", content: "只回两个字：你好" }], max_tokens: 16 }) });
    }
    if (!res.ok) throw new Error(`${res.status}：${(await errText(res)).slice(0, 160)}`);
    return true;
  }

  // 这把 Key 能用的模型。Gemini 只列能 generateContent 的，gemini 开头的排前面、新的在前；
  //   DeepSeek、GLM 打 /models，拉不到就用预设的几个
  async function models(p = "gemini", key = settings().keys[p]) {
    if (p !== "gemini") {
      try {
        const res = await post(p, "/models", { headers: { Authorization: `Bearer ${key}` } });
        if (!res.ok) throw new Error(`${res.status}：${await errText(res)}`);
        const j = await res.json();
        const list = (j.data || []).map((x) => ({ id: x.id, label: x.id }));
        if (list.length) return list;
      } catch (e) {}
      return PROV[p].models.map((id) => ({ id, label: id }));
    }
    const out = [];
    let page = "";
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${GEMINI}/models?pageSize=200${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`, { headers: { "x-goog-api-key": key } });
      if (!res.ok) throw new Error(`${res.status}：${(await errText(res)).slice(0, 160)}`);
      const j = await res.json();
      for (const m of j.models || []) {
        if (!(m.supportedGenerationMethods || []).includes("generateContent")) continue;
        out.push({ id: modelId(m.name), label: m.displayName || modelId(m.name) });
      }
      if (!(page = j.nextPageToken)) break;
    }
    const rank = (id) => (/^gemini/.test(id) ? 0 : 1);
    return out.sort((a, b) => rank(a.id) - rank(b.id) || b.id.localeCompare(a.id, "en", { numeric: true }));
  }

  return { run, test, models, settings, save, use, live, canSearch, parseJSON, PROV, DEFAULT_MODEL };
})();
