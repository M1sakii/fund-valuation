# AGENTS.md

本项目是「基金估值」工具：`design/` 维护高保真原型，`vscode-extension/` 是把原型落成 VS Code 扩展的实现，`docs/` 存放设计文档。本文件面向在该仓库中工作的 AI 编码代理。

## 目录结构

```
fund-valuation/
├── design/                          # 高保真原型（纯 HTML/CSS/JS，无构建），Webview 静态资源唯一来源
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── mock.js                      # 浏览器态模拟数据
│   ├── host-bridge.js               # 浏览器态空实现；真实实现由扩展注入
│   └── accounts.html                # 多账户分组原型（独立页面）
├── docs/
│   └── 功能详细设计说明书.md          # 功能、交互、数据与算法设计，功能变更需同步更新
└── vscode-extension/                # VS Code 扩展（TypeScript + esbuild）
    ├── src/                         # 扩展源码：Host 侧逻辑 + Webview HTML 加载
    ├── media/                       # 打包资源；除 icon.svg 外均由 design/ 构建时同步
    ├── esbuild.mjs                  # 构建脚本（同步 design/ → media/，打包 src/extension.ts）
    └── package.json
```

## 常用命令

命令均在 `vscode-extension/` 目录下执行：

| 命令 | 说明 |
| --- | --- |
| `npm install` | 安装依赖 |
| `npm run build` | 构建扩展，并把 `../design/` 的静态资源同步到 `media/` |
| `npm run watch` | 监听构建（含资源同步） |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run package` | 打包 `.vsix` |

- 调试扩展：用 VS Code 打开 `vscode-extension/` 目录后按 F5，`launch.json` 以 `${workspaceFolder}` 为扩展根目录。
- 预览原型：直接用浏览器打开 `design/index.html`；默认不显示示例持仓，加 `?demo=1` 加载演示数据。

## 资源同步规则（重要）

- `design/` 是 Webview 静态资源的唯一来源，`media/` 下的 `index.html`、`styles.css`、`mock.js`、`host-bridge.js`、`app.js` 是构建产物，已在 `.gitignore` 中排除。
- 修改界面只能改 `design/` 下的文件，不要直接改 `media/` 中同名文件（会被下次构建覆盖，且不入库）。
- `media/icon.svg` 是扩展图标，直接在 `media/` 维护，不参与同步。

## 设计约定

### 界面

- 收益金额取整显示；收益率用括号包裹，放在收益金额之后。
- 市值是否显示由设置项控制，关闭后压缩表格行高。
- 实际净值标记「实」用圆圈徽标包裹。
- 外观提供「跟随编辑器 / 浅色 / 深色」三档，默认跟随编辑器；跟随模式下背景、卡片、边框、文字、强调色取自 `--vscode-*` 变量，新增样式不要再写死颜色。
- 涨跌配色两套主题：默认红涨绿跌；代码风格上涨 `#da70d6`、下跌 `#4ec9b0`。配色与明暗主题正交，四种组合都要正常。
- 多账户分组用胶囊展示「名称 + 只数」，不显示账户名；状态栏始终按全部账户口径统计，不随筛选变化。
- 持仓/选中态使用低对比淡背景 + 左侧细竖线，不使用大面积高亮。
- 分组标题使用独立加粗行，不要把组名拼进字段名。

### 数据与计算

- 基金当日收益 = 今日市值 − 昨日市值，禁止用「市值 × 涨跌幅」。
- 实际优先：净值日期与估值时间一致且估值净值等于实际单位净值时，改用实际涨跌幅并显示「实」标记。
- 多账户聚合计算集中在 Extension Host 侧，不要下放到 Webview 重复计算。
- 行情数据源为东方财富公开接口（跨域、无需鉴权）；基金持仓/自选数据来自养基宝 app-api，token 约 30 分钟有效。
- 不得在代码或配置中硬编码 token、手机号等凭证；登录快照保存在仓库外的 `.yjb-login/`。

### 估值口径

- 主动基金：前十大重仓股加权，持仓稳定时误差最小。
- 指数型/ETF 联接：指数替代法。
- 仅当持仓严重过时（前十大包含上市不足 120 日的新股、季报后净值回归残差显著放大）时，才切换为「前十大 + 残余回归」融合模式。

### 代码风格

- TypeScript：2 空格缩进、双引号、语句结尾加分号，注释使用中文。
- `design/*.js` 为浏览器直接可运行的原生 JS（ES5 风格 IIFE），不得引入构建依赖或模块语法。
- 功能变更后同步更新 `docs/功能详细设计说明书.md`。

## 提交前自检

1. `npm run typecheck` 无错误。
2. `npm run build` 成功，`media/` 与 `design/` 同步一致。
3. 不提交 `node_modules/`、`dist/`、`*.vsix`、任何凭证或个人数据。
