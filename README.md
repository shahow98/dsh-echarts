# dsh-echarts

DeepSeek Harness（DSH）对话内 **ECharts 图表渲染**插件。模型通过 `render_chart` 工具提交一份 ECharts option，插件把它渲染成对话流里的**原生图表卡片**——高度随内容自适应、可拖拽微调、可全屏，跟随明暗主题。

`@kezh/dsh-echarts` · MIT · [GitHub](https://github.com/shahow98/dsh-echarts)

![预览](docs/preview.png)

## 特性

- **原生卡片**：不是截图、不是 iframe，是真正的 ECharts 实例，hover / tooltip / 缩放全部可用
- **高度自适应**：按类目数、漏斗层数、图例条目、关系图节点数等估算高度，不再一律 400px
- **可拖拽微调**：拖动卡片底边调整高度，双击拖拽条恢复自适应
- **三视图切换**：图形 / 数据 / 全屏，数据视图以只读 `pre` 展示绘制该图所用的源数据
- **全屏覆盖层**：portal 到 `body`，独立实例渲染同一 option，`Esc` 关闭
- **暗色跟随**：主题切换时图表同步重绘
- **离线可用**：runtime 按需打包为本地 ESM，**不走 CDN**
- **容错**：`tooltip.valueFormatter` 传了字符串（JSON 传不了函数）时自动补偿，避免 tooltip 失效

## 安装

### 从 npm 安装（推荐）

```bash
dsh plugin add @kezh/dsh-echarts
```

### 从本地目录安装

```bash
git clone https://github.com/shahow98/dsh-echarts.git
cd dsh-echarts
npm install
npm run build
dsh plugin add .
```

装好后**重启 DSH** 生效。

## 使用

无需任何额外操作。模型一旦调用 `render_chart`，图表就会作为卡片出现在对话里：

```
option  ──> render_chart ──> 卡片（图形 / 数据 / 全屏）
```

支持的 `series.type`：`line` `bar` `pie` `scatter` `radar` `funnel` `gauge` `sankey` `treemap` `graph` `heatmap` `candlestick` `boxplot` `effectScatter` 等常用类型。

### 两条重要约束

模型的 `option` 必须是**纯 JSON**——函数无法跨进程传输。

| ❌ 不可用 | ✅ 替代写法 |
|---|---|
| `tooltip.valueFormatter: '{c}%'` | `tooltip.formatter: '{b}: {c}%'` |
| `axisLabel.formatter: (v) => ...` | `axisLabel.formatter: '{value} 万'` |

`height` 参数可选（180–1600 像素）。**一般不要传**，让高度自适应即可；只在需要刻意放大/缩小时显式指定。

## 兼容性

| 项目 | 要求 |
|---|---|
| DSH | `>= 0.2.2-rc.1` |
| Node.js | `>= 24.9.0` |
| 平台 | Web（`dsh.client.platform: "web"`） |

## 开发

```bash
npm install
npm run build     # esbuild 打包 runtime，并把内容哈希注入 lib/client.js
npm run check     # 语法 + 产物 + 按钮冒烟 + 自适应单测
npm run serve     # 本地预览卡片
```

`npm run check` 全部离线运行，不需要浏览器。

### 目录结构

| 路径 | 用途 |
|---|---|
| `lib/index.js` | Host 端：注册 `render_chart` 工具 + 静态提供 runtime |
| `lib/client.js` | Client 端：渲染图表卡片视图 |
| `runtime/echarts-runtime.js` | runtime 源码（按需引入 ECharts 模块） |
| `lib/echarts-runtime.js` | 构建产物（**勿手改**） |
| `scripts/build.mjs` | 构建脚本 |
| `cordis.patch.yml` | bundle patch，向 profile 插入插件行 |

## 发布

发布走 **GitHub Actions + Trusted Publishing（OIDC）**，仓库里不存任何 npm token。

```bash
npm version patch      # 或 minor / major
git push --follow-tags # 推 tag 自动触发发布
```

### §0 首次发布引导（仅需一次）

1. 打开 <https://www.npmjs.com/package/@kezh/dsh-echarts/access>
2. **Trusted Publishers** → **Add trusted publisher** → **GitHub Actions**
3. 填写：Organization or user `shahow98`、Repository `shahow98/dsh-echarts`、Workflow filename `publish.yml`、Environment 留空
4. ⚠️ **必须勾选 "Allow npm publish"**

> **为什么第 4 步至关重要**：2026-09-03 之后新建的 Trusted Publisher 默认**只允许 `npm stage publish`**（暂存发布，仍需人工 2FA 批准）。不勾选的话，CI 会报 `ENEEDAUTH`，或者发布悄悄进了暂存区而 registry 上看不到。

### §1 常规发布

```bash
npm version patch && git push --follow-tags
```

CI 会校验 tag 与 `package.json` 版本一致，然后构建、跑检查、`npm publish`。OIDC 会自动附加 provenance 存证。

## 许可证

MIT。详见 [LICENSE](LICENSE)。

打包内含 Apache ECharts（Apache-2.0）；构建工具 esbuild（MIT）不进产物。

---

## English

A DeepSeek Harness plugin that renders **ECharts charts** inside the conversation. The model calls `render_chart` with a plain-JSON ECharts option; the client renders it as a native card with auto-fitted height, drag-to-resize, a data view, and a fullscreen overlay that follows the light/dark theme.

The bundled runtime is served locally — no CDN, works offline.

```bash
dsh plugin add @kezh/dsh-echarts
```

Requires DSH `>= 0.2.2-rc.1` and Node.js `>= 24.9.0`. Options must be pure JSON (no functions); use `tooltip.formatter` string templates instead of `valueFormatter` callbacks.
