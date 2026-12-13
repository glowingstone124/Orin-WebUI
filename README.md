# Orin-WebUI

> **Orin CI/CD Engine Web Console**  
> 专为 Quantum Original 服务端自动化 CI/CD 引擎 Orin 打造的现代 WebUI 控制台。

---

## 规范与设计语言

遵循 Quantum Original (QHub) 的 Frondend-Design v3 Material Design 3 规范：
- **Material Design 3 页面规则**：采用 5 级 Tonal Surface Container、M3 Shape Scale、State Layers 与适度的 Elevation。
- **动态色彩与双模主题**：使用 `@material/material-color-utilities` 的 `SchemeVibrant`，支持系统/手动亮暗模式与自定义 Seed Color。
- **交互与图标**：使用 `@material/web` Ripple、`material-symbols/rounded.css`、可见焦点环与适配减弱动效设置的页面过渡。
- **无障碍与内容规则**：支持高对比和强制色彩模式；禁止中点分隔符、背景光斑、发光阴影、扫光、无意义 eyebrow 与 emoji。

---

## 核心特性

- **控制台总览 (Dashboard)**：实时监测 Runner 队列容量、活跃任务数、已注册流水线与近期构建运行。
- **流水线控制 (Pipelines)**：查看所有已配置流水线及关联代码仓库、触发器、执行 Action 步骤，并支持一键手动触发（支持动态参数 Key-Value 与 Token 鉴权）。
- **任务运行与实时日志 (Jobs & Live Terminal)**：
  - 任务状态过滤（`QUEUED`、`RUNNING`、`SUCCESS`、`FAILED`）。
  - 双栏式任务详情与工业风实时日志终端（支持自动滚动、日志筛选、一键复制、行号索引）。
  - 构建产物 (Artifacts) 一键下载。
- **服务日志**：汇总各节点采集的运行日志和应用主动上传的事件，支持按节点、服务、级别、关键词查询，以及实时更新和历史翻页。
- **多节点集群 (Cluster Nodes)**：显示当前 Orin 主机与远程 Worker 的系统、CPU、内存和网络指标。仅在页面可见时定期刷新，仍支持手动探测连通性与延迟。
- **交互式 Shell**：在节点卡片上选择并确认目标后打开终端。后端必须显式启用 Shell、授权 CAS UID，且远程 Worker 另需启用。应急 Instance Token 不可开启 Shell。输入优先走 WebSocket，建立连接失败时兼容 HTTP。连接中断后不会自动重连或重发按键。终端历史不持久保存。
- **QuantumOriginal CAS 认证与多节点切换 (Auth & Nodes)**：通过 `@quantumoriginal/login-sdk`（`clientId: 'orin'`）接入 QuantumOriginal CAS（仅允许后端白名单内的特定用户访问），并自动续期活动会话；支持在浏览器本地维护多个 Orin 实例 HTTPS 节点档案并一键切换，同时保留可选的当前标签页应急 `Instance Token` 入口，不再在浏览器保存 `manualToken`。
- **脚本编辑器**：Kotlin Script / Shell / `entry.toml` 语法着色、行号、回车保持缩进、`Ctrl/Cmd+S` 保存，关闭时提示未保存修改。

---

## 开发与构建

### 1. 安装依赖
```bash
npm install
```

### 2. 启动开发服务器
```bash
npm run dev
```
开发服务器默认运行在 `http://localhost:5173`，并通过 Vite Proxy 自动将 `/api` 与 `/remote` 转发到本地 Orin 服务（`http://localhost:9912`）。

### 3. 构建生产产物
```bash
npm run build
```
编译产物输出至 `dist/` 目录，可作为独立 SPA 托管或嵌入至 Orin 服务的静态资源目录中。

---

## 关联项目

- **Orin 核心引擎**: [QuantumOriginal/orin](https://github.com/glowingstone124/Orin)
- **Quantum Original 设计系统**：Frondend-Design v3（工作区规范）

Copyright (c) 2026 Quantum Original & Holographic Lab.
