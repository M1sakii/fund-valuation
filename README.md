# Fund Valuation

在 VS Code 内查看基金估值与自选股行情的设计与实现仓库。

## 目录结构

| 目录 | 说明 |
| --- | --- |
| `design/` | 高保真原型（纯 HTML/CSS/JS），同时是扩展 Webview 静态资源的唯一来源 |
| `docs/` | [功能详细设计说明书](docs/功能详细设计说明书.md) |
| `vscode-extension/` | VS Code 扩展实现（TypeScript + esbuild），详见[扩展说明](vscode-extension/README.md) |

## 功能概览

- 基金估值：平台口径 / 自研口径切换，显示实际净值标记
- 自选股行情：东方财富公开接口，交易时段自动刷新
- 多账户分组：分组独立汇总、独立排序、独立列控制
- 状态栏常驻当日收益，支持合并 / 拆分 / 隐藏
- 外观三档：跟随编辑器 / 浅色 / 深色；涨跌配色两套，与明暗主题正交
- 扫码登录养基宝，支持名称、金额、收益一键打码

## 快速开始

```bash
cd vscode-extension
npm install
npm run build
```

- 调试：用 VS Code 打开 `vscode-extension/` 目录，按 F5 启动扩展宿主
- 打包：`npm run package` 生成 `.vsix`
- 原型预览：浏览器直接打开 `design/index.html?demo=1`

## 文档

- [功能详细设计说明书](docs/功能详细设计说明书.md)
- [扩展使用说明](vscode-extension/README.md)
- [开发约定](AGENTS.md)

## 免责声明

估值结果基于公开持仓与行情数据推算，可能存在误差，仅供参考，不构成任何投资建议。

## License

[MIT](vscode-extension/LICENSE)
