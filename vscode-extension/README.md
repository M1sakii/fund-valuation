# Fund Valuation

在 VS Code 内查看基金估值与自选股行情。支持侧边栏、底部面板、独立编辑器三种布局，当日收益常驻状态栏。

## 功能

- **基金估值**：支持「平台口径」（养基宝前十大加权）与「自研口径」（分层融合）切换，并显示实际净值标记
- **自选股行情**：数据来自东方财富公开接口，交易时段自动刷新
- **多账户分组**：按账户筛选基金持仓，分组独立汇总、独立排序
- **状态栏**：常驻展示基金与股票当日收益，支持合并 / 拆分 / 隐藏三种形态
- **外观**：跟随编辑器 / 浅色 / 深色三档，跟随模式直接使用 VS Code 主题变量
- **涨跌配色**：默认红涨绿跌；代码风格使用紫涨青跌，与明暗主题正交
- **表格**：列显隐、列宽拖拽、排序、持仓行高亮
- **隐私模式**：名称、金额、收益、资产一键打码
- **扫码登录**：养基宝二维码登录，无需手动填写 token

## 使用

1. 安装后在活动栏点击 **Fund Valuation** 图标打开侧边栏，或执行命令 `Fund Valuation: 打开底部面板` / `Fund Valuation: 在编辑器打开`
2. 首次使用打开设置，在「养基宝账号」中扫码登录，同步真实基金持仓
3. 自选股点击「添加自选」，输入 6 位股票代码，可同时填写成本价与持股数量

## 命令

| 命令 | 说明 |
| --- | --- |
| `Fund Valuation: 打开侧边栏` | 在活动栏打开视图 |
| `Fund Valuation: 打开底部面板` | 在 Panel 区域打开 |
| `Fund Valuation: 在编辑器打开` | 以编辑器标签页打开 |
| `Fund Valuation: 刷新` | 立即刷新持仓与行情 |
| `Fund Valuation: 设置` | 打开设置面板 |
| `Fund Valuation: 扫码登录` | 生成养基宝登录二维码 |
| `Fund Valuation: 退出登录` | 清除本地登录状态 |

## 设置

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `fundValuation.source` | `self` | 估值口径：`self` 自研口径，`yjb` 平台口径 |
| `fundValuation.palette` | `default` | 涨跌配色：`default` 红涨绿跌，`code` 紫涨青跌 |
| `fundValuation.theme` | `auto` | 面板主题：`auto` 跟随编辑器，`dark` 深色，`light` 浅色 |
| `fundValuation.refreshInterval.fund` | `15` | 基金刷新间隔（秒），仅交易时段生效，非交易时段固定 5 分钟 |
| `fundValuation.refreshInterval.stock` | `5` | 股票行情刷新间隔（秒），仅交易时段生效 |
| `fundValuation.statusBar.mode` | `combined` | 状态栏形态：`combined` / `split` / `hidden` |
| `fundValuation.statusBar.alignment` | `right` | 状态栏位置：`right` / `left` |
| `fundValuation.columns.hidden.fund` | `[]` | 基金表格隐藏列 |
| `fundValuation.columns.hidden.stock` | `[]` | 股票表格隐藏列 |
| `fundValuation.debug` | `false` | 输出调试日志到「Fund Valuation」输出通道 |

## 数据来源

- 基金持仓与估值：养基宝 app-api，需扫码登录。登录 token 有效期约 30 分钟，过期后重新扫码即可
- 股票行情：东方财富公开行情接口，无需鉴权
- 所有登录凭证仅保存在本机 VS Code 的全局存储中，不会上传到第三方服务器

## 开发

```bash
cd vscode-extension
npm install
npm run build      # 构建，并从 ../design 同步 Webview 静态资源
npm run watch      # 监听构建
npm run typecheck  # 类型检查
npm run package    # 打包 vsix
```

界面原型位于仓库 `design/` 目录，直接用浏览器打开 `design/index.html?demo=1` 可预览。

## 免责声明

估值结果基于公开持仓与行情数据推算，可能存在误差，仅供参考，不构成任何投资建议。

## License

[MIT](LICENSE)
