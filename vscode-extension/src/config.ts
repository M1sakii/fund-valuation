import * as vscode from "vscode";

export interface Settings {
  source: "self" | "yjb";
  palette: "default" | "code";
  theme: "auto" | "dark" | "light";
  /** 基金数据刷新间隔（秒），交易时段生效 */
  fundInterval: number;
  /** 股票行情刷新间隔（秒），交易时段生效 */
  stockInterval: number;
  statusBarMode: "combined" | "split" | "hidden";
  statusBarAlignment: "left" | "right";
  hiddenFundColumns: string[];
  hiddenStockColumns: string[];
  debug: boolean;
}

export function readSettings(): Settings {
  const c = vscode.workspace.getConfiguration("fundValuation");
  return {
    source: c.get<Settings["source"]>("source", "self"),
    palette: c.get<Settings["palette"]>("palette", "default"),
    theme: c.get<Settings["theme"]>("theme", "auto"),
    fundInterval: Math.min(300, Math.max(5, c.get<number>("refreshInterval.fund", 15))),
    stockInterval: Math.min(300, Math.max(2, c.get<number>("refreshInterval.stock", 5))),
    statusBarMode: c.get<Settings["statusBarMode"]>("statusBar.mode", "combined"),
    statusBarAlignment: c.get<Settings["statusBarAlignment"]>("statusBar.alignment", "right"),
    hiddenFundColumns: c.get<string[]>("columns.hidden.fund", []),
    hiddenStockColumns: c.get<string[]>("columns.hidden.stock", []),
    debug: c.get<boolean>("debug", false)
  };
}

/** auto 主题在 Webview 侧无法自行判断，由 Host 解析为具体明暗 */
export function resolveTheme(settings: Settings): "dark" | "light" {
  if (settings.theme === "dark" || settings.theme === "light") return settings.theme;
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight
    ? "light"
    : "dark";
}

/** 下发给 Webview 的配置形态，字段名与 app.js 的 state 对齐 */
export function toWebviewConfig(settings: Settings): Record<string, unknown> {
  return {
    source: settings.source === "self" ? "own" : "yjb",
    palette: settings.palette,
    theme: resolveTheme(settings),
    themeMode: settings.theme,
    hiddenCols: {
      fund: settings.hiddenFundColumns,
      stock: settings.hiddenStockColumns
    }
  };
}
