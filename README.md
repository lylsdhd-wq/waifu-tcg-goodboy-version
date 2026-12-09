# Waifu TCG · Goodboy Version

全年龄（SFW）跨作品角色收集卡牌 Web App —— 零构建依赖的纯静态前端 + Cloudflare Worker / Vercel API 中继，专为移动端（iOS Safari / PWA）与桌面端打造。

## 主要特性

- **原作与原创角色卡生成**：支持联网检索多语言角色资料（Gemini / DeepSeek / GLM），自动核对专有名词并生成统一格式的跨作品卡牌。
- **同人设定与系列归类**：支持自定义头衔（`pre`）、同人设定（`theme`）、参考卡模仿与系列自动归类。
- **9 档稀有度与动态卡面**：`N` / `R` / `SR` / `SSR` / `UR` / `LR` / `SP` / `SSP` / `SEC`，包含高罕微蚀镭射镀膜、流光扫光、实时反光与破框立绘。
- **Spatial Scene 空间纵深场景**：支持为每张卡独立上传多层景深素材（人物、背景及多个前景/中景图层），独立调节深度、位移、缩放、模糊与视差强度，配合手机陀螺仪与桌面悬停呈现自然空间感。
- **PSAC 评级盒（卡砖）**：支持透明/白色亚克力壳、1–10 分评级、自动两行换行的英文标签、签名 `AUTO` 标识、真实可扫 Code 128 条码与 QR 二维码，以及 3D 翻面展示。
- **高清图片导出**：支持 1620×2880 相册高清展示图、1800px 透明底卡砖 PNG 与 1800px 透明底纯卡牌本体 PNG。
- **无损 `.wtcg.zip` 卡牌包**：基于标准 ZIP（STORE 无损封装）打包完整原图立绘、背景、烫金签名、全部空间场景图层与卡牌数据，零压缩、零画质损失，并自动兼容其他版本导出的卡牌包与 JSON。
- **多主题与个性化**：内置 6 套精选配色主题、iPhone 风格两级设置菜单、节能缩略图模式与长按拖拽排序。

## 本地预览与测试

```bash
# 运行自动化测试
node tests/check.mjs

# 本地启动静态预览
npx serve .
```

## 部署

- **Cloudflare Workers**：仓库已包含 `wrangler.jsonc` 与 `worker.js`，可直接关联 Cloudflare Workers 部署。
- **Vercel**：仓库已包含 `vercel.json` 与 `api/relay.js`，可直接导入 Vercel 部署。
