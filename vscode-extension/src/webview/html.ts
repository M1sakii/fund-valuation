import * as fs from "fs/promises";
import * as vscode from "vscode";

const ASSETS = ["styles.css", "mock.js", "host-bridge.js", "app.js"];

export type Layout = "sidebar" | "panel" | "editor";

/**
 * 读取 fund-valuation 的 index.html，替换资源路径并注入 CSP。
 * 只保留一份 HTML，浏览器态与 Webview 态不会出现结构差异。
 */
export async function loadPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  theme: "dark" | "light",
  themeMode: "auto" | "dark" | "light",
  palette: "default" | "code",
  layout: Layout
): Promise<string> {
  const mediaUri = vscode.Uri.joinPath(extensionUri, "media");
  const indexPath = vscode.Uri.joinPath(mediaUri, "index.html").fsPath;

  let html: string;
  try {
    html = await fs.readFile(indexPath, "utf8");
  } catch (e) {
    return errorHtml((e as Error).message);
  }

  const toUri = (name: string): string =>
    webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, name)).toString();

  for (const name of ASSETS) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(
      new RegExp(`(href|src)="${escaped}"`, "g"),
      (_match, attr: string) => `${attr}="${toUri(name)}"`
    );
  }

  // 行情由 Host 统一拉取，Webview 不需要任何外联能力
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src ${webview.cspSource}`,
    `font-src ${webview.cspSource}`
  ].join("; ");

  html = html.replace(
    "<head>",
    `<head>\n  <meta http-equiv="Content-Security-Policy" content="${csp}">`
  );

  html = html.replace(/<html([^>]*)>/, (_match, attrs: string) => {
    const cleaned = attrs.replace(/\sdata-(theme|palette|host|layout|theme-mode)="[^"]*"/g, "");
    return `<html${cleaned} data-host="vscode" data-layout="${layout}" data-theme-mode="${themeMode}" data-theme="${theme}" data-palette="${palette}">`;
  });

  return html;
}

function errorHtml(message: string): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><title>Fund Valuation</title></head>
<body style="font-family: sans-serif; padding: 16px;">
  <h3>面板资源缺失</h3>
  <p>请先在 <code>vscode-extension</code> 目录执行 <code>npm run build</code>。</p>
  <pre style="white-space: pre-wrap;">${escapeHtml(message)}</pre>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
