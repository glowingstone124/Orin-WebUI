# Orin-WebUI Guidelines

- **设计系统边界**：本控制台采用 `Frondend-Design` v3 的 Material Design 3 规范，使用 SchemeVibrant 动态色调、5 级 Surface Container、M3 Shape Scale、State Layers 与克制的 Tonal Elevation。优先使用 `--md-sys-color-*`、`--md-sys-shape-corner-*` 和 `--md-sys-elevation-*` tokens，禁止恢复旧版 0px 全局覆盖。
- **全局内容禁则**：界面文案与模板严禁 `·`（U+00B7）和 `•`（U+2022）、背景光斑、闪光、霓虹发光阴影、扫光效果、无意义 eyebrow、冗余说明文字与 emoji。适配 `prefers-reduced-motion`、`prefers-contrast` 和 `forced-colors`。
- **认证与前后端分离**：独立 Serverless 前端（`https://orin.qoriginal.vip`）通过 `@quantumoriginal/login-sdk`（`clientId: 'orin'`）接入 QuantumOriginal CAS，在浏览器仅持久化 QO 滑动会话及非敏感节点列表（不保存 `manualToken`），通过 `Authorization: Bearer` 连接内网 DNS-01 HTTPS 反代后端。
- **开发与构建**：React 19 + TypeScript 5.7 + Vite 6；`npm run dev` 将 `/api` 与 `/remote` 代理到本地 `http://localhost:9912`。修改后执行 `npm run build`（`tsc && vite build`）与 `frontend-verify` 静态规则检查。
- **子模块说明**：若仍须在 `../orin` 中验证历史单可执行包内嵌模式，可同步子模块并执行 `../orin/gradlew build -PembedWebUi=true`。
