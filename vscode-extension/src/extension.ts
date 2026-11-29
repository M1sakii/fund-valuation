import * as vscode from "vscode";
import { readSettings } from "./config";
import { Controller } from "./controller";
import { Logger } from "./log";
import { StatusBar } from "./statusBar";
import { EditorPanel } from "./webview/editorPanel";
import { ViewProvider } from "./webview/viewProvider";

export function activate(context: vscode.ExtensionContext): void {
  const channel = vscode.window.createOutputChannel("Fund Valuation");
  const logger = new Logger(channel, () => readSettings().debug);
  const controller = new Controller(context, logger);
  const statusBar = new StatusBar();

  controller.setStatusBar(statusBar);

  context.subscriptions.push(
    logger,
    controller,
    statusBar,

    vscode.window.registerWebviewViewProvider(
      "fundValuation.sidebarView",
      new ViewProvider("sidebar", controller)
    ),
    vscode.window.registerWebviewViewProvider(
      "fundValuation.panelView",
      new ViewProvider("panel", controller),
      { webviewOptions: { retainContextWhenHidden: true } }
    ),

    vscode.commands.registerCommand("fundValuation.open", () =>
      vscode.commands.executeCommand("fundValuation.sidebarView.focus")
    ),
    vscode.commands.registerCommand("fundValuation.openPanel", () =>
      vscode.commands.executeCommand("fundValuation.panelView.focus")
    ),
    vscode.commands.registerCommand("fundValuation.openEditor", () =>
      EditorPanel.show(controller)
    ),
    vscode.commands.registerCommand("fundValuation.refresh", () =>
      controller.refreshAll("command")
    ),
    vscode.commands.registerCommand("fundValuation.settings", () =>
      vscode.commands.executeCommand("workbench.action.openSettings", "fundValuation")
    ),
    vscode.commands.registerCommand("fundValuation.login", async () => {
      await vscode.commands.executeCommand("fundValuation.panelView.focus");
      await controller.startLogin();
    }),
    vscode.commands.registerCommand("fundValuation.logout", () =>
      controller.logout()
    ),

    vscode.window.onDidChangeWindowState((e) => {
      if (e.focused) controller.refreshIfStale();
    }),
    vscode.window.onDidChangeActiveColorTheme(() => controller.onThemeChanged()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("fundValuation")) controller.onConfigChanged();
    })
  );

  controller.start();
}

export function deactivate(): void {
  // 所有资源已通过 context.subscriptions 释放
}
